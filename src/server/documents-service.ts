import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AuditEventDto,
  DocumentDetailDto,
  DocumentSummaryDto,
  FieldDto,
  RecipientDto,
  SampleTemplateKey,
} from '../shared/types.js';
import { RECIPIENT_COLORS } from '../shared/types.js';
import { getConfig } from './config.js';
import { getDb } from './db.js';
import {
  SAMPLE_DEFINITIONS,
  generateSamplePdf,
  getPdfPageCount,
  sealDocumentPdf,
  sha256Buffer,
} from './pdf.js';

type DocRow = {
  id: string;
  owner_id: string;
  title: string;
  status: DocumentSummaryDto['status'];
  is_template: number;
  direct_link_token: string | null;
  subject: string;
  message: string;
  original_file_path: string;
  signed_file_path: string | null;
  original_hash: string;
  sealed_hash: string | null;
  sealed_signature: string | null;
  page_count: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

type RecipientRow = {
  id: string;
  document_id: string;
  name: string;
  email: string;
  role: RecipientDto['role'];
  color: string;
  signing_order: number;
  token: string;
  status: RecipientDto['status'];
  viewed_at: string | null;
  signed_at: string | null;
  declined_at: string | null;
  decline_reason: string | null;
};

type FieldRow = {
  id: string;
  document_id: string;
  recipient_id: string;
  type: FieldDto['type'];
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  required: number;
  label: string;
  value: string | null;
  signature_data_url: string | null;
  filled_at: string | null;
};

type AuditRow = {
  id: string;
  document_id: string;
  actor_name: string;
  actor_email: string;
  action: string;
  details: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
};

export function mapRecipient(row: RecipientRow): RecipientDto {
  return {
    id: row.id,
    documentId: row.document_id,
    name: row.name,
    email: row.email,
    role: row.role,
    color: row.color,
    signingOrder: row.signing_order,
    token: row.token,
    status: row.status,
    viewedAt: row.viewed_at,
    signedAt: row.signed_at,
    declinedAt: row.declined_at,
    declineReason: row.decline_reason,
  };
}

export function mapField(row: FieldRow): FieldDto {
  return {
    id: row.id,
    documentId: row.document_id,
    recipientId: row.recipient_id,
    type: row.type,
    page: row.page,
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    required: Boolean(row.required),
    label: row.label,
    value: row.value,
    signatureDataUrl: row.signature_data_url,
    filledAt: row.filled_at,
  };
}

export function mapAudit(row: AuditRow): AuditEventDto {
  return {
    id: row.id,
    documentId: row.document_id,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    action: row.action,
    details: row.details,
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    createdAt: row.created_at,
  };
}

export function recordAuditEvent(params: {
  documentId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  details?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_events
      (id, document_id, actor_name, actor_email, action, details, ip_address, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    params.documentId,
    params.actorName,
    params.actorEmail,
    params.action,
    params.details ?? null,
    params.ipAddress ?? null,
    params.userAgent ?? null,
    new Date().toISOString()
  );
}

export function getDocumentRecipients(documentId: string): RecipientDto[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, document_id, name, email, role, color, signing_order, token, status, viewed_at, signed_at, declined_at, decline_reason
       FROM recipients
       WHERE document_id = ?
       ORDER BY signing_order ASC, rowid ASC`
    )
    .all(documentId) as RecipientRow[];
  return rows.map(mapRecipient);
}

export function getDocumentFields(documentId: string): FieldDto[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, document_id, recipient_id, type, page, x, y, width, height, required, label, value, signature_data_url, filled_at
       FROM fields
       WHERE document_id = ?
       ORDER BY page ASC, y ASC, x ASC`
    )
    .all(documentId) as FieldRow[];
  return rows.map(mapField);
}

export function getDocumentAuditEvents(documentId: string): AuditEventDto[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, document_id, actor_name, actor_email, action, details, ip_address, user_agent, created_at
       FROM audit_events
       WHERE document_id = ?
       ORDER BY created_at ASC`
    )
    .all(documentId) as AuditRow[];
  return rows.map(mapAudit);
}

export function mapDocumentSummary(row: DocRow): DocumentSummaryDto {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    isTemplate: Boolean(row.is_template),
    directLinkToken: row.direct_link_token,
    subject: row.subject,
    message: row.message,
    pageCount: row.page_count,
    originalHash: row.original_hash,
    sealedHash: row.sealed_hash,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    recipients: getDocumentRecipients(row.id),
  };
}

export function getDocumentDetailForOwner(
  documentId: string,
  ownerId: string
): DocumentDetailDto | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM documents WHERE id = ? AND owner_id = ?')
    .get(documentId, ownerId) as DocRow | undefined;

  if (!row) {
    return null;
  }

  return {
    ...mapDocumentSummary(row),
    fields: getDocumentFields(row.id),
    auditEvents: getDocumentAuditEvents(row.id),
  };
}

export function listDocumentsForOwner(
  ownerId: string,
  isTemplate: boolean
): DocumentSummaryDto[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM documents
       WHERE owner_id = ? AND is_template = ?
       ORDER BY updated_at DESC`
    )
    .all(ownerId, isTemplate ? 1 : 0) as DocRow[];

  return rows.map(mapDocumentSummary);
}

export async function createDocumentFromPdfBytes(params: {
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  title: string;
  pdfBytes: Uint8Array;
  isTemplate?: boolean;
  ipAddress?: string;
  userAgent?: string;
}): Promise<DocumentDetailDto> {
  const { filesDir } = getConfig();
  const db = getDb();

  const id = crypto.randomUUID();
  const pageCount = await getPdfPageCount(params.pdfBytes);
  const originalHash = sha256Buffer(params.pdfBytes);
  const originalFilePath = path.join(filesDir, `${id}-original.pdf`);
  fs.writeFileSync(originalFilePath, params.pdfBytes);

  const now = new Date().toISOString();
  const directLinkToken = params.isTemplate ? crypto.randomBytes(18).toString('base64url') : null;

  db.prepare(
    `INSERT INTO documents
      (id, owner_id, title, status, is_template, direct_link_token, subject, message, original_file_path, original_hash, page_count, created_at, updated_at)
     VALUES (?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    params.ownerId,
    params.title,
    params.isTemplate ? 1 : 0,
    directLinkToken,
    `Please sign: ${params.title}`,
    'Please review and electronically sign this document.',
    originalFilePath,
    originalHash,
    pageCount,
    now,
    now
  );

  recordAuditEvent({
    documentId: id,
    actorName: params.ownerName,
    actorEmail: params.ownerEmail,
    action: params.isTemplate ? 'TEMPLATE_CREATED' : 'DOCUMENT_CREATED',
    details: `${params.title} (${pageCount} page${pageCount === 1 ? '' : 's'})`,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return getDocumentDetailForOwner(id, params.ownerId)!;
}

export async function createDocumentFromSample(params: {
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  sampleKey: SampleTemplateKey;
  isTemplate?: boolean;
  prepopulateDemoSigner?: boolean;
  ipAddress?: string;
  userAgent?: string;
}): Promise<DocumentDetailDto> {
  const def = SAMPLE_DEFINITIONS[params.sampleKey];
  const pdfBytes = await generateSamplePdf(params.sampleKey);

  const doc = await createDocumentFromPdfBytes({
    ownerId: params.ownerId,
    ownerName: params.ownerName,
    ownerEmail: params.ownerEmail,
    title: def.title,
    pdfBytes,
    isTemplate: params.isTemplate,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  if (params.prepopulateDemoSigner || params.isTemplate) {
    const db = getDb();
    const recipientId = crypto.randomUUID();
    const token = crypto.randomBytes(20).toString('base64url');
    const signerName = params.isTemplate ? 'Primary Signer' : 'Alex Rivera';
    const signerEmail = params.isTemplate ? 'signer@example.com' : 'alex.rivera@example.com';

    db.prepare(
      `INSERT INTO recipients (id, document_id, name, email, role, color, signing_order, token, status)
       VALUES (?, ?, ?, ?, 'SIGNER', ?, 1, ?, 'PENDING')`
    ).run(recipientId, doc.id, signerName, signerEmail, RECIPIENT_COLORS[0], token);

    for (const f of def.suggestedFields) {
      db.prepare(
        `INSERT INTO fields (id, document_id, recipient_id, type, page, x, y, width, height, required, label)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        crypto.randomUUID(),
        doc.id,
        recipientId,
        f.type,
        f.page,
        f.x,
        f.y,
        f.width,
        f.height,
        f.label
      );
    }
  }

  return getDocumentDetailForOwner(doc.id, params.ownerId)!;
}

export async function finalizeAndSealDocument(documentId: string): Promise<void> {
  const db = getDb();
  const { filesDir } = getConfig();

  const row = db.prepare('SELECT * FROM documents WHERE id = ?').get(documentId) as
    | DocRow
    | undefined;
  if (!row) {
    return;
  }

  const completedAt = new Date().toISOString();
  const recipients = getDocumentRecipients(documentId);
  const fields = getDocumentFields(documentId);

  recordAuditEvent({
    documentId,
    actorName: 'Documinto Engine',
    actorEmail: 'system@documinto.local',
    action: 'DOCUMENT_COMPLETED',
    details: 'All required signers completed. Cryptographic seal applied.',
  });

  const auditEvents = getDocumentAuditEvents(documentId);

  const { sealedPdfBytes, sealedHash, sealedSignature } = await sealDocumentPdf({
    documentId,
    title: row.title,
    originalFilePath: row.original_file_path,
    originalHash: row.original_hash,
    completedAt,
    recipients,
    fields,
    auditEvents,
  });

  const signedFilePath = path.join(filesDir, `${documentId}-signed.pdf`);
  fs.writeFileSync(signedFilePath, sealedPdfBytes);

  db.prepare(
    `UPDATE documents
     SET status = 'COMPLETED',
         signed_file_path = ?,
         sealed_hash = ?,
         sealed_signature = ?,
         completed_at = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(signedFilePath, sealedHash, sealedSignature, completedAt, completedAt, documentId);
}

export async function seedDemoWorkspaceIfEmpty(user: {
  id: string;
  name: string;
  email: string;
}): Promise<void> {
  const db = getDb();
  const existing = db
    .prepare('SELECT COUNT(*) as cnt FROM documents WHERE owner_id = ?')
    .get(user.id) as { cnt: number };

  if (existing.cnt > 0) {
    return;
  }

  // Create one ready-to-explore sample NDA draft and one reusable template
  await createDocumentFromSample({
    ownerId: user.id,
    ownerName: user.name,
    ownerEmail: user.email,
    sampleKey: 'mutual-nda',
    isTemplate: false,
    prepopulateDemoSigner: true,
  });

  await createDocumentFromSample({
    ownerId: user.id,
    ownerName: user.name,
    ownerEmail: user.email,
    sampleKey: 'consulting-agreement',
    isTemplate: true,
    prepopulateDemoSigner: true,
  });
}
