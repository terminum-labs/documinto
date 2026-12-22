import {
  ArrowRightIcon,
  CheckCircle2Icon,
  FileSignatureIcon,
  LockIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { UserDto } from '../../shared/types';
import { BrandMark } from '../components/BrandMark';
import { ApiError, api } from '../lib/api';

type AuthPageProps = {
  demoLoginEnabled: boolean;
  signupEnabled: boolean;
  onAuthenticated: (user: UserDto) => void;
};

export function AuthPage({
  demoLoginEnabled,
  signupEnabled,
  onAuthenticated,
}: AuthPageProps) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        mode === 'register'
          ? await api.auth.register(name, email, password)
          : await api.auth.login(email, password);
      onAuthenticated(res.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.auth.demo();
      onAuthenticated(res.user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not launch demo workspace.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      {/* Left Hero Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-slate-950 text-white p-12 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-teal-500/10 blur-3xl" />

        <div className="relative z-10 flex items-center gap-2.5">
          <div className="h-9 w-9 flex items-center justify-center rounded-lg bg-emerald-500 text-slate-950">
            <FileSignatureIcon className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight">
            docu<span className="text-emerald-400">minto</span>
          </span>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
            <SparklesIcon className="h-3.5 w-3.5" />
            Zero-config self-hosted e-signatures
          </div>
          <h1 className="text-4xl font-bold tracking-tight leading-tight">
            Sign, seal, and verify PDFs in seconds.
          </h1>
          <p className="text-slate-400 text-base leading-relaxed">
            An open-source DocuSign &amp; Documenso alternative built for effortless one-click
            deployment. No external Postgres, no mandatory SMTP, no certificate gymnastics.
          </p>

          <ul className="space-y-3 pt-2 text-sm text-slate-300">
            {[
              'Drag-and-drop Signature, Initials, Date, Text & Checkbox fields',
              'Auto-switches between Cloud SQL / Postgres (DATABASE_URL) or embedded SQLite',
              'Quantum-safe ML-DSA-65 (NIST FIPS 204) sealing certificates',
              'Instant shareable signing links + built-in Outbox (SMTP optional)',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2Icon className="h-4.5 w-4.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500">
          <span>Terminum Labs Open Source</span>
          <Link to="/verify" className="inline-flex items-center gap-1.5 text-emerald-400 hover:underline">
            <ShieldCheckIcon className="h-3.5 w-3.5" />
            Verify a signed PDF
          </Link>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex flex-col items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-7">
          <div className="lg:hidden">
            <BrandMark size="lg" />
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'login' ? 'Sign in to Documinto' : 'Create your workspace'}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              {mode === 'login'
                ? 'Prepare envelopes, send signing links, and download sealed PDFs.'
                : 'Get started immediately — no email verification required.'}
            </p>
          </div>

          {demoLoginEnabled && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDemo}
              className="w-full flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5 text-left hover:bg-emerald-50 transition-colors cursor-pointer group disabled:opacity-60"
            >
              <div>
                <div className="text-sm font-semibold text-emerald-950 flex items-center gap-1.5">
                  <SparklesIcon className="h-4 w-4 text-emerald-600" />
                  Launch Demo Workspace
                </div>
                <div className="text-xs text-emerald-700 mt-0.5">
                  1-click access with pre-loaded sample NDA &amp; template
                </div>
              </div>
              <ArrowRightIcon className="h-4.5 w-4.5 text-emerald-600 group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}

          {demoLoginEnabled && (
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-2.5 text-slate-400">or with email</span>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 6 characters' : '••••••••'}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <LockIcon className="h-4 w-4" />
              {busy
                ? 'Please wait…'
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          {signupEnabled && (
            <div className="text-center text-sm text-slate-500">
              {mode === 'login' ? (
                <>
                  Need an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className="font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className="font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          )}

          <div className="pt-2 text-center lg:hidden">
            <Link to="/verify" className="text-xs font-medium text-emerald-700 hover:underline">
              Verify a signed PDF →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
