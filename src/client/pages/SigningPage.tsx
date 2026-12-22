import {
  AlertTriangleIcon,
  ArrowDownIcon,
  CheckCircle2Icon,
  DownloadIcon,
  PenToolIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { FieldDto } from '../../shared/types';
import { BrandMark } from '../components/BrandMark';
import { PdfDocumentViewer } from '../components/PdfPageCanvas';
import { SignatureModal } from '../components/SignatureModal';
import { ApiError, type SigningContextResponse, api } from '../lib/api';

type FieldValueState = {
  value: string | null;
  signatureDataUrl: string | null;
};

export function SigningPage() {
  const { token } = useParams<{ token: string }>();
  const [ctx, setCtx] = useState<SigningContextResponse['signing'] | null>(null);
  const [values, setValues] = useState<Record<string, FieldValueState>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Signature modal state
  const [sigField, setSigField] = useState<FieldDto | null>(null);
  const [savedSig, setSavedSig] = useState<{ dataUrl: string; text: string } | null>(null);

  // Decline modal state
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState('');

  const loadSigning = async () => {
    if (!token) return;
    try {
      const res = await api.signing.get(token);
      setCtx(res.signing);

      const initial: Record<string, FieldValueState> = {};
      for (const f of res.signing.fields) {
        initial[f.id] = {
          value: f.value,
          signatureDataUrl: f.signatureDataUrl,
        };
      }
      setValues(initial);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid signing link.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSigning();
  }, [token]);

  const myFields = useMemo(() => (ctx ? ctx.fields.filter((f) => f.isMine) : []), [ctx]);

  const isFieldFilled = (f: FieldDto): boolean => {
    const v = values[f.id];
    if (!v) return false;
    if (f.type === 'CHECKBOX') return v.value === 'true';
    if (f.type === 'SIGNATURE' || f.type === 'INITIALS') {
      return Boolean(v.signatureDataUrl || (v.value && v.value.trim().length > 0));
    }
    return Boolean(v.value && v.value.trim().length > 0);
  };

  const requiredFields = useMemo(() => myFields.filter((f) => f.required), [myFields]);
  const remainingRequired = useMemo(
    () => requiredFields.filter((f) => !isFieldFilled(f)),
    [requiredFields, values]
  );

  const jumpToNextField = () => {
    const target = remainingRequired[0] || myFields[0];
    if (!target) return;
    const el = document.querySelector(`[data-sign-field-id="${target.id}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleFieldClick = (field: FieldDto) => {
    if (!ctx || ctx.status !== 'PENDING' || ctx.recipient.status === 'SIGNED') return;
    if (ctx.waitingOnPreviousSigner) return;

    if (field.type === 'SIGNATURE' || field.type === 'INITIALS') {
      if (savedSig && field.type === 'SIGNATURE' && !values[field.id]?.signatureDataUrl) {
        setValues((prev) => ({
          ...prev,
          [field.id]: { signatureDataUrl: savedSig.dataUrl, value: savedSig.text },
        }));
      }
      setSigField(field);
      return;
    }

    if (field.type === 'DATE') {
      const today = new Date().toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      setValues((prev) => ({
        ...prev,
        [field.id]: { value: today, signatureDataUrl: null },
      }));
      return;
    }

    if (field.type === 'NAME') {
      setValues((prev) => ({
        ...prev,
        [field.id]: { value: prev[field.id]?.value || ctx.recipient.name, signatureDataUrl: null },
      }));
      return;
    }

    if (field.type === 'EMAIL') {
      setValues((prev) => ({
        ...prev,
        [field.id]: { value: prev[field.id]?.value || ctx.recipient.email, signatureDataUrl: null },
      }));
      return;
    }

    if (field.type === 'CHECKBOX') {
      setValues((prev) => ({
        ...prev,
        [field.id]: {
          value: prev[field.id]?.value === 'true' ? 'false' : 'true',
          signatureDataUrl: null,
        },
      }));
    }
  };

  const handleComplete = async () => {
    if (!token || !ctx) return;
    setError(null);
    setSubmitting(true);
    try {
      await api.signing.complete(
        token,
        myFields.map((f) => ({
          id: f.id,
          value: values[f.id]?.value ?? null,
          signatureDataUrl: values[f.id]?.signatureDataUrl ?? null,
        }))
      );
      await loadSigning();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit signature.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecline = async () => {
    if (!token) return;
    setSubmitting(true);
    try {
      await api.signing.decline(token, declineReason);
      setDeclineOpen(false);
      await loadSigning();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not decline document.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading signing room…
      </div>
    );
  }

  if (!ctx) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center space-y-4">
        <BrandMark size="lg" />
        <div className="max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-sm">
          <AlertTriangleIcon className="mx-auto h-9 w-9 text-rose-500" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">Signing Link Unavailable</h1>
          <p className="mt-1 text-sm text-slate-600">{error || 'This signing link is invalid.'}</p>
        </div>
      </div>
    );
  }

  const canSign =
    ctx.status === 'PENDING' &&
    ctx.recipient.role === 'SIGNER' &&
    ctx.recipient.status !== 'SIGNED' &&
    !ctx.waitingOnPreviousSigner;

  const pdfUrl =
    ctx.status === 'COMPLETED'
      ? `/api/sign/${token}/pdf?variant=signed`
      : `/api/sign/${token}/pdf?variant=original`;

  const initialsDefault = ctx.recipient.name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 3);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <div className="flex items-center gap-4 min-w-0">
            <Link to="/">
              <BrandMark size="sm" />
            </Link>
            <div className="h-5 w-px bg-slate-200 hidden sm:block" />
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">{ctx.title}</div>
              <div className="text-[11px] text-slate-500 truncate">
                From {ctx.senderName} · Signing as <strong>{ctx.recipient.name}</strong>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {canSign && (
              <>
                {remainingRequired.length > 0 && (
                  <button
                    type="button"
                    onClick={jumpToNextField}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                  >
                    <ArrowDownIcon className="h-3.5 w-3.5" />
                    Next Field ({remainingRequired.length} left)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setDeclineOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                >
                  <XCircleIcon className="h-3.5 w-3.5" />
                  Decline
                </button>

                <button
                  type="button"
                  disabled={submitting || remainingRequired.length > 0}
                  onClick={handleComplete}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <PenToolIcon className="h-3.5 w-3.5" />
                  {submitting ? 'Sealing…' : 'Finish & Sign'}
                </button>
              </>
            )}

            {ctx.status === 'COMPLETED' && (
              <a
                href={`/api/sign/${token}/pdf?variant=signed&download=1`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <DownloadIcon className="h-4 w-4" />
                Download Sealed PDF
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Banners */}
      <div className="mx-auto w-full max-w-4xl px-4 pt-5 space-y-3">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {ctx.status === 'COMPLETED' && (
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                <CheckCircle2Icon className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Document Signed &amp; Cryptographically Sealed
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  All parties have completed signing. The PDF below includes embedded signatures and
                  a Certificate of Completion.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`/api/sign/${token}/pdf?variant=signed&download=1`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <DownloadIcon className="h-4 w-4" />
                Download Signed PDF
              </a>
              <Link
                to={`/verify?q=${ctx.documentId}`}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ShieldCheckIcon className="h-4 w-4 text-emerald-600" />
                Verify
              </Link>
            </div>
          </div>
        )}

        {ctx.status === 'PENDING' && ctx.recipient.status === 'SIGNED' && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 flex items-center gap-3 text-emerald-900">
            <CheckCircle2Icon className="h-6 w-6 text-emerald-600 shrink-0" />
            <div>
              <div className="text-sm font-bold">Thank you! Your signature has been recorded.</div>
              <div className="text-xs text-emerald-800 mt-0.5">
                Waiting for remaining signers to complete. You can return to this link anytime to
                download the final sealed PDF once complete.
              </div>
            </div>
          </div>
        )}

        {ctx.waitingOnPreviousSigner && ctx.status === 'PENDING' && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            This envelope uses sequential signing. Please wait until earlier signers complete their
            turn.
          </div>
        )}

        {(ctx.status === 'DECLINED' || ctx.status === 'VOIDED') && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
            This document has been <strong>{ctx.status.toLowerCase()}</strong> and can no longer be
            signed.
          </div>
        )}

        {canSign && ctx.message && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Message from {ctx.senderName}:</span>{' '}
            {ctx.message}
          </div>
        )}
      </div>

      {/* PDF Canvas with Interactive Signer Fields */}
      <div className="mx-auto w-full max-w-5xl px-4 py-6 flex-1 overflow-auto">
        <PdfDocumentViewer
          pdfUrl={pdfUrl}
          scale={1.2}
          renderPageOverlay={(pageNumber) => {
            if (ctx.status === 'COMPLETED') {
              return null;
            }

            return ctx.fields
              .filter((f) => f.page === pageNumber)
              .map((field) => {
                const state = values[field.id] || { value: field.value, signatureDataUrl: field.signatureDataUrl };
                const filled = isFieldFilled(field);
                const interactive = field.isMine && canSign;

                if (!field.isMine && !filled) {
                  return null;
                }

                return (
                  <div
                    key={field.id}
                    data-sign-field-id={field.id}
                    data-field-overlay="true"
                    onClick={() => interactive && handleFieldClick(field)}
                    style={{
                      left: `${field.x}%`,
                      top: `${field.y}%`,
                      width: `${field.width}%`,
                      height: `${field.height}%`,
                    }}
                    className={`pointer-events-auto absolute rounded-md flex items-center justify-center transition-all ${
                      interactive
                        ? filled
                          ? 'border-2 border-emerald-500 bg-white/95 shadow-xs cursor-pointer'
                          : 'border-2 border-emerald-600 bg-emerald-50/90 hover:bg-emerald-100/90 shadow-sm cursor-pointer ring-2 ring-emerald-500/20'
                        : 'border border-slate-300 bg-white/90'
                    }`}
                  >
                    {field.type === 'CHECKBOX' ? (
                      <div
                        className={`h-4/5 aspect-square rounded flex items-center justify-center border-2 text-xs font-bold ${
                          state.value === 'true'
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-emerald-600 bg-white text-transparent'
                        }`}
                      >
                        ✓
                      </div>
                    ) : field.type === 'SIGNATURE' || field.type === 'INITIALS' ? (
                      state.signatureDataUrl ? (
                        <img
                          src={state.signatureDataUrl}
                          alt={field.label}
                          className="max-h-full max-w-full object-contain p-0.5"
                        />
                      ) : (
                        <div className="flex items-center gap-1 px-1.5 text-emerald-800">
                          <PenToolIcon className="h-3.5 w-3.5 shrink-0" />
                          <span className="text-xs font-semibold truncate">
                            {field.type === 'INITIALS' ? 'Initial' : 'Click to Sign'}
                          </span>
                        </div>
                      )
                    ) : interactive &&
                      (field.type === 'TEXT' || field.type === 'NAME' || field.type === 'EMAIL') ? (
                      <input
                        type="text"
                        value={state.value || ''}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!state.value && (field.type === 'NAME' || field.type === 'EMAIL')) {
                            handleFieldClick(field);
                          }
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setValues((prev) => ({
                            ...prev,
                            [field.id]: { value: val, signatureDataUrl: null },
                          }));
                        }}
                        placeholder={field.label || field.type}
                        className="h-full w-full bg-transparent px-2 text-xs font-medium text-slate-900 placeholder:text-emerald-700/70 focus:outline-none"
                      />
                    ) : (
                      <span className="truncate px-1.5 text-xs font-medium text-slate-900">
                        {state.value || field.label || field.type}
                      </span>
                    )}
                  </div>
                );
              });
          }}
        />
      </div>

      {/* Signature Modal */}
      <SignatureModal
        open={Boolean(sigField)}
        mode={sigField?.type === 'INITIALS' ? 'INITIALS' : 'SIGNATURE'}
        defaultText={sigField?.type === 'INITIALS' ? initialsDefault : ctx.recipient.name}
        onClose={() => setSigField(null)}
        onSave={({ dataUrl, text }) => {
          if (!sigField) return;
          if (sigField.type === 'SIGNATURE') {
            setSavedSig({ dataUrl, text });
          }
          setValues((prev) => ({
            ...prev,
            [sigField.id]: { value: text, signatureDataUrl: dataUrl },
          }));
        }}
      />

      {/* Decline Modal */}
      {declineOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">Decline to Sign</h3>
            <p className="text-xs text-slate-600">
              Let {ctx.senderName} know why you are declining this document. This action cancels the
              signing request.
            </p>
            <textarea
              rows={3}
              value={declineReason}
              onChange={(e) => setDeclineReason(e.target.value)}
              placeholder="Optional reason for declining…"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeclineOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleDecline}
                className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                Decline Document
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
