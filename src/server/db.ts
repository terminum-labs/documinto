import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

export type DbDialect = 'postgres' | 'sqlite';

export type DbParam = string | number | Uint8Array | Buffer | null;

export interface DbClient {
  dialect: DbDialect;
  query<T = Record<string, unknown>>(sql: string, params?: DbParam[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: DbParam[]): Promise<T | undefined>;
  run(sql: string, params?: DbParam[]): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

let dbInstance: DbClient | null = null;

function toPgPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

function createSqliteAdapter(dbPath: string): DbClient {
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA busy_timeout = 5000;');

  const client: DbClient = {
    dialect: 'sqlite',
    async query<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...params) as T[];
    },
    async get<T = Record<string, unknown>>(
      sql: string,
      params: DbParam[] = []
    ): Promise<T | undefined> {
      return sqlite.prepare(sql).get(...params) as T | undefined;
    },
    async run(sql: string, params: DbParam[] = []): Promise<void> {
      sqlite.prepare(sql).run(...params);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      sqlite.exec('BEGIN');
      try {
        const result = await fn(client);
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    async close(): Promise<void> {
      sqlite.close();
    },
  };

  return client;
}

function wrapPgQueryable(queryable: pg.Pool | pg.PoolClient): Omit<DbClient, 'transaction' | 'close'> {
  return {
    dialect: 'postgres',
    async query<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T[]> {
      const res = await queryable.query(toPgPlaceholders(sql), params);
      return res.rows as T[];
    },
    async get<T = Record<string, unknown>>(
      sql: string,
      params: DbParam[] = []
    ): Promise<T | undefined> {
      const res = await queryable.query(toPgPlaceholders(sql), params);
      return res.rows[0] as T | undefined;
    },
    async run(sql: string, params: DbParam[] = []): Promise<void> {
      await queryable.query(toPgPlaceholders(sql), params);
    },
  };
}

async function createPostgresAdapter(databaseUrl: string): Promise<DbClient> {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  // Retry initial connection briefly so Cloud SQL proxy / cold DBs can finish starting
  let lastError: unknown;
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      if (attempt < 10) {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  }
  if (lastError) {
    await pool.end().catch(() => {});
    throw lastError;
  }

  const base = wrapPgQueryable(pool);
  return {
    ...base,
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const conn = await pool.connect();
      try {
        await conn.query('BEGIN');
        const txBase = wrapPgQueryable(conn);
        const txClient: DbClient = {
          ...txBase,
          transaction: async (nested) => nested(txClient),
          close: async () => {},
        };
        const result = await fn(txClient);
        await conn.query('COMMIT');
        return result;
      } catch (error) {
        await conn.query('ROLLBACK');
        throw error;
      } finally {
        conn.release();
      }
    },
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

async function runMigrations(db: DbClient): Promise<void> {
  const binType = db.dialect === 'postgres' ? 'BYTEA' : 'BLOB';
  const floatType = db.dialect === 'postgres' ? 'DOUBLE PRECISION' : 'REAL';

  const statements = [
    `CREATE TABLE IF NOT EXISTS app_secrets (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'DRAFT',
      is_template INTEGER NOT NULL DEFAULT 0,
      direct_link_token TEXT UNIQUE,
      subject TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      original_pdf ${binType} NOT NULL,
      signed_pdf ${binType},
      original_hash TEXT NOT NULL,
      sealed_hash TEXT,
      sealed_signature TEXT,
      page_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS recipients (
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
      user_agent TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS fields (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      page INTEGER NOT NULL DEFAULT 1,
      x ${floatType} NOT NULL,
      y ${floatType} NOT NULL,
      width ${floatType} NOT NULL,
      height ${floatType} NOT NULL,
      required INTEGER NOT NULL DEFAULT 1,
      label TEXT NOT NULL DEFAULT '',
      value TEXT,
      signature_data_url TEXT,
      filled_at TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS audit_events (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      actor_name TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT,
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS outbox_emails (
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
    )`,
    `CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id, is_template, updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_recipients_doc ON recipients(document_id)`,
    `CREATE INDEX IF NOT EXISTS idx_fields_doc ON fields(document_id)`,
    `CREATE INDEX IF NOT EXISTS idx_audit_doc ON audit_events(document_id, created_at ASC)`,
    `CREATE INDEX IF NOT EXISTS idx_outbox_owner ON outbox_emails(owner_id, created_at DESC)`,
  ];

  for (const stmt of statements) {
    await db.run(stmt);
  }
}

export async function initDb(): Promise<DbClient> {
  if (dbInstance) {
    return dbInstance;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    dbInstance = await createPostgresAdapter(databaseUrl);
  } else {
    const dataDir = path.resolve(process.env.DATA_DIR || './data');
    dbInstance = createSqliteAdapter(path.join(dataDir, 'documinto.sqlite'));
  }

  await runMigrations(dbInstance);
  return dbInstance;
}

export function getDb(): DbClient {
  if (!dbInstance) {
    throw new Error('Database has not been initialized. Call initDb() first.');
  }
  return dbInstance;
}

export async function closeDb(): Promise<void> {
  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
  }
}
