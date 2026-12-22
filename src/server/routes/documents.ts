import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import { RECIPIENT_COLORS, type SampleTemplateKey } from '../../shared/types.js';
import { type AuthEnv, requireAuth } from '../auth.js';
import { getClientIp, resolveBaseUrl } from '../config.js';
import { getDb } from '../db.js';
import {
  createDocumentFromPdfBytes,
  createDocumentFromSample,
  getDocumentDetailForOwner,
  getDocumentFields,
  getDocumentRecipients,
  listDocumentsForOwner,
  recordAuditEvent,
  toUint8Array,
} from '../documents-service.js';
import { dispatchEmail } from '../mail.js';
import { SAMPLE_DEFINITIONS } from '../pdf.js';

export const documentRoutes = new Hono<AuthEnv>();
documentRoutes.use('*', requireAuth);

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

const createSampleSchema = z.object({
  sampleKey: z.enum(['mutual-nda', 'consulting-agreement', 'offer-letter']),
  isTemplate: z.boolean().optional(),
});

const updateDocSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  subject: z.string().trim().max(300).optional(),
  message: z.string().trim().max(2000).optional(),
});

const recipientInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(180),
  role: z.enum(['SIGNER', 'CC']).default('SIGNER'),
  signingOrder: z.number().int().min(1).max(50).default(1),
});

const fieldInputSchema = z.object({
  id: z.string().optional(),
  recipientId: z.string().min(1),
  type: z.enum(['SIGNATURE', 'INITIALS', 'NAME', 'EMAIL', 'DATE', 'TEXT', 'CHECKBOX']),
  page: z.number().int().min(1),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(1).max(100),
  height: z.number().min(1).max(100),
  required: z.boolean().default(true),
  label: z.string().max(120).default(''),
});

const saveFieldsSchema = z.object({
  fields: z.array(fieldInputSchema),
});

const sendDocSchema = z.object({
  subject: z.string().trim().max(300).optional(),
  message: z.string().trim().max(2000).optional(),
});

const instantiateTemplateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  recipients: z.array(
    z.object({
      templateRecipientId: z.string().min(1),
      name: z.string().trim().min(1).max(120),
      email: z.string().trim().email().max(180),
    })
  ),
  sendImmediately: z.boolean().optional(),
});

documentRoutes.get('/samples', (c) => {
  return c.json({
    samples: Object.values(SAMPLE_DEFINITIONS).map((s) => ({
      key: s.key,
      title: s.title,
      description: s.description,
    })),
  });
});

documentRoutes.get('/', async (c) => {
  const user = c.get('user');
  const isTemplate = c.req.query('template') === 'true';
  const documents = await listDocumentsForOwner(user.id, isTemplate);
  return c.json({ documents });
});

documentRoutes.post('/upload', async (c) => {
  const user = c.get('user');
  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    return c.json({ error: 'Multipart form data expected.' }, 400);
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return c.json({ error: 'PDF file is required.' }, 400);
  }

  if (file.size === 0) {
    return c.json({ error: 'Uploaded file is empty.' }, 400);
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return c.json({ error: 'PDF exceeds the 20 MB limit.' }, 413);
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const header = Buffer.from(rawBytes.slice(0, 5)).toString('ascii');
  if (!header.startsWith('%PDF')) {
    return c.json({ error: 'Only valid PDF documents are supported.' }, 400);
  }

  const rawTitle = formData.get('title');
  const title =
    typeof rawTitle === 'string' && rawTitle.trim().length > 0
      ? rawTitle.trim().slice(0, 200)
      : file.name.replace(/\.pdf$/i, '') || 'Untitled Document';

  const isTemplate = formData.get('isTemplate') === 'true';

  try {
    const document = await createDocumentFromPdfBytes({
      ownerId: user.id,
      ownerName: user.name,
      ownerEmail: user.email,
      title,
      pdfBytes: rawBytes,
      isTemplate,
      ipAddress: getClientIp(c),
      userAgent: c.req.header('user-agent') || undefined,
    });
    return c.json({ document }, 201);
  } catch (error) {
    console.error('[upload] Failed to parse PDF:', error);
    return c.json({ error: 'Could not read PDF file. Make sure it is not corrupted.' }, 400);
  }
});

documentRoutes.post('/sample', async (c) => {
  const user = c.get('user');
  const parsed = createSampleSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Invalid sample selection.' }, 400);
  }

  const document = await createDocumentFromSample({
    ownerId: user.id,
    ownerName: user.name,
    ownerEmail: user.email,
    sampleKey: parsed.data.sampleKey as SampleTemplateKey,
    isTemplate: parsed.data.isTemplate,
    prepopulateDemoSigner: true,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || undefined,
  });

  return c.json({ document }, 201);
});

documentRoutes.get('/:id', async (c) => {
  const user = c.get('user');
  const doc = await getDocumentDetailForOwner(c.req.param('id'), user.id);
  if (!doc) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  return c.json({ document: doc });
});

documentRoutes.patch('/:id', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const existing = await getDocumentDetailForOwner(docId, user.id);
  if (!existing) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  const parsed = updateDocSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Invalid update payload.' }, 400);
  }

  const db = getDb();
  const now = new Date().toISOString();
  await db.run(
    `UPDATE documents
     SET title = ?, subject = ?, message = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`,
    [
      parsed.data.title ?? existing.title,
      parsed.data.subject ?? existing.subject,
      parsed.data.message ?? existing.message,
      now,
      docId,
      user.id,
    ]
  );

  return c.json({ document: await getDocumentDetailForOwner(docId, user.id) });
});

documentRoutes.delete('/:id', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const db = getDb();
  const row = await db.get<{ id: string }>(
    'SELECT id FROM documents WHERE id = ? AND owner_id = ?',
    [docId, user.id]
  );

  if (!row) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  await db.run('DELETE FROM documents WHERE id = ? AND owner_id = ?', [docId, user.id]);
  return c.json({ ok: true });
});

documentRoutes.get('/:id/pdf', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const variant = c.req.query('variant') === 'signed' ? 'signed' : 'original';
  const download = c.req.query('download') === '1';

  const db = getDb();
  const row = await db.get<{
    title: string;
    original_pdf: Uint8Array | Buffer;
    signed_pdf: Uint8Array | Buffer | null;
  }>('SELECT title, original_pdf, signed_pdf FROM documents WHERE id = ? AND owner_id = ?', [
    docId,
    user.id,
  ]);

  if (!row) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  const rawBlob = variant === 'signed' && row.signed_pdf ? row.signed_pdf : row.original_pdf;
  const bytes = Buffer.from(toUint8Array(rawBlob));
  const safeName = row.title.replace(/[^a-zA-Z0-9._ -]/g, '_');
  const fileName = variant === 'signed' ? `${safeName}-signed.pdf` : `${safeName}.pdf`;

  return new Response(bytes, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
});

documentRoutes.post('/:id/recipients', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const doc = await getDocumentDetailForOwner(docId, user.id);
  if (!doc) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (doc.status !== 'DRAFT' && !doc.isTemplate) {
    return c.json({ error: 'Recipients can only be modified on draft documents.' }, 400);
  }

  const parsed = recipientInputSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid recipient.' }, 400);
  }

  const color = RECIPIENT_COLORS[doc.recipients.length % RECIPIENT_COLORS.length];
  const id = crypto.randomUUID();
  const token = crypto.randomBytes(20).toString('base64url');
  const now = new Date().toISOString();
  const db = getDb();

  await db.run(
    `INSERT INTO recipients (id, document_id, name, email, role, color, signing_order, token, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
    [
      id,
      docId,
      parsed.data.name,
      parsed.data.email.toLowerCase(),
      parsed.data.role,
      color,
      parsed.data.signingOrder,
      token,
      now,
    ]
  );

  await db.run('UPDATE documents SET updated_at = ? WHERE id = ?', [now, docId]);

  return c.json({ document: await getDocumentDetailForOwner(docId, user.id) }, 201);
});

documentRoutes.delete('/:id/recipients/:recipientId', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const recipientId = c.req.param('recipientId');
  const doc = await getDocumentDetailForOwner(docId, user.id);
  if (!doc) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (doc.status !== 'DRAFT' && !doc.isTemplate) {
    return c.json({ error: 'Recipients cannot be removed after sending.' }, 400);
  }

  const db = getDb();
  await db.run('DELETE FROM recipients WHERE id = ? AND document_id = ?', [recipientId, docId]);
  await db.run('UPDATE documents SET updated_at = ? WHERE id = ?', [
    new Date().toISOString(),
    docId,
  ]);

  return c.json({ document: await getDocumentDetailForOwner(docId, user.id) });
});

documentRoutes.put('/:id/fields', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const doc = await getDocumentDetailForOwner(docId, user.id);
  if (!doc) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (doc.status !== 'DRAFT' && !doc.isTemplate) {
    return c.json({ error: 'Fields cannot be edited after the document has been sent.' }, 400);
  }

  const parsed = saveFieldsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid fields payload.' }, 400);
  }

  const validRecipientIds = new Set(doc.recipients.map((r) => r.id));
  for (const field of parsed.data.fields) {
    if (!validRecipientIds.has(field.recipientId)) {
      return c.json({ error: 'A field references an unknown recipient.' }, 400);
    }
  }

  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM fields WHERE document_id = ?', [docId]);
    for (const f of parsed.data.fields) {
      await tx.run(
        `INSERT INTO fields (id, document_id, recipient_id, type, page, x, y, width, height, required, label)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          f.id && f.id.length >= 8 ? f.id : crypto.randomUUID(),
          docId,
          f.recipientId,
          f.type,
          Math.min(Math.max(1, f.page), doc.pageCount),
          f.x,
          f.y,
          f.width,
          f.height,
          f.required ? 1 : 0,
          f.label,
        ]
      );
    }
    await tx.run('UPDATE documents SET updated_at = ? WHERE id = ?', [
      new Date().toISOString(),
      docId,
    ]);
  });

  return c.json({ document: await getDocumentDetailForOwner(docId, user.id) });
});

documentRoutes.post('/:id/send', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const doc = await getDocumentDetailForOwner(docId, user.id);
  if (!doc) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (doc.isTemplate) {
    return c.json(
      { error: 'Templates cannot be sent directly. Use the template to create a document.' },
      400
    );
  }
  if (doc.status !== 'DRAFT') {
    return c.json({ error: 'Document has already been sent.' }, 400);
  }

  const signers = doc.recipients.filter((r) => r.role === 'SIGNER');
  if (signers.length === 0) {
    return c.json({ error: 'Add at least one signer before sending.' }, 400);
  }

  const body = sendDocSchema.safeParse(await c.req.json().catch(() => ({})));
  const subject =
    (body.success && body.data.subject) || doc.subject || `Please sign: ${doc.title}`;
  const message =
    (body.success && body.data.message) ||
    doc.message ||
    `${user.name} invited you to review and sign "${doc.title}".`;

  const db = getDb();
  const now = new Date().toISOString();
  await db.run(
    `UPDATE documents
     SET status = 'PENDING', subject = ?, message = ?, updated_at = ?
     WHERE id = ? AND owner_id = ?`,
    [subject, message, now, docId, user.id]
  );

  await recordAuditEvent({
    documentId: docId,
    actorName: user.name,
    actorEmail: user.email,
    action: 'DOCUMENT_SENT',
    details: `Sent to ${signers.length} signer${signers.length === 1 ? '' : 's'}`,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || undefined,
  });

  const baseUrl = resolveBaseUrl(c);
  const minOrder = Math.min(...signers.map((s) => s.signingOrder));
  const initialSigners = signers.filter((s) => s.signingOrder === minOrder);

  for (const signer of initialSigners) {
    const signUrl = `${baseUrl}/sign/${signer.token}`;
    await dispatchEmail({
      ownerId: user.id,
      documentId: docId,
      toEmail: signer.email,
      toName: signer.name,
      subject,
      bodyText: `Hi ${signer.name},\n\n${message}\n\nDocument: ${doc.title}`,
      actionUrl: signUrl,
      actionLabel: 'Review & Sign Document',
    });
  }

  return c.json({ document: await getDocumentDetailForOwner(docId, user.id) });
});

documentRoutes.post('/:id/remind', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const doc = await getDocumentDetailForOwner(docId, user.id);
  if (!doc) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (doc.status !== 'PENDING') {
    return c.json({ error: 'Reminders can only be sent for pending documents.' }, 400);
  }

  const pendingSigners = doc.recipients.filter(
    (r) => r.role === 'SIGNER' && r.status !== 'SIGNED' && r.status !== 'DECLINED'
  );
  if (pendingSigners.length === 0) {
    return c.json({ error: 'No pending signers to remind.' }, 400);
  }

  const baseUrl = resolveBaseUrl(c);
  for (const signer of pendingSigners) {
    const signUrl = `${baseUrl}/sign/${signer.token}`;
    await dispatchEmail({
      ownerId: user.id,
      documentId: docId,
      toEmail: signer.email,
      toName: signer.name,
      subject: `Reminder: ${doc.subject || doc.title}`,
      bodyText: `Hi ${signer.name},\n\nThis is a friendly reminder to review and sign "${doc.title}".`,
      actionUrl: signUrl,
      actionLabel: 'Review & Sign Document',
    });
  }

  await recordAuditEvent({
    documentId: docId,
    actorName: user.name,
    actorEmail: user.email,
    action: 'REMINDER_SENT',
    details: `Reminded ${pendingSigners.map((s) => s.email).join(', ')}`,
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || undefined,
  });

  return c.json({ document: await getDocumentDetailForOwner(docId, user.id) });
});

documentRoutes.post('/:id/void', async (c) => {
  const user = c.get('user');
  const docId = c.req.param('id');
  const doc = await getDocumentDetailForOwner(docId, user.id);
  if (!doc) {
    return c.json({ error: 'Document not found.' }, 404);
  }
  if (doc.status === 'COMPLETED') {
    return c.json({ error: 'Completed documents cannot be voided.' }, 400);
  }

  const db = getDb();
  await db.run(`UPDATE documents SET status = 'VOIDED', updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    docId,
  ]);

  await recordAuditEvent({
    documentId: docId,
    actorName: user.name,
    actorEmail: user.email,
    action: 'DOCUMENT_VOIDED',
    details: 'Envelope cancelled by sender.',
    ipAddress: getClientIp(c),
    userAgent: c.req.header('user-agent') || undefined,
  });

  return c.json({ document: await getDocumentDetailForOwner(docId, user.id) });
});

documentRoutes.post('/:id/save-as-template', async (c) => {
  const user = c.get('user');
  const sourceId = c.req.param('id');
  const db = getDb();

  const source = await db.get<{
    id: string;
    title: string;
    subject: string;
    message: string;
    original_pdf: Uint8Array | Buffer;
    original_hash: string;
    page_count: number;
  }>(
    'SELECT id, title, subject, message, original_pdf, original_hash, page_count FROM documents WHERE id = ? AND owner_id = ?',
    [sourceId, user.id]
  );

  if (!source) {
    return c.json({ error: 'Document not found.' }, 404);
  }

  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const directLinkToken = crypto.randomBytes(18).toString('base64url');
  const templateTitle = `${source.title} (Template)`;

  await db.run(
    `INSERT INTO documents
      (id, owner_id, title, status, is_template, direct_link_token, subject, message, original_pdf, original_hash, page_count, created_at, updated_at)
     VALUES (?, ?, ?, 'DRAFT', 1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId,
      user.id,
      templateTitle,
      directLinkToken,
      source.subject,
      source.message,
      Buffer.from(toUint8Array(source.original_pdf)),
      source.original_hash,
      Number(source.page_count),
      now,
      now,
    ]
  );

  const oldRecipients = await getDocumentRecipients(sourceId);
  const oldFields = await getDocumentFields(sourceId);
  const recipientIdMap = new Map<string, string>();

  for (const r of oldRecipients) {
    const newRecId = crypto.randomUUID();
    recipientIdMap.set(r.id, newRecId);
    await db.run(
      `INSERT INTO recipients (id, document_id, name, email, role, color, signing_order, token, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
      [
        newRecId,
        newId,
        r.name,
        r.email,
        r.role,
        r.color,
        r.signingOrder,
        crypto.randomBytes(20).toString('base64url'),
        now,
      ]
    );
  }

  for (const f of oldFields) {
    const mappedRecId = recipientIdMap.get(f.recipientId);
    if (!mappedRecId) {
      continue;
    }
    await db.run(
      `INSERT INTO fields (id, document_id, recipient_id, type, page, x, y, width, height, required, label)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        newId,
        mappedRecId,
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
    documentId: newId,
    actorName: user.name,
    actorEmail: user.email,
    action: 'TEMPLATE_CREATED',
    details: `Saved from "${source.title}"`,
    ipAddress: getClientIp(c),
  });

  return c.json({ document: await getDocumentDetailForOwner(newId, user.id) }, 201);
});

documentRoutes.post('/:id/use-template', async (c) => {
  const user = c.get('user');
  const templateId = c.req.param('id');
  const db = getDb();

  const template = await db.get<{
    id: string;
    title: string;
    subject: string;
    message: string;
    original_pdf: Uint8Array | Buffer;
    original_hash: string;
    page_count: number;
  }>(
    'SELECT id, title, subject, message, original_pdf, original_hash, page_count FROM documents WHERE id = ? AND owner_id = ? AND is_template = 1',
    [templateId, user.id]
  );

  if (!template) {
    return c.json({ error: 'Template not found.' }, 404);
  }

  const parsed = instantiateTemplateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Please provide valid recipient details.' }, 400);
  }

  const newId = crypto.randomUUID();
  const now = new Date().toISOString();
  const cleanBaseTitle = template.title.replace(/\s*\(Template\)$/i, '');
  const title = parsed.data.title || cleanBaseTitle;
  const shouldSend = Boolean(parsed.data.sendImmediately);

  await db.run(
    `INSERT INTO documents
      (id, owner_id, title, status, is_template, subject, message, original_pdf, original_hash, page_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId,
      user.id,
      title,
      shouldSend ? 'PENDING' : 'DRAFT',
      `Please sign: ${title}`,
      template.message || 'Please review and electronically sign this document.',
      Buffer.from(toUint8Array(template.original_pdf)),
      template.original_hash,
      Number(template.page_count),
      now,
      now,
    ]
  );

  const templateRecipients = await getDocumentRecipients(templateId);
  const templateFields = await getDocumentFields(templateId);
  const inputById = new Map(parsed.data.recipients.map((r) => [r.templateRecipientId, r]));
  const recMap = new Map<
    string,
    { id: string; name: string; email: string; token: string; role: string }
  >();

  for (const tr of templateRecipients) {
    const override = inputById.get(tr.id);
    const newRecId = crypto.randomUUID();
    const token = crypto.randomBytes(20).toString('base64url');
    const name = override?.name || tr.name;
    const email = (override?.email || tr.email).toLowerCase();

    await db.run(
      `INSERT INTO recipients (id, document_id, name, email, role, color, signing_order, token, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
      [newRecId, newId, name, email, tr.role, tr.color, tr.signingOrder, token, now]
    );

    recMap.set(tr.id, { id: newRecId, name, email, token, role: tr.role });
  }

  for (const f of templateFields) {
    const mapped = recMap.get(f.recipientId);
    if (!mapped) {
      continue;
    }
    await db.run(
      `INSERT INTO fields (id, document_id, recipient_id, type, page, x, y, width, height, required, label)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        newId,
        mapped.id,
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
    documentId: newId,
    actorName: user.name,
    actorEmail: user.email,
    action: 'DOCUMENT_CREATED',
    details: `Created from template "${template.title}"`,
    ipAddress: getClientIp(c),
  });

  if (shouldSend) {
    const baseUrl = resolveBaseUrl(c);
    await recordAuditEvent({
      documentId: newId,
      actorName: user.name,
      actorEmail: user.email,
      action: 'DOCUMENT_SENT',
      details: 'Sent immediately upon creation from template.',
      ipAddress: getClientIp(c),
    });

    for (const rec of recMap.values()) {
      if (rec.role !== 'SIGNER') {
        continue;
      }
      await dispatchEmail({
        ownerId: user.id,
        documentId: newId,
        toEmail: rec.email,
        toName: rec.name,
        subject: `Please sign: ${title}`,
        bodyText: `Hi ${rec.name},\n\n${user.name} invited you to sign "${title}".`,
        actionUrl: `${baseUrl}/sign/${rec.token}`,
        actionLabel: 'Review & Sign Document',
      });
    }
  }

  return c.json({ document: await getDocumentDetailForOwner(newId, user.id) }, 201);
});
