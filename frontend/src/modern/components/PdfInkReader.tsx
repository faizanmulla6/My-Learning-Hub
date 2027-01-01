import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  PenOff,
  PenTool,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface Point {
  x: number;
  y: number;
}

interface InkStroke {
  id?: number;
  color: string;
  width: number;
  points: Point[];
}

interface Props {
  bookId: number;
  pdfUrl?: string;
  pdfUrlAr?: string;
}

const INK_COLORS = ['#2563eb', '#eab308', '#dc2626', '#059669', '#0f172a'];

export function PdfInkReader({ bookId, pdfUrl, pdfUrlAr }: Props) {
  const [edition, setEdition] = useState<'en' | 'ar'>(pdfUrl ? 'en' : 'ar');
  const activeUrl = edition === 'ar' && pdfUrlAr ? pdfUrlAr : pdfUrl || pdfUrlAr || '';

  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [inkMode, setInkMode] = useState(false);
  const [inkColor, setInkColor] = useState('#2563eb');
  const [inkWidth, setInkWidth] = useState(2.5);
  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const drawingRef = useRef<InkStroke | null>(null);

  const redrawStrokes = (list: InkStroke[]) => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of list) {
      if (!s.points || s.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = s.color === '#eab308' ? 0.45 : 0.9;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x * canvas.width, s.points[0].y * canvas.height);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * canvas.width, s.points[i].y * canvas.height);
      }
      ctx.stroke();
      ctx.restore();
    }
  };

  useEffect(() => {
    if (!activeUrl) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setNumPages(0);
    const loadingTask = pdfjsLib.getDocument({ url: activeUrl });
    loadingTask.promise
      .then((doc) => {
        if (cancelled) return;
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        const saved = Number(localStorage.getItem(`mlh.page.${bookId}.${edition}`)) || 1;
        setPage(Math.min(Math.max(saved, 1), doc.numPages));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(String(err?.message || 'Failed to load PDF'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      pdfDocRef.current = null;
      void loadingTask.destroy();
    };
  }, [activeUrl, bookId, edition]);

  useEffect(() => {
    if (numPages > 0) localStorage.setItem(`mlh.page.${bookId}.${edition}`, String(page));
  }, [page, bookId, edition, numPages]);

  useEffect(() => {
    if (!activeUrl) return;
    fetch(`/api/books/${bookId}/ink?edition=${edition}&page=${page}`)
      .then((r) => r.json())
      .then((d) => setStrokes(Array.isArray(d.strokes) ? d.strokes : []))
      .catch(() => setStrokes([]));
  }, [bookId, edition, page, activeUrl]);

  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = pdfCanvasRef.current;
    const inkCanvas = inkCanvasRef.current;
    if (!doc || !canvas || !inkCanvas || numPages === 0) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<unknown> } | null = null;
    doc.getPage(Math.min(Math.max(page, 1), numPages)).then((p) => {
      if (cancelled) return;
      const viewport = p.getViewport({ scale });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      inkCanvas.width = viewport.width;
      inkCanvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderTask = p.render({ canvas, canvasContext: ctx, viewport });
      renderTask.promise
        .then(() => {
          if (!cancelled) redrawStrokes(strokes);
        })
        .catch(() => {
          // ignore cancelled render task errors
        });
    });
    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, scale, numPages]);

  useEffect(() => {
    redrawStrokes(strokes);
  }, [strokes, scale]);

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!inkMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = { color: inkColor, width: inkWidth, points: [getNormPoint(e)] };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!inkMode || !drawingRef.current) return;
    drawingRef.current.points.push(getNormPoint(e));
    redrawStrokes([...strokes, drawingRef.current]);
  };

  const handlePointerUp = async () => {
    const finished = drawingRef.current;
    drawingRef.current = null;
    if (!finished || finished.points.length < 2) return;
    setStrokes((prev) => [...prev, finished]);
    try {
      await fetch(`/api/books/${bookId}/ink`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          edition,
          page_number: page,
          color: finished.color,
          width: finished.width,
          points: finished.points,
        }),
      });
    } catch {
      // Keep locally visible
    }
  };

  const handleClearPage = async () => {
    if (!window.confirm('Clear all ink annotations on this page?')) return;
    try {
      const r = await fetch(`/api/books/${bookId}/ink?edition=${edition}&page=${page}`, { method: 'DELETE' });
      if (r.ok) setStrokes([]);
    } catch {
      // keep existing strokes if delete fails
    }
  };

  if (!activeUrl) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong bg-sunken p-10 text-center">
        <FileText className="mx-auto mb-2 h-8 w-8 text-ink-3" />
        <p className="text-sm font-medium text-ink-2">No PDF attached yet</p>
        <p className="mt-1 text-xs text-ink-3">
          Upload an English or Arabic PDF edition above to read and annotate directly with ink.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2">
        <div className="flex items-center gap-1.5">
          {pdfUrl && pdfUrlAr && (
            <div className="mr-2 flex rounded-lg border border-line bg-sunken p-0.5 text-xs">
              <button
                onClick={() => setEdition('en')}
                className={`rounded-md px-2 py-1 font-medium ${edition === 'en' ? 'bg-surface text-accent-ink shadow-sm' : 'text-ink-2'}`}
              >
                EN
              </button>
              <button
                onClick={() => setEdition('ar')}
                className={`rounded-md px-2 py-1 font-medium ${edition === 'ar' ? 'bg-surface text-accent-ink shadow-sm' : 'text-ink-2'}`}
              >
                AR
              </button>
            </div>
          )}
          <button aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-sunken disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-xs font-semibold tabular-nums text-ink-2">
            {page} / {numPages || '—'}
          </span>
          <button aria-label="Next page"
            disabled={page >= numPages}
            onClick={() => setPage((p) => Math.min(numPages, p + 1))}
            className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-sunken disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setScale((s) => Math.max(0.7, +(s - 0.15).toFixed(2)))}
            className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-sunken"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="text-xs text-ink-2">{Math.round(scale * 100)}%</span>
          <button
            onClick={() => setScale((s) => Math.min(2.2, +(s + 0.15).toFixed(2)))}
            className="rounded-lg border border-line p-1.5 text-ink-2 hover:bg-sunken"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-line" />

          <button
            onClick={() => setInkMode((m) => !m)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              inkMode ? 'bg-accent text-on-accent' : 'border border-line bg-sunken text-ink-2 hover:bg-subtle'
            }`}
          >
            {inkMode ? <PenOff className="h-3.5 w-3.5" /> : <PenTool className="h-3.5 w-3.5" />}
            {inkMode ? 'Stop drawing' : 'Draw or highlight'}
          </button>

          {inkMode && (
            <div className="flex items-center gap-1">
              {INK_COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => {
                    setInkColor(c);
                    setInkWidth(c === '#eab308' ? 12 : 2.5);
                  }}
                  className={`h-5 w-5 rounded-full border-2 ${inkColor === c ? 'border-inverse scale-110' : 'border-surface shadow'}`}
                  style={{ backgroundColor: c }}
                  title={c === '#eab308' ? 'Highlighter' : 'Pen color'}
                />
              ))}
            </div>
          )}

          {strokes.length > 0 && (
            <button
              onClick={handleClearPage}
              className="inline-flex items-center gap-1 rounded-lg border border-bad-line bg-bad-soft px-2 py-1.5 text-xs font-medium text-bad-ink hover:bg-bad-line"
              title="Clear drawings on this page"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear ink
            </button>
          )}
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center rounded-xl border border-line bg-surface py-12 text-sm text-ink-3">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading PDF...
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-bad-line bg-bad-soft p-4 text-xs text-bad-ink">{error}</div>
      )}

      <div className="overflow-auto rounded-xl border border-line bg-subtle p-4">
        <div className="relative mx-auto w-fit shadow-lg">
          <canvas ref={pdfCanvasRef} className="block bg-surface" />
          <canvas
            ref={inkCanvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="absolute inset-0 touch-none"
            style={{ cursor: inkMode ? 'crosshair' : 'default' }}
          />
        </div>
      </div>
    </div>
  );
}
