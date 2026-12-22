import {
  CheckCircle2Icon,
  ClockIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FilePlus2Icon,
  FileTextIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
  UploadCloudIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { DocumentStatus, DocumentSummaryDto, SampleTemplateKey } from '../../shared/types';
import { DocumentStatusBadge } from '../components/StatusBadge';
import { ApiError, api } from '../lib/api';

const SAMPLES: Array<{ key: SampleTemplateKey; title: string; subtitle: string }> = [
  { key: 'mutual-nda', title: 'Mutual NDA', subtitle: 'Confidentiality agreement' },
  {
    key: 'consulting-agreement',
    title: 'Consulting Agreement',
    subtitle: 'Services & IP contract',
  },
  { key: 'offer-letter', title: 'Offer Letter', subtitle: 'Employment acceptance' },
];

export function DashboardPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<DocumentSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | DocumentStatus>('ALL');
  const [search, setSearch] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadDocuments = async () => {
    try {
      const res = await api.documents.list(false);
      setDocuments(res.documents);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const stats = useMemo(() => {
    return {
      total: documents.length,
      pending: documents.filter((d) => d.status === 'PENDING').length,
      completed: documents.filter((d) => d.status === 'COMPLETED').length,
      draft: documents.filter((d) => d.status === 'DRAFT').length,
    };
  }, [documents]);

  const filteredDocs = useMemo(() => {
    return documents.filter((d) => {
      if (filter !== 'ALL' && d.status !== filter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const titleMatch = d.title.toLowerCase().includes(q);
        const recMatch = d.recipients.some(
          (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
        );
        return titleMatch || recMatch;
      }
      return true;
    });
  }, [documents, filter, search]);

  const handleUploadFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const res = await api.documents.upload(file);
      navigate(`/documents/${res.document.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSample = async (sampleKey: SampleTemplateKey) => {
    setError(null);
    setUploading(true);
    try {
      const res = await api.documents.createSample(sampleKey, false);
      navigate(`/documents/${res.document.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create sample.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (doc: DocumentSummaryDto) => {
    if (!window.confirm(`Delete "${doc.title}"? This cannot be undone.`)) return;
    try {
      await api.documents.delete(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete document.');
    }
  };

  const copyFirstPendingLink = (doc: DocumentSummaryDto) => {
    const rec = doc.recipients.find((r) => r.role === 'SIGNER' && r.status !== 'SIGNED');
    if (!rec) return;
    const url = `${window.location.origin}/sign/${rec.token}`;
    navigator.clipboard.writeText(url);
    setCopiedId(doc.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-8">
      {/* Header + Stats */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Documents</h1>
          <p className="text-sm text-slate-500 mt-1">
            Upload a PDF or launch a sample agreement to place fields and collect signatures.
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <FilePlus2Icon className="h-4 w-4" />
          {uploading ? 'Preparing PDF…' : 'Upload PDF'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleUploadFile(file);
            e.target.value = '';
          }}
        />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Upload Dropzone + Quick Samples */}
      <div className="grid lg:grid-cols-5 gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleUploadFile(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`lg:col-span-3 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all cursor-pointer ${
            isDragging
              ? 'border-emerald-500 bg-emerald-50/70'
              : 'border-slate-300 bg-white hover:border-emerald-400 hover:bg-slate-50/50'
          }`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 mb-3">
            <UploadCloudIcon className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-900">
            Drop any PDF here, or click to browse
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Up to 20 MB · Multi-page PDFs supported · Encrypted locally on your server
          </p>
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-700">
              <SparklesIcon className="h-3.5 w-3.5" />
              Instant Sample PDFs
            </div>
            <p className="mt-1 text-xs text-slate-500">
              No PDF on hand? Spin up a ready-to-sign contract in one click.
            </p>
          </div>
          <div className="mt-3 space-y-2">
            {SAMPLES.map((sample) => (
              <button
                key={sample.key}
                type="button"
                disabled={uploading}
                onClick={() => handleSample(sample.key)}
                className="w-full flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors cursor-pointer disabled:opacity-50"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900">{sample.title}</div>
                  <div className="text-[11px] text-slate-500">{sample.subtitle}</div>
                </div>
                <span className="text-xs font-medium text-emerald-600">Try →</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Metric Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total Envelopes', value: stats.total, icon: FileTextIcon, tone: 'text-slate-700' },
          { label: 'Waiting for Signers', value: stats.pending, icon: ClockIcon, tone: 'text-amber-600' },
          { label: 'Completed & Sealed', value: stats.completed, icon: CheckCircle2Icon, tone: 'text-emerald-600' },
          { label: 'Drafts', value: stats.draft, icon: FilePlus2Icon, tone: 'text-slate-500' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white px-4 py-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{card.label}</span>
                <Icon className={`h-4 w-4 ${card.tone}`} />
              </div>
              <div className="mt-1.5 text-2xl font-bold text-slate-900">{card.value}</div>
            </div>
          );
        })}
      </div>

      {/* Filter Bar + Table */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-1 overflow-x-auto">
            {(['ALL', 'DRAFT', 'PENDING', 'COMPLETED', 'DECLINED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {tab === 'ALL' ? 'All' : tab.charAt(0) + tab.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or signer…"
              className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading documents…</div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-16 text-center">
            <FileTextIcon className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-700">No documents found</p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a PDF or try one of the sample agreements above to get started.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredDocs.map((doc) => {
              const signers = doc.recipients.filter((r) => r.role === 'SIGNER');
              const signedCount = signers.filter((r) => r.status === 'SIGNED').length;
              const nextPendingSigner = signers.find((r) => r.status !== 'SIGNED');

              return (
                <div
                  key={doc.id}
                  className="flex flex-col md:flex-row md:items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <Link
                        to={`/documents/${doc.id}`}
                        className="text-sm font-semibold text-slate-900 hover:text-emerald-700 truncate"
                      >
                        {doc.title}
                      </Link>
                      <DocumentStatusBadge status={doc.status} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        {doc.pageCount} page{doc.pageCount === 1 ? '' : 's'}
                      </span>
                      <span>
                        {signers.length === 0
                          ? 'No recipients yet'
                          : `${signedCount}/${signers.length} signed`}
                      </span>
                      <span>Updated {new Date(doc.updatedAt).toLocaleDateString()}</span>
                    </div>
                    {doc.recipients.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {doc.recipients.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: r.color }}
                            />
                            {r.name}
                            {r.status === 'SIGNED' && (
                              <CheckCircle2Icon className="h-3 w-3 text-emerald-600" />
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {doc.status === 'PENDING' && nextPendingSigner && (
                      <>
                        <button
                          type="button"
                          onClick={() => copyFirstPendingLink(doc)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <CopyIcon className="h-3.5 w-3.5" />
                          {copiedId === doc.id ? 'Copied!' : 'Copy Sign Link'}
                        </button>
                        <Link
                          to={`/sign/${nextPendingSigner.token}`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <ExternalLinkIcon className="h-3.5 w-3.5" />
                          Sign Now
                        </Link>
                      </>
                    )}

                    {doc.status === 'COMPLETED' && (
                      <a
                        href={`/api/documents/${doc.id}/pdf?variant=signed&download=1`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <DownloadIcon className="h-3.5 w-3.5" />
                        Signed PDF
                      </a>
                    )}

                    <Link
                      to={`/documents/${doc.id}`}
                      className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      {doc.status === 'DRAFT' ? 'Prepare' : 'Details'}
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      title="Delete document"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2Icon className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
