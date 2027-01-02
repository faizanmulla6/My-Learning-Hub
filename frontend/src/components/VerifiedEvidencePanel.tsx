import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { VerifiedEvidence } from '../types';

const STATUS_LABELS: Record<string, string> = {
  verified: 'Verified',
  partial: 'Partially verified',
  not_found: 'Not found',
  needs_key: 'Needs API key',
};

function statusLabel(status?: string): string {
  if (!status) return '';
  return STATUS_LABELS[status] || status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ');
}

interface Props {
  evidence?: VerifiedEvidence;
  verifying: boolean;
  saving: boolean;
  error: string;
  onRunPass1: (source: 'transcript' | 'detailed' | 'concise') => void;
  onSave: (next: VerifiedEvidence) => void;
  onGoToNotes: () => void;
}

function isMostlyAr(s?: string): boolean {
  const t = (s || '').trim();
  if (!t) return false;
  const ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
  const la = (t.match(/[A-Za-z]/g) || []).length;
  return ar > 0 && (la === 0 || ar > la);
}

function formatTafsirText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim().replace(/^#{1,6}\s+/, '').replace(/^>\s*/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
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
    <div className="app-body-text rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3
            className="app-ref-text text-sm font-semibold text-ink"
            title="Verification extracts and checks Quran ayat, Asbab al-Nuzul, tafsir comparisons, hadith gradings and classical book citations, then saves them locally."
          >
            Verified evidence
          </h3>
          <p className="text-xs text-slate-500">
            Notes are generated only from the items you keep checked.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as typeof source)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="transcript">From transcript</option>
            <option value="detailed">From detailed notes</option>
            <option value="concise">From concise notes</option>
          </select>
          <button
            onClick={() => onRunPass1(source)}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {verifying ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Verifying...
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5" />
                {total > 0 ? 'Re-verify evidence' : 'Verify evidence'}
              </>
            )}
          </button>
          {total > 0 && (
            <button
              onClick={onGoToNotes}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Go to notes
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
          No evidence yet. Verify to pull canonical Quran ayat, Asbab al-Nuzul, tafsir comparisons, hadith gradings and classical book citations.
        </div>
      ) : (
        <div className="space-y-5">
          {/* QURAN SECTION */}
          {quran.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="app-ref-text text-xs font-bold text-blue-800">
                Quranic ayat, Asbab al-Nuzul &amp; tafsir ({quran.length})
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
                        title="Include in note generation"
                      />
                      <span
                        dir={isMostlyAr(q.reference) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(q.reference) ? 'ar' : undefined}
                        className={`font-bold text-slate-900 ${isMostlyAr(q.reference) ? 'app-arabic-body !text-[1rem] !leading-[1.7]' : 'app-ref-text text-xs'}`}
                      >
                        {q.reference}
                      </span>
                      <span
                        className={`app-ref-text text-2xs font-semibold ${
                          q.status === 'verified' ? 'text-ink-2' : 'rounded-sm bg-warn-soft px-2 py-0.5 text-warn-ink'
                        }`}
                      >
                        {statusLabel(q.status)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {q.source_url && (
                        <a
                          href={q.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="app-ref-text inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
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
                  {q.quote_in_notes && (
                    <div className="space-y-0.5 text-slate-600">
                      <span dir="ltr" className="app-ref-text block text-2xs font-bold">In notes</span>
                      <p
                        dir={isMostlyAr(q.quote_in_notes) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(q.quote_in_notes) ? 'ar' : undefined}
                        className={
                          isMostlyAr(q.quote_in_notes)
                            ? 'app-quran-arabic text-right !text-[1.15rem] !leading-[2]'
                            : 'app-body-text text-xs'
                        }
                      >
                        {q.quote_in_notes}
                      </p>
                    </div>
                  )}
                  {q.verified_arabic && (
                    <p dir="rtl" lang="ar" className="app-quran-arabic rounded-lg border border-slate-100 bg-white px-3 py-2.5 text-right text-slate-900">
                      {q.verified_arabic}
                    </p>
                  )}
                  {q.verified_translation && (
                    <p className="app-body-text text-xs italic text-slate-700">{q.verified_translation}</p>
                  )}
                  {q.asbab_nuzul && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-amber-900">
                      <div dir="ltr" className="app-ref-text mb-1 text-[11px] font-bold">
                        Revelation context (Asbab al-Nuzul)
                      </div>
                      <p
                        dir={isMostlyAr(q.asbab_nuzul) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(q.asbab_nuzul) ? 'ar' : undefined}
                        className={isMostlyAr(q.asbab_nuzul) ? 'app-arabic-body text-right' : 'app-body-text text-[11px] leading-relaxed'}
                      >
                        {q.asbab_nuzul}
                      </p>
                    </div>
                  )}
                  {q.tafsirs && q.tafsirs.length > 0 && (
                    <div className={`grid grid-cols-1 gap-2 ${q.tafsirs.length > 1 ? 'md:grid-cols-2' : ''}`}>
                      {q.tafsirs.map((tf, ti) => (
                        <div
                          key={ti}
                          className={`rounded-lg border border-slate-200 bg-white p-3 text-slate-700 ${
                            q.tafsirs!.length > 1 && q.tafsirs!.length % 2 === 1 && ti === q.tafsirs!.length - 1
                              ? 'md:col-span-2'
                              : ''
                          }`}
                        >
                          <div className="app-ref-text mb-1.5 text-[11px] font-bold text-indigo-700">{tf.source}</div>
                          <p
                            dir={isMostlyAr(tf.text) ? 'rtl' : 'auto'}
                            lang={isMostlyAr(tf.text) ? 'ar' : undefined}
                            className={`whitespace-pre-line ${
                              isMostlyAr(tf.text) ? 'app-arabic-body text-right' : 'app-body-text text-[11px] leading-relaxed'
                            }`}
                          >
                            {formatTafsirText(tf.text)}
                          </p>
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
              <h4 className="app-ref-text text-xs font-bold text-emerald-800">
                Hadith &amp; authenticity gradings ({hadith.length})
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
                      <span
                        dir={isMostlyAr(h.reference) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(h.reference) ? 'ar' : undefined}
                        className={`font-bold text-slate-900 ${isMostlyAr(h.reference) ? 'app-arabic-body !text-[1rem] !leading-[1.7]' : 'app-ref-text text-xs'}`}
                      >
                        {h.reference}
                      </span>
                      <span
                        className={`app-ref-text rounded-full border px-2 py-0.5 text-[10px] font-bold ${gradingBadgeClass(
                          h.grading
                        )}`}
                      >
                        {h.grading || 'Unverified'}
                        {h.grading_scholar ? ` — ${h.grading_scholar}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {h.source_url && (
                        <a
                          href={h.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="app-ref-text inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        onClick={() =>
                          updateList('hadith', (list) => list.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-rose-600"
                        title="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {h.quote_in_notes && (
                    <div className="space-y-0.5 text-slate-600">
                      <span dir="ltr" className="app-ref-text block text-2xs font-bold">In notes</span>
                      <p
                        dir={isMostlyAr(h.quote_in_notes) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(h.quote_in_notes) ? 'ar' : undefined}
                        className={
                          isMostlyAr(h.quote_in_notes)
                            ? 'app-hadith-arabic text-right !text-[1.1rem] !leading-[1.95]'
                            : 'app-body-text text-xs'
                        }
                      >
                        {h.quote_in_notes}
                      </p>
                    </div>
                  )}
                  {h.verified_text && (
                    <p
                      dir={isMostlyAr(h.verified_text) ? 'rtl' : 'auto'}
                      lang={isMostlyAr(h.verified_text) ? 'ar' : undefined}
                      className={`rounded-lg bg-white border border-slate-200 p-2.5 text-slate-800 whitespace-pre-line ${
                        isMostlyAr(h.verified_text) ? 'app-hadith-arabic text-right' : 'app-body-text text-xs leading-relaxed'
                      }`}
                    >
                      {formatTafsirText(h.verified_text)}
                    </p>
                  )}
                  {h.source_title && (
                    <div className="flex flex-wrap items-baseline gap-1.5 text-emerald-800">
                      <span dir="ltr" className="app-ref-text text-[11px] font-semibold">Source:</span>
                      <span
                        dir={isMostlyAr(h.source_title) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(h.source_title) ? 'ar' : undefined}
                        className={`font-medium ${
                          isMostlyAr(h.source_title) ? 'app-arabic-body !text-[0.95rem]' : 'app-ref-text text-[11px]'
                        }`}
                      >
                        {h.source_title}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* CLASSICAL BOOK / SALAF CITATIONS */}
          {salaf.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="app-ref-text text-xs font-bold text-purple-800">
                Classical books &amp; Salaf citations ({salaf.length})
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
                    <div className="flex flex-wrap items-center gap-2">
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
                      <span
                        dir={isMostlyAr(s.reference) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(s.reference) ? 'ar' : undefined}
                        className={`font-bold text-slate-900 ${isMostlyAr(s.reference) ? 'app-arabic-body !text-[1rem] !leading-[1.7]' : 'app-ref-text text-xs'}`}
                      >
                        {s.reference}
                      </span>
                      <span
                        dir={isMostlyAr(s.source_title || s.status) ? 'rtl' : 'ltr'}
                        className={`rounded-full bg-white border border-slate-200 px-2 py-0.5 font-semibold text-purple-700 ${
                          isMostlyAr(s.source_title || s.status) ? 'app-arabic-body !text-[0.85rem] !leading-[1.5]' : 'app-ref-text text-[10px]'
                        }`}
                      >
                        {s.source_title || statusLabel(s.status)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {s.source_url && (
                        <a
                          href={s.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="app-ref-text inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        onClick={() =>
                          updateList('salaf_tafsir', (list) => list.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-rose-600"
                        title="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {s.quote_in_notes && (
                    <div className="space-y-0.5 text-slate-600">
                      <span dir="ltr" className="app-ref-text block text-2xs font-bold">In notes</span>
                      <p
                        dir={isMostlyAr(s.quote_in_notes) ? 'rtl' : 'ltr'}
                        lang={isMostlyAr(s.quote_in_notes) ? 'ar' : undefined}
                        className={
                          isMostlyAr(s.quote_in_notes)
                            ? 'app-arabic-body text-right !text-[0.98rem] !leading-[1.85]'
                            : 'app-body-text text-xs'
                        }
                      >
                        {s.quote_in_notes}
                      </p>
                    </div>
                  )}
                  <p
                    dir={isMostlyAr(s.verified_text) ? 'rtl' : 'auto'}
                    lang={isMostlyAr(s.verified_text) ? 'ar' : undefined}
                    className={`rounded-lg bg-white border border-slate-200 p-2.5 text-slate-800 whitespace-pre-line ${
                      isMostlyAr(s.verified_text) ? 'app-arabic-body text-right' : 'app-body-text text-xs leading-relaxed'
                    }`}
                  >
                    {formatTafsirText(s.verified_text)}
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
