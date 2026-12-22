import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import { getClientIp, resolveBaseUrl } from '../config.js';
import { getDb } from '../db.js';
import {
  finalizeAndSealDocument,
  getDocumentFields,
  getDocumentRecipients,
  recordAuditEvent,
  toUint8Array,
} from '../documents-service.js';
import { dispatchEmail } from '../mail.js';

export const signingRoutes = new Hono();

const completeSigningSchema = z.object({
  fields: z.array(
    z.object({
      id: z.string().min(1),
      value: z.string().max(1000).nullable().optional(),
      signatureDataUrl: z.string().max(500_000).nullable().optional(),
    })
  ),
});

const declineSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

const directStartSchema = z.object({
  name: z.string().trim().min(1, 'Your name is required').max(120),
  email: z.string().trim().email('Valid email is required').max(180),
});

type SigningLookup = {
  recipient_id: string;
  recipient_name: string;
  recipient_email: string;
  recipient_role: 'SIGNER' | 'CC';
  recipient_color: string;
  recipient_signing_order: number;
  recipient_status: 'PENDING' | 'VIEWED' | 'SIGNED' | 'DECLINED';
  recipient_signed_at: string | null;
  document_id: string;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  title: string;
  doc_status: 'DRAFT' | 'PENDING' | 'COMPLETED' | 'DECLINED' | 'VOIDED';
  subject: string;
  message: string;
  page_count: number;
  sealed_hash: string | null;
  completed_at: string | null;
};

async function findByRecipientToken(token: string): Promise<SigningLookup | null> {
  const db = getDb();
  const row = await db.get<SigningLookup>(
    `SELECT
      r.id as recipient_id,
      r.name as recipient_name,
      r.email as recipient_email,
      r.role as recipient_role,
      r.color as recipient_color,
      r.signing_order as recipient_signing_order,
      r.status as recipient_status,
      r.signed_at as recipient_signed_at,
      d.id as document_id,
      d.owner_id as owner_id,
      u.name as owner_name,
      u.email as owner_email,
      d.title as title,
      d.status as doc_status,
      d.subject as subject,
      d.message as message,
      d.page_count as page_count,
      d.sealed_hash as sealed_hash,
      d.completed_at as completed_at
     FROM recipients r
     JOIN documents d ON d.id = r.document_id
     JOIN users u ON u.id = d.owner_id
     WHERE r.token = ? AND d.is_template = 0`,
    [token]
  );

  return row ?? null;
}

signingRoutes.get('/:token', async (c) => {
  const token = c.req.param('token');
  const ctx = await findByRecipientToken(token);
  if (!ctx) {
    return c.json({ error: 'Invalid or expired signing link.' }, 404);
  }

  const db = getDb();
  if (ctx.recipient_status === 'PENDING' && ctx.doc_status === 'PENDING') {
    const now = new Date().toISOString();
    await db.run(`UPDATE recipients SET status = 'VIEWED', viewed_at = ? WHERE id = ?`, [
      now,
      ctx.recipient_id,
    ]);
    ctx.recipient_status = 'VIEWED';

    await recordAuditEvent({
      documentId: ctx.document_id,
      actorName: ctx.recipient_name,
      actorEmail: ctx.recipient_email,
      action: 'DOCUMENT_VIEWED',
      ipAddress: getClientIp(c),
      userAgent: c.req.header('user-agent') || undefined,
    });
  }

  const [allRecipients, allFields] = await Promise.all([
    getDocumentRecipients(ctx.document_id),
    getDocumentFields(ctx.document_id),
  ]);

  const waitingOnPreviousSigner = allRecipients.some(
    (r) =>
      r.role === 'SIGNER' &&
      r.signingOrder < Number(ctx.recipient_signing_order) &&
      r.status !== 'SIGNED'
  );

  return c.json({
    signing: {
      documentId: ctx.document_id,
      title: ctx.title,
      status: ctx.doc_status,
      senderName: ctx.owner_name,
      senderEmail: ctx.owner_email,
      message: ctx.message,
      pageCount: Number(ctx.page_count),
      completedAt: ctx.completed_at,
      sealedHash: ctx.sealed_hash,
      waitingOnPreviousSigner,
      recipient: {
        id: ctx.recipient_id,
        name: ctx.recipient_name,
        email: ctx.recipient_email,
        role: ctx.recipient_role,
        color: ctx.recipient_color,
        status: ctx.recipient_status,
        signedAt: ctx.recipient_signed_at,
      },
      fields: allFields.map((f) => ({
        ...f,
        isMine: f.recipientId === ctx.recipient_id,
      })),
    },
  });
});

signingRoutes.get('/:token/pdf', async (c) => {
  const token = c.req.param('token');
  const db = getDb();
  const row = await db.get<{
    title: string;
    original_pdf: Uint8Array | Buffer;
    signed_pdf: Uint8Array | Buffer | null;
  }>(
    `SELECT d.title, d.original_pdf, d.signed_pdf
     FROM recipients r
     JOIN documents d ON d.id = r.document_id
     WHERE r.token = ? AND d.is_template = 0`,
    [token]
  );

  if (!row) {
    return c.json({ error: 'Invalid signing link.' }, 404);
  }

  const wantSigned = c.req.query('variant') === 'signed' && Boolean(row.signed_pdf);
  const download = c.req.query('download') === '1';
  const rawBlob = wantSigned && row.signed_pdf ? row.signed_pdf : row.original_pdf;
  const bytes = Buffer.from(toUint8Array(rawBlob));

  const safeName = row.title.replace(/[^a-zA-Z0-9._ -]/g, '_');
  const fileName = wantSigned ? `${safeName}-signed.pdf` : `${safeName}.pdf`;

  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
});

signingRoutes.post('/:token/complete', async (c) => {
  const token = c.req.param('token');
  const ctx = await findByRecipientToken(token);
  if (!ctx) {
    return c.json({ error: 'Invalid signing link.' }, 404);
  }
  if (ctx.doc_status !== 'PENDING') {
    return c.json({ error: 'This document is no longer open for signing.' }, 400);
  }
  if (ctx.recipient_status === 'SIGNED') {
    return c.json({ error: 'You have already signed this document.' }, 400);
  }

  const allRecipients = await getDocumentRecipients(ctx.document_id);
  const waitingOnPrevious = allRecipients.some(
    (r) =>
      r.role === 'SIGNER' &&
      r.signingOrder < Number(ctx.recipient_signing_order) &&
      r.status !== 'SIGNED'
  );
  if (waitingOnPrevious) {
    return c.json({ error: 'Please wait for the previous signer in the signing order.' }, 400);
  }

  const parsed = completeSigningSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Invalid signing submission.' }, 400);
  }

  const myFields = (await getDocumentFields(ctx.document_id)).filter(
    (f) => f.recipientId === ctx.recipient_id
  );
  const submittedById = new Map(parsed.data.fields.map((f) => [f.id, f]));

  for (const field of myFields) {
    if (!field.required) {
      continue;
    }
    const sub = submittedById.get(field.id);
    const hasValue = Boolean(sub?.value && sub.value.trim().length > 0);
    const hasSig = Boolean(sub?.signatureDataUrl && sub.signatureDataUrl.startsWith('data:image/'));
    if (field.type === 'CHECKBOX') {
      if (sub?.value !== 'true') {
        return c.json(
          { error: `Required checkbox "${field.label || 'Checkbox'}" must be checked.` },
          400
        );
      }
    } else if (field.type === 'SIGNATURE' || field.type === 'INITIALS') {
      if (!hasSig && !hasValue) {
        return c.json(
          { error: `Please complete the required ${field.type.toLowerCase()} field.` },
          400
        );
      }
    } else if (!hasValue) {
      return c.json(
        { error: `Please complete the required "${field.label || field.type}" field.` },
        400
      );
    }
  }

  const db = getDb();
  const now = new Date().toISOString();
  const ip = getClientIp(c);
  const ua = c.req.header('user-agent') || '';

  await db.transaction(async (tx) => {
    for (const field of myFields) {
      const sub = submittedById.get(field.id);
      if (!sub) {
        continue;
      }
      await tx.run(
        `UPDATE fields SET value = ?, signature_data_url = ?, filled_at = ?
         WHERE id = ? AND recipient_id = ? AND document_id = ?`,
        [
          sub.value ?? null,
          sub.signatureDataUrl ?? null,
          now,
          field.id,
          ctx.recipient_id,
          ctx.document_id,
        ]
      );
    }

    await tx.run(
      `UPDATE recipients
       SET status = 'SIGNED', signed_at = ?, ip_address = ?, user_agent = ?
       WHERE id = ?`,
      [now, ip, ua, ctx.recipient_id]
    );

    await tx.run('UPDATE documents SET updated_at = ? WHERE id = ?', [now, ctx.document_id]);
  });

  await recordAuditEvent({
    documentId: ctx.document_id,
    actorName: ctx.recipient_name,
    actorEmail: ctx.recipient_email,
    action: 'RECIPIENT_SIGNED',
    details: `Completed ${myFields.length} field${myFields.length === 1 ? '' : 's'}`,
    ipAddress: ip,
    userAgent: ua,
  });

  const updatedRecipients = await getDocumentRecipients(ctx.document_id);
  const remainingSigners = updatedRecipients.filter(
    (r) => r.role === 'SIGNER' && r.status !== 'SIGNED'
  );
  const baseUrl = resolveBaseUrl(c);

  if (remainingSigners.length === 0) {
    await finalizeAndSealDocument(ctx.document_id);

    await dispatchEmail({
      ownerId: ctx.owner_id,
      documentId: ctx.document_id,
      toEmail: ctx.owner_email,
      toName: ctx.owner_name,
      subject: `Completed: ${ctx.title}`,
      bodyText: `All signers have signed "${ctx.title}". The final PDF has been sealed with a post-quantum ML-DSA-65 Certificate of Completion.`,
      actionUrl: `${baseUrl}/documents/${ctx.document_id}`,
      actionLabel: 'View Signed Document',
    });

    for (const r of updatedRecipients) {
      await dispatchEmail({
        ownerId: ctx.owner_id,
        documentId: ctx.document_id,
        toEmail: r.email,
        toName: r.name,
        subject: `Signed Copy Ready: ${ctx.title}`,
        bodyText: `Hi ${r.name},\n\n"${ctx.title}" has been completed by all parties. Download your sealed copy anytime using the link below.`,
        actionUrl: `${baseUrl}/sign/${r.token}`,
        actionLabel: 'Download Signed Copy',
      });
    }
  } else {
    const nextMinOrder = Math.min(...remainingSigners.map((r) => r.signingOrder));
    if (nextMinOrder > Number(ctx.recipient_signing_order)) {
      const nextTier = remainingSigners.filter((r) => r.signingOrder === nextMinOrder);
      for (const nextSigner of nextTier) {
        await dispatchEmail({
          ownerId: ctx.owner_id,
          documentId: ctx.document_id,
          toEmail: nextSigner.email,
          toName: nextSigner.name,
          subject: ctx.subject || `Please sign: ${ctx.title}`,
          bodyText: `Hi ${nextSigner.name},\n\nIt is now your turn to sign "${ctx.title}".\n\n${ctx.message}`,
          actionUrl: `${baseUrl}/sign/${nextSigner.token}`,
          actionLabel: 'Review & Sign Document',
        });
      }
    }
  }

  const latestDoc = (await db.get<{
    status: string;
    sealed_hash: string | null;
    completed_at: string | null;
  }>('SELECT status, sealed_hash, completed_at FROM documents WHERE id = ?', [ctx.document_id]))!;

  return c.json({
    ok: true,
    documentStatus: latestDoc.status,
    sealedHash: latestDoc.sealed_hash,
    completedAt: latestDoc.completed_at,
  });
});

signingRoutes.post('/:token/decline', async (c) => {
  const token = c.req.param('token');
  const ctx = await findByRecipientToken(token);
  if (!ctx) {
    return c.json({ error: 'Invalid signing link.' }, 404);
  }
  if (ctx.doc_status !== 'PENDING') {
    return c.json({ error: 'Document is no longer pending.' }, 400);
  }

  const parsed = declineSchema.safeParse(await c.req.json().catch(() => ({})));
  const reason = (parsed.success && parsed.data.reason) || 'Declined by recipient';
  const now = new Date().toISOString();
  const db = getDb();

  await db.run(
    `UPDATE recipients SET status = 'DECLINED', declined_at = ?, decline_reason = ? WHERE id = ?`,
    [now, reason, ctx.recipient_id]
  );
  await db.run(`UPDATE documents SET status = 'DECLINED', updated_at = ? WHERE id = ?`, [
    now,
    ctx.document_id,
  ]);

  await recordAuditEvent({
    documentId: ctx.document_id,
    actorName: ctx.recipient_name,
    actorEmail: ctx.recipient_email,
    action: 'DOCUMENT_DECLINED',
    details: reason,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || undefined,
  });

  const baseUrl = resolveBaseUrl(c);
  await dispatchEmail({
    ownerId: ctx.owner_id,
    documentId: ctx.document_id,
    toEmail: ctx.owner_email,
    toName: ctx.owner_name,
    subject: `Declined: ${ctx.title}`,
    bodyText: `${ctx.recipient_name} (${ctx.recipient_email}) declined to sign "${ctx.title}".\n\nReason: ${reason}`,
    actionUrl: `${baseUrl}/documents/${ctx.document_id}`,
    actionLabel: 'Inspect Envelope',
  });

  return c.json({ ok: true });
});

signingRoutes.get('/direct/:directToken', async (c) => {
  const directToken = c.req.param('directToken');
  const db = getDb();
  const template = await db.get<{
    id: string;
    title: string;
    message: string;
    page_count: number;
    owner_name: string;
  }>(
    `SELECT d.id, d.title, d.message, d.page_count, u.name as owner_name
     FROM documents d
     JOIN users u ON u.id = d.owner_id
     WHERE d.direct_link_token = ? AND d.is_template = 1`,
    [directToken]
  );

  if (!template) {
    return c.json({ error: 'Direct signing link not found.' }, 404);
  }

  return c.json({
    template: {
      id: template.id,
      title: template.title.replace(/\s*\(Template\)$/i, ''),
      message: template.message,
      pageCount: Number(template.page_count),
      ownerName: template.owner_name,
    },
  });
});

signingRoutes.post('/direct/:directToken/start', async (c) => {
  const directToken = c.req.param('directToken');
  const parsed = directStartSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message || 'Valid name and email required.' },
      400
    );
  }

  const db = getDb();
  const template = await db.get<{
    id: string;
    owner_id: string;
    title: string;
    subject: string;
    message: string;
    original_pdf: Uint8Array | Buffer;
    original_hash: string;
    page_count: number;
  }>(
    'SELECT id, owner_id, title, subject, message, original_pdf, original_hash, page_count FROM documents WHERE direct_link_token = ? AND is_template = 1',
    [directToken]
  );

  if (!template) {
    return c.json({ error: 'Direct signing link not found.' }, 404);
  }

  const newDocId = crypto.randomUUID();
  const now = new Date().toISOString();
  const cleanTitle = `${template.title.replace(/\s*\(Template\)$/i, '')} — ${parsed.data.name}`;

  await db.run(
    `INSERT INTO documents
      (id, owner_id, title, status, is_template, subject, message, original_pdf, original_hash, page_count, created_at, updated_at)
     VALUES (?, ?, ?, 'PENDING', 0, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newDocId,
      template.owner_id,
      cleanTitle,
      template.subject || `Please sign: ${cleanTitle}`,
      template.message || 'Please review and sign this document.',
      Buffer.from(toUint8Array(template.original_pdf)),
      template.original_hash,
      Number(template.page_count),
      now,
      now,
    ]
  );

  const templateRecipients = await getDocumentRecipients(template.id);
  const primaryTemplateRec = templateRecipients[0];
  const newRecId = crypto.randomUUID();
  const signingToken = crypto.randomBytes(20).toString('base64url');

  await db.run(
    `INSERT INTO recipients (id, document_id, name, email, role, color, signing_order, token, status, created_at)
     VALUES (?, ?, ?, ?, 'SIGNER', '#059669', 1, ?, 'PENDING', ?)`,
    [newRecId, newDocId, parsed.data.name, parsed.data.email.toLowerCase(), signingToken, now]
  );

  const templateFields = await getDocumentFields(template.id);
  const fieldsToCopy = primaryTemplateRec
    ? templateFields.filter((f) => f.recipientId === primaryTemplateRec.id)
    : templateFields;

  for (const f of fieldsToCopy) {
    await db.run(
      `INSERT INTO fields (id, document_id, recipient_id, type, page, x, y, width, height, required, label)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        newDocId,
        newRecId,
        f.type,
        f.page,
        f.x,
        f.y,
        f.width,
        f.height,
        f.required ? 1 : 0,
        f.label,
      ]
    );
  }

  await recordAuditEvent({
    documentId: newDocId,
    actorName: parsed.data.name,
    actorEmail: parsed.data.email.toLowerCase(),
    action: 'DIRECT_LINK_STARTED',
    details: `Self-serve signing started from template "${template.title}"`,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || undefined,
  });

  return c.json({ signingToken }, 201);
});
