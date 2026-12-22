import type { PDFDocumentProxy } from 'pdfjs-dist';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { pdfjsLib } from '../lib/pdf-worker';

type PdfViewerProps = {
  pdfUrl: string;
  scale?: number;
  renderPageOverlay?: (pageNumber: number, pageRect: { width: number; height: number }) => ReactNode;
  onPageClick?: (pageNumber: number, xPct: number, yPct: number) => void;
  onLoaded?: (pageCount: number) => void;
};

export function PdfDocumentViewer({
  pdfUrl,
  scale = 1.25,
  renderPageOverlay,
  onPageClick,
  onLoaded,
}: PdfViewerProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const loadingTask = pdfjsLib.getDocument({
      url: pdfUrl,
      withCredentials: true,
    });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          doc.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
        onLoaded?.(doc.numPages);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[PdfViewer] load error:', err);
        setError('Could not render PDF document.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      loadingTask.destroy();
    };
  }, [pdfUrl]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-500">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
        <p className="mt-3 text-sm">Loading PDF document…</p>
      </div>
    );
  }

  if (error || !pdfDoc) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700">
        {error || 'Unable to display PDF.'}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6">
      {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNumber) => (
        <PdfSinglePage
          key={`${pdfUrl}-p${pageNumber}`}
          pdfDoc={pdfDoc}
          pageNumber={pageNumber}
          scale={scale}
          renderOverlay={renderPageOverlay}
          onPageClick={onPageClick}
        />
      ))}
    </div>
  );
}

function PdfSinglePage({
  pdfDoc,
  pageNumber,
  scale,
  renderOverlay,
  onPageClick,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  renderOverlay?: (pageNumber: number, pageRect: { width: number; height: number }) => ReactNode;
  onPageClick?: (pageNumber: number, xPct: number, yPct: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({ width: 0, height: 0 });

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    pdfDoc.getPage(pageNumber).then((page) => {
      if (cancelled || !canvasRef.current) return;

      const viewport = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      setSize({ width: viewport.width, height: viewport.height });

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTask = page.render({ canvas, canvasContext: ctx, viewport });
      renderTask.promise.catch(() => {
        // ignore cancelled render
      });
    });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale]);

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onPageClick || !containerRef.current) return;
    // Ignore clicks originating inside field overlays
    if ((e.target as HTMLElement).closest('[data-field-overlay="true"]')) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    onPageClick(pageNumber, xPct, yPct);
  };

  return (
    <div className="flex flex-col items-center">
      <div
        ref={containerRef}
        data-pdf-page={pageNumber}
        onClick={handleClick}
        style={{
          width: size.width ? `${size.width}px` : undefined,
          height: size.height ? `${size.height}px` : undefined,
        }}
        className="relative bg-white shadow-md ring-1 ring-slate-200/90 rounded-sm overflow-hidden select-none"
      >
        <canvas ref={canvasRef} className="block" />
        {size.width > 0 && (
          <div className="absolute inset-0 pointer-events-none">
            {renderOverlay?.(pageNumber, size)}
          </div>
        )}
      </div>
      <span className="mt-2 text-[11px] font-medium text-slate-400">Page {pageNumber}</span>
    </div>
  );
}
