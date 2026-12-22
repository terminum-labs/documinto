import { DatabaseSync } from 'node:sqlite';
import { getConfig } from './config.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  const { dbPath } = getConfig();
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  migrate(db);
  dbInstance = db;
  return db;
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      is_template INTEGER NOT NULL DEFAULT 0,
      direct_link_token TEXT UNIQUE,
      subject TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      original_file_path TEXT NOT NULL,
      signed_file_path TEXT,
      original_hash TEXT NOT NULL,
      sealed_hash TEXT,
      sealed_signature TEXT,
      page_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS recipients (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'SIGNER',
      color TEXT NOT NULL DEFAULT '#059669',
      signing_order INTEGER NOT NULL DEFAULT 1,
      token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'PENDING',
      viewed_at TEXT,
      signed_at TEXT,
      declined_at TEXT,
      decline_reason TEXT,
      ip_address TEXT,
      user_agent TEXT
    );

    CREATE TABLE IF NOT EXISTS fields (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      page INTEGER NOT NULL DEFAULT 1,
      x REAL NOT NULL,
      y REAL NOT NULL,
      width REAL NOT NULL,
      height REAL NOT NULL,
      required INTEGER NOT NULL DEFAULT 1,
      label TEXT NOT NULL DEFAULT '',
      value TEXT,
      signature_data_url TEXT,
      filled_at TEXT
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      actor_name TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS outbox_emails (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
      to_email TEXT NOT NULL,
      to_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      action_url TEXT,
      action_label TEXT,
      delivery_status TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id, is_template, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_recipients_doc ON recipients(document_id);
    CREATE INDEX IF NOT EXISTS idx_fields_doc ON fields(document_id);
    CREATE INDEX IF NOT EXISTS idx_audit_doc ON audit_events(document_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_outbox_owner ON outbox_emails(owner_id, created_at DESC);
  `);
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
