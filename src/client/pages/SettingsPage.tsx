import { CheckIcon, CopyIcon, DatabaseIcon, KeyRoundIcon, MailIcon, UserIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { UserDto } from '../../shared/types';
import { api } from '../lib/api';

type SettingsPageProps = {
  user: UserDto;
  onUserUpdated: (user: UserDto) => void;
};

export function SettingsPage({ user, onUserUpdated }: SettingsPageProps) {
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const [sysInfo, setSysInfo] = useState<{
    fingerprint: string;
    publicKeyPem: string;
    smtpEnabled: boolean;
    storageMode: string;
  } | null>(null);

  useEffect(() => {
    api.verify
      .publicKey()
      .then(setSysInfo)
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.auth.updateProfile(name);
      onUserUpdated(res.user);
      setSavedMsg(true);
      setTimeout(() => setSavedMsg(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings &amp; Runtime</h1>
        <p className="text-sm text-slate-500 mt-1">
          Manage your profile and inspect your zero-config deployment signing certificate.
        </p>
      </div>

      {/* Profile */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <UserIcon className="h-4 w-4 text-emerald-600" />
          Profile
        </div>

        <form onSubmit={handleSaveProfile} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Display Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
            />
          </div>
          <div className="sm:col-span-2 flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Profile'}
            </button>
            {savedMsg && (
              <span className="text-xs font-medium text-emerald-600">Profile updated!</span>
            )}
          </div>
        </form>
      </div>

      {/* Zero-Config Runtime Diagnostics */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <KeyRoundIcon className="h-4 w-4 text-emerald-600" />
          Instance Signing Certificate &amp; Runtime
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start gap-2.5">
            <DatabaseIcon className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold text-slate-800">
                Storage:{' '}
                {sysInfo?.storageMode === 'postgresql'
                  ? 'PostgreSQL (Cloud SQL / Stateless)'
                  : 'Embedded SQLite (Zero-Config)'}
              </div>
              <div className="text-slate-500 mt-0.5">
                {sysInfo?.storageMode === 'postgresql'
                  ? 'Metadata, PDFs, and signing keys persisted in PostgreSQL.'
                  : 'Zero external database required. Set DATABASE_URL to use PostgreSQL.'}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start gap-2.5">
            <MailIcon className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold text-slate-800">
                Email: {sysInfo?.smtpEnabled ? 'SMTP Active + Outbox' : 'Built-in Outbox Mode'}
              </div>
              <div className="text-slate-500 mt-0.5">
                {sysInfo?.smtpEnabled
                  ? 'Sending real emails via configured SMTP server.'
                  : 'Set SMTP_HOST env var anytime to enable real email delivery.'}
              </div>
            </div>
          </div>
        </div>

        {sysInfo && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-700">
                Post-Quantum ML-DSA-65 Public Key (NIST FIPS 204)
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(sysInfo.publicKeyPem);
                  setCopiedKey(true);
                  setTimeout(() => setCopiedKey(false), 2000);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                {copiedKey ? (
                  <>
                    <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
                    Copied PEM
                  </>
                ) : (
                  <>
                    <CopyIcon className="h-3.5 w-3.5" />
                    Copy PEM
                  </>
                )}
              </button>
            </div>
            <div className="text-[11px] font-mono text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              Fingerprint: {sysInfo.fingerprint}
            </div>
            <pre className="rounded-xl border border-slate-200 bg-slate-950 p-4 text-[11px] text-slate-300 overflow-x-auto leading-relaxed">
              {sysInfo.publicKeyPem}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
