import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Library,
  Loader2,
  Search,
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

interface OfflineBookBrief {
  book_id: string;
}

interface Props {
  onSendToHifz: (title: string, arabicText: string) => void;
  onGoBooks?: () => void;
  notify: (msg: string) => void;
}

export function Shamela4OfflineTab({ onGoBooks, notify }: Props) {
  const [cats, setCats] = useState<Category[]>([]);
  const [activeCat, setActiveCat] = useState('');
  const [remoteBooks, setRemoteBooks] = useState<RemoteBook[]>([]);
  const [q, setQ] = useState('');
  const [loadingList, setLoadingList] = useState(false);
  const [downloadingPath, setDownloadingPath] = useState('');
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const loadSavedIds = async () => {
    try {
      const res = await fetch('/api/sources/shamela4/offline');
      const data = await res.json();
      const list: OfflineBookBrief[] = Array.isArray(data.books) ? data.books : [];
      setSavedIds(new Set(list.map((b) => String(b.book_id))));
    } catch {
      setSavedIds(new Set());
    }
  };

  useEffect(() => {
    void loadSavedIds();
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

  const handleSendToLibrary = async (b: RemoteBook) => {
    setDownloadingPath(b.path);
    try {
      const res = await fetch('/api/sources/shamela4/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: b.path }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Download failed');
      notify(`Sent "${data.book.title_ar}" to Books Library (${data.book.page_count} pages)!`);
      await loadSavedIds();
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setDownloadingPath('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
        <span>
          Browse the 8,500+ Shamela4 catalog and click <strong>Send to Books Library</strong> to save any book offline (~0.5–3 MB each). All saved books appear inside <strong>Books Library</strong>.
        </span>
        {onGoBooks && (
          <button
            type="button"
            onClick={onGoBooks}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Library className="h-3.5 w-3.5" /> Open Books Library
          </button>
        )}
      </div>

      {/* Category + Search */}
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
          dir="rtl"
          className="app-arabic-body rounded-lg border border-slate-300 px-3 py-2 !text-sm"
        >
          {cats.map((c) => (
            <option key={c.folder} value={c.folder}>{c.label}</option>
          ))}
        </select>
        <input
          dir="rtl"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث باسم الكتاب أو الرقم..."
          className="app-arabic-body flex-1 rounded-lg border border-slate-300 px-3 py-2 !text-sm"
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

      {/* Catalog Grid */}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {remoteBooks.map((b) => {
          const isSaved = savedIds.has(String(b.book_id));
          const isDownloading = downloadingPath === b.path;
          return (
            <div key={b.path} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition hover:border-blue-300">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono-ts text-[10px] font-semibold text-slate-600">
                    ID #{b.book_id}
                  </span>
                  {isSaved && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> In Books Library
                    </span>
                  )}
                </div>
                <div dir="rtl" lang="ar" className="app-hadith-arabic text-right font-bold text-slate-900 !text-lg !leading-relaxed">
                  {b.title}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {isSaved ? (
                  onGoBooks ? (
                    <button
                      type="button"
                      onClick={onGoBooks}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      <Library className="h-3.5 w-3.5" /> Open in Books Library
                    </button>
                  ) : null
                ) : (
                  <button
                    type="button"
                    disabled={!!downloadingPath}
                    onClick={() => void handleSendToLibrary(b)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isDownloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    {isDownloading ? 'Downloading…' : '+ Send to Books Library'}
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
