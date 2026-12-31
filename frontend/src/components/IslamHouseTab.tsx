import { useEffect, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FolderTree,
  Headphones,
  Loader2,
  Sparkles,
  User,
  Users,
  Video,
  X,
} from 'lucide-react';

interface IHType {
  block_name: string;
  items_count: number;
}

interface IHAttachment {
  order?: number;
  size?: string;
  extension_type?: string;
  description?: string;
  url: string;
}

interface IHAuthorRef {
  id: number;
  title?: string | null;
  kind?: string;
}

interface IHItem {
  id: number;
  title: string;
  type: string;
  description?: string;
  full_description?: string;
  source_language?: string;
  translation_language?: string;
  translated_language?: string;
  image?: string;
  hits?: number;
  num_attachments?: number;
  prepared_by?: IHAuthorRef[];
  attachments?: IHAttachment[];
  locales?: string[];
}

interface IHCategory {
  id: number;
  title: string;
  items_count?: number;
  sub_categories?: IHCategory[];
}

interface IHAuthor {
  id: number;
  title: string;
  items_count?: number;
  description?: string;
}

interface YemenScholar {
  id: string;
  title: string;
  en: string;
  ar: string;
  ur: string;
  site_url: string;
  domain: string;
  extra_url?: string;
  extra_label?: string;
  note?: string;
}

interface IHLang {
  code: string;
  native?: string;
  dir?: 'rtl' | 'ltr';
  script?: string;
}

interface Props {
  notify: (msg: string) => void;
}

const TYPE_LABELS: Record<string, string> = {
  showall: 'All Types',
  books: 'Books',
  videos: 'Videos',
  audios: 'Audios',
  articles: 'Articles',
  fatwa: 'Fatwas',
  khotab: 'Khutbahs',
  poster: 'Posters',
  favorites: 'Favorites',
  programsv: 'Programs',
  apps: 'Apps',
};

const QUICK_LANGS = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
  { code: 'ur', label: 'اردو' },
  { code: 'roman', label: 'Roman Urdu' },
];

function isRtlLangCode(code: string): boolean {
  return ['ar', 'ur', 'fa', 'ps', 'he', 'ug', 'ku', 'sd'].includes((code || '').toLowerCase());
}

function langBodyClass(code: string): string {
  const c = (code || '').toLowerCase();
  if (c === 'ur') return 'app-urdu-body text-right';
  if (c === 'ar') return 'app-arabic-body text-right';
  return 'app-body-text text-left';
}

function isAudioUrl(att: IHAttachment): boolean {
  return /^(mp3|ogg|m4a|wav|aac)$/i.test(att.extension_type || '') || /\.(mp3|ogg|m4a|wav)(\?|$)/i.test(att.url || '');
}

function isVideoUrl(att: IHAttachment): boolean {
  return /^(mp4|webm)$/i.test(att.extension_type || '') || /\.(mp4|webm)(\?|$)/i.test(att.url || '');
}

function typeBadgeClass(t: string): string {
  if (t === 'books') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (t === 'videos') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (t === 'audios') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (t === 'fatwa') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (t === 'articles') return 'bg-sky-50 text-sky-700 border-sky-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function IslamHouseTab({ notify }: Props) {
  const [view, setView] = useState<'authors' | 'categories' | 'browse' | 'latest' | 'highlights' | 'quran'>('authors');
  const [lang, setLang] = useState('en');
  const [slang, setSlang] = useState('showall');
  const [salafiOnly, setSalafiOnly] = useState(true);
  const [itemType, setItemType] = useState('books');
  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  const [languages, setLanguages] = useState<IHLang[]>([]);
  const [types, setTypes] = useState<IHType[]>([]);
  const [items, setItems] = useState<IHItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Categories
  const [categories, setCategories] = useState<IHCategory[]>([]);
  const [selectedCat, setSelectedCat] = useState<{ id: number; title: string } | null>(null);

  // Authors
  const [authors, setAuthors] = useState<IHAuthor[]>([]);
  const [yemenScholars, setYemenScholars] = useState<YemenScholar[]>([]);
  const [authorPage, setAuthorPage] = useState(1);
  const [authorTotalPages, setAuthorTotalPages] = useState(1);
  const [selectedAuthor, setSelectedAuthor] = useState<{ id: number; title: string } | null>(null);

  // Quran Recitations
  const [quranCats, setQuranCats] = useState<Array<{ id: number; title: string }>>([]);
  const [quranCatId, setQuranCatId] = useState<number | null>(null);
  const [reciters, setReciters] = useState<IHAuthor[]>([]);
  const [selectedReciter, setSelectedReciter] = useState<{ id: number; title: string } | null>(null);
  const [recitations, setRecitations] = useState<Array<{ id: number; title: string }>>([]);
  const [activeRecitation, setActiveRecitation] = useState<IHItem | null>(null);

  // Item detail modal
  const [detail, setDetail] = useState<IHItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const apiLang = lang === 'roman' ? 'en' : lang;
  const isRtl = isRtlLangCode(apiLang);
  const textCls = langBodyClass(apiLang);

  // Load languages once
  useEffect(() => {
    fetch('/api/sources/islamhouse/languages')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.languages)) setLanguages(d.languages);
      })
      .catch(() => {});
  }, []);

  // Load content types whenever language changes
  useEffect(() => {
    fetch(`/api/sources/islamhouse/types?lang=${encodeURIComponent(apiLang)}&slang=${encodeURIComponent(slang === 'showall' ? apiLang : slang)}`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.types)) setTypes(d.types);
      })
      .catch(() => {});
  }, [apiLang, slang]);

  // Fetch main items (browse / latest / category / author)
  const loadItems = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const sp = new URLSearchParams({
        lang: apiLang,
        slang: slang === 'showall' ? apiLang : slang,
        type: itemType,
        page: String(targetPage),
        limit: '18',
      });
      if (view === 'highlights') {
        const r = await fetch(`/api/sources/islamhouse/highlights?lang=${encodeURIComponent(apiLang)}&slang=${encodeURIComponent(apiLang)}`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Failed to load highlights.');
        const list = Array.isArray(d.data) ? d.data : [];
        setItems(list);
        setTotalPages(1);
        setTotalItems(list.length);
        return;
      }
      if (view === 'latest') {
        sp.set('mode', 'latest');
        sp.set('period', period);
      } else if (view === 'categories' && selectedCat) {
        sp.set('mode', 'category');
        sp.set('category_id', String(selectedCat.id));
      } else if (view === 'authors' && selectedAuthor) {
        sp.set('mode', 'author');
        sp.set('author_id', String(selectedAuthor.id));
      } else if (salafiOnly) {
        // Default Browse to Islamic Creed (Aqeedah) when Salafi-only mode is active
        sp.set('mode', 'category');
        sp.set('category_id', '192525');
      } else {
        sp.set('mode', 'browse');
      }
      const r = await fetch(`/api/sources/islamhouse/items?${sp.toString()}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to load IslamHouse items.');
      const payload = d.data || {};
      const list = Array.isArray(payload.data) ? payload.data : [];
      const links = payload.links || {};
      setItems(list);
      setTotalPages(Math.max(1, Number(links.pages_number || 1)));
      setTotalItems(Number(links.total_items || list.length));
    } catch (err) {
      const msg = (err as Error).message;
      setError(msg);
      notify(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (view === 'categories' && !selectedCat) return;
    if (view === 'authors' && !selectedAuthor) return;
    if (view === 'quran') return;
    void loadItems(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, apiLang, slang, salafiOnly, itemType, period, page, selectedCat, selectedAuthor]);

  // Load categories tree
  useEffect(() => {
    if (view !== 'categories') return;
    setLoading(true);
    setError('');
    fetch(`/api/sources/islamhouse/categories?lang=${encodeURIComponent(apiLang)}&salafi_only=${salafiOnly ? '1' : '0'}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d.error || 'Failed to load categories.');
        const subs = d.tree?.sub_categories || [];
        setCategories(Array.isArray(subs) ? subs : []);
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
  }, [view, apiLang, salafiOnly]);

  // Load authors list (+ Yemen Salafi scholars official sites)
  useEffect(() => {
    if (view !== 'authors' || selectedAuthor) return;
    setLoading(true);
    setError('');
    fetch(`/api/sources/islamhouse/authors?lang=${encodeURIComponent(apiLang)}&salafi_only=${salafiOnly ? '1' : '0'}&page=${authorPage}&limit=24`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d.error || 'Failed to load authors.');
        const list = d.data?.data || [];
        const links = d.data?.links || {};
        setAuthors(Array.isArray(list) ? list : []);
        setAuthorTotalPages(Math.max(1, Number(links.pages_number || 1)));
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));

    fetch(`/api/sources/islamhouse/salafi-scholars?lang=${encodeURIComponent(apiLang)}`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.yemen_scholars)) setYemenScholars(d.yemen_scholars);
      })
      .catch(() => {});
  }, [view, apiLang, salafiOnly, authorPage, selectedAuthor]);

  // Load Quran categories
  useEffect(() => {
    if (view !== 'quran') return;
    setLoading(true);
    setError('');
    fetch(`/api/sources/islamhouse/quran/categories?lang=${encodeURIComponent(apiLang)}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) throw new Error(d.error || 'Failed to load Quran categories.');
        const list = Array.isArray(d.categories) ? d.categories : [];
        setQuranCats(list);
        if (list.length && !quranCatId) setQuranCatId(list[0].id);
      })
      .catch((err) => setError((err as Error).message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, apiLang]);

  useEffect(() => {
    if (view !== 'quran' || !quranCatId) return;
    setLoading(true);
    fetch(`/api/sources/islamhouse/quran/category/${quranCatId}?lang=${encodeURIComponent(apiLang)}`)
      .then((r) => r.json())
      .then((d) => {
        setReciters(Array.isArray(d.data?.authors) ? d.data.authors : []);
      })
      .catch(() => setReciters([]))
      .finally(() => setLoading(false));
  }, [view, apiLang, quranCatId]);

  const openReciter = async (rec: IHAuthor) => {
    setSelectedReciter(rec);
    setRecitations([]);
    setActiveRecitation(null);
    setLoading(true);
    try {
      const r = await fetch(`/api/sources/islamhouse/quran/author/${rec.id}?lang=${encodeURIComponent(apiLang)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to load recitations.');
      setRecitations(Array.isArray(d.recitations) ? d.recitations : []);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const openRecitation = async (recId: number) => {
    setDetailLoading(true);
    try {
      const r = await fetch(`/api/sources/islamhouse/quran/recitation/${recId}?lang=${encodeURIComponent(apiLang)}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Failed to load recitation.');
      setActiveRecitation(d.recitation || null);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setDetailLoading(false);
    }
  };

  const openItemDetail = async (item: IHItem) => {
    setDetail(item);
    setDetailLoading(true);
    try {
      const r = await fetch(`/api/sources/islamhouse/item/${item.id}?lang=${encodeURIComponent(apiLang)}`);
      const d = await r.json();
      if (r.ok && d.item?.id) setDetail(d.item);
    } catch {
      // Keep summary card data on error
    } finally {
      setDetailLoading(false);
    }
  };

  const switchView = (next: typeof view) => {
    setView(next);
    setPage(1);
    setError('');
    if (next !== 'categories') setSelectedCat(null);
    if (next !== 'authors') setSelectedAuthor(null);
    if (next !== 'quran') {
      setSelectedReciter(null);
      setActiveRecitation(null);
    }
  };

  const langOptions = languages.length > 0
    ? languages
        .map((l) => ({
          code: (l.code || '').toLowerCase(),
          label: l.native ? `${l.native} (${l.code.toUpperCase()})` : l.code.toUpperCase(),
        }))
        .filter((x) => x.code)
    : QUICK_LANGS;

  return (
    <div className="space-y-4">
      {/* Header Banner + Mode Navigation */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              IslamHouse Library (v3 · Arabic / English / Urdu · Salafi Curated)
            </h3>
            <p className="text-[11px] text-slate-600">
              Free &amp; open API v3 — curated for <strong>Salafi scholars</strong> (Ibn Baz, Ibn Uthaymeen, Al-Albani, Al-Fawzan, Al-Badr, Ibn Taymiyyah, Ibn al-Qayyim, Al-Sa&apos;di) and core Aqeedah/Sunnah/Fiqh/Mutoon topics.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 select-none">
              <input
                type="checkbox"
                checked={salafiOnly}
                onChange={(e) => {
                  setSalafiOnly(e.target.checked);
                  setPage(1);
                  setAuthorPage(1);
                  setSelectedAuthor(null);
                  setSelectedCat(null);
                }}
                className="h-3.5 w-3.5 rounded border-emerald-400 text-emerald-600"
              />
              Salafi Curated Only
            </label>
            <select
              value={lang}
              onChange={(e) => {
                setLang(e.target.value);
                setPage(1);
                setAuthorPage(1);
                setSelectedCat(null);
                setSelectedAuthor(null);
              }}
              aria-label="Interface language"
              className="max-w-[160px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
            >
              {langOptions.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
            <select
              value={slang}
              onChange={(e) => {
                setSlang(e.target.value);
                setPage(1);
              }}
              aria-label="Source language filter"
              title="Filter original language"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
            >
              <option value="showall">Source: Match</option>
              <option value="ar">Original: Arabic</option>
              <option value="en">Original: English</option>
              <option value="ur">Original: Urdu</option>
            </select>
          </div>
        </div>

        {lang === 'roman' && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
            <strong>Roman Urdu notice:</strong> IslamHouse, QuranEnc, and HadeethEnc publish native <strong>Arabic, English, and Urdu</strong> editions only (no native Roman Urdu edition upstream). Showing English results — switch to <strong>اردو</strong> for Urdu originals, or generate Roman Urdu study notes inside Lecture Studio.
          </div>
        )}

        {/* Sub-view tabs */}
        <div className="flex flex-wrap gap-1.5">
          {([
            ['authors', 'Salafi Scholars', Users],
            ['categories', 'Categories', FolderTree],
            ['browse', salafiOnly ? 'Aqeedah Browse' : 'Browse All', BookOpen],
            ['latest', 'Latest', Clock],
            ['highlights', 'Highlights', Sparkles],
            ['quran', 'Quran Audio', Headphones],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => switchView(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                view === id
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* Content Type Chips (Browse, Latest, Category, Author) */}
        {(view === 'browse' || view === 'latest' || (view === 'categories' && selectedCat) || (view === 'authors' && selectedAuthor)) && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {(types.length > 0
              ? types
              : Object.keys(TYPE_LABELS).map((k) => ({ block_name: k, items_count: 0 }))
            ).map((t) => {
              const key = t.block_name;
              const active = itemType === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setItemType(key);
                    setPage(1);
                  }}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {TYPE_LABELS[key] || key}
                  {t.items_count > 0 ? ` (${t.items_count.toLocaleString()})` : ''}
                </button>
              );
            })}
            {view === 'latest' && (
              <select
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value as typeof period);
                  setPage(1);
                }}
                className="ml-auto rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold"
              >
                <option value="day">Today</option>
                <option value="week">This Week</option>
                <option value="month">This Month</option>
                <option value="year">This Year</option>
              </select>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Selected Category / Author Breadcrumb */}
      {view === 'categories' && selectedCat && (
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs">
          <span className={textCls} dir={isRtl ? 'rtl' : 'ltr'}>
            <strong dir="ltr" className="app-ref-text mr-1">Category:</strong>
            {selectedCat.title}
          </span>
          <button
            type="button"
            onClick={() => { setSelectedCat(null); setPage(1); }}
            className="text-blue-600 font-semibold hover:underline"
          >
            All Categories
          </button>
        </div>
      )}

      {view === 'authors' && selectedAuthor && (
        <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs">
          <span className={textCls} dir={isRtl ? 'rtl' : 'ltr'}>
            <strong dir="ltr" className="app-ref-text mr-1">Author:</strong>
            {selectedAuthor.title}
          </span>
          <button
            type="button"
            onClick={() => { setSelectedAuthor(null); setPage(1); }}
            className="text-blue-600 font-semibold hover:underline"
          >
            All Authors
          </button>
        </div>
      )}

      {loading && (
        <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-12 text-xs text-slate-500">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading from IslamHouse...
        </div>
      )}

      {/* CATEGORIES TREE */}
      {!loading && view === 'categories' && !selectedCat && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <div key={cat.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <button
                type="button"
                onClick={() => { setSelectedCat({ id: cat.id, title: cat.title }); setPage(1); }}
                dir={isRtl ? 'rtl' : 'ltr'}
                className={`flex w-full items-center justify-between gap-2 font-bold text-slate-900 hover:text-emerald-700 ${
                  isRtl ? (lang === 'ur' ? 'app-urdu-ui !font-bold' : 'app-arabic-body !text-base !font-bold') : 'text-left text-sm'
                }`}
              >
                <span>{cat.title}</span>
                {typeof cat.items_count === 'number' && (
                  <span dir="ltr" className="app-ref-text shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {cat.items_count.toLocaleString()}
                  </span>
                )}
              </button>
              {Array.isArray(cat.sub_categories) && cat.sub_categories.length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
                  {cat.sub_categories.slice(0, 8).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => { setSelectedCat({ id: sub.id, title: sub.title }); setPage(1); }}
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className="rounded-md bg-slate-50 border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                    >
                      {sub.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* AUTHORS DIRECTORY */}
      {!loading && view === 'authors' && !selectedAuthor && (
        <div className="space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {authors.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => { setSelectedAuthor({ id: a.id, title: a.title }); setPage(1); }}
                className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300 hover:bg-emerald-50/30"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div
                    dir={isRtl ? 'rtl' : 'ltr'}
                    className={`truncate font-bold text-slate-900 ${
                      isRtl ? (lang === 'ur' ? 'app-urdu-ui !font-bold' : 'app-arabic-body !text-base') : 'text-xs'
                    }`}
                  >
                    {a.title}
                  </div>
                  {a.description && (
                    <p dir={isRtl ? 'rtl' : 'ltr'} className="line-clamp-2 text-[11px] text-slate-500">
                      {a.description}
                    </p>
                  )}
                </div>
                {typeof a.items_count === 'number' && (
                  <span className="app-ref-text shrink-0 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    {a.items_count}
                  </span>
                )}
              </button>
            ))}
          </div>
          {authorTotalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={authorPage <= 1}
                onClick={() => setAuthorPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="app-ref-text text-xs text-slate-500">
                Page {authorPage} / {authorTotalPages}
              </span>
              <button
                type="button"
                disabled={authorPage >= authorTotalPages}
                onClick={() => setAuthorPage((p) => p + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Yemen Salafi Scholars (Official Sites & Archives) */}
          {yemenScholars.length > 0 && (
            <div className="mt-4 space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/30 p-4">
              <div>
                <h4 className="text-xs font-bold text-slate-900">
                  Yemen Salafi Scholars — Official Sites &amp; Archives ({yemenScholars.length})
                </h4>
                <p className="text-[11px] text-slate-500">
                  Not indexed in IslamHouse API v3&apos;s authors catalog — linked directly to their official verified websites and added to <strong>Fatwa &amp; Scholar Search</strong>.
                </p>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {yemenScholars.map((ys) => (
                  <div
                    key={ys.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5"
                  >
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900">{ys.en}</div>
                      <div dir="rtl" lang="ar" className="app-arabic-body !text-[0.98rem] !leading-[1.7] text-right text-slate-700">
                        {ys.ar}
                      </div>
                      <div dir="rtl" lang="ur" className="app-urdu-ui !text-[0.82rem] !leading-[1.6] text-right text-slate-500">
                        {ys.ur}
                      </div>
                      {ys.note && (
                        <div className="text-[10px] font-medium text-emerald-700">{ys.note}</div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <a
                        href={ys.site_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <ExternalLink className="h-3 w-3" /> {ys.domain}
                      </a>
                      {ys.extra_url && (
                        <a
                          href={ys.extra_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <ExternalLink className="h-3 w-3" /> {ys.extra_label || 'Archive'}
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* QURAN AUDIO RECITATIONS */}
      {!loading && view === 'quran' && (
        <div className="space-y-3">
          {quranCats.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {quranCats.map((qc) => (
                <button
                  key={qc.id}
                  type="button"
                  onClick={() => {
                    setQuranCatId(qc.id);
                    setSelectedReciter(null);
                    setActiveRecitation(null);
                  }}
                  className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${
                    quranCatId === qc.id
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {qc.title}
                </button>
              ))}
            </div>
          )}

          {selectedReciter ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">{selectedReciter.title}</h4>
                <button
                  type="button"
                  onClick={() => { setSelectedReciter(null); setActiveRecitation(null); }}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  All Reciters
                </button>
              </div>
              {recitations.length === 0 ? (
                <p className="text-xs text-slate-500">No recitations returned for this language.</p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {recitations.map((rc) => (
                    <button
                      key={rc.id}
                      type="button"
                      onClick={() => void openRecitation(rc.id)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:border-emerald-300"
                    >
                      {rc.title}
                    </button>
                  ))}
                </div>
              )}
              {activeRecitation && (
                <div className="border-t border-slate-100 pt-3 space-y-2">
                  <div className="text-xs font-bold text-emerald-800">{activeRecitation.title}</div>
                  {(activeRecitation.attachments || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No downloadable attachments for this recitation entry.</p>
                  ) : (
                    (activeRecitation.attachments || []).map((att, i) => (
                      <div key={i} className="rounded-lg border border-slate-200 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-medium text-slate-700">{att.description || att.extension_type}</span>
                          <a href={att.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <Download className="h-3 w-3" /> {att.extension_type} {att.size ? `· ${att.size}` : ''}
                          </a>
                        </div>
                        {isAudioUrl(att) && <audio controls preload="none" src={att.url} className="w-full h-8" />}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {reciters.map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => void openReciter(rec)}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-left hover:border-emerald-300"
                >
                  <Headphones className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span dir={isRtl ? 'rtl' : 'ltr'} className="truncate text-xs font-bold text-slate-900">
                    {rec.title}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ITEMS GRID (Browse / Latest / Highlights / Selected Category / Selected Author) */}
      {!loading &&
        (view === 'browse' ||
          view === 'latest' ||
          view === 'highlights' ||
          (view === 'categories' && selectedCat) ||
          (view === 'authors' && selectedAuthor)) && (
          <div className="space-y-3">
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                No IslamHouse items found for this filter. Try another type or language.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span className="app-ref-text">
                    Showing {items.length} of {totalItems.toLocaleString()} items
                  </span>
                  {totalPages > 1 && <span className="app-ref-text">Page {page} / {totalPages}</span>}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((it) => (
                    <div
                      key={it.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 hover:border-emerald-300 transition"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`app-ref-text rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${typeBadgeClass(it.type)}`}>
                            {it.type}
                          </span>
                          {typeof it.num_attachments === 'number' && it.num_attachments > 0 && (
                            <span className="app-ref-text text-[10px] text-slate-400">
                              {it.num_attachments} file{it.num_attachments > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void openItemDetail(it)}
                          dir={isRtl ? 'rtl' : 'ltr'}
                          className={`block w-full font-bold text-slate-900 hover:text-emerald-700 ${
                            isRtl ? (lang === 'ur' ? 'app-urdu-ui !font-bold text-right' : 'app-arabic-body !text-base text-right') : 'text-left text-xs leading-snug'
                          }`}
                        >
                          {it.title}
                        </button>
                        {it.description && (
                          <p
                            dir={isRtl ? 'rtl' : 'ltr'}
                            className={`line-clamp-2 text-slate-600 ${
                              isRtl ? textCls + ' !text-xs !leading-relaxed' : 'app-body-text text-[11px]'
                            }`}
                          >
                            {it.description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => void openItemDetail(it)}
                          className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          Details
                        </button>
                        {(it.attachments || []).slice(0, 2).map((att, ai) => (
                          <a
                            key={ai}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            {isVideoUrl(att) ? <Video className="h-3 w-3" /> : isAudioUrl(att) ? <Headphones className="h-3 w-3" /> : <Download className="h-3 w-3" />}
                            {att.extension_type || 'Open'}
                            {att.size ? ` · ${att.size}` : ''}
                          </a>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" /> Prev
                    </button>
                    <span className="app-ref-text text-xs text-slate-500">
                      Page {page} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

      {/* ITEM DETAIL MODAL */}
      {detail && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setDetail(null)}
        >
          <div
            className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`app-ref-text rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${typeBadgeClass(detail.type)}`}>
                    {detail.type}
                  </span>
                  {typeof detail.hits === 'number' && detail.hits > 0 && (
                    <span className="app-ref-text text-[10px] text-slate-400">
                      {detail.hits.toLocaleString()} views
                    </span>
                  )}
                </div>
                <h3
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className={`font-bold text-slate-900 ${
                    isRtl ? (lang === 'ur' ? 'app-urdu-body !font-bold' : 'app-arabic-body !font-bold') : 'text-base'
                  }`}
                >
                  {detail.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {detailLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading full item details...
                </div>
              )}

              {(detail.full_description || detail.description) && (
                <p
                  dir={isRtl ? 'rtl' : 'ltr'}
                  className={`whitespace-pre-line text-slate-700 ${textCls} ${isRtl ? '' : 'text-xs leading-relaxed'}`}
                >
                  {detail.full_description || detail.description}
                </p>
              )}

              {/* Authors / Prepared By */}
              {Array.isArray(detail.prepared_by) && detail.prepared_by.some((p) => p.title) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-slate-400" />
                  {detail.prepared_by.filter((p) => p.title).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setDetail(null);
                        setView('authors');
                        setSelectedAuthor({ id: p.id, title: p.title || '' });
                        setPage(1);
                      }}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-700"
                    >
                      {p.title}
                    </button>
                  ))}
                </div>
              )}

              {/* Attachments with inline audio/video players */}
              <div className="space-y-2.5">
                <div className="app-ref-text text-xs font-bold uppercase tracking-wide text-slate-500">
                  Files &amp; Media ({(detail.attachments || []).length})
                </div>
                {(detail.attachments || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No files attached to this item.</p>
                ) : (
                  (detail.attachments || []).map((att, ai) => (
                    <div key={ai} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-800" dir="auto">
                          {att.description || `${detail.title} (${att.extension_type || 'file'})`}
                        </span>
                        <a
                          href={att.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {att.extension_type || 'Open'}
                          {att.size ? ` · ${att.size}` : ''}
                        </a>
                      </div>
                      {isAudioUrl(att) && <audio controls preload="none" src={att.url} className="w-full h-9" />}
                      {isVideoUrl(att) && (
                        <video controls preload="metadata" src={att.url} className="max-h-72 w-full rounded-lg bg-black" />
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Available languages */}
              {Array.isArray(detail.locales) && detail.locales.length > 1 && (
                <div className="border-t border-slate-100 pt-3 space-y-1.5">
                  <div className="app-ref-text text-[11px] font-bold uppercase text-slate-500">
                    Available Translations ({detail.locales.length})
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {detail.locales.slice(0, 20).map((lc, idx) => {
                      const code = typeof lc === 'string' ? lc : String((lc as { code?: string; language?: string })?.code || (lc as { language?: string })?.language || '');
                      if (!code) return null;
                      return (
                        <button
                          key={`${code}-${idx}`}
                          type="button"
                          onClick={() => {
                            setLang(code.toLowerCase());
                            setDetail(null);
                            setPage(1);
                          }}
                          className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 hover:border-blue-400 hover:text-blue-700"
                        >
                          {code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* Attribution Footer (per IslamHouse-API Hub Republishing Conditions) */}
      <div className="app-ref-text text-center text-[10px] text-slate-400">
        Source: <a href="https://islamhouse.com" target="_blank" rel="noreferrer" className="underline">IslamHouse.com</a> · <a href="https://quranenc.com" target="_blank" rel="noreferrer" className="underline">QuranEnc.com</a> · <a href="https://hadeethenc.com" target="_blank" rel="noreferrer" className="underline">HadeethEnc.com</a> — original text preserved unaltered.
      </div>
    </div>
  );
}
