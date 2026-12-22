import { Hono } from 'hono';
import type { VerificationResultDto } from '../../shared/types.js';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { getDocumentRecipients } from '../documents-service.js';
import { sha256Buffer, verifyHashSignature } from '../pdf.js';

export const verifyRoutes = new Hono();

type SealedDocLookup = {
  id: string;
  title: string;
  status: 'DRAFT' | 'PENDING' | 'COMPLETED' | 'DECLINED' | 'VOIDED';
  completed_at: string | null;
  original_hash: string;
  sealed_hash: string | null;
  sealed_signature: string | null;
};

function buildVerificationResult(row: SealedDocLookup | undefined): VerificationResultDto {
  if (!row || !row.sealed_hash || !row.sealed_signature) {
    return {
      valid: false,
      reason: 'No matching sealed document was found on this Documinto instance.',
    };
  }

  const cfg = getConfig();
  const signatureVerified = verifyHashSignature(row.sealed_hash, row.sealed_signature);
  const recipients = getDocumentRecipients(row.id).map((r) => ({
    name: r.name,
    email: r.email,
    role: r.role,
    status: r.status,
    signedAt: r.signedAt,
  }));

  return {
    valid: signatureVerified && row.status === 'COMPLETED',
    reason: signatureVerified
      ? undefined
      : 'Cryptographic signature did not match this instance signing key.',
    document: {
      id: row.id,
      title: row.title,
      status: row.status,
      completedAt: row.completed_at,
      originalHash: row.original_hash,
      sealedHash: row.sealed_hash,
      keyFingerprint: cfg.signingKeyFingerprint,
      signatureVerified,
      recipients,
    },
  };
}

verifyRoutes.post('/pdf', async (c) => {
  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    return c.json({ error: 'Upload a PDF file to verify.' }, 400);
  }
  const file = formData.get('file');
  if (!(file instanceof File)) {
    return c.json({ error: 'PDF file is required.' }, 400);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = sha256Buffer(bytes);
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, title, status, completed_at, original_hash, sealed_hash, sealed_signature
       FROM documents
       WHERE sealed_hash = ?`
    )
    .get(hash) as SealedDocLookup | undefined;

  return c.json({
    computedHash: hash,
    result: buildVerificationResult(row),
  });
});

verifyRoutes.get('/lookup', (c) => {
  const q = c.req.query('q')?.trim();
  if (!q) {
    return c.json({ error: 'Provide an Envelope ID or SHA-256 hash.' }, 400);
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, title, status, completed_at, original_hash, sealed_hash, sealed_signature
       FROM documents
       WHERE id = ? OR sealed_hash = ?`
    )
    .get(q, q.toLowerCase()) as SealedDocLookup | undefined;

  return c.json({
    result: buildVerificationResult(row),
  });
});

verifyRoutes.get('/public-key', (c) => {
  const cfg = getConfig();
  return c.json({
    fingerprint: cfg.signingKeyFingerprint,
    publicKeyPem: cfg.signingPublicKeyPem,
    smtpEnabled: cfg.smtp.enabled,
    storageMode: 'local-sqlite',
  });
});
