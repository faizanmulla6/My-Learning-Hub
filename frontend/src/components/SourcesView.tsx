import { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  Globe,
  HardDrive,
  Library,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { Shamela4OfflineTab } from './Shamela4OfflineTab';
import { FatwaSearchTab } from './FatwaSearchTab';
import { PrimarySourcesTab } from './PrimarySourcesTab';

const SHAMELA_CATEGORIES = [
  { id: 0, label: 'All Categories' },
  { id: 1, label: 'Aqeedah (العقيدة)' },
  { id: 3, label: 'Tafsir (التفسير)' },
  { id: 6, label: 'Hadith (كتب السنة)' },
  { id: 7, label: 'Hadith Explanations (شروح الحديث)' },
  { id: 11, label: 'Usul al-Fiqh (أصول الفقه)' },
  { id: 18, label: 'General Fiqh (الفقه العام)' },
  { id: 22, label: 'Fatawa (الفتاوى)' },
  { id: 23, label: 'Adab & Heart (الرقائق والآداب)' },
  { id: 24, label: 'Seerah (السيرة النبوية)' },
];

interface ShamelaResult {
  book_id: number;
  page_id: number;
  title: string;
  author: string;
  page_label: string;
  preview: string;
  citation?: { url?: string } | null;
}

interface HifzMatnBrief {
  id: number;
  title_en: string;
}

interface Props {
  onGoBooks?: () => void;
}

export function SourcesView({ onGoBooks }: Props) {
  const [tab, setTab] = useState<'fatwa' | 'primary' | 'shamela' | 'shamela4' | 'archive'>('fatwa');
  const [msg, setMsg] = useState('');

  // Shamela state
  const [sQuery, setSQuery] = useState('اعلم رحمك الله');
  const [sBook, setSBook] = useState('');
  const [sAuthor, setSAuthor] = useState('');
  const [sCat, setSCat] = useState(0);
  const [sLoading, setSLoading] = useState(false);
  const [sResults, setSResults] = useState<ShamelaResult[]>([]);
  const [openPage, setOpenPage] = useState<{ title: string; author: string; text: string; url?: string } | null>(null);
  const [matns, setMatns] = useState<HifzMatnBrief[]>([]);
  const [targetMatnId, setTargetMatnId] = useState<number | null>(null);

  // Archive.org state
  const [aQuery, setAQuery] = useState('Kitab at-Tawheed pdf');
  const [aLoading, setALoading] = useState(false);
  const [aResults, setAResults] = useState<{ identifier: string; title: string; creator: string; year: string; downloads: number }[]>([]);
  const [selectedArchive, setSelectedArchive] = useState<{
    identifier: string;
    title: string;
    creator: string;
    pdfs: { name: string; size: number; url: string }[];
  } | null>(null);
  const [importingPdf, setImportingPdf] = useState(false);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  useEffect(() => {
    fetch('/api/hifz')
      .then((r) => r.json())
      .then((d) => {
        const list = Array.isArray(d.matns) ? d.matns : [];
        setMatns(list);
        if (list.length > 0) setTargetMatnId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const handleShamelaSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sQuery.trim()) return;
    setSLoading(true);
    setOpenPage(null);
    try {
      const res = await fetch('/api/sources/shamela/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: sQuery.trim(),
          book_query: sBook.trim() || undefined,
          author_query: sAuthor.trim() || undefined,
          category_id: sCat || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Shamela search failed');
      setSResults(Array.isArray(data.results) ? data.results : []);
      if (!data.results?.length) notify('No results found. Try a shorter intact Arabic phrase.');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setSLoading(false);
    }
  };

  const handleOpenShamela = async (item: ShamelaResult) => {
    try {
      const res = await fetch('/api/sources/shamela/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: item.book_id, page_id: item.page_id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to open page');
      const text =
        String(data.text || data.body || data.content || data.page?.text || '') ||
        JSON.stringify(data, null, 2);
      setOpenPage({ title: item.title, author: item.author, text, url: item.citation?.url });
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const sendToHifz = async (title: string, arabicText: string) => {
    if (!targetMatnId) {
      notify('Create a Hifz Matn in Hifz & Mutoon first.');
      return;
    }
    const res = await fetch(`/api/hifz/matns/${targetMatnId}/passages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, arabic_text: arabicText }),
    });
    if (res.ok) notify(`Added passage from "${title}" to Hifz & Mutoon!`);
  };

  const handleArchiveSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aQuery.trim()) return;
    setALoading(true);
    setSelectedArchive(null);
    try {
      const res = await fetch(`/api/sources/archive/search?q=${encodeURIComponent(aQuery.trim())}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Archive.org search failed');
      setAResults(Array.isArray(data.results) ? data.results : []);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setALoading(false);
    }
  };

  const handleInspectArchive = async (identifier: string) => {
    try {
      const res = await fetch(`/api/sources/archive/files/${encodeURIComponent(identifier)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load PDF list');
      setSelectedArchive(data);
    } catch (err) {
      notify((err as Error).message);
    }
  };

  const handleImportPdf = async (title: string, creator: string, pdfUrl: string) => {
    setImportingPdf(true);
    try {
      const res = await fetch('/api/sources/archive/import-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title_en: title, author_en: creator, pdf_url: pdfUrl, category: 'General' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      notify(`Imported "${title}" into Books Library!`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setImportingPdf(false);
    }
  };

  const handleDownloadBackup = async () => {
    const res = await fetch('/api/export');
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `my-learning-hub-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Islamic Sources Hub</h1>
          <p className="text-sm text-slate-500">
            Curated <strong>Fatwa &amp; Scholar Search</strong>, <strong>QuranEnc / HadeethEnc / Al-Sa&apos;di</strong> primary APIs, <strong>Shamela</strong>, and <strong>Archive.org</strong> PDF import.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void handleDownloadBackup()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Backup JSON
          </button>
          {onGoBooks && (
            <button
              onClick={onGoBooks}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Library className="h-3.5 w-3.5" /> Open Books Library
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
        <button
          onClick={() => setTab('fatwa')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            tab === 'fatwa' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Globe className="h-3.5 w-3.5" /> Fatwa &amp; Scholar Search
        </button>
        <button
          onClick={() => setTab('primary')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            tab === 'primary' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Library className="h-3.5 w-3.5" /> QuranEnc / HadeethEnc / Kutub
        </button>
        <button
          onClick={() => setTab('shamela')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            tab === 'shamela' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" /> Shamela Live Search
        </button>
        <button
          onClick={() => setTab('shamela4')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            tab === 'shamela4' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <HardDrive className="h-3.5 w-3.5" /> Offline Shamela4 (8,500+)
        </button>
        <button
          onClick={() => setTab('archive')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            tab === 'archive' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" /> Archive.org PDF Import
        </button>
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800">
          {msg}
        </div>
      )}

      {tab === 'fatwa' ? (
        <FatwaSearchTab notify={notify} />
      ) : tab === 'primary' ? (
        <PrimarySourcesTab
          onSendToHifz={(title, arabic) => void sendToHifz(title, arabic)}
          notify={notify}
        />
      ) : tab === 'shamela4' ? (
        <Shamela4OfflineTab
          onSendToHifz={(title, arabic) => void sendToHifz(title, arabic)}
          onGoBooks={onGoBooks}
          notify={notify}
        />
      ) : tab === 'shamela' ? (
        <div className="space-y-4">
          <form onSubmit={handleShamelaSearch} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12">
            <input
              dir="rtl"
              value={sQuery}
              onChange={(e) => setSQuery(e.target.value)}
              placeholder="ابحث بعبارة عربية..."
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm md:col-span-5"
            />
            <input
              value={sBook}
              onChange={(e) => setSBook(e.target.value)}
              placeholder="Book (optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs md:col-span-2"
            />
            <input
              value={sAuthor}
              onChange={(e) => setSAuthor(e.target.value)}
              placeholder="Author (optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs md:col-span-2"
            />
            <select
              value={sCat}
              onChange={(e) => setSCat(Number(e.target.value))}
              className="rounded-lg border border-slate-300 px-2 py-2 text-xs md:col-span-2"
            >
              {SHAMELA_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <button aria-label="Search Shamela"
              type="submit"
              disabled={sLoading}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 md:col-span-1"
            >
              {sLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            </button>
          </form>

          {openPage && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{openPage.title}</h2>
                  {openPage.author && <p className="text-xs text-slate-500">{openPage.author}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {matns.length > 0 && (
                    <select
                      value={targetMatnId ?? ''}
                      onChange={(e) => setTargetMatnId(Number(e.target.value))}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                    >
                      {matns.map((m) => (
                        <option key={m.id} value={m.id}>{m.title_en}</option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => void sendToHifz(openPage.title, openPage.text.slice(0, 1000))}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    + Send to Hifz
                  </button>
                  {openPage.url && (
                    <a
                      href={openPage.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Source
                    </a>
                  )}
                </div>
              </div>
              <pre
                dir="rtl"
                lang="ar"
                className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-right text-slate-900"
                style={{ fontFamily: 'var(--font-books-arabic)', fontSize: '1.15rem', lineHeight: 2.1 }}
              >
                {openPage.text}
              </pre>
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            {sResults.map((item, idx) => (
              <div key={`${item.book_id}-${item.page_id}-${idx}`} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                    {item.page_label && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        p. {item.page_label}
                      </span>
                    )}
                  </div>
                  {item.author && <p className="text-xs text-slate-500">{item.author}</p>}
                  {item.preview && (
                    <p
                      dir="rtl"
                      lang="ar"
                      className="mt-2 line-clamp-3 text-right text-sm text-slate-700"
                      style={{ fontFamily: 'var(--font-books-arabic)', lineHeight: 1.9 }}
                    >
                      {item.preview}
                    </p>
                  )}
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => void handleOpenShamela(item)}
                    className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    Open Full Page
                  </button>
                  <button
                    onClick={() => void sendToHifz(item.title, item.preview)}
                    className="rounded-lg bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    + Send to Hifz
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleArchiveSearch} className="flex gap-2 rounded-xl border border-slate-200 bg-white p-4">
            <input
              value={aQuery}
              onChange={(e) => setAQuery(e.target.value)}
              placeholder="Search Archive.org for Islamic PDFs (e.g. Kitab at-Tawheed pdf)..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={aLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {aLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Search Archive.org
            </button>
          </form>

          {selectedArchive && (
            <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">{selectedArchive.title}</h2>
                <p className="text-xs text-slate-500">{selectedArchive.creator}</p>
              </div>
              {selectedArchive.pdfs.length === 0 ? (
                <p className="text-xs text-slate-500">No downloadable PDFs found in this item.</p>
              ) : (
                <div className="space-y-2">
                  {selectedArchive.pdfs.map((pdf) => (
                    <div key={pdf.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-slate-800">{pdf.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {pdf.size ? `${(pdf.size / (1024 * 1024)).toFixed(1)} MB` : 'PDF'}
                        </div>
                      </div>
                      <button
                        disabled={importingPdf}
                        onClick={() => void handleImportPdf(selectedArchive.title, selectedArchive.creator, pdf.url)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {importingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        + Send to Books Library
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {aResults.map((doc) => (
              <div key={doc.identifier} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
                <div>
                  <h3 className="line-clamp-2 text-sm font-bold text-slate-900">{doc.title}</h3>
                  {doc.creator && <p className="mt-1 text-xs text-slate-500">{doc.creator}</p>}
                  <p className="mt-1 text-[11px] text-slate-400">
                    {doc.year && `${doc.year} • `}{doc.downloads.toLocaleString()} downloads
                  </p>
                </div>
                <button
                  onClick={() => void handleInspectArchive(doc.identifier)}
                  className="mt-3 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700"
                >
                  View PDF Files
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
