import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  List,
  Minus,
  Plus,
  Search,
} from 'lucide-react';
import {
  READER_THEMES,
  getReaderTheme,
  getStoredReaderTheme,
  setStoredReaderTheme,
  type ReaderThemeId,
} from '../readerTheme';

export interface OfflineReaderState {
  book_id: string;
  title_ar: string;
  author_ar: string;
  category_ar: string;
  total_pages: number;
  page_index: number;
  page: { page_id: number; page_num: number; part?: string | null; body: string } | null;
  toc: { page_id: number; title: string }[];
  hits: { index: number; page_num: number; snippet: string }[];
}

interface Props {
  bookId: string;
  onBack: () => void;
  onSendToHifz?: (title: string, arabicText: string) => void;
  notify?: (msg: string) => void;
}

export function OfflineBookReader({ bookId, onBack, onSendToHifz, notify }: Props) {
  const [reader, setReader] = useState<OfflineReaderState | null>(null);
  const [loading, setLoading] = useState(true);
  const [bookSearch, setBookSearch] = useState('');
  const [showToc, setShowToc] = useState(true);
  const [fontScale, setFontScale] = useState(1.28);
  const [themeId, setThemeId] = useState<ReaderThemeId>(() => getStoredReaderTheme());
  const [errorMsg, setErrorMsg] = useState('');
  const reqIdRef = useRef(0);

  const theme = getReaderTheme(themeId);
  const accentTextColor = theme.id === 'emerald' || theme.id === 'night' ? '#1b1406' : '#ffffff';

  const openPage = async (page = 0, pageId?: number, search?: string) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (pageId) params.set('page_id', String(pageId));
      if (search && search.trim()) params.set('q', search.trim());
      const res = await fetch(`/api/sources/shamela4/offline/${encodeURIComponent(bookId)}?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not open book.');
      if (reqId === reqIdRef.current) setReader(data);
    } catch (err) {
      if (reqId === reqIdRef.current) {
        const msg = (err as Error).message;
        setErrorMsg(msg);
        notify?.(msg);
      }
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    void openPage(0);
  }, [bookId]);

  const changeTheme = (id: ReaderThemeId) => {
    setThemeId(id);
    setStoredReaderTheme(id);
  };

  return (
    <div
      className="space-y-4 rounded-2xl p-4 transition-colors"
      style={{ backgroundColor: theme.bg, color: theme.text }}
    >
      {/* Top Reader Toolbar (Turath.io inspired) */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
        style={{ backgroundColor: theme.surface, borderColor: theme.border }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border p-2 transition hover:opacity-80"
            style={{ borderColor: theme.border, color: theme.text }}
            title="Back to Books Library"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1
              dir="rtl"
              lang="ar"
              className="truncate text-lg font-bold"
              style={{ fontFamily: 'var(--font-hadith-arabic)', color: theme.text }}
            >
              {reader?.title_ar || 'Loading…'}
            </h1>
            {reader && (
              <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: theme.muted }}>
                <span dir="rtl">{reader.author_ar}</span>
                <span>·</span>
                <span dir="rtl">{reader.category_ar}</span>
                <span>·</span>
                <span dir="ltr">
                  Page {reader.page_index + 1} of {reader.total_pages}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Reading Theme Swatches */}
          <div
            className="flex items-center gap-1 rounded-full border px-2 py-1"
            style={{ borderColor: theme.border }}
            title="Book reading color theme"
          >
            {READER_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => changeTheme(t.id)}
                title={t.name}
                className="h-4 w-4 rounded-full border transition-transform hover:scale-110"
                style={{
                  backgroundColor: t.surface,
                  borderColor: themeId === t.id ? theme.accent : '#94a3b8',
                  boxShadow: themeId === t.id ? `0 0 0 2px ${theme.accent}` : undefined,
                }}
              />
            ))}
          </div>

          {/* Font Size */}
          <div
            className="flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-xs"
            style={{ borderColor: theme.border, color: theme.text }}
          >
            <button type="button" onClick={() => setFontScale((s) => Math.max(0.95, Number((s - 0.1).toFixed(2))))} className="p-1" title="Smaller text">
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-9 text-center font-mono-ts text-[11px]">{Math.round(fontScale * 100)}%</span>
            <button type="button" onClick={() => setFontScale((s) => Math.min(2.0, Number((s + 0.1).toFixed(2))))} className="p-1" title="Larger text">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Toggle TOC */}
          <button
            type="button"
            onClick={() => setShowToc((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
            style={{ borderColor: theme.border, color: showToc ? theme.accent : theme.muted }}
          >
            <List className="h-3.5 w-3.5" /> Index
          </button>

          {/* In-book search */}
          {reader && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void openPage(reader.page_index, undefined, bookSearch);
              }}
              className="flex gap-1"
            >
              <input
                dir="rtl"
                value={bookSearch}
                onChange={(e) => setBookSearch(e.target.value)}
                placeholder="بحث في الكتاب..."
                className="w-36 rounded-lg border px-2.5 py-1 text-xs outline-none"
                style={{ backgroundColor: theme.bg, borderColor: theme.border, color: theme.text }}
              />
              <button
                type="submit"
                className="rounded-lg px-2.5 py-1 text-xs font-semibold"
                style={{ backgroundColor: theme.accent, color: accentTextColor }}
                aria-label="Search book"
              >
                <Search className="h-3.5 w-3.5" />
              </button>
            </form>
          )}

          {reader?.page?.body && onSendToHifz && (
            <button
              type="button"
              onClick={() => onSendToHifz(reader.title_ar, reader.page!.body.slice(0, 1000))}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold"
              style={{ backgroundColor: theme.accent, color: accentTextColor }}
            >
              + Send to Hifz
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Main Reader Grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        {showToc && reader && (
          <div className="space-y-3 lg:col-span-4 xl:col-span-3">
            {reader.hits.length > 0 && (
              <div
                className="space-y-2 rounded-xl border p-3"
                style={{ backgroundColor: theme.surface, borderColor: theme.accent }}
              >
                <div className="text-xs font-bold" style={{ color: theme.accent }}>
                  Search Hits ({reader.hits.length})
                </div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto">
                  {reader.hits.map((h) => (
                    <button
                      key={h.index}
                      type="button"
                      onClick={() => void openPage(h.index)}
                      dir="rtl"
                      className="w-full rounded-lg border p-2 text-right text-xs transition hover:opacity-85"
                      style={{ backgroundColor: theme.bg, borderColor: theme.border, color: theme.text }}
                    >
                      <div className="font-bold" style={{ color: theme.accent }}>ص {h.page_num}</div>
                      <div className="app-arabic-body line-clamp-2 !text-sm">{h.snippet}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div
              className="rounded-xl border p-3"
              style={{ backgroundColor: theme.surface, borderColor: theme.border }}
            >
              <div className="mb-2 text-xs font-bold" style={{ color: theme.muted }}>
                Table of Contents ({reader.toc.length})
              </div>
              <div className="max-h-[540px] space-y-1 overflow-y-auto">
                {reader.toc.length === 0 ? (
                  <p className="text-xs" style={{ color: theme.muted }}>No TOC entries.</p>
                ) : (
                  reader.toc.map((t, i) => (
                    <button
                      key={`${t.page_id}-${i}`}
                      type="button"
                      onClick={() => void openPage(0, t.page_id)}
                      dir="rtl"
                      className="app-arabic-body w-full rounded-lg px-2.5 py-1.5 text-right !text-sm transition hover:opacity-80"
                      style={{ color: theme.text }}
                    >
                      {t.title}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Turath-Style Centered Book Page */}
        <div className={showToc ? 'lg:col-span-8 xl:col-span-9' : 'lg:col-span-12'}>
          <div
            className="mx-auto max-w-3xl rounded-2xl border px-7 py-8 shadow-sm sm:px-10 sm:py-10"
            style={{ backgroundColor: theme.surface, borderColor: theme.border }}
          >
            {loading || !reader ? (
              <div className="py-24 text-center text-sm" style={{ color: theme.muted }}>
                Loading page…
              </div>
            ) : (
              <>
                <div
                  className="mb-6 flex items-center justify-between border-b pb-3 text-xs"
                  style={{ borderColor: theme.border, color: theme.muted }}
                >
                  <span dir="ltr">
                    {reader.page?.part ? `Part ${reader.page.part} · ` : ''}
                    Page {reader.page?.page_num ?? reader.page_index + 1} / {reader.total_pages}
                  </span>
                  <span dir="rtl" className="font-semibold" style={{ fontFamily: 'var(--font-hadith-arabic)' }}>
                    {reader.title_ar}
                  </span>
                </div>

                <div
                  dir="rtl"
                  lang="ar"
                  className="min-h-[460px] whitespace-pre-wrap text-right"
                  style={{
                    fontFamily: 'var(--font-hadith-arabic)',
                    fontSize: `${fontScale}rem`,
                    lineHeight: 2.35,
                    color: theme.text,
                  }}
                >
                  {reader.page?.body || 'Empty page.'}
                </div>

                <div
                  className="mt-8 flex items-center justify-between border-t pt-4"
                  style={{ borderColor: theme.border }}
                >
                  <button
                    type="button"
                    disabled={reader.page_index <= 0}
                    onClick={() => void openPage(reader.page_index - 1)}
                    className="inline-flex items-center gap-1 rounded-lg border px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                    style={{ borderColor: theme.border, color: theme.text }}
                  >
                    <ChevronLeft className="h-4 w-4" /> Previous Page
                  </button>
                  <span className="font-mono-ts text-xs" style={{ color: theme.muted }}>
                    {reader.page_index + 1} / {reader.total_pages}
                  </span>
                  <button
                    type="button"
                    disabled={reader.page_index >= reader.total_pages - 1}
                    onClick={() => void openPage(reader.page_index + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40"
                    style={{ borderColor: theme.border, color: theme.text }}
                  >
                    Next Page <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
