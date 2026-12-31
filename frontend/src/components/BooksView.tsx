import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, HardDrive, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { PdfInkReader } from './PdfInkReader';
import { OfflineBookReader } from './OfflineBookReader';

interface OfflineBook {
  book_id: string;
  title_ar: string;
  author_ar: string;
  category_ar: string;
  page_count: number;
  size_kb: number;
}

interface Book {
  id: number;
  title_en: string;
  title_ar: string;
  author_en: string;
  author_ar: string;
  description_en: string;
  category: string;
  pdf_url: string;
  pdf_url_ar: string;
}

const CATEGORIES = ['All', 'Aqeedah', 'Hadith', 'Fiqh', 'Usul al-Fiqh', 'Tafsir', 'Adab', 'Seerah', 'General'];

export function BooksView() {
  const [books, setBooks] = useState<Book[]>([]);
  const [category, setCategory] = useState('All');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Book | null>(null);
  const [offlineBooks, setOfflineBooks] = useState<OfflineBook[]>([]);
  const [activeOfflineId, setActiveOfflineId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const [titleEn, setTitleEn] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [authorEn, setAuthorEn] = useState('');
  const [descEn, setDescEn] = useState('');
  const [newCat, setNewCat] = useState('Aqeedah');

  const loadBooks = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (category !== 'All') params.set('category', category);
      if (q.trim()) params.set('q', q.trim());
      const res = await fetch(`/api/books?${params.toString()}`);
      const data = await res.json();
      setBooks(Array.isArray(data.books) ? data.books : []);
    } finally {
      setLoading(false);
    }
  };

  const loadOfflineBooks = async () => {
    try {
      const res = await fetch('/api/sources/shamela4/offline');
      const data = await res.json();
      setOfflineBooks(Array.isArray(data.books) ? data.books : []);
    } catch {
      setOfflineBooks([]);
    }
  };

  useEffect(() => {
    void loadOfflineBooks();
  }, []);

  const handleDeleteOffline = async (bookId: string) => {
    if (!window.confirm('Remove this offline Shamela4 book from your Books Library?')) return;
    await fetch(`/api/sources/shamela4/offline/${encodeURIComponent(bookId)}`, { method: 'DELETE' });
    if (activeOfflineId === bookId) setActiveOfflineId(null);
    await loadOfflineBooks();
  };

  useEffect(() => {
    const t = setTimeout(() => void loadBooks(), 150);
    return () => clearTimeout(t);
  }, [category, q]);

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleEn.trim()) return;
    const res = await fetch('/api/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title_en: titleEn.trim(),
        title_ar: titleAr.trim(),
        author_en: authorEn.trim(),
        description_en: descEn.trim(),
        category: newCat,
      }),
    });
    if (res.ok) {
      setTitleEn('');
      setTitleAr('');
      setAuthorEn('');
      setDescEn('');
      setShowAdd(false);
      await loadBooks();
    }
  };

  const handleUploadPdf = async (bookId: number, edition: 'en' | 'ar', file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('edition', edition);
    const res = await fetch(`/api/books/${bookId}/upload-pdf`, { method: 'POST', body: fd });
    const data = await res.json();
    if (res.ok && data.book) {
      setSelected(data.book);
      setBooks((prev) => prev.map((b) => (b.id === bookId ? data.book : b)));
    }
  };

  const handleDeleteBook = async (bookId: number) => {
    if (!window.confirm('Delete this book and its PDF files?')) return;
    const res = await fetch(`/api/books/${bookId}`, { method: 'DELETE' });
    if (res.ok) {
      setSelected(null);
      await loadBooks();
    }
  };

  if (activeOfflineId) {
    return (
      <OfflineBookReader
        bookId={activeOfflineId}
        onBack={() => setActiveOfflineId(null)}
      />
    );
  }

  if (selected) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <button aria-label="Back to your books library"
              onClick={() => setSelected(null)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold text-slate-900">{selected.title_en}</h1>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                  {selected.category}
                </span>
              </div>
              {selected.title_ar && (
                <div
                  className="text-sm text-slate-700"
                  dir="rtl"
                  style={{ fontFamily: 'var(--font-books-arabic)' }}
                >
                  {selected.title_ar}
                </div>
              )}
              {selected.author_en && (
                <p className="text-xs text-slate-500">{selected.author_en}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <Upload className="h-3.5 w-3.5" />
              {selected.pdf_url ? 'Replace EN PDF' : 'Upload EN PDF'}
              <input
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleUploadPdf(selected.id, 'en', f);
                }}
              />
            </label>
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
              <Upload className="h-3.5 w-3.5" />
              {selected.pdf_url_ar ? 'Replace AR PDF' : 'Upload AR PDF'}
              <input
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleUploadPdf(selected.id, 'ar', f);
                }}
              />
            </label>
            <button
              onClick={() => void handleDeleteBook(selected.id)}
              className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
              title="Delete Book"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <PdfInkReader bookId={selected.id} pdfUrl={selected.pdf_url} pdfUrlAr={selected.pdf_url_ar} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Classical Books Library</h1>
          <p className="text-sm text-slate-500">
            Organize Islamic texts &amp; sharhs with an interactive PDF Ink Reader (EN / AR editions).
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" /> Add Book
        </button>
      </div>

      {/* Search + Category pills */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search books or authors..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                category === cat
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading books...
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((book) => (
            <button
              key={book.id}
              onClick={() => setSelected(book)}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:border-blue-300 hover:shadow-md"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    {book.category}
                  </span>
                  <div className="flex gap-1">
                    {book.pdf_url && (
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">EN PDF</span>
                    )}
                    {book.pdf_url_ar && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">AR PDF</span>
                    )}
                  </div>
                </div>
                <h3 className="text-base font-bold text-slate-900 group-hover:text-blue-700">
                  {book.title_en}
                </h3>
                {book.title_ar && (
                  <p
                    className="text-right text-base text-slate-700"
                    dir="rtl"
                    style={{ fontFamily: 'var(--font-books-arabic)' }}
                  >
                    {book.title_ar}
                  </p>
                )}
                {book.author_en && (
                  <p className="text-xs font-medium text-slate-500">{book.author_en}</p>
                )}
                {book.description_en && (
                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">{book.description_en}</p>
                )}
              </div>
              <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                <BookOpen className="h-3.5 w-3.5" /> Open Reader &amp; Ink
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Offline Shamela4 Books Shelf (moved from Islamic Sources Hub) */}
      {offlineBooks.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/35 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
              <HardDrive className="h-4 w-4 text-emerald-600" />
              Offline Shamela4 Books ({offlineBooks.length})
            </div>
            <span className="text-[11px] font-medium text-emerald-800/80">
              Turath-style reader · customizable colors in Settings
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {offlineBooks
              .filter((ob) => {
                if (!q.trim()) return true;
                const needle = q.trim().toLowerCase();
                return (
                  ob.title_ar.toLowerCase().includes(needle) ||
                  ob.author_ar.toLowerCase().includes(needle) ||
                  ob.category_ar.toLowerCase().includes(needle)
                );
              })
              .map((ob) => (
                <div
                  key={ob.book_id}
                  className="flex flex-col justify-between rounded-xl border border-emerald-200 bg-white p-4 transition hover:border-emerald-400 hover:shadow-sm"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span dir="rtl" className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        {ob.category_ar || 'كتاب'}
                      </span>
                      <span dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 font-mono-ts text-[10px] font-semibold text-slate-600">
                        {ob.page_count} pages · {ob.size_kb >= 1024 ? `${(ob.size_kb / 1024).toFixed(2)} MB` : `${ob.size_kb} KB`}
                      </span>
                    </div>
                    <h3 dir="rtl" lang="ar" className="app-hadith-arabic text-right !text-lg font-bold text-slate-900 !leading-relaxed">
                      {ob.title_ar}
                    </h3>
                    {ob.author_ar && (
                      <p dir="rtl" lang="ar" className="app-arabic-body text-right !text-sm text-slate-600">
                        {ob.author_ar}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setActiveOfflineId(ob.book_id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <BookOpen className="h-3.5 w-3.5" /> Read Book
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteOffline(ob.book_id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Remove offline book"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {showAdd && (
        <Dialog bare title="Add book to library" className="dialog-md" onClose={() => setShowAdd(false)}>
          <form
            onSubmit={handleAddBook}
            className="space-y-3 p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Add Book to Library</h2>
              <button type="button" aria-label="Close" onClick={() => setShowAdd(false)} className="text-slate-400 hover:text-slate-600">
                <X className="h-5 w-5" />
              </button>
            </div>
            <input
              required
              placeholder="Title (English)"
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              dir="rtl"
              placeholder="عنوان الكتاب (العربية)"
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Author"
              value={authorEn}
              onChange={(e) => setAuthorEn(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <textarea
              rows={2}
              placeholder="Short description..."
              value={descEn}
              onChange={(e) => setDescEn(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Save Book
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  );
}
