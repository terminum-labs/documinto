import {
  CheckCircle2Icon,
  SearchIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  UploadCloudIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { VerificationResultDto } from '../../shared/types';
import { BrandMark } from '../components/BrandMark';
import { ApiError, api } from '../lib/api';

export function VerifyPage({ embedded = false }: { embedded?: boolean }) {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [computedHash, setComputedHash] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResultDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runLookup = async (q: string) => {
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    setComputedHash(null);
    try {
      const res = await api.verify.lookup(q.trim());
      setResult(res.result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const initial = searchParams.get('q');
    if (initial) {
      setQuery(initial);
      runLookup(initial);
    }
  }, [searchParams]);

  const handleFile = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.verify.pdf(file);
      setComputedHash(res.computedHash);
      setResult(res.result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not verify PDF.');
    } finally {
      setBusy(false);
    }
  };

  const content = (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8 space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-800 mb-3">
          <ShieldCheckIcon className="h-3.5 w-3.5" />
          Cryptographic Authenticity Check
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Verify a Signed PDF</h1>
        <p className="text-sm text-slate-500 mt-1">
          Upload any Documinto-sealed PDF or enter an Envelope ID / SHA-384 fingerprint to verify
          its integrity and post-quantum ML-DSA-65 signature.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 py-10 px-4 text-center hover:border-emerald-400 cursor-pointer transition-colors">
          <UploadCloudIcon className="h-8 w-8 text-emerald-600 mb-2" />
          <span className="text-sm font-semibold text-slate-800">
            Drop a sealed PDF here, or click to select
          </span>
          <span className="text-xs text-slate-500 mt-1">
            We compute the SHA-384 digest and verify our NIST FIPS 204 ML-DSA-65 seal
          </span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
              e.target.value = '';
            }}
          />
        </label>

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white px-2.5 text-slate-400">or look up by ID / hash</span>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runLookup(query);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Paste Envelope ID or SHA-384 hash…"
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy || !query.trim()}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Checking…' : 'Verify'}
          </button>
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {result && (
        <div
          className={`rounded-2xl border p-6 space-y-4 ${
            result.valid
              ? 'border-emerald-200 bg-emerald-50/50'
              : 'border-rose-200 bg-rose-50/60'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.valid ? (
              <ShieldCheckIcon className="h-7 w-7 text-emerald-600 shrink-0" />
            ) : (
              <ShieldAlertIcon className="h-7 w-7 text-rose-600 shrink-0" />
            )}
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {result.valid ? 'Valid & Authentic Sealed Document' : 'Verification Failed'}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {result.valid
                  ? 'The SHA-384 digest and post-quantum ML-DSA-65 cryptographic seal match our immutable completion record.'
                  : result.reason || 'Document did not match any sealed record.'}
              </p>
            </div>
          </div>

          {computedHash && (
            <div className="rounded-xl bg-white/90 border border-slate-200 p-3 font-mono text-[11px] text-slate-600 break-all">
              Uploaded File SHA-384: {computedHash}
            </div>
          )}

          {result.document && (
            <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <div className="text-slate-400 font-medium">Document Title</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{result.document.title}</div>
                </div>
                <div>
                  <div className="text-slate-400 font-medium">Completed At</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {result.document.completedAt
                      ? new Date(result.document.completedAt).toLocaleString()
                      : '—'}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-slate-400 font-medium">Envelope ID</div>
                  <div className="font-mono text-slate-800 mt-0.5">{result.document.id}</div>
                </div>
                <div className="sm:col-span-2">
                  <div className="text-slate-400 font-medium">Signing Key Fingerprint</div>
                  <div className="font-mono text-slate-800 mt-0.5">
                    {result.document.keyFingerprint}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <div className="text-slate-400 font-medium mb-2">Signers</div>
                <div className="space-y-1.5">
                  {result.document.recipients.map((r, i) => (
                    <div key={i} className="flex items-center justify-between text-slate-700">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <CheckCircle2Icon className="h-3.5 w-3.5 text-emerald-600" />
                        {r.name} ({r.email})
                      </span>
                      <span className="text-slate-400">
                        {r.signedAt ? new Date(r.signedAt).toLocaleString() : r.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-4 sm:px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link to="/">
            <BrandMark />
          </Link>
          <Link to="/auth" className="text-xs font-semibold text-emerald-700 hover:underline">
            Sign in to Workspace →
          </Link>
        </div>
      </header>
      <main className="flex-1">{content}</main>
    </div>
  );
}
