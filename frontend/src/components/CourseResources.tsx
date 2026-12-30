import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link2, Plus, Trash2, Upload, X } from 'lucide-react';
import { PdfInkReader } from './PdfInkReader';
import type { Attachment } from '../types';
import { SyncedMatn, type Passage, type SyncProps } from './SyncedMatn';

interface Book {
  id: number;
  title_en: string;
  title_ar: string;
  pdf_url: string;
  pdf_url_ar: string;
}

interface Matn {
  id: number;
  title_en: string;
  title_ar: string;
  passages: Passage[];
}

interface LinkedResource {
  id: number;
  kind: 'book' | 'matn';
  ref_id: number;
  pages?: string;
  lesson?: boolean;
}

async function getJson(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function useCourseResources(course: string, lectureId?: number) {
  const [books, setBooks] = useState<Book[]>([]);
  const [matns, setMatns] = useState<Matn[]>([]);
  const [links, setLinks] = useState<LinkedResource[]>([]);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      const [b, m, l, own] = await Promise.all([
        getJson('/api/books'),
        getJson('/api/hifz'),
        getJson(`/api/course-resources?course=${encodeURIComponent(course)}`),
        lectureId ? getJson(`/api/lecture-resources?lecture_id=${lectureId}`) : Promise.resolve({ resources: [] }),
      ]);
      setBooks(b.books || []);
      setMatns(m.matns || []);
      setLinks([
        ...(own.resources || []).map((r: LinkedResource) => ({ ...r, lesson: true })),
        ...(l.resources || []),
      ]);
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }, [course, lectureId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (url: string, init: RequestInit) => {
    try {
      await getJson(url, init);
      await reload();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  // A lesson link applies to this lesson only; otherwise the link covers the course.
  const link = (kind: string, refId: number, lessonOnly = false, pages = '') =>
    run(lessonOnly ? '/api/lecture-resources' : '/api/course-resources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ course, lecture_id: lectureId, kind, ref_id: refId, pages }),
    });

  const unlink = (l: LinkedResource) =>
    run(`/api/${l.lesson ? 'lecture' : 'course'}-resources/${l.id}`, { method: 'DELETE' });

  const uploadPdf = (bookId: number, edition: 'en' | 'ar', file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('edition', edition);
    return run(`/api/books/${bookId}/upload-pdf`, { method: 'POST', body: fd });
  };

  return { books, matns, links, error, link, unlink, uploadPdf, lectureId };
}

type Resources = ReturnType<typeof useCourseResources>;

function linkTitle(res: Resources, l: LinkedResource) {
  const item = (l.kind === 'book' ? res.books : res.matns).find((x) => x.id === l.ref_id);
  return `${l.kind === 'book' ? 'Book' : 'Matn'}: ${item?.title_en ?? l.ref_id}${l.lesson ? ` (this lesson${l.pages ? `, p. ${l.pages}` : ''})` : ''}`;
}

function Linker({ res }: { res: Resources }) {
  const [lessonOnly, setLessonOnly] = useState(false);
  const [pages, setPages] = useState('');
  const has = (kind: string, id: number) =>
    res.links.some((l) => l.kind === kind && l.ref_id === id && !!l.lesson === lessonOnly);
  return (
    <div className="space-y-2 text-xs">
      {res.lectureId && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1">
            <input type="checkbox" checked={lessonOnly} onChange={(e) => setLessonOnly(e.target.checked)} />
            This lesson only
          </label>
          {lessonOnly && (
            <input value={pages} onChange={(e) => setPages(e.target.value)} placeholder="Book pages, e.g. 5-9" className="rounded border border-slate-300 px-2 py-1" />
          )}
        </div>
      )}
      <select
        value=""
        onChange={(e) => {
          const [kind, id] = e.target.value.split(':');
          if (kind) void res.link(kind, Number(id), lessonOnly, pages);
        }}
        className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5"
      >
        <option value="">Link a Book or Matn to this course…</option>
        <optgroup label="Books">
          {res.books.filter((b) => !has('book', b.id)).map((b) => (
            <option key={b.id} value={`book:${b.id}`}>{b.title_en} {b.title_ar}</option>
          ))}
        </optgroup>
        <optgroup label="Mutoon">
          {res.matns.filter((m) => !has('matn', m.id)).map((m) => (
            <option key={m.id} value={`matn:${m.id}`}>{m.title_en} {m.title_ar}</option>
          ))}
        </optgroup>
      </select>
      <div className="flex flex-wrap gap-1.5">
        {res.links.map((l) => (
          <span key={`${l.lesson ? 'l' : 'c'}${l.id}`} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-blue-800">
            {linkTitle(res, l)}
            <button onClick={() => void res.unlink(l)} title="Unlink">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {!res.links.length && <span className="text-slate-500">Nothing linked yet.</span>}
      </div>
      {res.error && <p className="text-rose-700">{res.error}</p>}
    </div>
  );
}

export function CourseResourcesPanel({ course }: { course: string }) {
  const res = useCourseResources(course);
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
        <Link2 className="h-4 w-4" /> Linked Mutoon &amp; Books
      </h3>
      <Linker res={res} />
    </div>
  );
}

interface PaneProps {
  course: string;
  lectureId: number;
  detailedNotes: ReactNode;
  conciseNotes: ReactNode;
  attachments: Attachment[];
  toolbar: ReactNode;
  player: SyncProps['player'];
  onOpenLecture: (id: number) => void;
  fullScreen?: boolean;
}

export function StudyResourcePane({ course, lectureId, detailedNotes, conciseNotes, attachments, toolbar, player, onOpenLecture, fullScreen }: PaneProps) {
  const res = useCourseResources(course, lectureId);
  const storageKey = `mlh.resource.${course}`;
  const [source, setSource] = useState(() => localStorage.getItem(storageKey) || '');
  const [showLinker, setShowLinker] = useState(false);

  const files = attachments.filter((a) => a.url && (a.file_type === 'pdf' || /\.(pdf|png|jpe?g|webp)$/i.test(a.url)));
  const options = [
    ...res.links
      .filter((l, i) => res.links.findIndex((x) => x.kind === l.kind && x.ref_id === l.ref_id) === i)
      .map((l) => ({ value: `${l.kind}:${l.ref_id}`, label: linkTitle(res, l) })),
    { value: 'detailed', label: 'Detailed Notes' },
    { value: 'concise', label: 'Concise Notes' },
    ...files.map((a) => ({ value: `file:${a.id}`, label: `Attachment: ${a.title}` })),
  ];
  // Fall back to the first option when the saved choice no longer exists.
  const active = options.some((o) => o.value === source) ? source : options[0].value;
  const [kind, id] = active.split(':');
  const book = kind === 'book' ? res.books.find((b) => b.id === Number(id)) : undefined;
  const matn = kind === 'matn' ? res.matns.find((m) => m.id === Number(id)) : undefined;
  const file = kind === 'file' ? files.find((a) => a.id === Number(id)) : undefined;

  return (
    <div className="study-pane rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-2">
        <select
          value={active}
          onChange={(e) => {
            setSource(e.target.value);
            localStorage.setItem(storageKey, e.target.value);
          }}
          className="min-w-48 flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-semibold"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {!fullScreen && (
          <button
            onClick={() => setShowLinker((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" /> Link
          </button>
        )}
        {toolbar}
      </div>
      {!fullScreen && showLinker && (
        <div className="border-b border-slate-200 p-3">
          <Linker res={res} />
        </div>
      )}
      <div className={`study-pane-body${fullScreen && (kind === 'book' || kind === 'file') ? ' !p-1.5' : ''}`}>
        {kind === 'detailed' && detailedNotes}
        {kind === 'concise' && conciseNotes}
        {matn && <SyncedMatn key={matn.id} matn={matn} sync={{ lectureId, player, onOpenLecture }} />}
        {book && (
          <div className="space-y-2">
            {!fullScreen && (
              <div className="flex flex-wrap gap-2 text-xs">
                {(['en', 'ar'] as const).map((edition) => (
                  <label key={edition} className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1">
                    <Upload className="h-3 w-3" />
                    {(edition === 'en' ? book.pdf_url : book.pdf_url_ar) ? 'Replace' : 'Upload'} {edition.toUpperCase()} PDF
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void res.uploadPdf(book.id, edition, f);
                      }}
                    />
                  </label>
                ))}
              </div>
            )}
            <PdfInkReader key={`${book.id}|${book.pdf_url}|${book.pdf_url_ar}`} bookId={book.id} pdfUrl={book.pdf_url} pdfUrlAr={book.pdf_url_ar} />
          </div>
        )}
        {file &&
          (/\.(png|jpe?g|webp)$/i.test(file.url) ? (
            <img src={file.url} alt={file.title} className="max-w-full" />
          ) : (
            <iframe src={file.url} title={file.title} className="h-full min-h-[60vh] w-full" />
          ))}
        {res.error && <p className="flex items-center gap-1 text-xs text-rose-700"><Trash2 className="h-3 w-3" />{res.error}</p>}
      </div>
    </div>
  );
}
