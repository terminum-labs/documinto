import crypto from 'node:crypto';
import path from 'node:path';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import type { Context } from 'hono';
import { type DbClient, type DbDialect, initDb } from './db.js';

export type AppConfig = {
  port: number;
  dataDir: string;
  dbDialect: DbDialect;
  sessionSecret: string;
  appUrl: string | null;
  disableDemoLogin: boolean;
  disableSignup: boolean;
  signingAlgorithm: 'ML-DSA-65 (NIST FIPS 204)';
  signingSecretKey: Uint8Array;
  signingPublicKey: Uint8Array;
  signingPublicKeyBase64: string;
  signingKeyFingerprint: string;
  smtp: {
    enabled: boolean;
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  };
};

let cachedConfig: AppConfig | null = null;

async function getOrCreateDbSecret(
  db: DbClient,
  key: string,
  generate: () => string
): Promise<string> {
  const existing = await db.get<{ value: string }>(
    'SELECT value FROM app_secrets WHERE key = ?',
    [key]
  );
  if (existing?.value) {
    return existing.value;
  }

  const candidate = generate();
  const now = new Date().toISOString();
  await db.run(
    'INSERT INTO app_secrets (key, value, created_at) VALUES (?, ?, ?) ON CONFLICT (key) DO NOTHING',
    [key, candidate, now]
  );

  // Re-read so concurrent replicas on Cloud Run converge on the exact same value
  const finalRow = await db.get<{ value: string }>(
    'SELECT value FROM app_secrets WHERE key = ?',
    [key]
  );
  return finalRow?.value || candidate;
}

async function loadOrCreateMlDsaKeyPair(db: DbClient): Promise<{
  secretKey: Uint8Array;
  publicKey: Uint8Array;
  publicKeyBase64: string;
  fingerprint: string;
}> {
  const packed = await getOrCreateDbSecret(db, 'ml_dsa65_keypair', () => {
    const pair = ml_dsa65.keygen();
    return JSON.stringify({
      publicKey: Buffer.from(pair.publicKey).toString('base64'),
      secretKey: Buffer.from(pair.secretKey).toString('base64'),
    });
  });

  const parsed = JSON.parse(packed) as { publicKey: string; secretKey: string };
  const publicKey = new Uint8Array(Buffer.from(parsed.publicKey, 'base64'));
  const secretKey = new Uint8Array(Buffer.from(parsed.secretKey, 'base64'));

  const fingerprint = crypto
    .createHash('sha384')
    .update(publicKey)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase()
    .match(/.{1,4}/g)!
    .join(':');

  return {
    secretKey,
    publicKey,
    publicKeyBase64: parsed.publicKey,
    fingerprint,
  };
}

export async function initConfig(): Promise<AppConfig> {
  if (cachedConfig) {
    return cachedConfig;
  }

  const db = await initDb();
  const port = Number(process.env.PORT || 8080);
  const dataDir = path.resolve(process.env.DATA_DIR || './data');

  const envSecret = process.env.SESSION_SECRET?.trim();
  const sessionSecret =
    envSecret && envSecret.length >= 16
      ? envSecret
      : await getOrCreateDbSecret(db, 'session_secret', () =>
          crypto.randomBytes(48).toString('hex')
        );

  const { secretKey, publicKey, publicKeyBase64, fingerprint } =
    await loadOrCreateMlDsaKeyPair(db);

  const smtpHost = process.env.SMTP_HOST?.trim() || '';
  const smtpEnabled = smtpHost.length > 0;

  cachedConfig = {
    port,
    dataDir,
    dbDialect: db.dialect,
    sessionSecret,
    appUrl: process.env.APP_URL?.trim().replace(/\/+$/, '') || null,
    disableDemoLogin: process.env.DISABLE_DEMO_LOGIN === 'true',
    disableSignup: process.env.DISABLE_SIGNUP === 'true',
    signingAlgorithm: 'ML-DSA-65 (NIST FIPS 204)',
    signingSecretKey: secretKey,
    signingPublicKey: publicKey,
    signingPublicKeyBase64: publicKeyBase64,
    signingKeyFingerprint: fingerprint,
    smtp: {
      enabled: smtpEnabled,
      host: smtpHost,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER?.trim() || '',
      pass: process.env.SMTP_PASS?.trim() || '',
      from: process.env.SMTP_FROM?.trim() || 'Documinto <noreply@documinto.local>',
    },
  };

  return cachedConfig;
}

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    throw new Error('Config not initialized. Call initConfig() first.');
  }
  return cachedConfig;
}

export function resolveBaseUrl(c: Context): string {
  const cfg = getConfig();
  if (cfg.appUrl) {
    return cfg.appUrl;
  }

  const proto =
    c.req.header('x-forwarded-proto')?.split(',')[0]?.trim() ||
    (c.req.url.startsWith('https://') ? 'https' : 'http');
  const host =
    c.req.header('x-forwarded-host')?.split(',')[0]?.trim() ||
    c.req.header('host') ||
    `localhost:${cfg.port}`;

  return `${proto}://${host}`;
}

export function getClientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return c.req.header('x-real-ip') || '127.0.0.1';
}
