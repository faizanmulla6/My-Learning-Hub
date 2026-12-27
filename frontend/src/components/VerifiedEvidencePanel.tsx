import { useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { VerifiedEvidence } from '../types';

interface Props {
  evidence?: VerifiedEvidence;
  verifying: boolean;
  saving: boolean;
  error: string;
  onRunPass1: (source: 'transcript' | 'detailed' | 'concise') => void;
  onSave: (next: VerifiedEvidence) => void;
  onGoToNotes: () => void;
}

function gradingBadgeClass(grading?: string): string {
  const g = (grading || '').toLowerCase();
  if (g.includes('sahih')) return 'border-emerald-300 bg-emerald-50 text-emerald-800';
  if (g.includes('hasan')) return 'border-blue-300 bg-blue-50 text-blue-800';
  if (g.includes("da'if") || g.includes('daif') || g.includes('mawdu'))
    return 'border-rose-300 bg-rose-50 text-rose-800';
  return 'border-amber-300 bg-amber-50 text-amber-800';
}

export default function VerifiedEvidencePanel({
  evidence,
  verifying,
  saving,
  error,
  onRunPass1,
  onSave,
  onGoToNotes,
}: Props) {
  const [source, setSource] = useState<'transcript' | 'detailed' | 'concise'>('transcript');
  const quran = evidence?.quran || [];
  const hadith = evidence?.hadith || [];
  const salaf = evidence?.salaf_tafsir || [];
  const total = quran.length + hadith.length + salaf.length;

  const updateList = <K extends keyof VerifiedEvidence>(
    key: K,
    updater: (items: NonNullable<VerifiedEvidence[K]>) => NonNullable<VerifiedEvidence[K]>
  ) => {
    const base: VerifiedEvidence = {
      quran: [...quran],
      hadith: [...hadith],
      salaf_tafsir: [...salaf],
    };
    base[key] = updater((base[key] || []) as NonNullable<VerifiedEvidence[K]>);
    onSave(base);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Verified Evidence Panel (Two-Pass MCP)
          </h3>
          <p className="text-xs text-slate-500">
            <strong>Pass 1:</strong> Extract &amp; verify Quran Ayat, Asbab al-Nuzul, multi-Tafsir comparisons, Hadith gradings, and classical book citations into SQLite.{' '}
            <strong>Pass 2:</strong> Generate notes instantly using only your approved items.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as typeof source)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="transcript">From Transcript</option>
            <option value="detailed">From Detailed Notes</option>
            <option value="concise">From Concise Notes</option>
          </select>
          <button
            onClick={() => onRunPass1(source)}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {verifying ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Verifying MCPs...
              </>
            ) : (
              <>
                <BookOpenCheck className="h-3.5 w-3.5" />
                {total > 0 ? 'Re-Run Pass 1 (MCP)' : 'Run Pass 1 (Verify MCP)'}
              </>
            )}
          </button>
          {total > 0 && (
            <button
              onClick={onGoToNotes}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Proceed to Pass 2 (Notes)
            </button>
          )}
        </div>
      </div>

      {saving && (
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-3 py-1 text-[11px] font-medium text-blue-700">
          <Save className="h-3 w-3" />
          Saving approved evidence...
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {total === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
          No cached MCP evidence yet. Click <strong>Run Pass 1 (Verify MCP)</strong> to pull canonical Quran Ayat, Asbab al-Nuzul, Tafsir comparisons, Hadith gradings, and classical book citations.
        </div>
      ) : (
        <div className="space-y-5">
          {/* QURAN SECTION */}
          {quran.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-blue-800">
                Quranic Ayat, Asbab al-Nuzul &amp; Tafsir ({quran.length})
              </h4>
              {quran.map((q, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    q.include === false
                      ? 'border-slate-200 bg-slate-50 opacity-60'
                      : 'border-blue-200 bg-blue-50/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={q.include !== false}
                        onChange={(e) =>
                          updateList('quran', (list) =>
                            list.map((it, i) =>
                              i === idx ? { ...it, include: e.target.checked } : it
                            )
                          )
                        }
                        className="rounded border-slate-300 text-blue-600"
                        title="Include in Pass 2 note generation"
                      />
                      <span className="text-xs font-bold text-slate-900">{q.reference}</span>
                      <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {q.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {q.source_url && (
                        <a
                          href={q.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                        >
                          Quran.com <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        onClick={() =>
                          updateList('quran', (list) => list.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-rose-600"
                        title="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {q.verified_arabic && (
                    <p className="arabic-quote-block rounded-lg bg-white p-2.5 text-base" dir="rtl">
                      {q.verified_arabic}
                    </p>
                  )}
                  {q.verified_translation && (
                    <p className="text-xs italic text-slate-700">{q.verified_translation}</p>
                  )}
                  {q.asbab_nuzul && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
                      <span className="font-bold">Revelation Context (Asbab al-Nuzul): </span>
                      {q.asbab_nuzul}
                    </div>
                  )}
                  {q.tafsirs && q.tafsirs.length > 0 && (
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {q.tafsirs.map((tf, ti) => (
                        <div
                          key={ti}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px] text-slate-700"
                        >
                          <div className="mb-1 font-bold text-indigo-700">{tf.source}</div>
                          <p className="leading-relaxed">{tf.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* HADITH SECTION */}
          {hadith.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                Hadith &amp; Authenticity Gradings ({hadith.length})
              </h4>
              {hadith.map((h, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    h.include === false
                      ? 'border-slate-200 bg-slate-50 opacity-60'
                      : 'border-emerald-200 bg-emerald-50/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="checkbox"
                        checked={h.include !== false}
                        onChange={(e) =>
                          updateList('hadith', (list) =>
                            list.map((it, i) =>
                              i === idx ? { ...it, include: e.target.checked } : it
                            )
                          )
                        }
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span className="text-xs font-bold text-slate-900">{h.reference}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${gradingBadgeClass(
                          h.grading
                        )}`}
                      >
                        {h.grading || 'Unverified'}
                        {h.grading_scholar ? ` — ${h.grading_scholar}` : ''}
                      </span>
                    </div>
                    <button
                      onClick={() =>
                        updateList('hadith', (list) => list.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {h.verified_text && (
                    <p className="rounded-lg bg-white border border-slate-200 p-2.5 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                      {h.verified_text}
                    </p>
                  )}
                  {h.source_title && (
                    <p className="text-[11px] font-medium text-emerald-800">
                      Source: {h.source_title}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* CLASSICAL BOOK / SALAF CITATIONS */}
          {salaf.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-purple-800">
                Classical Books &amp; Salaf Citations ({salaf.length})
              </h4>
              {salaf.map((s, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    s.include === false
                      ? 'border-slate-200 bg-slate-50 opacity-60'
                      : 'border-purple-200 bg-purple-50/30'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={s.include !== false}
                        onChange={(e) =>
                          updateList('salaf_tafsir', (list) =>
                            list.map((it, i) =>
                              i === idx ? { ...it, include: e.target.checked } : it
                            )
                          )
                        }
                        className="rounded border-slate-300 text-purple-600"
                      />
                      <span className="text-xs font-bold text-slate-900">{s.reference}</span>
                      <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                        {s.source_title || s.status}
                      </span>
                    </div>
                    <button
                      onClick={() =>
                        updateList('salaf_tafsir', (list) => list.filter((_, i) => i !== idx))
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="rounded-lg bg-white border border-slate-200 p-2.5 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                    {s.verified_text}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
