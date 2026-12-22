import { CheckIcon, CopyIcon, ExternalLinkIcon, InboxIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { OutboxEmailDto } from '../../shared/types';
import { api } from '../lib/api';

export function OutboxPage() {
  const [emails, setEmails] = useState<OutboxEmailDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await api.outbox.list();
      setEmails(res.emails);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleClear = async () => {
    if (!window.confirm('Clear all outbox messages?')) return;
    await api.outbox.clear();
    setEmails([]);
  };

  const copyUrl = (id: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Built-in Email Outbox</h1>
          <p className="text-sm text-slate-500 mt-1">
            Every signing invitation, reminder, and completion notice is captured here automatically
            — no SMTP server required. Configure optional SMTP env vars anytime to also deliver
            real emails.
          </p>
        </div>

        {emails.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
          >
            <Trash2Icon className="h-3.5 w-3.5" />
            Clear Outbox
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading outbox…</div>
      ) : emails.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center">
          <InboxIcon className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">Outbox is empty</p>
          <p className="mt-1 text-xs text-slate-500">
            Send a document for signature to see instant signing links appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {emails.map((email) => (
            <div
              key={email.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-900">{email.subject}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    To: <strong>{email.toName}</strong> &lt;{email.toEmail}&gt; ·{' '}
                    {new Date(email.createdAt).toLocaleString()}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    email.deliveryStatus === 'SENT_SMTP'
                      ? 'bg-emerald-50 text-emerald-700'
                      : email.deliveryStatus === 'SMTP_FAILED'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {email.deliveryStatus === 'SENT_SMTP'
                    ? 'Delivered via SMTP'
                    : email.deliveryStatus === 'SMTP_FAILED'
                      ? 'SMTP Failed (Saved Locally)'
                      : 'Captured Locally'}
                </span>
              </div>

              <p className="whitespace-pre-line text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-xl p-3.5">
                {email.bodyText}
              </p>

              {email.actionUrl && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={email.actionUrl}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <ExternalLinkIcon className="h-3.5 w-3.5" />
                    {email.actionLabel || 'Open Signing Link'}
                  </a>
                  <button
                    type="button"
                    onClick={() => copyUrl(email.id, email.actionUrl!)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copiedId === email.id ? (
                      <>
                        <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <CopyIcon className="h-3.5 w-3.5" />
                        Copy URL
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
