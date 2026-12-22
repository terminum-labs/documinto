import { Hono } from 'hono';
import type { VerificationResultDto } from '../../shared/types.js';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { getDocumentRecipients } from '../documents-service.js';
import { sha384Buffer, verifyHashSignature } from '../pdf.js';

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

async function buildVerificationResult(
  row: SealedDocLookup | undefined
): Promise<VerificationResultDto> {
  if (!row || !row.sealed_hash || !row.sealed_signature) {
    return {
      valid: false,
      reason: 'No matching sealed document was found on this Documinto instance.',
    };
  }

  const cfg = getConfig();
  const signatureVerified = verifyHashSignature(row.sealed_hash, row.sealed_signature);
  const recipients = (await getDocumentRecipients(row.id)).map((r) => ({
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
      : 'Post-quantum ML-DSA-65 signature did not match this instance signing key.',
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
  const hash = sha384Buffer(bytes);
  const db = getDb();
  const row = await db.get<SealedDocLookup>(
    `SELECT id, title, status, completed_at, original_hash, sealed_hash, sealed_signature
     FROM documents
     WHERE sealed_hash = ?`,
    [hash]
  );

  return c.json({
    computedHash: hash,
    result: await buildVerificationResult(row),
  });
});

verifyRoutes.get('/lookup', async (c) => {
  const q = c.req.query('q')?.trim();
  if (!q) {
    return c.json({ error: 'Provide an Envelope ID or SHA-384 hash.' }, 400);
  }

  const db = getDb();
  const row = await db.get<SealedDocLookup>(
    `SELECT id, title, status, completed_at, original_hash, sealed_hash, sealed_signature
     FROM documents
     WHERE id = ? OR sealed_hash = ?`,
    [q, q.toLowerCase()]
  );

  return c.json({
    result: await buildVerificationResult(row),
  });
});

verifyRoutes.get('/public-key', (c) => {
  const cfg = getConfig();
  return c.json({
    algorithm: cfg.signingAlgorithm,
    fingerprint: cfg.signingKeyFingerprint,
    publicKeyPem: `-----BEGIN ML-DSA-65 PUBLIC KEY-----\n${cfg.signingPublicKeyBase64.match(/.{1,64}/g)?.join('\n') || ''}\n-----END ML-DSA-65 PUBLIC KEY-----`,
    smtpEnabled: cfg.smtp.enabled,
    storageMode: cfg.dbDialect === 'postgres' ? 'postgresql' : 'embedded-sqlite',
  });
});
