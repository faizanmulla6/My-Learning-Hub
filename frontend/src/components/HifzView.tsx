import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, FileText, Mic, Plus, Trash2, Upload } from 'lucide-react';
import { PdfToMutoonPanel } from './PdfToMutoonPanel';

interface HifzDalil {
  type?: string;
  surah?: number;
  ayah_start?: number;
  ayah_end?: number;
  reference?: string;
}

interface HifzPassage {
  id: number;
  matn_id: number;
  order_index: number;
  title: string;
  arabic_text: string;
  translation_en: string;
  translation_ur?: string;
  dalil_json?: string;
  stage: number;
  next_review_at?: string;
}

interface HifzMatn {
  id: number;
  title_en: string;
  title_ar: string;
  category: string;
  passages: HifzPassage[];
}

const STAGE_LABELS = ['New', 'Read', 'Half recall', 'Mastered'];
const STAGE_STYLES = [
  'text-slate-600',
  'text-blue-700',
  'text-amber-800',
  'text-emerald-700',
];

function hideHalfWords(text: string): string {
  return text
    .split(/\s+/)
    .map((w, i) => (i % 2 === 1 ? '____' : w))
    .join(' ');
}

export function HifzView() {
  const [matns, setMatns] = useState<HifzMatn[]>([]);
  const [activeMatnId, setActiveMatnId] = useState<number | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const [recallMode, setRecallMode] = useState<'read' | 'half' | 'hidden'>('read');
  const [transLang, setTransLang] = useState<'en' | 'ur'>('en');

  const [showAddMatn, setShowAddMatn] = useState(false);
  const [newMatnTitle, setNewMatnTitle] = useState('');
  const [newMatnAr, setNewMatnAr] = useState('');

  const [showAddPassage, setShowAddPassage] = useState(false);
  const [newPTitle, setNewPTitle] = useState('');
  const [newPAr, setNewPAr] = useState('');
  const [newPEn, setNewPEn] = useState('');

  const [showBulk, setShowBulk] = useState(false);
  const [showPdfConvert, setShowPdfConvert] = useState(false);
  const [bulkAr, setBulkAr] = useState('');
  const [bulkEn, setBulkEn] = useState('');
  const [splitMode, setSplitMode] = useState<'blank' | 'line' | 'delimiter'>('blank');
  const [customDelim, setCustomDelim] = useState('---');
  const [bulkMsg, setBulkMsg] = useState('');

  const load = async () => {
    const res = await fetch('/api/hifz');
    const data = await res.json();
    const list: HifzMatn[] = Array.isArray(data.matns) ? data.matns : [];
    setMatns(list);
    if (list.length > 0 && !activeMatnId) setActiveMatnId(list[0].id);
  };

  useEffect(() => {
    void load();
  }, []);

  const activeMatn = matns.find((m) => m.id === activeMatnId) || matns[0];
  const passages = activeMatn?.passages || [];
  const current = passages[activeIdx];

  const markStage = async (passage: HifzPassage, stage: number) => {
    const res = await fetch(`/api/hifz/passages/${passage.id}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    });
    const data = await res.json();
    if (res.ok && data.passage) {
      setMatns((prev) =>
        prev.map((m) =>
          m.id === activeMatn?.id
            ? { ...m, passages: m.passages.map((p) => (p.id === data.passage.id ? data.passage : p)) }
            : m
        )
      );
    }
  };

  const addMatn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMatnTitle.trim()) return;
    const res = await fetch('/api/hifz/matns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title_en: newMatnTitle.trim(), title_ar: newMatnAr.trim() }),
    });
    const data = await res.json();
    if (res.ok && data.matn) {
      setNewMatnTitle('');
      setNewMatnAr('');
      setShowAddMatn(false);
      await load();
      setActiveMatnId(data.matn.id);
      setActiveIdx(0);
    }
  };

  const addPassage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatn || !newPAr.trim()) return;
    const res = await fetch(`/api/hifz/matns/${activeMatn.id}/passages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_index: passages.length + 1,
        title: newPTitle.trim() || `Passage ${passages.length + 1}`,
        arabic_text: newPAr.trim(),
        translation_en: newPEn.trim(),
      }),
    });
    if (res.ok) {
      setNewPTitle('');
      setNewPAr('');
      setNewPEn('');
      setShowAddPassage(false);
      await load();
    }
  };

  const deleteMatn = async (id: number) => {
    if (!window.confirm('Delete this Matn and all its memorization passages?')) return;
    const res = await fetch(`/api/hifz/matns/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setActiveMatnId(null);
      setActiveIdx(0);
      await load();
    }
  };

  const splitText = (text: string): string[] => {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (splitMode === 'blank') return trimmed.split(/\r?\n\s*\r?\n+/).map((p) => p.trim()).filter(Boolean);
    if (splitMode === 'line') return trimmed.split(/\r?\n+/).map((p) => p.trim()).filter(Boolean);
    return (customDelim ? trimmed.split(customDelim) : [trimmed]).map((p) => p.trim()).filter(Boolean);
  };

  const previewAr = splitText(bulkAr);
  const previewEn = splitText(bulkEn);

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMatn || previewAr.length === 0) return;
    const payload = previewAr.map((ar, idx) => ({
      title: `Passage ${passages.length + idx + 1}`,
      arabic_text: ar,
      translation_en: previewEn[idx] || '',
    }));
    const res = await fetch(`/api/hifz/matns/${activeMatn.id}/bulk-passages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passages: payload }),
    });
    const data = await res.json();
    if (res.ok) {
      setBulkAr('');
      setBulkEn('');
      setShowBulk(false);
      setBulkMsg(`Imported ${data.added_count} passages into ${activeMatn.title_en}!`);
      setTimeout(() => setBulkMsg(''), 3500);
      await load();
    }
  };

  const handleBulkFile = async (file?: File) => {
    if (!file || !activeMatn) return;
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.json')) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && parsed.title && Array.isArray(parsed.sections)) {
          const res = await fetch('/api/hifz/import-matn', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(parsed),
          });
          const data = await res.json();
          if (res.ok) {
            setShowBulk(false);
            setActiveMatnId(data.matn_id);
            setActiveIdx(0);
            setBulkMsg(`Imported trilingual Matn JSON (${data.added_count} sections added)!`);
            setTimeout(() => setBulkMsg(''), 4000);
            await load();
            return;
          }
        }
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.passages) ? parsed.passages : [];
        if (!list.length) {
          setBulkMsg('JSON file had no passages array.');
          return;
        }
        const res = await fetch(`/api/hifz/matns/${activeMatn.id}/bulk-passages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passages: list }),
        });
        const data = await res.json();
        if (res.ok) {
          setShowBulk(false);
          setBulkMsg(`Imported ${data.added_count} passages from ${file.name}!`);
          setTimeout(() => setBulkMsg(''), 3500);
          await load();
        }
      } catch {
        setBulkMsg('Invalid JSON file.');
      }
    } else {
      setBulkAr(text);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-bold text-slate-900"
            title="3-stage spaced repetition: read, half recall, then recite from memory"
          >
            Hifz &amp; Mutoon memorization
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowPdfConvert((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4" /> Convert PDF to Mutoon JSON
          </button>
          {activeMatn && (
            <button
              onClick={() => setShowBulk((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-4 w-4" /> Bulk import
            </button>
          )}
          <button
            onClick={() => setShowAddMatn((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-4 py-2 text-sm font-semibold ${
              showAddMatn || showBulk || showAddPassage || showPdfConvert
                ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                : 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            <Plus className="h-4 w-4" /> Add matn or text
          </button>
        </div>
      </div>

      {bulkMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800">
          {bulkMsg}
        </div>
      )}

      {showPdfConvert && (
        <PdfToMutoonPanel
          onClose={() => setShowPdfConvert(false)}
          onImported={async (matnId, message) => {
            setShowPdfConvert(false);
            setActiveMatnId(matnId);
            setActiveIdx(0);
            setBulkMsg(message);
            setTimeout(() => setBulkMsg(''), 4500);
            await load();
          }}
        />
      )}

      {showBulk && activeMatn && (
        <form onSubmit={handleBulkSubmit} className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900">Import passages into {activeMatn.title_en}</div>
            </div>
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Upload className="h-3.5 w-3.5" /> Upload .txt or .json file
              <input
                type="file"
                accept=".txt,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void handleBulkFile(f);
                }}
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-slate-600">Split by:</span>
            {(['blank', 'line', 'delimiter'] as const).map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => setSplitMode(m)}
                className={`rounded-full px-2.5 py-1 font-semibold ${splitMode === m ? 'border border-blue-600 bg-blue-50 text-blue-700' : 'border border-slate-200 bg-white text-slate-600'}`}
              >
                {m === 'blank' ? 'Blank line' : m === 'line' ? 'Single line' : 'Custom delimiter'}
              </button>
            ))}
            {splitMode === 'delimiter' && (
              <input
                value={customDelim}
                onChange={(e) => setCustomDelim(e.target.value)}
                className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              />
            )}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <textarea
              rows={5}
              dir="rtl"
              placeholder="Paste Arabic passages separated by blank lines..."
              value={bulkAr}
              onChange={(e) => setBulkAr(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
            />
            <textarea
              rows={5}
              placeholder="Optional matching translations (same split order)..."
              value={bulkEn}
              onChange={(e) => setBulkEn(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-xs"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600">
              Preview: <strong>{previewAr.length}</strong> passage{previewAr.length === 1 ? '' : 's'} detected
            </span>
            <button
              type="submit"
              disabled={previewAr.length === 0}
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Import {previewAr.length} passages
            </button>
          </div>
        </form>
      )}

      {showAddMatn && (
        <form onSubmit={addMatn} className="grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 sm:grid-cols-3">
          <input
            required
            placeholder="Title (e.g. Qawaid al-Arba')"
            value={newMatnTitle}
            onChange={(e) => setNewMatnTitle(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <input
            dir="rtl"
            placeholder="العنوان بالعربية"
            value={newMatnAr}
            onChange={(e) => setNewMatnAr(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Create matn
          </button>
        </form>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Matns sidebar */}
        <div className="space-y-2 lg:col-span-4">
          {matns.map((m) => {
            const mastered = m.passages.filter((p) => p.stage >= 3).length;
            const active = m.id === activeMatn?.id;
            return (
              <div
                key={m.id}
                onClick={() => {
                  setActiveMatnId(m.id);
                  setActiveIdx(0);
                  setRecallMode('read');
                }}
                className={`cursor-pointer rounded-xl border p-4 transition ${
                  active ? 'border-emerald-400 bg-emerald-50/70' : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{m.title_en}</div>
                    {m.title_ar && (
                      <div dir="rtl" className="text-base text-slate-700" style={{ fontFamily: 'var(--font-matn-arabic)' }}>
                        {m.title_ar}
                      </div>
                    )}
                    <div className="mt-1 text-xs text-slate-500">
                      {mastered} / {m.passages.length} mastered
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteMatn(m.id);
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Delete matn"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Practice Area */}
        <div className="space-y-4 lg:col-span-8">
          {activeMatn && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {passages.map((p, idx) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setActiveIdx(idx);
                        setRecallMode('read');
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        idx === activeIdx
                          ? 'border border-slate-900 bg-slate-100 text-slate-900'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {p.title}
                    </button>
                  ))}
                  <button
                    onClick={() => setShowAddPassage((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add passage
                  </button>
                </div>
                {current && (
                  <span className={`text-[11px] font-semibold ${STAGE_STYLES[current.stage] || STAGE_STYLES[0]}`}>
                    {STAGE_LABELS[current.stage] || 'New'}
                  </span>
                )}
              </div>

              {showAddPassage && (
                <form onSubmit={addPassage} className="space-y-2 rounded-lg bg-slate-50 p-3">
                  <input
                    placeholder="Passage title (e.g. Hadith 2 — Islam, Iman, Ihsan)"
                    value={newPTitle}
                    onChange={(e) => setNewPTitle(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <textarea
                    required
                    rows={3}
                    dir="rtl"
                    placeholder="النص العربي مع التشكيل..."
                    value={newPAr}
                    onChange={(e) => setNewPAr(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                  <textarea
                    rows={2}
                    placeholder="English / Urdu translation..."
                    value={newPEn}
                    onChange={(e) => setNewPEn(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                  <button type="submit" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                    Save passage
                  </button>
                </form>
              )}

              {current ? (
                <>
                  {/* Mode Switcher */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => setRecallMode('read')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        recallMode === 'read' ? 'border border-blue-600 bg-blue-50 text-blue-700' : 'border border-slate-200 text-slate-600'
                      }`}
                    >
                      <Eye className="h-3.5 w-3.5" /> Read full text
                    </button>
                    <button
                      onClick={() => setRecallMode('half')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        recallMode === 'half' ? 'border border-amber-500 bg-amber-50 text-amber-800' : 'border border-slate-200 text-slate-600'
                      }`}
                    >
                      <EyeOff className="h-3.5 w-3.5" /> Half recall
                    </button>
                    <button
                      onClick={() => setRecallMode('hidden')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        recallMode === 'hidden' ? 'border border-slate-800 bg-slate-100 text-slate-900' : 'border border-slate-200 text-slate-600'
                      }`}
                    >
                      <Mic className="h-3.5 w-3.5" /> Hidden (recite)
                    </button>
                  </div>

                  {/* Arabic Display Card */}
                  <div className="rounded-xl bg-emerald-50/40 p-6">
                    {recallMode === 'hidden' ? (
                      <div className="py-6 text-center text-sm font-medium text-slate-500">
                        Text hidden — recite from memory, then switch to <strong>Read full text</strong> to verify.
                      </div>
                    ) : (
                      <p
                        dir="rtl"
                        lang="ar"
                        className="text-right text-slate-900"
                        style={{
                          fontFamily: 'var(--font-matn-arabic)',
                          fontSize: '1.55rem',
                          lineHeight: 2.35,
                        }}
                      >
                        {recallMode === 'half' ? hideHalfWords(current.arabic_text) : current.arabic_text}
                      </p>
                    )}
                    {(current.translation_en || current.translation_ur) && recallMode === 'read' && (
                      <div className="mt-4 border-t border-emerald-200/70 pt-3 space-y-2">
                        {current.translation_en && current.translation_ur && (
                          <div className="inline-flex rounded-md border border-emerald-200 bg-white p-0.5 text-[11px] font-semibold">
                            <button
                              type="button"
                              onClick={() => setTransLang('en')}
                              className={`rounded px-2 py-0.5 ${transLang === 'en' ? 'bg-emerald-100 text-emerald-800' : 'text-slate-600'}`}
                            >
                              EN
                            </button>
                            <button
                              type="button"
                              onClick={() => setTransLang('ur')}
                              className={`rounded px-2 py-0.5 ${transLang === 'ur' ? 'bg-emerald-100 text-emerald-800' : 'text-slate-600'}`}
                            >
                              اردو
                            </button>
                          </div>
                        )}
                        {transLang === 'ur' && current.translation_ur ? (
                          <p
                            dir="rtl"
                            className="text-right whitespace-pre-line text-slate-800"
                            style={{ fontFamily: 'var(--font-urdu-translation)', fontSize: '1.08rem', lineHeight: 2.1 }}
                          >
                            {current.translation_ur}
                          </p>
                        ) : (
                          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
                            {current.translation_en || current.translation_ur}
                          </p>
                        )}
                      </div>
                    )}
                    {(() => {
                      let dalils: HifzDalil[] = [];
                      try {
                        const p = JSON.parse(current.dalil_json || '[]');
                        if (Array.isArray(p)) dalils = p;
                      } catch {
                        dalils = [];
                      }
                      if (!dalils.length || recallMode !== 'read') return null;
                      return (
                        <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1" dir="ltr">
                          {dalils.map((d, di) => {
                            const label =
                              d.type === 'quran' && d.surah
                                ? `Quran ${d.surah}:${d.ayah_start}${d.ayah_end && d.ayah_end !== d.ayah_start ? `–${d.ayah_end}` : ''}`
                                : d.reference || d.type || 'Dalil';
                            return (
                              <span
                                key={di}
                                className="text-[11px] font-semibold text-emerald-800"
                              >
                                {label}
                              </span>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Stage Marking */}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-500">Mark progress:</span>
                    {[1, 2, 3].map((stg) => (
                      <button
                        key={stg}
                        onClick={() => void markStage(current, stg)}
                        className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                          current.stage === stg
                            ? 'border border-emerald-600 bg-emerald-50 text-emerald-800'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> {STAGE_LABELS[stg]}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="py-8 text-center text-sm text-slate-500">
                  Click <strong>Add passage</strong> to add your first memorization text.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
