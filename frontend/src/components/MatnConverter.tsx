import { useEffect, useState } from 'react';
import { useSubjects, SubjectSelect } from './SubjectPicker';

const box = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-50';

function toText(node: unknown): string {
  if (Array.isArray(node)) return node.map(toText).filter(Boolean).join('\n\n');
  if (node && typeof node === 'object') return Object.values(node).map(toText).filter(Boolean).join('\n');
  return node === null || node === undefined ? '' : String(node);
}

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function MatnConverter() {
  const [books, setBooks] = useState<{ id: number; title_en: string; pdf_url: string; pdf_url_ar: string }[]>([]);
  const [bookId, setBookId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [sample, setSample] = useState<File | null>(null);
  const [start, setStart] = useState(1);
  const [end, setEnd] = useState(10);
  const [visual, setVisual] = useState(false);
  const [output, setOutput] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Aqeedah');
  const [course, setCourse] = useState('');
  const { courses } = useSubjects();

  useEffect(() => {
    fetch('/api/books')
      .then((r) => r.json())
      .then((d) => setBooks((d.books || []).filter((b: { pdf_url: string; pdf_url_ar: string }) => b.pdf_url || b.pdf_url_ar)))
      .catch(() => {});
  }, []);

  const send = async (url: string, init: RequestInit) => {
    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  };

  const convert = async () => {
    const fd = new FormData();
    if (file) fd.append('file', file);
    else fd.append('book_id', bookId);
    if (sample) fd.append('sample', sample);
    fd.append('start', String(start));
    fd.append('end', String(end));
    fd.append('visual', String(visual));
    setBusy(true);
    setStatus('Converting… this can take a few minutes.');
    try {
      const data = await send('/api/converter/pdf', { method: 'POST', body: fd });
      setOutput(JSON.stringify(data.json, null, 2));
      setTitle((t) => t || data.json?.title_en || file?.name.replace(/\.pdf$/i, '') || '');
      setStatus([`Converted ${data.pages} page(s). Review before saving.`, ...(Array.isArray(data.warnings) ? data.warnings : [])].join(' '));
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  let parsed: unknown = null;
  try {
    parsed = output ? JSON.parse(output) : null;
  } catch {
    parsed = null;
  }

  const save = async () => {
    setBusy(true);
    try {
      const data = await send('/api/converter/save-matn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ json: parsed, title, subject, course }),
      });
      setStatus(`Saved ${data.passages} passage(s) to Hifz & Mutoon${course ? ` and linked to ${course}` : ''}.`);
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">PDF to Mutoon</h1>
        <p className="text-xs text-slate-500">Turn book pages into JSON or text, then save them as a Matn.</p>
      </div>

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs font-semibold text-slate-700 sm:grid-cols-2">
        <label>
          Upload PDF
          <input type="file" accept="application/pdf" className={box} onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <label>
          Or a Books Library PDF
          <select className={box} value={bookId} disabled={!!file} onChange={(e) => setBookId(e.target.value)}>
            <option value="">Choose a book…</option>
            {books.map((b) => <option key={b.id} value={b.id}>{b.title_en}</option>)}
          </select>
        </label>
        <label>
          Sample JSON (optional, output follows its structure)
          <input type="file" accept=".json,application/json" className={box} onChange={(e) => setSample(e.target.files?.[0] || null)} />
        </label>
        <div className="flex gap-2">
          <label>
            From page
            <input type="number" min={1} className={box} value={start} onChange={(e) => setStart(Number(e.target.value) || 1)} />
          </label>
          <label>
            To page
            <input type="number" min={1} className={box} value={end} onChange={(e) => setEnd(Number(e.target.value) || 1)} />
          </label>
        </div>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" checked={visual} onChange={(e) => setVisual(e.target.checked)} />
          Read pages visually (Gemini only). Use this for scanned pages or broken Arabic.
        </label>
        <button
          className="rounded-lg bg-blue-600 px-4 py-2 text-white disabled:opacity-50 sm:col-span-2"
          disabled={busy || (!file && !bookId) || end < start}
          onClick={convert}
        >
          {busy ? 'Working…' : 'Convert'}
        </button>
      </div>

      {status && <p className="break-words rounded-lg bg-slate-100 p-3 text-xs text-slate-700">{status}</p>}

      {output && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <textarea dir="auto" className={`${box} h-96 font-mono`} value={output} onChange={(e) => setOutput(e.target.value)} />
          {!parsed && <p className="text-xs text-rose-700">The JSON has an error. Fix it to download or save.</p>}
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={!parsed} onClick={() => download('matn.json', output, 'application/json')}>Download JSON</button>
            <button className={button} disabled={!parsed} onClick={() => download('matn.txt', toText(parsed), 'text/plain;charset=utf-8')}>Download text</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input className={box} placeholder="Matn title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <SubjectSelect value={subject} onChange={setSubject} />
            <select className={box} value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="">Do not link to a course</option>
              {courses.map((c) => <option key={`${c.subject}|${c.course}`} value={c.course}>{c.course}</option>)}
            </select>
          </div>
          <button className={button} disabled={!parsed || !title.trim() || busy} onClick={save}>Save to Mutoon</button>
        </div>
      )}
    </div>
  );
}
