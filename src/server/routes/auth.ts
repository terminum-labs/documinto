import crypto from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  type AuthEnv,
  createSession,
  destroySession,
  getSessionUser,
  hashPassword,
  requireAuth,
  verifyPassword,
} from '../auth.js';
import { getConfig } from '../config.js';
import { getDb } from '../db.js';
import { seedDemoWorkspaceIfEmpty } from '../documents-service.js';

export const authRoutes = new Hono<AuthEnv>();

const registerSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Valid email is required').max(180),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const profileSchema = z.object({
  name: z.string().trim().min(1).max(120),
});

authRoutes.get('/me', (c) => {
  const user = getSessionUser(c);
  const cfg = getConfig();
  return c.json({
    user,
    config: {
      demoLoginEnabled: !cfg.disableDemoLogin,
      signupEnabled: !cfg.disableSignup,
      smtpEnabled: cfg.smtp.enabled,
    },
  });
});

authRoutes.post('/register', async (c) => {
  const cfg = getConfig();
  if (cfg.disableSignup) {
    return c.json({ error: 'Public registration is disabled on this instance.' }, 403);
  }

  const parsed = registerSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'Invalid input' }, 400);
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return c.json({ error: 'An account with this email already exists.' }, 409);
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, parsed.data.name, email, hashPassword(parsed.data.password), createdAt);

  createSession(c, id);

  return c.json(
    {
      user: {
        id,
        name: parsed.data.name,
        email,
        createdAt,
      },
    },
    201
  );
});

authRoutes.post('/login', async (c) => {
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Please enter a valid email and password.' }, 400);
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const user = db
    .prepare('SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?')
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        password_hash: string;
        created_at: string;
      }
    | undefined;

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return c.json({ error: 'Invalid email or password.' }, 401);
  }

  createSession(c, user.id);

  return c.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.created_at,
    },
  });
});

authRoutes.post('/demo', async (c) => {
  const cfg = getConfig();
  if (cfg.disableDemoLogin) {
    return c.json({ error: 'Demo login is disabled on this instance.' }, 403);
  }

  const db = getDb();
  const demoEmail = 'demo@documinto.local';

  let user = db
    .prepare('SELECT id, name, email, created_at FROM users WHERE email = ?')
    .get(demoEmail) as
    | { id: string; name: string; email: string; created_at: string }
    | undefined;

  if (!user) {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const randomPass = crypto.randomBytes(24).toString('hex');
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, 'Demo Workspace', demoEmail, hashPassword(randomPass), createdAt);
    user = { id, name: 'Demo Workspace', email: demoEmail, created_at: createdAt };
  }

  await seedDemoWorkspaceIfEmpty({ id: user.id, name: user.name, email: user.email });
  createSession(c, user.id);

  return c.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.created_at,
    },
  });
});

authRoutes.post('/logout', (c) => {
  destroySession(c);
  return c.json({ ok: true });
});

authRoutes.patch('/profile', requireAuth, async (c) => {
  const user = c.get('user');
  const parsed = profileSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: 'Name is required.' }, 400);
  }

  const db = getDb();
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(parsed.data.name, user.id);

  return c.json({
    user: {
      ...user,
      name: parsed.data.name,
    },
  });
});
