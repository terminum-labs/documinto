import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Hono } from 'hono';
import { z } from 'zod';
import { getClientIp, getConfig, resolveBaseUrl } from '../config.js';
import { getDb } from '../db.js';
import {
  finalizeAndSealDocument,
  getDocumentFields,
  getDocumentRecipients,
  recordAuditEvent,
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
  recipientId: string;
  recipientName: string;
  recipientEmail: string;
  recipientRole: 'SIGNER' | 'CC';
  recipientColor: string;
  recipientSigningOrder: number;
  recipientStatus: 'PENDING' | 'VIEWED' | 'SIGNED' | 'DECLINED';
  recipientSignedAt: string | null;
  documentId: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  title: string;
  docStatus: 'DRAFT' | 'PENDING' | 'COMPLETED' | 'DECLINED' | 'VOIDED';
  subject: string;
  message: string;
  pageCount: number;
  originalFilePath: string;
  signedFilePath: string | null;
  sealedHash: string | null;
  completedAt: string | null;
};

function findByRecipientToken(token: string): SigningLookup | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        r.id as recipientId,
        r.name as recipientName,
        r.email as recipientEmail,
        r.role as recipientRole,
        r.color as recipientColor,
        r.signing_order as recipientSigningOrder,
        r.status as recipientStatus,
        r.signed_at as recipientSignedAt,
        d.id as documentId,
        d.owner_id as ownerId,
        u.name as ownerName,
        u.email as ownerEmail,
        d.title as title,
        d.status as docStatus,
        d.subject as subject,
        d.message as message,
        d.page_count as pageCount,
        d.original_file_path as originalFilePath,
        d.signed_file_path as signedFilePath,
        d.sealed_hash as sealedHash,
        d.completed_at as completedAt
       FROM recipients r
       JOIN documents d ON d.id = r.document_id
       JOIN users u ON u.id = d.owner_id
       WHERE r.token = ? AND d.is_template = 0`
    )
    .get(token) as SigningLookup | undefined;

  return row ?? null;
}

signingRoutes.get('/:token', (c) => {
  const token = c.req.param('token');
  const ctx = findByRecipientToken(token);
  if (!ctx) {
    return c.json({ error: 'Invalid or expired signing link.' }, 404);
  }

  const db = getDb();
  if (ctx.recipientStatus === 'PENDING' && ctx.docStatus === 'PENDING') {
    const now = new Date().toISOString();
    db.prepare(`UPDATE recipients SET status = 'VIEWED', viewed_at = ? WHERE id = ?`).run(
      now,
      ctx.recipientId
    );
    ctx.recipientStatus = 'VIEWED';

    recordAuditEvent({
      documentId: ctx.documentId,
      actorName: ctx.recipientName,
      actorEmail: ctx.recipientEmail,
      action: 'DOCUMENT_VIEWED',
      ipAddress: getClientIp(c),
      userAgent: c.req.header('user-agent') || undefined,
    });
  }

  const allRecipients = getDocumentRecipients(ctx.documentId);
  const allFields = getDocumentFields(ctx.documentId);

  // Check whether an earlier signing order is still pending
  const waitingOnPreviousSigner = allRecipients.some(
    (r) =>
      r.role === 'SIGNER' &&
      r.signingOrder < ctx.recipientSigningOrder &&
      r.status !== 'SIGNED'
  );

  return c.json({
    signing: {
      documentId: ctx.documentId,
      title: ctx.title,
      status: ctx.docStatus,
      senderName: ctx.ownerName,
      senderEmail: ctx.ownerEmail,
      message: ctx.message,
      pageCount: ctx.pageCount,
      completedAt: ctx.completedAt,
      sealedHash: ctx.sealedHash,
      waitingOnPreviousSigner,
      recipient: {
        id: ctx.recipientId,
        name: ctx.recipientName,
        email: ctx.recipientEmail,
        role: ctx.recipientRole,
        color: ctx.recipientColor,
        status: ctx.recipientStatus,
        signedAt: ctx.recipientSignedAt,
      },
      fields: allFields.map((f) => ({
        ...f,
        isMine: f.recipientId === ctx.recipientId,
      })),
    },
  });
});

signingRoutes.get('/:token/pdf', (c) => {
  const token = c.req.param('token');
  const ctx = findByRecipientToken(token);
  if (!ctx) {
    return c.json({ error: 'Invalid signing link.' }, 404);
  }

  const wantSigned = c.req.query('variant') === 'signed' && ctx.signedFilePath;
  const download = c.req.query('download') === '1';
  const filePath = wantSigned && ctx.signedFilePath ? ctx.signedFilePath : ctx.originalFilePath;

  if (!fs.existsSync(filePath)) {
    return c.json({ error: 'Document file not found.' }, 404);
  }

  const bytes = fs.readFileSync(filePath);
  const safeName = ctx.title.replace(/[^a-zA-Z0-9._ -]/g, '_');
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
  const ctx = findByRecipientToken(token);
  if (!ctx) {
    return c.json({ error: 'Invalid signing link.' }, 404);
  }
  if (ctx.docStatus !== 'PENDING') {
    return c.json({ error: 'This document is no longer open for signing.' }, 400);
  }
  if (ctx.recipientStatus === 'SIGNED') {
    return c.json({ error: 'You have already signed this document.' }, 400);
  }

  const allRecipients = getDocumentRecipients(ctx.documentId);
  const waitingOnPrevious = allRecipients.some(
    (r) =>
      r.role === 'SIGNER' &&
      r.signingOrder < ctx.recipientSigningOrder &&
      r.status !== 'SIGNED'
  );
  if (waitingOnPrevious) {
    return c.json({ error: 'Please wait for the previous signer in the signing order.' }, 400);
  }

  const parsed = completeSigningSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Invalid signing submission.' }, 400);
  }

  const myFields = getDocumentFields(ctx.documentId).filter(
    (f) => f.recipientId === ctx.recipientId
  );
  const submittedById = new Map(parsed.data.fields.map((f) => [f.id, f]));

  // Validate all required fields for this recipient
  for (const field of myFields) {
    if (!field.required) {
      continue;
    }
    const sub = submittedById.get(field.id);
    const hasValue = Boolean(sub?.value && sub.value.trim().length > 0);
    const hasSig = Boolean(sub?.signatureDataUrl && sub.signatureDataUrl.startsWith('data:image/'));
    if (field.type === 'CHECKBOX') {
      if (sub?.value !== 'true') {
        return c.json({ error: `Required checkbox "${field.label || 'Checkbox'}" must be checked.` }, 400);
      }
    } else if (field.type === 'SIGNATURE' || field.type === 'INITIALS') {
      if (!hasSig && !hasValue) {
        return c.json({ error: `Please complete the required ${field.type.toLowerCase()} field.` }, 400);
      }
    } else if (!hasValue) {
      return c.json({ error: `Please complete the required "${field.label || field.type}" field.` }, 400);
    }
  }

  const db = getDb();
  const now = new Date().toISOString();
  const ip = getClientIp(c);
  const ua = c.req.header('user-agent') || '';

  db.exec('BEGIN');
  try {
    const updateField = db.prepare(
      `UPDATE fields SET value = ?, signature_data_url = ?, filled_at = ?
       WHERE id = ? AND recipient_id = ? AND document_id = ?`
    );
    for (const field of myFields) {
      const sub = submittedById.get(field.id);
      if (!sub) {
        continue;
      }
      updateField.run(
        sub.value ?? null,
        sub.signatureDataUrl ?? null,
        now,
        field.id,
        ctx.recipientId,
        ctx.documentId
      );
    }

    db.prepare(
      `UPDATE recipients
       SET status = 'SIGNED', signed_at = ?, ip_address = ?, user_agent = ?
       WHERE id = ?`
    ).run(now, ip, ua, ctx.recipientId);

    db.prepare('UPDATE documents SET updated_at = ? WHERE id = ?').run(now, ctx.documentId);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  recordAuditEvent({
    documentId: ctx.documentId,
    actorName: ctx.recipientName,
    actorEmail: ctx.recipientEmail,
    action: 'RECIPIENT_SIGNED',
    details: `Completed ${myFields.length} field${myFields.length === 1 ? '' : 's'}`,
    ipAddress: ip,
    userAgent: ua,
  });

  const updatedRecipients = getDocumentRecipients(ctx.documentId);
  const remainingSigners = updatedRecipients.filter(
    (r) => r.role === 'SIGNER' && r.status !== 'SIGNED'
  );
  const baseUrl = resolveBaseUrl(c);

  if (remainingSigners.length === 0) {
    // Everyone signed — flatten & cryptographically seal the PDF!
    await finalizeAndSealDocument(ctx.documentId);

    // Notify sender & all recipients
    await dispatchEmail({
      ownerId: ctx.ownerId,
      documentId: ctx.documentId,
      toEmail: ctx.ownerEmail,
      toName: ctx.ownerName,
      subject: `Completed: ${ctx.title}`,
      bodyText: `All signers have signed "${ctx.title}". The final PDF has been cryptographically sealed with a Certificate of Completion.`,
      actionUrl: `${baseUrl}/documents/${ctx.documentId}`,
      actionLabel: 'View Signed Document',
    });

    for (const r of updatedRecipients) {
      await dispatchEmail({
        ownerId: ctx.ownerId,
        documentId: ctx.documentId,
        toEmail: r.email,
        toName: r.name,
        subject: `Signed Copy Ready: ${ctx.title}`,
        bodyText: `Hi ${r.name},\n\n"${ctx.title}" has been completed by all parties. You can download your sealed copy anytime using the link below.`,
        actionUrl: `${baseUrl}/sign/${r.token}`,
        actionLabel: 'Download Signed Copy',
      });
    }
  } else {
    // Notify next signing order tier if current tier just finished
    const nextMinOrder = Math.min(...remainingSigners.map((r) => r.signingOrder));
    if (nextMinOrder > ctx.recipientSigningOrder) {
      const nextTier = remainingSigners.filter((r) => r.signingOrder === nextMinOrder);
      for (const nextSigner of nextTier) {
        await dispatchEmail({
          ownerId: ctx.ownerId,
          documentId: ctx.documentId,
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

  const latestDoc = db
    .prepare('SELECT status, sealed_hash, completed_at FROM documents WHERE id = ?')
    .get(ctx.documentId) as { status: string; sealed_hash: string | null; completed_at: string | null };

  return c.json({
    ok: true,
    documentStatus: latestDoc.status,
    sealedHash: latestDoc.sealed_hash,
    completedAt: latestDoc.completed_at,
  });
});

signingRoutes.post('/:token/decline', async (c) => {
  const token = c.req.param('token');
  const ctx = findByRecipientToken(token);
  if (!ctx) {
    return c.json({ error: 'Invalid signing link.' }, 404);
  }
  if (ctx.docStatus !== 'PENDING') {
    return c.json({ error: 'Document is no longer pending.' }, 400);
  }

  const parsed = declineSchema.safeParse(await c.req.json().catch(() => ({})));
  const reason = (parsed.success && parsed.data.reason) || 'Declined by recipient';
  const now = new Date().toISOString();
  const db = getDb();

  db.prepare(
    `UPDATE recipients SET status = 'DECLINED', declined_at = ?, decline_reason = ? WHERE id = ?`
  ).run(now, reason, ctx.recipientId);
  db.prepare(`UPDATE documents SET status = 'DECLINED', updated_at = ? WHERE id = ?`).run(
    now,
    ctx.documentId
  );

  recordAuditEvent({
    documentId: ctx.documentId,
    actorName: ctx.recipientName,
    actorEmail: ctx.recipientEmail,
    action: 'DOCUMENT_DECLINED',
    details: reason,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || undefined,
  });

  const baseUrl = resolveBaseUrl(c);
  await dispatchEmail({
    ownerId: ctx.ownerId,
    documentId: ctx.documentId,
    toEmail: ctx.ownerEmail,
    toName: ctx.ownerName,
    subject: `Declined: ${ctx.title}`,
    bodyText: `${ctx.recipientName} (${ctx.recipientEmail}) declined to sign "${ctx.title}".\n\nReason: ${reason}`,
    actionUrl: `${baseUrl}/documents/${ctx.documentId}`,
    actionLabel: 'Inspect Envelope',
  });

  return c.json({ ok: true });
});

// Public direct template signing link: /api/sign/direct/:directToken
signingRoutes.get('/direct/:directToken', (c) => {
  const directToken = c.req.param('directToken');
  const db = getDb();
  const template = db
    .prepare(
      `SELECT d.id, d.title, d.message, d.page_count, u.name as ownerName
       FROM documents d
       JOIN users u ON u.id = d.owner_id
       WHERE d.direct_link_token = ? AND d.is_template = 1`
    )
    .get(directToken) as
    | { id: string; title: string; message: string; page_count: number; ownerName: string }
    | undefined;

  if (!template) {
    return c.json({ error: 'Direct signing link not found.' }, 404);
  }

  return c.json({
    template: {
      id: template.id,
      title: template.title.replace(/\s*\(Template\)$/i, ''),
      message: template.message,
      pageCount: template.page_count,
      ownerName: template.ownerName,
    },
  });
});

signingRoutes.post('/direct/:directToken/start', async (c) => {
  const directToken = c.req.param('directToken');
  const parsed = directStartSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Valid name and email required.' }, 400);
  }

  const db = getDb();
  const { filesDir } = getConfig();
  const template = db
    .prepare('SELECT * FROM documents WHERE direct_link_token = ? AND is_template = 1')
    .get(directToken) as
    | {
        id: string;
        owner_id: string;
        title: string;
        subject: string;
        message: string;
        original_file_path: string;
        original_hash: string;
        page_count: number;
      }
    | undefined;

  if (!template) {
    return c.json({ error: 'Direct signing link not found.' }, 404);
  }

  const newDocId = crypto.randomUUID();
  const newPath = path.join(filesDir, `${newDocId}-original.pdf`);
  fs.copyFileSync(template.original_file_path, newPath);

  const now = new Date().toISOString();
  const cleanTitle = `${template.title.replace(/\s*\(Template\)$/i, '')} — ${parsed.data.name}`;

  db.prepare(
    `INSERT INTO documents
      (id, owner_id, title, status, is_template, subject, message, original_file_path, original_hash, page_count, created_at, updated_at)
     VALUES (?, ?, ?, 'PENDING', 0, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newDocId,
    template.owner_id,
    cleanTitle,
    template.subject || `Please sign: ${cleanTitle}`,
    template.message || 'Please review and sign this document.',
    newPath,
    template.original_hash,
    template.page_count,
    now,
    now
  );

  const templateRecipients = getDocumentRecipients(template.id);
  const primaryTemplateRec = templateRecipients[0];
  const newRecId = crypto.randomUUID();
  const signingToken = crypto.randomBytes(20).toString('base64url');

  db.prepare(
    `INSERT INTO recipients (id, document_id, name, email, role, color, signing_order, token, status)
     VALUES (?, ?, ?, ?, 'SIGNER', '#059669', 1, ?, 'PENDING')`
  ).run(newRecId, newDocId, parsed.data.name, parsed.data.email.toLowerCase(), signingToken);

  const templateFields = getDocumentFields(template.id);
  const fieldsToCopy = primaryTemplateRec
    ? templateFields.filter((f) => f.recipientId === primaryTemplateRec.id)
    : templateFields;

  for (const f of fieldsToCopy) {
    db.prepare(
      `INSERT INTO fields (id, document_id, recipient_id, type, page, x, y, width, height, required, label)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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
      f.label
    );
  }

  recordAuditEvent({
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
