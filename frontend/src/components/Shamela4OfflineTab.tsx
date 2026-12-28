import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  HardDrive,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';

interface Category {
  folder: string;
  label: string;
}

interface RemoteBook {
  book_id: number | string;
  path: string;
  title: string;
  category: string;
}

interface OfflineBook {
  book_id: string;
  title_ar: string;
  author_ar: string;
  category_ar: string;
  page_count: number;
  size_kb: number;
}

interface ReaderState {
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
  onSendToHifz: (title: string, arabicText: string) => void;
  notify: (msg: string) => void;
}

export function Shamela4OfflineTab({ onSendToHifz, notify }: Props) {
  const [cats, setCats] = useState<Category[]>([]);
  const [activeCat, setActiveCat] = useState('');
  const [remoteBooks, setRemoteBooks] = useState<RemoteBook[]>([]);
  const [q, setQ] = useState('');
  const [loadingList, setLoadingList] = useState(false);
  const [downloadingPath, setDownloadingPath] = useState('');

  const [offlineBooks, setOfflineBooks] = useState<OfflineBook[]>([]);
  const [reader, setReader] = useState<ReaderState | null>(null);
  const [bookSearch, setBookSearch] = useState('');

  const loadOffline = async () => {
    try {
      const res = await fetch('/api/sources/shamela4/offline');
      const data = await res.json();
      setOfflineBooks(Array.isArray(data.books) ? data.books : []);
    } catch {
      setOfflineBooks([]);
    }
  };

  useEffect(() => {
    void loadOffline();
    fetch('/api/sources/shamela4/categories')
      .then((r) => r.json())
      .then((d) => {
        const list: Category[] = Array.isArray(d.categories) ? d.categories : [];
        setCats(list);
        if (list.length > 0) setActiveCat(list[0].folder);
      })
      .catch(() => {});
  }, []);

  const searchRemote = async (folder = activeCat, query = q) => {
    if (!folder) return;
    setLoadingList(true);
    try {
      const params = new URLSearchParams({ category: folder });
      if (query.trim()) params.set('q', query.trim());
      const res = await fetch(`/api/sources/shamela4/books?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load books');
      setRemoteBooks(Array.isArray(data.books) ? data.books : []);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    if (activeCat) void searchRemote(activeCat, '');
  }, [activeCat]);

  const handleDownload = async (b: RemoteBook) => {
    setDownloadingPath(b.path);
    try {
      const res = await fetch('/api/sources/shamela4/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: b.path }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Download failed');
      notify(`Downloaded "${data.book.title_ar}" (${data.book.size_kb} KB, ${data.book.page_count} pages)`);
      await loadOffline();
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setDownloadingPath('');
    }
  };

  const openOfflineBook = async (bookId: string, page = 0, pageId?: number, search?: string) => {
    const params = new URLSearchParams({ page: String(page) });
    if (pageId) params.set('page_id', String(pageId));
    if (search && search.trim()) params.set('q', search.trim());
    const res = await fetch(`/api/sources/shamela4/offline/${encodeURIComponent(bookId)}?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'Could not open book');
      return;
    }
    setReader(data);
  };

  const deleteOffline = async (bookId: string) => {
    await fetch(`/api/sources/shamela4/offline/${encodeURIComponent(bookId)}`, { method: 'DELETE' });
    if (reader?.book_id === bookId) setReader(null);
    await loadOffline();
    notify('Removed offline book.');
  };

  if (reader) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setReader(null)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div dir="rtl" className="truncate text-base font-bold text-slate-900" style={{ fontFamily: 'var(--font-hadith-arabic)' }}>
                {reader.title_ar}
              </div>
              <div className="text-xs text-slate-500">
                {reader.author_ar} • {reader.category_ar} • Page {reader.page_index + 1} / {reader.total_pages}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void openOfflineBook(reader.book_id, reader.page_index, undefined, bookSearch);
              }}
              className="flex gap-1"
            >
              <input
                dir="rtl"
                value={bookSearch}
                onChange={(e) => setBookSearch(e.target.value)}
                placeholder="بحث داخل الكتاب..."
                className="w-40 rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
              />
              <button type="submit" className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white">
                <Search className="h-3.5 w-3.5" />
              </button>
            </form>
            <button
              disabled={reader.page_index <= 0}
              onClick={() => void openOfflineBook(reader.book_id, reader.page_index - 1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              disabled={reader.page_index >= reader.total_pages - 1}
              onClick={() => void openOfflineBook(reader.book_id, reader.page_index + 1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            {reader.page?.body && (
              <button
                onClick={() => onSendToHifz(reader.title_ar, reader.page!.body.slice(0, 1000))}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                + Send to Hifz
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* TOC + Search Hits */}
          <div className="space-y-3 lg:col-span-4">
            {reader.hits.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                <div className="text-xs font-bold text-amber-900">Search Hits ({reader.hits.length})</div>
                <div className="max-h-52 space-y-1.5 overflow-y-auto">
                  {reader.hits.map((h) => (
                    <button
                      key={h.index}
                      onClick={() => void openOfflineBook(reader.book_id, h.index)}
                      className="w-full rounded-lg border border-amber-200 bg-white p-2 text-right text-xs hover:bg-amber-50"
                      dir="rtl"
                    >
                      <div className="font-bold text-amber-800">ص {h.page_num}</div>
                      <div className="line-clamp-2 text-slate-700">{h.snippet}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 text-xs font-bold text-slate-700">Table of Contents ({reader.toc.length})</div>
              <div className="max-h-[460px] space-y-1 overflow-y-auto">
                {reader.toc.length === 0 ? (
                  <p className="text-xs text-slate-400">No TOC entries.</p>
                ) : (
                  reader.toc.map((t, i) => (
                    <button
                      key={`${t.page_id}-${i}`}
                      onClick={() => void openOfflineBook(reader.book_id, 0, t.page_id)}
                      dir="rtl"
                      className="w-full rounded-lg px-2 py-1.5 text-right text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                    >
                      {t.title}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Page Body */}
          <div className="lg:col-span-8">
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <pre
                dir="rtl"
                lang="ar"
                className="min-h-[420px] whitespace-pre-wrap text-right text-slate-900"
                style={{ fontFamily: 'var(--font-hadith-arabic)', fontSize: '1.25rem', lineHeight: 2.25 }}
              >
                {reader.page?.body || 'Empty page.'}
              </pre>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Downloaded Offline Shelf */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
          <HardDrive className="h-4 w-4 text-emerald-600" />
          My Downloaded Offline Books ({offlineBooks.length})
        </div>
        {offlineBooks.length === 0 ? (
          <p className="text-xs text-slate-600">
            No offline books downloaded yet. Pick any single book below (~0.5–3 MB each) to read completely offline — no 20 GB download required.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {offlineBooks.map((b) => (
              <div key={b.book_id} className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-white p-3.5">
                <div>
                  <div dir="rtl" className="text-sm font-bold text-slate-900" style={{ fontFamily: 'var(--font-hadith-arabic)' }}>
                    {b.title_ar}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">
                    {b.author_ar} • {b.page_count} pages • {b.size_kb} KB
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    onClick={() => void openOfflineBook(b.book_id, 0)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <BookOpen className="h-3.5 w-3.5" /> Read Offline
                  </button>
                  <button
                    onClick={() => void deleteOffline(b.book_id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete offline copy"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Browse HuggingFace Shamela4_Full_DB Per-Book */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void searchRemote(activeCat, q);
        }}
        className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4"
      >
        <select
          value={activeCat}
          onChange={(e) => setActiveCat(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
        >
          {cats.map((c) => (
            <option key={c.folder} value={c.folder}>{c.label}</option>
          ))}
        </select>
        <input
          dir="rtl"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter books in this category (Arabic title or ID)..."
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={loadingList}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {loadingList ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Filter
        </button>
      </form>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {remoteBooks.map((b) => {
          const isSaved = offlineBooks.some((ob) => String(ob.book_id) === String(b.book_id));
          const isDownloading = downloadingPath === b.path;
          return (
            <div key={b.path} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                    ID #{b.book_id}
                  </span>
                  {isSaved && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                      Offline Ready
                    </span>
                  )}
                </div>
                <div dir="rtl" className="text-right text-sm font-bold text-slate-900" style={{ fontFamily: 'var(--font-hadith-arabic)' }}>
                  {b.title}
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                {isSaved ? (
                  <button
                    onClick={() => void openOfflineBook(String(b.book_id), 0)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <BookOpen className="h-3.5 w-3.5" /> Read Offline
                  </button>
                ) : (
                  <button
                    disabled={!!downloadingPath}
                    onClick={() => void handleDownload(b)}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                  >
                    {isDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    {isDownloading ? 'Downloading...' : 'Download Offline'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
