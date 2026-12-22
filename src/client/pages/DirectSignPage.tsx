import { ArrowRightIcon, FileSignatureIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { ApiError, api } from '../lib/api';

export function DirectSignPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();

  const [template, setTemplate] = useState<{
    id: string;
    title: string;
    message: string;
    pageCount: number;
    ownerName: string;
  } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api.signing
      .getDirectTemplate(token)
      .then((res) => setTemplate(res.template))
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : 'Direct signing link not found.')
      )
      .finally(() => setLoading(false));
  }, [token]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.signing.startDirectTemplate(token, name, email);
      navigate(`/sign/${res.signingToken}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start signing.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading template…
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center">
          <BrandMark size="lg" />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm space-y-5">
          {!template ? (
            <div className="text-center space-y-2 py-4">
              <p className="text-base font-bold text-slate-900">Link Unavailable</p>
              <p className="text-sm text-slate-500">{error || 'Template not found.'}</p>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
                  <FileSignatureIcon className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="text-lg font-bold text-slate-900">{template.title}</h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Shared by {template.ownerName} · {template.pageCount} page
                    {template.pageCount === 1 ? '' : 's'}
                  </p>
                </div>
              </div>

              {template.message && (
                <p className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600 leading-relaxed">
                  {template.message}
                </p>
              )}

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleStart} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Your Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Your Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@company.com"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Preparing your copy…' : 'Review & Sign Document'}
                  <ArrowRightIcon className="h-4 w-4" />
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
