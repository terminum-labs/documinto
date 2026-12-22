import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  FilePlus2Icon,
  LayoutTemplateIcon,
  PlayIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { DocumentSummaryDto } from '../../shared/types';
import { ApiError, api } from '../lib/api';

export function TemplatesPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [templates, setTemplates] = useState<DocumentSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Use Template Modal
  const [activeTemplate, setActiveTemplate] = useState<DocumentSummaryDto | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [recInputs, setRecInputs] = useState<
    Array<{ templateRecipientId: string; roleLabel: string; name: string; email: string }>
  >([]);
  const [sendImmediately, setSendImmediately] = useState(true);
  const [creating, setCreating] = useState(false);

  const loadTemplates = async () => {
    try {
      const res = await api.documents.list(true);
      setTemplates(res.documents);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load templates.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const handleUploadTemplate = async (file: File) => {
    setError(null);
    try {
      const res = await api.documents.upload(file, undefined, true);
      navigate(`/documents/${res.document.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
    }
  };

  const openUseModal = (tpl: DocumentSummaryDto) => {
    setActiveTemplate(tpl);
    setDocTitle(tpl.title.replace(/\s*\(Template\)$/i, ''));
    setRecInputs(
      tpl.recipients.map((r) => ({
        templateRecipientId: r.id,
        roleLabel: r.name,
        name: '',
        email: '',
      }))
    );
    setSendImmediately(true);
  };

  const handleInstantiate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplate) return;
    setCreating(true);
    setError(null);
    try {
      const res = await api.documents.useTemplate(activeTemplate.id, {
        title: docTitle,
        recipients: recInputs.map((r) => ({
          templateRecipientId: r.templateRecipientId,
          name: r.name,
          email: r.email,
        })),
        sendImmediately,
      });
      setActiveTemplate(null);
      navigate(`/documents/${res.document.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not use template.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (tpl: DocumentSummaryDto) => {
    if (!window.confirm(`Delete template "${tpl.title}"?`)) return;
    await api.documents.delete(tpl.id);
    setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
  };

  const copyDirectLink = (tpl: DocumentSummaryDto) => {
    if (!tpl.directLinkToken) return;
    navigator.clipboard.writeText(`${window.location.origin}/t/${tpl.directLinkToken}`);
    setCopiedId(tpl.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Templates</h1>
          <p className="text-sm text-slate-500 mt-1">
            Reuse field layouts across contracts or share a public Direct Signing Link.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
        >
          <FilePlus2Icon className="h-4 w-4" />
          New Template PDF
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleUploadTemplate(file);
            e.target.value = '';
          }}
        />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading templates…</div>
      ) : templates.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center">
          <LayoutTemplateIcon className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-800">No templates yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Upload a PDF template above or save any existing document as a template.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 hover:shadow-sm transition-shadow"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/documents/${tpl.id}`}
                    className="text-sm font-bold text-slate-900 hover:text-emerald-700"
                  >
                    {tpl.title}
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(tpl)}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2Icon className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {tpl.pageCount} page{tpl.pageCount === 1 ? '' : 's'} · {tpl.recipients.length}{' '}
                  signer role{tpl.recipients.length === 1 ? '' : 's'}
                </p>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openUseModal(tpl)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <PlayIcon className="h-3.5 w-3.5" />
                    Use Template
                  </button>
                  <Link
                    to={`/documents/${tpl.id}`}
                    className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Edit
                  </Link>
                </div>

                {tpl.directLinkToken && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => copyDirectLink(tpl)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      {copiedId === tpl.id ? (
                        <>
                          <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
                          Direct Link Copied!
                        </>
                      ) : (
                        <>
                          <CopyIcon className="h-3.5 w-3.5" />
                          Copy Direct Signing Link
                        </>
                      )}
                    </button>
                    <Link
                      to={`/t/${tpl.directLinkToken}`}
                      title="Open direct signing link"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                    >
                      <ExternalLinkIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Use Template Modal */}
      {activeTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <h2 className="text-base font-bold text-slate-900">Create from Template</h2>
              <button
                type="button"
                onClick={() => setActiveTemplate(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <XIcon className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleInstantiate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Document Title
                </label>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {recInputs.map((r, idx) => (
                <div
                  key={r.templateRecipientId}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2"
                >
                  <div className="text-xs font-semibold text-slate-700">
                    Signer {idx + 1}: {r.roleLabel}
                  </div>
                  <input
                    type="text"
                    required
                    value={r.name}
                    onChange={(e) =>
                      setRecInputs((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                      )
                    }
                    placeholder="Full name"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                  <input
                    type="email"
                    required
                    value={r.email}
                    onChange={(e) =>
                      setRecInputs((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, email: e.target.value } : item
                        )
                      )
                    }
                    placeholder="signer@company.com"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              ))}

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendImmediately}
                  onChange={(e) => setSendImmediately(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600"
                />
                Send immediately after creating
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveTemplate(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  {creating ? 'Creating…' : sendImmediately ? 'Create & Send' : 'Create Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
