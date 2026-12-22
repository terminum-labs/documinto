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

outboxRoutes.get('/', async (c) => {
  const user = c.get('user');
  const db = getDb();
  const rows = await db.query<OutboxRow>(
    `SELECT id, document_id, to_email, to_name, subject, body_text, action_url, action_label, delivery_status, created_at
     FROM outbox_emails
     WHERE owner_id = ?
     ORDER BY created_at DESC
     LIMIT 100`,
    [user.id]
  );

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

outboxRoutes.delete('/', async (c) => {
  const user = c.get('user');
  const db = getDb();
  await db.run('DELETE FROM outbox_emails WHERE owner_id = ?', [user.id]);
  return c.json({ ok: true });
});
