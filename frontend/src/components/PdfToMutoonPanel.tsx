import { useEffect, useState } from 'react';
import { Download, FileUp, Loader2, NotebookPen, X } from 'lucide-react';
import { ACADEMIC_SUBJECTS } from '../constants';

interface BookOption {
  id: number;
  title_en: string;
  title_ar: string;
  pdf_url: string;
  pdf_url_ar: string;
}

interface Props {
  onImported: (matnId: number, msg: string) => void;
  onClose: () => void;
}

export function PdfToMutoonPanel({ onImported, onClose }: Props) {
  const [books, setBooks] = useState<BookOption[]>([]);
  const [sourceMode, setSourceMode] = useState<'upload' | 'book'>('upload');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [bookId, setBookId] = useState<string>('');
  const [titleHint, setTitleHint] = useState('');
  const [category, setCategory] = useState<string>('Aqeedah');
  const [startPage, setStartPage] = useState('1');
  const [endPage, setEndPage] = useState('10');

  const [converting, setConverting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [metaInfo, setMetaInfo] = useState('');
  const [jsonText, setJsonText] = useState('');

  useEffect(() => {
    fetch('/api/books')
      .then((r) => r.json())
      .then((d) => {
        const list = (Array.isArray(d.books) ? d.books : []).filter((b: BookOption) => b.pdf_url || b.pdf_url_ar);
        setBooks(list);
        if (list.length > 0) setBookId(String(list[0].id));
      })
      .catch(() => {});
  }, []);

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMetaInfo('');
    setConverting(true);
    try {
      const fd = new FormData();
      fd.append('start', startPage || '1');
      fd.append('end', endPage.trim() || '0');
      fd.append('visual', 'false');
      if (sourceMode === 'upload') {
        if (!pdfFile) throw new Error('Choose a PDF file first.');
        fd.append('file', pdfFile);
      } else {
        if (!bookId) throw new Error('Select a book with an uploaded PDF.');
        fd.append('book_id', bookId);
      }
      const res = await fetch('/api/converter/pdf', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Conversion failed.');
      setJsonText(JSON.stringify(data.json, null, 2));
      const secCount = Array.isArray(data.json?.sections) ? data.json.sections.length : 0;
      const warns = Array.isArray(data.warnings) && data.warnings.length ? `. ${data.warnings.join(' ')}` : '';
      setMetaInfo(`Converted ${data.pages ?? 0} page(s) into ${secCount} section(s)${warns}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setConverting(false);
    }
  };

  const handleDownload = () => {
    if (!jsonText.trim()) return;
    const blob = new Blob([jsonText], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(titleHint || 'mutoon').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleImport = async () => {
    setError('');
    setImporting(true);
    try {
      const parsed = JSON.parse(jsonText);
      const res = await fetch('/api/hifz/import-matn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed.');
      onImported(data.matn_id, `Imported ${data.added_count} Mutoon sections from PDF!`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
      <div className="flex items-center justify-between">
        <h2
          className="text-sm font-semibold text-slate-900"
          title="Extracts text from PDF pages, preserving Arabic and Unicode, and maps it into the trilingual Mutoon JSON schema"
        >
          Convert PDF to Mutoon JSON with AI
        </h2>
        <button aria-label="Close" type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:text-slate-700">
          <X className="h-4 w-4" />
        </button>
      </div>

      <form onSubmit={handleConvert} className="space-y-3">
        <div className="flex gap-2 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setSourceMode('upload')}
            className={`rounded-lg px-3 py-1.5 ${sourceMode === 'upload' ? 'border border-indigo-600 bg-indigo-50 text-indigo-800' : 'border border-slate-200 bg-white text-slate-600'}`}
          >
            Upload PDF file
          </button>
          <button
            type="button"
            onClick={() => setSourceMode('book')}
            className={`rounded-lg px-3 py-1.5 ${sourceMode === 'book' ? 'border border-indigo-600 bg-indigo-50 text-indigo-800' : 'border border-slate-200 bg-white text-slate-600'}`}
          >
            Pick from books library ({books.length})
          </button>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          {sourceMode === 'upload' ? (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-indigo-300 bg-white px-3 py-2 text-xs font-medium text-indigo-800 md:col-span-5">
              <FileUp className="h-4 w-4 shrink-0" />
              <span className="truncate">{pdfFile ? pdfFile.name : 'Choose PDF book...'}</span>
              <input
                type="file"
                accept=".pdf"
                className="hidden"
                onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
              />
            </label>
          ) : (
            <select
              value={bookId}
              onChange={(e) => setBookId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs md:col-span-5"
            >
              {books.length === 0 ? (
                <option value="">No books with uploaded PDFs</option>
              ) : (
                books.map((b) => (
                  <option key={b.id} value={b.id}>{b.title_en}</option>
                ))
              )}
            </select>
          )}

          <input
            placeholder="Title hint (optional)"
            value={titleHint}
            onChange={(e) => setTitleHint(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs md:col-span-3"
          />

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs md:col-span-2"
          >
            {ACADEMIC_SUBJECTS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <div className="flex items-center gap-1 md:col-span-2">
            <input
              type="number"
              min={1}
              value={startPage}
              onChange={(e) => setStartPage(e.target.value)}
              title="Start page"
              className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
            />
            <span className="text-xs text-slate-400">–</span>
            <input
              type="number"
              min={1}
              value={endPage}
              onChange={(e) => setEndPage(e.target.value)}
              title="End page"
              className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={converting}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-semibold disabled:opacity-60 ${
            jsonText
              ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              : 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700'
          }`}
        >
          {converting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <NotebookPen className="h-3.5 w-3.5" />}
          {converting ? 'Converting PDF with AI...' : 'Convert PDF to Mutoon JSON'}
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>
      )}
      {metaInfo && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">{metaInfo}</div>
      )}

      {jsonText && (
        <div className="space-y-2">
          <textarea
            rows={12}
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-[11px] leading-relaxed text-slate-800"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Download .json
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleImport()}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Import to Hifz &amp; Mutoon
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
