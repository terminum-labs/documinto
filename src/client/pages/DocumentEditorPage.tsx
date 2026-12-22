import {
  ArrowLeftIcon,
  BellIcon,
  BookmarkPlusIcon,
  CalendarIcon,
  CheckIcon,
  CheckSquareIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  HistoryIcon,
  MailIcon,
  PenToolIcon,
  PlusIcon,
  SaveIcon,
  SendIcon,
  ShieldCheckIcon,
  StampIcon,
  Trash2Icon,
  TypeIcon,
  UserIcon,
  UserPlusIcon,
  XCircleIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  type DocumentDetailDto,
  FIELD_DEFAULTS,
  type FieldDto,
  type FieldType,
} from '../../shared/types';
import { PdfDocumentViewer } from '../components/PdfPageCanvas';
import { DocumentStatusBadge, RecipientStatusBadge } from '../components/StatusBadge';
import { ApiError, api } from '../lib/api';

const FIELD_PALETTE: Array<{ type: FieldType; label: string; icon: typeof PenToolIcon }> = [
  { type: 'SIGNATURE', label: 'Signature', icon: PenToolIcon },
  { type: 'INITIALS', label: 'Initials', icon: StampIcon },
  { type: 'NAME', label: 'Full Name', icon: UserIcon },
  { type: 'EMAIL', label: 'Email', icon: MailIcon },
  { type: 'DATE', label: 'Date Signed', icon: CalendarIcon },
  { type: 'TEXT', label: 'Text', icon: TypeIcon },
  { type: 'CHECKBOX', label: 'Checkbox', icon: CheckSquareIcon },
];

type DragState = {
  fieldId: string;
  mode: 'move' | 'resize';
  startClientX: number;
  startClientY: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
  pageWidth: number;
  pageHeight: number;
};

export function DocumentEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [doc, setDoc] = useState<DocumentDetailDto | null>(null);
  const [fields, setFields] = useState<FieldDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Studio interaction state
  const [scale, setScale] = useState(1.15);
  const [activeTab, setActiveTab] = useState<'recipients' | 'fields' | 'send'>('fields');
  const [activeRecipientId, setActiveRecipientId] = useState<string>('');
  const [placingType, setPlacingType] = useState<FieldType | null>(null);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Recipient form
  const [recName, setRecName] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recRole, setRecRole] = useState<'SIGNER' | 'CC'>('SIGNER');
  const [recOrder, setRecOrder] = useState(1);

  // Send form
  const [titleInput, setTitleInput] = useState('');
  const [subjectInput, setSubjectInput] = useState('');
  const [messageInput, setMessageInput] = useState('');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const dragRef = useRef<DragState | null>(null);

  const loadDoc = async () => {
    if (!id) return;
    try {
      const res = await api.documents.get(id);
      setDoc(res.document);
      setFields(res.document.fields);
      setTitleInput(res.document.title);
      setSubjectInput(res.document.subject);
      setMessageInput(res.document.message);
      setDirty(false);
      if (res.document.recipients.length > 0 && !activeRecipientId) {
        const firstSigner =
          res.document.recipients.find((r) => r.role === 'SIGNER') || res.document.recipients[0];
        setActiveRecipientId(firstSigner.id);
      } else if (res.document.recipients.length === 0) {
        setActiveTab('recipients');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Document not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDoc();
  }, [id]);

  const isEditable = doc ? doc.status === 'DRAFT' || doc.isTemplate : false;

  const recipientsById = useMemo(() => {
    const map = new Map<string, DocumentDetailDto['recipients'][number]>();
    if (doc) {
      for (const r of doc.recipients) map.set(r.id, r);
    }
    return map;
  }, [doc]);

  // Global pointer listeners for smooth dragging & resizing of fields
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      const dxPct = ((e.clientX - drag.startClientX) / drag.pageWidth) * 100;
      const dyPct = ((e.clientY - drag.startClientY) / drag.pageHeight) * 100;

      setFields((prev) =>
        prev.map((f) => {
          if (f.id !== drag.fieldId) return f;
          if (drag.mode === 'move') {
            const nx = Math.max(0, Math.min(100 - f.width, drag.origX + dxPct));
            const ny = Math.max(0, Math.min(100 - f.height, drag.origY + dyPct));
            return { ...f, x: Number(nx.toFixed(2)), y: Number(ny.toFixed(2)) };
          }
          const nw = Math.max(3, Math.min(100 - f.x, drag.origW + dxPct));
          const nh = Math.max(2.2, Math.min(100 - f.y, drag.origH + dyPct));
          return { ...f, width: Number(nw.toFixed(2)), height: Number(nh.toFixed(2)) };
        })
      );
      setDirty(true);
    };

    const handlePointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  // Delete selected field on Backspace/Delete key
  useEffect(() => {
    if (!isEditable || !selectedFieldId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        setFields((prev) => prev.filter((f) => f.id !== selectedFieldId));
        setSelectedFieldId(null);
        setDirty(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditable, selectedFieldId]);

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const addFieldAt = (type: FieldType, page: number, xPct: number, yPct: number) => {
    if (!doc) return;
    const recipientId =
      activeRecipientId ||
      doc.recipients.find((r) => r.role === 'SIGNER')?.id ||
      doc.recipients[0]?.id;

    if (!recipientId) {
      setError('Add a recipient first before placing fields.');
      setActiveTab('recipients');
      return;
    }

    const def = FIELD_DEFAULTS[type];
    const x = Math.max(0, Math.min(100 - def.width, xPct - def.width / 2));
    const y = Math.max(0, Math.min(100 - def.height, yPct - def.height / 2));

    const newField: FieldDto = {
      id: crypto.randomUUID(),
      documentId: doc.id,
      recipientId,
      type,
      page,
      x: Number(x.toFixed(2)),
      y: Number(y.toFixed(2)),
      width: def.width,
      height: def.height,
      required: true,
      label: def.label,
      value: null,
      signatureDataUrl: null,
      filledAt: null,
    };

    setFields((prev) => [...prev, newField]);
    setSelectedFieldId(newField.id);
    setPlacingType(null);
    setDirty(true);
  };

  const handleSaveFields = async (): Promise<boolean> => {
    if (!doc) return false;
    setSaving(true);
    setError(null);
    try {
      if (titleInput.trim() && titleInput !== doc.title) {
        await api.documents.update(doc.id, {
          title: titleInput.trim(),
          subject: subjectInput,
          message: messageInput,
        });
      }
      const res = await api.documents.saveFields(
        doc.id,
        fields.map((f) => ({
          id: f.id,
          recipientId: f.recipientId,
          type: f.type,
          page: f.page,
          x: f.x,
          y: f.y,
          width: f.width,
          height: f.height,
          required: f.required,
          label: f.label,
        }))
      );
      setDoc(res.document);
      setFields(res.document.fields);
      setDirty(false);
      showToast('Changes saved.');
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save fields.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAddRecipient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doc) return;
    setError(null);
    try {
      const res = await api.documents.addRecipient(doc.id, {
        name: recName,
        email: recEmail,
        role: recRole,
        signingOrder: recOrder,
      });
      setDoc(res.document);
      const newest = res.document.recipients[res.document.recipients.length - 1];
      if (newest) setActiveRecipientId(newest.id);
      setRecName('');
      setRecEmail('');
      showToast(`Added ${recName}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add recipient.');
    }
  };

  const handleRemoveRecipient = async (recipientId: string) => {
    if (!doc) return;
    try {
      const res = await api.documents.removeRecipient(doc.id, recipientId);
      setDoc(res.document);
      setFields(res.document.fields);
      if (activeRecipientId === recipientId) {
        setActiveRecipientId(res.document.recipients[0]?.id || '');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not remove recipient.');
    }
  };

  const handleSendDocument = async () => {
    if (!doc) return;
    setError(null);
    setSaving(true);
    try {
      if (dirty || titleInput !== doc.title) {
        const ok = await handleSaveFields();
        if (!ok) return;
      }
      const res = await api.documents.send(doc.id, {
        subject: subjectInput,
        message: messageInput,
      });
      setDoc(res.document);
      setFields(res.document.fields);
      showToast('Envelope sent! Signing links are ready below.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send document.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemind = async () => {
    if (!doc) return;
    try {
      const res = await api.documents.remind(doc.id);
      setDoc(res.document);
      showToast('Reminder dispatched to pending signers.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send reminder.');
    }
  };

  const handleVoid = async () => {
    if (!doc || !window.confirm('Void this envelope? Signers will no longer be able to sign.')) {
      return;
    }
    try {
      const res = await api.documents.void(doc.id);
      setDoc(res.document);
      showToast('Envelope voided.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to void document.');
    }
  };

  const handleSaveAsTemplate = async () => {
    if (!doc) return;
    try {
      if (dirty) await handleSaveFields();
      const res = await api.documents.saveAsTemplate(doc.id);
      showToast('Saved as reusable template!');
      navigate(`/documents/${res.document.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save template.');
    }
  };

  const copyLink = (url: string, key: string) => {
    navigator.clipboard.writeText(url);
    setCopiedToken(key);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const selectedField = fields.find((f) => f.id === selectedFieldId) || null;

  if (loading) {
    return (
      <div className="py-24 text-center text-sm text-slate-500">Loading document studio…</div>
    );
  }

  if (!doc) {
    return (
      <div className="mx-auto max-w-lg py-20 text-center space-y-4">
        <p className="text-base font-semibold text-slate-900">{error || 'Document not found'}</p>
        <Link to="/" className="text-sm font-medium text-emerald-600 hover:underline">
          ← Back to Documents
        </Link>
      </div>
    );
  }

  const pdfUrl =
    doc.status === 'COMPLETED'
      ? `/api/documents/${doc.id}/pdf?variant=signed`
      : `/api/documents/${doc.id}/pdf?variant=original`;

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)]">
      {/* Studio Top Bar */}
      <div className="sticky top-16 z-20 border-b border-slate-200 bg-white px-4 sm:px-6 py-3">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              to={doc.isTemplate ? '/templates' : '/'}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowLeftIcon className="h-4 w-4" />
            </Link>

            {isEditable ? (
              <input
                type="text"
                value={titleInput}
                onChange={(e) => {
                  setTitleInput(e.target.value);
                  setDirty(true);
                }}
                className="min-w-0 w-56 sm:w-80 rounded-lg border border-transparent hover:border-slate-200 focus:border-emerald-500 focus:bg-white bg-transparent px-2 py-1 text-base font-bold text-slate-900 focus:outline-none"
              />
            ) : (
              <h1 className="text-base font-bold text-slate-900 truncate">{doc.title}</h1>
            )}

            {doc.isTemplate ? (
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                Template
              </span>
            ) : (
              <DocumentStatusBadge status={doc.status} />
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Zoom controls */}
            <div className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.15).toFixed(2))))}
                className="rounded-md p-1.5 text-slate-600 hover:bg-white cursor-pointer"
                title="Zoom out"
              >
                <ZoomOutIcon className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 text-xs font-medium text-slate-600">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2, Number((s + 0.15).toFixed(2))))}
                className="rounded-md p-1.5 text-slate-600 hover:bg-white cursor-pointer"
                title="Zoom in"
              >
                <ZoomInIcon className="h-3.5 w-3.5" />
              </button>
            </div>

            {!doc.isTemplate && (
              <button
                type="button"
                onClick={handleSaveAsTemplate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <BookmarkPlusIcon className="h-3.5 w-3.5" />
                Save as Template
              </button>
            )}

            {isEditable && (
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={handleSaveFields}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
              >
                <SaveIcon className="h-3.5 w-3.5" />
                {saving ? 'Saving…' : dirty ? 'Save Changes' : 'Saved'}
              </button>
            )}

            {doc.status === 'DRAFT' && !doc.isTemplate && (
              <button
                type="button"
                disabled={saving}
                onClick={handleSendDocument}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
              >
                <SendIcon className="h-3.5 w-3.5" />
                Send Document
              </button>
            )}

            {doc.status === 'COMPLETED' && (
              <a
                href={`/api/documents/${doc.id}/pdf?variant=signed&download=1`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Download Sealed PDF
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Alerts */}
      {(error || notice) && (
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 pt-3">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700 flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="text-xs font-semibold">
                Dismiss
              </button>
            </div>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
              {notice}
            </div>
          )}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row gap-6 px-4 sm:px-6 py-6">
        {/* Left/Center PDF Canvas */}
        <div className="flex-1 min-w-0 rounded-2xl border border-slate-200 bg-slate-100/80 p-4 sm:p-6 overflow-auto">
          {placingType && isEditable && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
              <span>
                Click anywhere on the PDF to place a{' '}
                <strong>{FIELD_DEFAULTS[placingType].label}</strong> field
              </span>
              <button
                type="button"
                onClick={() => setPlacingType(null)}
                className="font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          <div className={placingType ? 'cursor-crosshair' : ''}>
            <PdfDocumentViewer
              pdfUrl={pdfUrl}
              scale={scale}
              onPageClick={(pageNumber, xPct, yPct) => {
                if (isEditable && placingType) {
                  addFieldAt(placingType, pageNumber, xPct, yPct);
                } else {
                  setSelectedFieldId(null);
                }
              }}
              renderPageOverlay={(pageNumber, pageRect) => {
                // Completed PDF already has flattened signatures & certificate embedded
                if (doc.status === 'COMPLETED') {
                  return null;
                }

                return fields
                  .filter((f) => f.page === pageNumber)
                  .map((field) => {
                    const recipient = recipientsById.get(field.recipientId);
                    const color = recipient?.color || '#059669';
                    const isSelected = selectedFieldId === field.id;

                    return (
                      <div
                        key={field.id}
                        data-field-overlay="true"
                        onPointerDown={(e) => {
                          if (!isEditable) return;
                          e.stopPropagation();
                          setSelectedFieldId(field.id);
                          dragRef.current = {
                            fieldId: field.id,
                            mode: 'move',
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            origX: field.x,
                            origY: field.y,
                            origW: field.width,
                            origH: field.height,
                            pageWidth: pageRect.width,
                            pageHeight: pageRect.height,
                          };
                        }}
                        style={{
                          left: `${field.x}%`,
                          top: `${field.y}%`,
                          width: `${field.width}%`,
                          height: `${field.height}%`,
                          borderColor: color,
                          backgroundColor: field.filledAt
                            ? 'rgba(255,255,255,0.92)'
                            : `${color}18`,
                        }}
                        className={`pointer-events-auto absolute rounded-md border-2 flex items-center justify-center transition-shadow ${
                          isEditable ? 'cursor-move' : 'cursor-default'
                        } ${isSelected ? 'ring-2 ring-offset-1 ring-slate-900 shadow-md z-20' : 'z-10'}`}
                      >
                        {field.signatureDataUrl ? (
                          <img
                            src={field.signatureDataUrl}
                            alt={field.label}
                            className="max-h-full max-w-full object-contain p-0.5 pointer-events-none"
                          />
                        ) : field.value ? (
                          <span className="truncate px-1.5 text-xs font-medium text-slate-900 pointer-events-none">
                            {field.type === 'CHECKBOX'
                              ? field.value === 'true'
                                ? '✓'
                                : ''
                              : field.value}
                          </span>
                        ) : (
                          <div className="flex flex-col items-center justify-center overflow-hidden px-1 pointer-events-none">
                            <span
                              className="truncate text-[11px] font-semibold leading-tight"
                              style={{ color }}
                            >
                              {field.label || FIELD_DEFAULTS[field.type].label}
                            </span>
                            {recipient && field.type !== 'CHECKBOX' && (
                              <span className="truncate text-[9px] text-slate-500 leading-tight max-w-full">
                                {recipient.name}
                              </span>
                            )}
                          </div>
                        )}

                        {isEditable && isSelected && (
                          <>
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setFields((prev) => prev.filter((item) => item.id !== field.id));
                                setSelectedFieldId(null);
                                setDirty(true);
                              }}
                              title="Remove field"
                              className="absolute -top-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-700 cursor-pointer"
                            >
                              <Trash2Icon className="h-3 w-3" />
                            </button>
                            <div
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                dragRef.current = {
                                  fieldId: field.id,
                                  mode: 'resize',
                                  startClientX: e.clientX,
                                  startClientY: e.clientY,
                                  origX: field.x,
                                  origY: field.y,
                                  origW: field.width,
                                  origH: field.height,
                                  pageWidth: pageRect.width,
                                  pageHeight: pageRect.height,
                                };
                              }}
                              title="Resize field"
                              className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 rounded-sm bg-slate-900 border-2 border-white cursor-nwse-resize"
                            />
                          </>
                        )}
                      </div>
                    );
                  });
              }}
            />
          </div>
        </div>

        {/* Right Inspector Sidebar */}
        <aside className="w-full lg:w-96 shrink-0 space-y-4">
          {isEditable ? (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              {/* Step Tabs */}
              <div className="grid grid-cols-3 border-b border-slate-100 bg-slate-50/60 p-1 gap-1">
                {[
                  { id: 'recipients', label: `1. Signers (${doc.recipients.length})` },
                  { id: 'fields', label: `2. Fields (${fields.length})` },
                  { id: 'send', label: doc.isTemplate ? '3. Share' : '3. Send' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id as 'recipients' | 'fields' | 'send')}
                    className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === t.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="p-5">
                {activeTab === 'recipients' && (
                  <div className="space-y-5">
                    <form onSubmit={handleAddRecipient} className="space-y-3">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Add Signer or CC
                      </div>
                      <input
                        type="text"
                        required
                        value={recName}
                        onChange={(e) => setRecName(e.target.value)}
                        placeholder="Recipient full name"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                      />
                      <input
                        type="email"
                        required
                        value={recEmail}
                        onChange={(e) => setRecEmail(e.target.value)}
                        placeholder="recipient@company.com"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={recRole}
                          onChange={(e) => setRecRole(e.target.value as 'SIGNER' | 'CC')}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                        >
                          <option value="SIGNER">Needs to Sign</option>
                          <option value="CC">Receives Copy (CC)</option>
                        </select>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={recOrder}
                          onChange={(e) => setRecOrder(Number(e.target.value) || 1)}
                          title="Signing order"
                          placeholder="Order"
                          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                      >
                        <UserPlusIcon className="h-3.5 w-3.5" />
                        Add Recipient
                      </button>
                    </form>

                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Current Recipients
                      </div>
                      {doc.recipients.length === 0 ? (
                        <p className="text-xs text-slate-400 py-3">No recipients added yet.</p>
                      ) : (
                        doc.recipients.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className="h-3 w-3 rounded-full shrink-0"
                                style={{ backgroundColor: r.color }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {r.name}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {r.email} · {r.role} (#{r.signingOrder})
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveRecipient(r.id)}
                              className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2Icon className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {activeTab === 'fields' && (
                  <div className="space-y-5">
                    {doc.recipients.filter((r) => r.role === 'SIGNER').length === 0 ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 space-y-2">
                        <p className="font-semibold">Add a signer first</p>
                        <p>Fields must be assigned to a signer before placing them on the PDF.</p>
                        <button
                          type="button"
                          onClick={() => setActiveTab('recipients')}
                          className="font-semibold text-amber-900 underline cursor-pointer"
                        >
                          Go to Signers →
                        </button>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1.5">
                            Assign Fields To
                          </label>
                          <select
                            value={activeRecipientId}
                            onChange={(e) => setActiveRecipientId(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium"
                          >
                            {doc.recipients
                              .filter((r) => r.role === 'SIGNER')
                              .map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name} ({r.email})
                                </option>
                              ))}
                          </select>
                        </div>

                        <div>
                          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
                            Click a field, then click on the PDF
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {FIELD_PALETTE.map((item) => {
                              const Icon = item.icon;
                              const active = placingType === item.type;
                              return (
                                <button
                                  key={item.type}
                                  type="button"
                                  onClick={() => setPlacingType(active ? null : item.type)}
                                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all cursor-pointer ${
                                    active
                                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-600'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                                  }`}
                                >
                                  <Icon className="h-4 w-4 text-emerald-600 shrink-0" />
                                  <span>{item.label}</span>
                                </button>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={() => addFieldAt('SIGNATURE', 1, 25, 80)}
                            className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 py-2 text-xs font-medium text-slate-600 hover:border-emerald-400 hover:text-emerald-700 cursor-pointer"
                          >
                            <PlusIcon className="h-3.5 w-3.5" />
                            Quick-drop Signature on Page 1
                          </button>
                        </div>

                        {selectedField && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-800">
                                Selected Field ({selectedField.type})
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setFields((prev) =>
                                    prev.filter((f) => f.id !== selectedField.id)
                                  );
                                  setSelectedFieldId(null);
                                  setDirty(true);
                                }}
                                className="text-xs font-medium text-rose-600 hover:underline cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                            <input
                              type="text"
                              value={selectedField.label}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFields((prev) =>
                                  prev.map((f) =>
                                    f.id === selectedField.id ? { ...f, label: val } : f
                                  )
                                );
                                setDirty(true);
                              }}
                              placeholder="Field label"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedField.required}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setFields((prev) =>
                                    prev.map((f) =>
                                      f.id === selectedField.id ? { ...f, required: checked } : f
                                    )
                                  );
                                  setDirty(true);
                                }}
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              Required field
                            </label>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {activeTab === 'send' && (
                  <div className="space-y-4">
                    {doc.isTemplate ? (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 space-y-2">
                          <div className="text-xs font-semibold text-indigo-900">
                            Public Direct Signing Link
                          </div>
                          <p className="text-xs text-indigo-700">
                            Share this URL anywhere. Anyone who opens it enters their name &amp;
                            email and immediately signs a fresh copy.
                          </p>
                          {doc.directLinkToken && (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  copyLink(
                                    `${window.location.origin}/t/${doc.directLinkToken}`,
                                    'direct'
                                  )
                                }
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
                              >
                                <CopyIcon className="h-3.5 w-3.5" />
                                {copiedToken === 'direct' ? 'Copied Link!' : 'Copy Direct Link'}
                              </button>
                              <Link
                                to={`/t/${doc.directLinkToken}`}
                                className="rounded-lg border border-indigo-200 bg-white p-2 text-indigo-700 hover:bg-indigo-50"
                                title="Open direct signing link"
                              >
                                <ExternalLinkIcon className="h-4 w-4" />
                              </Link>
                            </div>
                          )}
                        </div>
                        <Link
                          to="/templates"
                          className="block w-full text-center rounded-lg border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Back to Templates
                        </Link>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Email Subject
                          </label>
                          <input
                            type="text"
                            value={subjectInput}
                            onChange={(e) => setSubjectInput(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">
                            Message to Signers
                          </label>
                          <textarea
                            rows={4}
                            value={messageInput}
                            onChange={(e) => setMessageInput(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleSendDocument}
                          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                        >
                          <SendIcon className="h-4 w-4" />
                          Send for Signature
                        </button>
                        <p className="text-[11px] text-slate-500 text-center">
                          No SMTP needed — instant shareable links appear right after sending and in
                          your Outbox.
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Sent / Completed Status & Signing Links Panel */
            <div className="space-y-4">
              {doc.status === 'COMPLETED' && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                    <ShieldCheckIcon className="h-5 w-5 text-emerald-600" />
                    Cryptographically Sealed
                  </div>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    All signatures have been flattened into the PDF alongside an official
                    Certificate of Completion.
                  </p>
                  {doc.sealedHash && (
                    <div className="rounded-lg bg-white/80 border border-emerald-200 p-2.5 font-mono text-[10px] text-slate-600 break-all">
                      SHA-384: {doc.sealedHash}
                    </div>
                  )}
                  <div className="flex gap-2">
                    <a
                      href={`/api/documents/${doc.id}/pdf?variant=signed&download=1`}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <DownloadIcon className="h-3.5 w-3.5" />
                      Download PDF
                    </a>
                    <Link
                      to={`/verify?q=${doc.id}`}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                    >
                      Verify
                    </Link>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Recipients &amp; Signing Links
                  </h2>
                  {doc.status === 'PENDING' && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleRemind}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        <BellIcon className="h-3 w-3" />
                        Remind
                      </button>
                      <button
                        type="button"
                        onClick={handleVoid}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <XCircleIcon className="h-3 w-3" />
                        Void
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-2.5">
                  {doc.recipients.map((r) => {
                    const signUrl = `${window.location.origin}/sign/${r.token}`;
                    return (
                      <div
                        key={r.id}
                        className="rounded-xl border border-slate-200 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: r.color }}
                              />
                              <span className="text-xs font-semibold text-slate-900 truncate">
                                {r.name}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{r.email}</div>
                          </div>
                          <RecipientStatusBadge status={r.status} />
                        </div>

                        {r.declineReason && (
                          <div className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
                            Reason: {r.declineReason}
                          </div>
                        )}

                        {r.role === 'SIGNER' && doc.status === 'PENDING' && r.status !== 'SIGNED' && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => copyLink(signUrl, r.token)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              {copiedToken === r.token ? (
                                <>
                                  <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
                                  Copied!
                                </>
                              ) : (
                                <>
                                  <CopyIcon className="h-3.5 w-3.5" />
                                  Copy Link
                                </>
                              )}
                            </button>
                            <Link
                              to={`/sign/${r.token}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              Open
                              <ExternalLinkIcon className="h-3 w-3" />
                            </Link>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Chronological Audit Trail */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <HistoryIcon className="h-3.5 w-3.5" />
              Audit Trail ({doc.auditEvents.length})
            </div>
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {doc.auditEvents.map((ev) => (
                <div key={ev.id} className="relative pl-4 border-l-2 border-slate-200">
                  <div className="text-xs font-semibold text-slate-800">
                    {ev.action.replaceAll('_', ' ')}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {ev.actorName} ({ev.actorEmail})
                  </div>
                  {ev.details && <div className="text-[11px] text-slate-500">{ev.details}</div>}
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {new Date(ev.createdAt).toLocaleString()}
                    {ev.ipAddress ? ` · ${ev.ipAddress}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
