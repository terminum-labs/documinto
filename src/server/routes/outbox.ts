import { Hono } from 'hono';
import type { OutboxEmailDto } from '../../shared/types.js';
import { type AuthEnv, requireAuth } from '../auth.js';
import { getDb } from '../db.js';

export const outboxRoutes = new Hono<AuthEnv>();
outboxRoutes.use('*', requireAuth);

type OutboxRow = {
  id: string;
  document_id: string | null;
  to_email: string;
  to_name: string;
  subject: string;
  body_text: string;
  action_url: string | null;
  action_label: string | null;
  delivery_status: OutboxEmailDto['deliveryStatus'];
  created_at: string;
};

outboxRoutes.get('/', (c) => {
  const user = c.get('user');
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, document_id, to_email, to_name, subject, body_text, action_url, action_label, delivery_status, created_at
       FROM outbox_emails
       WHERE owner_id = ?
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all(user.id) as OutboxRow[];

  const emails: OutboxEmailDto[] = rows.map((r) => ({
    id: r.id,
    documentId: r.document_id,
    toEmail: r.to_email,
    toName: r.to_name,
    subject: r.subject,
    bodyText: r.body_text,
    actionUrl: r.action_url,
    actionLabel: r.action_label,
    deliveryStatus: r.delivery_status,
    createdAt: r.created_at,
  }));

  return c.json({ emails });
});

outboxRoutes.delete('/', (c) => {
  const user = c.get('user');
  const db = getDb();
  db.prepare('DELETE FROM outbox_emails WHERE owner_id = ?').run(user.id);
  return c.json({ ok: true });
});
