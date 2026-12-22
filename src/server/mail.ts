import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import type { OutboxEmailDto } from '../shared/types.js';
import { getConfig } from './config.js';
import { getDb } from './db.js';

type SendEmailParams = {
  ownerId: string;
  documentId?: string | null;
  toEmail: string;
  toName: string;
  subject: string;
  bodyText: string;
  actionUrl?: string | null;
  actionLabel?: string | null;
};

type MailTransporter = ReturnType<typeof nodemailer.createTransport>;
let transporter: MailTransporter | null = null;

function getTransporter(): MailTransporter | null {
  const { smtp } = getConfig();
  if (!smtp.enabled) {
    return null;
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: smtp.user ? { user: smtp.user, pass: smtp.pass } : undefined,
    });
  }

  return transporter;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function buildHtmlEmail(params: SendEmailParams): string {
  const paragraphs = params.bodyText
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map(
      (line) =>
        `<p style="margin:0 0 12px;color:#334155;font-size:15px;line-height:1.6;">${escapeHtml(line)}</p>`
    )
    .join('');

  const cta = params.actionUrl
    ? `<div style="margin:24px 0;">
         <a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;font-size:15px;">
           ${escapeHtml(params.actionLabel || 'Review & Sign Document')}
         </a>
       </div>`
    : '';

  return `<!doctype html>
<html>
  <body style="margin:0;padding:32px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px;">
      <div style="font-weight:700;font-size:18px;color:#0f172a;margin-bottom:20px;">
        <span style="color:#059669;">●</span> Documinto
      </div>
      ${paragraphs}
      ${cta}
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px;" />
      <p style="margin:0;color:#94a3b8;font-size:12px;">
        Sent via Documinto — Open-Source Document Signing.
      </p>
    </div>
  </body>
</html>`;
}

export async function dispatchEmail(params: SendEmailParams): Promise<OutboxEmailDto> {
  const db = getDb();
  const cfg = getConfig();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  let deliveryStatus: OutboxEmailDto['deliveryStatus'] = 'LOCAL_ONLY';

  const mailer = getTransporter();
  if (mailer) {
    try {
      await mailer.sendMail({
        from: cfg.smtp.from,
        to: params.toName ? `"${params.toName}" <${params.toEmail}>` : params.toEmail,
        subject: params.subject,
        text: params.actionUrl
          ? `${params.bodyText}\n\n${params.actionLabel || 'Open link'}: ${params.actionUrl}`
          : params.bodyText,
        html: buildHtmlEmail(params),
      });
      deliveryStatus = 'SENT_SMTP';
    } catch (error) {
      console.error('[mail] SMTP delivery failed (saved to in-app Outbox):', error);
      deliveryStatus = 'SMTP_FAILED';
    }
  }

  await db.run(
    `INSERT INTO outbox_emails
      (id, owner_id, document_id, to_email, to_name, subject, body_text, action_url, action_label, delivery_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      params.ownerId,
      params.documentId ?? null,
      params.toEmail,
      params.toName,
      params.subject,
      params.bodyText,
      params.actionUrl ?? null,
      params.actionLabel ?? null,
      deliveryStatus,
      createdAt,
    ]
  );

  return {
    id,
    documentId: params.documentId ?? null,
    toEmail: params.toEmail,
    toName: params.toName,
    subject: params.subject,
    bodyText: params.bodyText,
    actionUrl: params.actionUrl ?? null,
    actionLabel: params.actionLabel ?? null,
    deliveryStatus,
    createdAt,
  };
}
