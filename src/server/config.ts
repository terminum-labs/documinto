import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Context } from 'hono';

export type AppConfig = {
  port: number;
  dataDir: string;
  filesDir: string;
  dbPath: string;
  sessionSecret: string;
  appUrl: string | null;
  disableDemoLogin: boolean;
  disableSignup: boolean;
  signingPrivateKeyPem: string;
  signingPublicKeyPem: string;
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

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function loadOrCreateSecret(dataDir: string): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) {
    return fromEnv;
  }

  const secretPath = path.join(dataDir, '.secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) {
      return existing;
    }
  }

  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretPath, generated, { mode: 0o600 });
  return generated;
}

function loadOrCreateSigningKeyPair(dataDir: string): {
  privateKeyPem: string;
  publicKeyPem: string;
  fingerprint: string;
} {
  const privPath = path.join(dataDir, '.signing-private.pem');
  const pubPath = path.join(dataDir, '.signing-public.pem');

  let privateKeyPem: string;
  let publicKeyPem: string;

  if (fs.existsSync(privPath) && fs.existsSync(pubPath)) {
    privateKeyPem = fs.readFileSync(privPath, 'utf8');
    publicKeyPem = fs.readFileSync(pubPath, 'utf8');
  } else {
    const pair = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    privateKeyPem = pair.privateKey;
    publicKeyPem = pair.publicKey;
    fs.writeFileSync(privPath, privateKeyPem, { mode: 0o600 });
    fs.writeFileSync(pubPath, publicKeyPem, { mode: 0o644 });
  }

  const fingerprint = crypto
    .createHash('sha256')
    .update(publicKeyPem)
    .digest('hex')
    .slice(0, 32)
    .toUpperCase()
    .match(/.{1,4}/g)!
    .join(':');

  return { privateKeyPem, publicKeyPem, fingerprint };
}

export function getConfig(): AppConfig {
  if (cachedConfig) {
    return cachedConfig;
  }

  const port = Number(process.env.PORT || 3000);
  const dataDir = path.resolve(process.env.DATA_DIR || './data');
  const filesDir = path.join(dataDir, 'files');
  const dbPath = path.join(dataDir, 'documinto.sqlite');

  ensureDir(dataDir);
  ensureDir(filesDir);

  const sessionSecret = loadOrCreateSecret(dataDir);
  const { privateKeyPem, publicKeyPem, fingerprint } = loadOrCreateSigningKeyPair(dataDir);

  const smtpHost = process.env.SMTP_HOST?.trim() || '';
  const smtpEnabled = smtpHost.length > 0;

  cachedConfig = {
    port,
    dataDir,
    filesDir,
    dbPath,
    sessionSecret,
    appUrl: process.env.APP_URL?.trim().replace(/\/+$/, '') || null,
    disableDemoLogin: process.env.DISABLE_DEMO_LOGIN === 'true',
    disableSignup: process.env.DISABLE_SIGNUP === 'true',
    signingPrivateKeyPem: privateKeyPem,
    signingPublicKeyPem: publicKeyPem,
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
