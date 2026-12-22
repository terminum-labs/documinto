import { PenToolIcon, RotateCcwIcon, TypeIcon, UploadIcon, XIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type SignatureModalProps = {
  open: boolean;
  mode: 'SIGNATURE' | 'INITIALS';
  defaultText: string;
  onClose: () => void;
  onSave: (result: { dataUrl: string; text: string }) => void;
};

const INK_COLORS = [
  { label: 'Obsidian', value: '#0f172a' },
  { label: 'Royal Blue', value: '#1d4ed8' },
  { label: 'Forest', value: '#065f46' },
];

const TYPE_STYLES = [
  { id: 'caveat', label: 'Natural', font: '600 54px "Caveat", cursive', cls: 'font-sig-caveat' },
  {
    id: 'dancing',
    label: 'Classic',
    font: '600 48px "Dancing Script", cursive',
    cls: 'font-sig-dancing',
  },
  { id: 'vibes', label: 'Formal', font: '400 56px "Great Vibes", cursive', cls: 'font-sig-vibes' },
];

export function SignatureModal({
  open,
  mode,
  defaultText,
  onClose,
  onSave,
}: SignatureModalProps) {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState(INK_COLORS[0].value);
  const [typedText, setTypedText] = useState(defaultText);
  const [styleIdx, setStyleIdx] = useState(0);
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [hasDrawn, setHasDrawn] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (open) {
      setTypedText(defaultText);
      setHasDrawn(false);
      setUploadedDataUrl(null);
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
    }
  }, [open, defaultText]);

  if (!open) return null;

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      setHasDrawn(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
    setHasDrawn(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPointRef.current = null;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const renderTypedToPng = (text: string): string => {
    const offscreen = document.createElement('canvas');
    offscreen.width = 640;
    offscreen.height = 180;
    const ctx = offscreen.getContext('2d')!;
    ctx.clearRect(0, 0, offscreen.width, offscreen.height);
    ctx.fillStyle = inkColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = TYPE_STYLES[styleIdx].font;
    ctx.fillText(text.trim(), offscreen.width / 2, offscreen.height / 2 + 4, offscreen.width - 36);
    return offscreen.toDataURL('image/png');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApply = () => {
    if (tab === 'draw') {
      if (!hasDrawn || !canvasRef.current) return;
      onSave({
        dataUrl: canvasRef.current.toDataURL('image/png'),
        text: defaultText || 'Signed',
      });
      onClose();
      return;
    }

    if (tab === 'type') {
      if (!typedText.trim()) return;
      onSave({
        dataUrl: renderTypedToPng(typedText),
        text: typedText.trim(),
      });
      onClose();
      return;
    }

    if (tab === 'upload' && uploadedDataUrl) {
      onSave({
        dataUrl: uploadedDataUrl,
        text: defaultText || 'Signed',
      });
      onClose();
    }
  };

  const canApply =
    (tab === 'draw' && hasDrawn) ||
    (tab === 'type' && typedText.trim().length > 0) ||
    (tab === 'upload' && Boolean(uploadedDataUrl));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {mode === 'INITIALS' ? 'Adopt Your Initials' : 'Adopt Your Signature'}
            </h2>
            <p className="text-xs text-slate-500">
              Draw, type, or upload to embed directly into the PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex border-b border-slate-100 px-6 pt-3 gap-2">
          {[
            { id: 'draw', label: 'Draw', icon: PenToolIcon },
            { id: 'type', label: 'Type', icon: TypeIcon },
            { id: 'upload', label: 'Upload', icon: UploadIcon },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as 'draw' | 'type' | 'upload')}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}

          {tab !== 'upload' && (
            <div className="ml-auto flex items-center gap-1.5 pb-2">
              {INK_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  onClick={() => setInkColor(c.value)}
                  style={{ backgroundColor: c.value }}
                  className={`h-4.5 w-4.5 rounded-full cursor-pointer transition-transform ${
                    inkColor === c.value ? 'ring-2 ring-offset-2 ring-emerald-500 scale-110' : ''
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        <div className="p-6">
          {tab === 'draw' && (
            <div>
              <div className="relative rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 overflow-hidden">
                <canvas
                  ref={canvasRef}
                  width={680}
                  height={220}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="w-full h-44 touch-none cursor-crosshair block"
                />
                {!hasDrawn && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
                    Sign here with mouse, trackpad, or touch
                  </div>
                )}
                <div className="pointer-events-none absolute bottom-5 left-6 right-6 border-b border-slate-300/80" />
              </div>
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  <RotateCcwIcon className="h-3.5 w-3.5" />
                  Clear pad
                </button>
              </div>
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-4">
              <input
                type="text"
                value={typedText}
                onChange={(e) => setTypedText(e.target.value)}
                placeholder={mode === 'INITIALS' ? 'Type your initials' : 'Type your full name'}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />

              <div className="grid grid-cols-3 gap-2">
                {TYPE_STYLES.map((style, idx) => (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setStyleIdx(idx)}
                    className={`rounded-xl border p-3 text-center transition-all cursor-pointer ${
                      styleIdx === idx
                        ? 'border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div
                      className={`${style.cls} truncate text-2xl leading-tight`}
                      style={{ color: inkColor }}
                    >
                      {typedText.trim() || 'Signature'}
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-slate-500">{style.label}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-4">
              <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 py-10 px-4 text-center hover:border-emerald-400 cursor-pointer transition-colors">
                <UploadIcon className="h-7 w-7 text-slate-400 mb-2" />
                <span className="text-sm font-medium text-slate-700">
                  Choose a PNG or JPG signature image
                </span>
                <span className="text-xs text-slate-400 mt-0.5">Transparent PNG recommended</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              {uploadedDataUrl && (
                <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white p-4">
                  <img
                    src={uploadedDataUrl}
                    alt="Uploaded signature preview"
                    className="max-h-24 object-contain"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-6 py-4">
          <p className="text-[11px] text-slate-500">
            By clicking Apply, you agree this electronic signature is legally binding.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={handleApply}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
