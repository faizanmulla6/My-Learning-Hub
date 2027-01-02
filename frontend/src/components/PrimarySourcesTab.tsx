import { useEffect, useState } from 'react';
import { BookMarked, BookOpen, Loader2, Plus, Search } from 'lucide-react';
import { IslamHouseTab } from './IslamHouseTab';

interface TranslationMeta {
  key: string;
  language_iso_code: string;
  title: string;
}

interface HadeethCategory {
  id: string;
  title: string;
  hadeeths_count?: string;
}

interface HadeethBrief {
  id: string;
  title: string;
}

interface HadeethFull {
  id: string;
  title: string;
  hadeeth: string;
  attribution?: string;
  grade?: string;
  explanation?: string;
  hints?: string[];
  reference?: string;
}

interface UmmahCollection {
  id: string;
  label: string;
}

function languageLabel(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
}

interface Props {
  onSendToHifz: (title: string, arabicText: string) => void;
  notify: (msg: string) => void;
}

export function PrimarySourcesTab({ onSendToHifz, notify }: Props) {
  const [sub, setSub] = useState<'quranenc' | 'hadeethenc' | 'kutub' | 'islamhouse'>('quranenc');

  // QuranEnc + Al-Sa'di
  const [translations, setTranslations] = useState<TranslationMeta[]>([]);
  const [transKey, setTransKey] = useState('english_hilali_khan');
  const [surah, setSurah] = useState(1);
  const [ayah, setAyah] = useState(1);
  const [qLoading, setQLoading] = useState(false);
  const [qResult, setQResult] = useState<{ arabic_text?: string; translation?: string; footnotes?: string } | null>(null);
  const [sadiText, setSadiText] = useState('');

  // HadeethEnc
  const [hLang, setHLang] = useState<'en' | 'ar' | 'ur' | 'roman'>('en');
  const hApiLang = hLang === 'roman' ? 'en' : hLang;
  const [hCats, setHCats] = useState<HadeethCategory[]>([]);
  const [hCatId, setHCatId] = useState('');
  const [hList, setHList] = useState<HadeethBrief[]>([]);
  const [hOne, setHOne] = useState<HadeethFull | null>(null);
  const [hLoading, setHLoading] = useState(false);

  // UmmahAPI Kutub
  const [collections, setCollections] = useState<UmmahCollection[]>([]);
  const [colId, setColId] = useState('nawawi');
  const [hadithNum, setHadithNum] = useState('1');
  const [kLoading, setKLoading] = useState(false);
  const [kData, setKData] = useState<unknown>(null);
  const [kNote, setKNote] = useState('');

  // IslamHouse v3 now uses its built-in public API (rendered by IslamHouseTab)

  useEffect(() => {
    fetch('/api/sources/quranenc/translations')
      .then((r) => r.json())
      .then((d) => {
        const list: TranslationMeta[] = Array.isArray(d.translations) ? d.translations : [];
        setTranslations(list);
        if (list.length && !list.some((t) => t.key === transKey)) {
          const en = list.find((t) => t.language_iso_code === 'en');
          setTransKey(en ? en.key : list[0].key);
        }
      })
      .catch(() => {});

    fetch('/api/sources/ummah/hadith/collections')
      .then((r) => r.json())
      .then((d) => {
        setCollections(Array.isArray(d.collections) ? d.collections : []);
        if (d.source_note) setKNote(d.source_note);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (sub !== 'hadeethenc') return;
    let cancelled = false;
    setHList([]);
    setHOne(null);
    setHLoading(true);
    fetch(`/api/sources/hadeethenc/categories?lang=${encodeURIComponent(hApiLang)}`)
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (cancelled) return;
        if (!ok) throw new Error(d.error || 'Failed to load categories.');
        const cats = Array.isArray(d.categories) ? d.categories : [];
        setHCats(cats);
        if (cats.length) setHCatId(cats[0].id);
      })
      .catch(() => {
        if (!cancelled) notify('Failed to load HadeethEnc categories.');
      })
      .finally(() => {
        if (!cancelled) setHLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, hLang]);

  const fetchAyahAndTafsir = async (e: React.FormEvent) => {
    e.preventDefault();
    setQLoading(true);
    setQResult(null);
    setSadiText('');
    try {
      const [r1, r2] = await Promise.all([
        fetch(`/api/sources/quranenc/ayah/${encodeURIComponent(transKey)}/${surah}/${ayah}`),
        fetch(`/api/sources/tafsir/sadi/${surah}/${ayah}`),
      ]);
      const d1 = await r1.json();
      const d2 = await r2.json();
      if (r1.ok) setQResult(d1.result || null);
      if (r2.ok) setSadiText(d2.text || '');
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setQLoading(false);
    }
  };

  const fetchHadeethList = async () => {
    if (!hCatId) return;
    setHLoading(true);
    setHOne(null);
    try {
      const r = await fetch(`/api/sources/hadeethenc/list?lang=${hApiLang}&category_id=${encodeURIComponent(hCatId)}`);
      const d = await r.json();
      setHList(Array.isArray(d.data) ? d.data : []);
    } catch {
      notify('Failed to load hadiths.');
    } finally {
      setHLoading(false);
    }
  };

  const openHadeethOne = async (id: string) => {
    setHLoading(true);
    try {
      const r = await fetch(`/api/sources/hadeethenc/one/${encodeURIComponent(id)}?lang=${hApiLang}`);
      const d = await r.json();
      if (r.ok) setHOne(d.hadith || null);
    } catch {
      notify('Failed to load hadith detail.');
    } finally {
      setHLoading(false);
    }
  };

  const lookupKutub = async (e: React.FormEvent) => {
    e.preventDefault();
    setKLoading(true);
    setKData(null);
    try {
      const url = hadithNum.trim()
        ? `/api/sources/ummah/hadith/${colId}/${encodeURIComponent(hadithNum.trim())}`
        : `/api/sources/ummah/hadith/${colId}?page=1&limit=10`;
      const r = await fetch(url);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Lookup failed.');
      setKData(d.data);
      if (d.source_note) setKNote(d.source_note);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setKLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {([
          ['quranenc', "QuranEnc + Al-Sa'di tafsir"],
          ['hadeethenc', 'HadeethEnc'],
          ['kutub', 'Hadith books (Kutub)'],
          ['islamhouse', 'IslamHouse library'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSub(id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              sub === id
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 1. QuranEnc + Al-Sa'di */}
      {sub === 'quranenc' && (
        <div className="space-y-4">
          <form onSubmit={fetchAyahAndTafsir} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-12">
            <select
              value={transKey}
              onChange={(e) => setTransKey(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs md:col-span-6"
            >
              {translations.length === 0 ? (
                <option value="english_rwwad">English — Rowwad Translation Center</option>
              ) : (
                translations.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.title} ({languageLabel(t.language_iso_code)})
                  </option>
                ))
              )}
            </select>
            <input
              type="number"
              min={1}
              max={114}
              value={surah}
              onChange={(e) => setSurah(Number(e.target.value) || 1)}
              placeholder="Surah"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs md:col-span-2"
            />
            <input
              type="number"
              min={1}
              max={286}
              value={ayah}
              onChange={(e) => setAyah(Number(e.target.value) || 1)}
              placeholder="Ayah"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs md:col-span-2"
            />
            <button
              type="submit"
              disabled={qLoading}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 md:col-span-2"
            >
              {qLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Look up ayah
            </button>
          </form>

          {(qResult || sadiText) && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-x-3 text-2xs text-ok-ink">
                  <span className="font-bold tabular-nums">Quran {surah}:{ayah}</span>
                  <span>QuranEnc primary source</span>
                </div>
                {qResult?.arabic_text && (
                  <button
                    type="button"
                    onClick={() => onSendToHifz(`Quran ${surah}:${ayah}`, qResult.arabic_text || '')}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50"
                  >
                    <Plus className="h-3 w-3" /> Send to Hifz
                  </button>
                )}
              </div>
              {qResult?.arabic_text && (
                <p dir="rtl" lang="ar" className="app-quran-arabic text-right text-slate-900">
                  {qResult.arabic_text}
                </p>
              )}
              {qResult?.translation && (() => {
                const isUr = /urdu|^ur/i.test(transKey);
                const isAr = /arabic|^ar/i.test(transKey);
                return (
                  <p
                    dir={isUr || isAr ? 'rtl' : 'ltr'}
                    lang={isUr ? 'ur' : isAr ? 'ar' : undefined}
                    className={
                      isUr
                        ? 'app-urdu-translation text-right text-slate-800'
                        : isAr
                          ? 'app-arabic-body text-right text-slate-800'
                          : 'app-body-text text-sm text-slate-800'
                    }
                  >
                    {qResult.translation}
                  </p>
                );
              })()}
              {sadiText && (
                <div className="border-t border-emerald-200 pt-3 space-y-1.5">
                  <div className="app-arabic-body text-right font-bold text-emerald-900">
                    تفسير السعدي <span className="app-ref-text text-xs font-semibold text-emerald-700" dir="ltr">(Al-Sa&apos;di Arabic Tafsir)</span>
                  </div>
                  <p dir="rtl" lang="ar" className="app-arabic-body text-right text-slate-800">
                    {sadiText}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. HadeethEnc */}
      {sub === 'hadeethenc' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3.5">
            <select
              value={hLang}
              onChange={(e) => setHLang(e.target.value as 'en' | 'ar' | 'ur' | 'roman')}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="en">English</option>
              <option value="ar">العربية</option>
              <option value="ur">اردو</option>
              <option value="roman">Roman Urdu</option>
            </select>
            <select
              value={hCatId}
              onChange={(e) => setHCatId(e.target.value)}
              dir={hApiLang === 'en' ? 'ltr' : 'rtl'}
              className={`min-w-[220px] flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 ${hApiLang === 'ur' ? 'app-urdu-ui' : hApiLang === 'ar' ? 'app-arabic-body !text-sm' : 'text-xs'}`}
            >
              {hCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} {c.hadeeths_count ? `(${c.hadeeths_count})` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void fetchHadeethList()}
              disabled={hLoading}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
            >
              {hLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" />}
              Load hadiths
            </button>
          </div>

          {hLang === 'roman' && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
              HadeethEnc publishes native <strong>Arabic, English &amp; Urdu</strong> editions only — showing English results for Roman Urdu selection.
            </div>
          )}

          {hOne && (() => {
            const isUr = hApiLang === 'ur';
            const isAr = hApiLang === 'ar';
            const bodyCls = isUr
              ? 'app-urdu-body text-right'
              : isAr
                ? 'app-hadith-arabic text-right'
                : 'app-body-text text-sm';
            const titleCls = isUr
              ? 'app-urdu-body !font-bold text-right text-indigo-950'
              : isAr
                ? 'app-hadith-arabic !font-bold text-right text-indigo-950'
                : 'app-body-text text-base font-bold text-indigo-950';
            const pillCls = isUr
              ? 'app-urdu-ui !text-xs'
              : isAr
                ? 'app-arabic-body !text-sm'
                : 'app-ref-text text-[11px]';
            return (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-5" dir={isUr || isAr ? 'rtl' : 'ltr'}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className={`flex-1 ${titleCls}`} lang={hApiLang}>{hOne.title}</h3>
                  <button
                    type="button"
                    dir="ltr"
                    onClick={() => onSendToHifz(hOne.title, hOne.hadeeth)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-800"
                  >
                    <Plus className="h-3 w-3" /> Send to Hifz
                  </button>
                </div>
                <p className={`${bodyCls} text-slate-900`} lang={hApiLang}>{hOne.hadeeth}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {hOne.attribution && (
                    <span className={`rounded-full bg-white px-3 py-0.5 font-semibold text-slate-700 ${pillCls}`}>
                      {hOne.attribution}
                    </span>
                  )}
                  {hOne.grade && (
                    <span className={`rounded-full bg-emerald-100 px-3 py-0.5 font-bold text-emerald-800 ${pillCls}`}>
                      {hOne.grade}
                    </span>
                  )}
                </div>
                {hOne.explanation && (
                  <div className="border-t border-indigo-200 pt-3 space-y-1.5">
                    <div className={`font-bold text-indigo-900 ${isUr ? 'app-urdu-ui !font-bold' : isAr ? 'app-arabic-body !font-bold' : 'text-xs'}`} dir={isUr || isAr ? 'rtl' : 'ltr'}>
                      {isUr ? 'تشریح / وضاحت' : isAr ? 'الشرح' : 'Explanation'}
                    </div>
                    <p className={`whitespace-pre-line text-slate-800 ${bodyCls}`} lang={hApiLang}>{hOne.explanation}</p>
                  </div>
                )}
              </div>
            );
          })()}

          {hList.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {hList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  dir={hApiLang === 'en' ? 'ltr' : 'rtl'}
                  onClick={() => void openHadeethOne(item.id)}
                  className={`rounded-xl border border-slate-200 bg-white p-3 font-semibold text-slate-800 hover:border-indigo-400 hover:bg-indigo-50/40 ${
                    hApiLang === 'ur'
                      ? 'app-urdu-ui text-right'
                      : hApiLang === 'ar'
                        ? 'app-arabic-body !text-base text-right'
                        : 'app-body-text text-left text-xs'
                  }`}
                >
                  <span>{item.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. UmmahAPI Hadith Kutub */}
      {sub === 'kutub' && (
        <div className="space-y-4">
          {kNote && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-[11px] font-semibold text-amber-900">
              Source advisory: {kNote}
            </div>
          )}
          <form onSubmit={lookupKutub} className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-4">
            <select
              value={colId}
              onChange={(e) => setColId(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
            >
              {collections.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <input
              value={hadithNum}
              onChange={(e) => setHadithNum(e.target.value)}
              placeholder="Hadith # (leave empty to browse)"
              className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={kLoading}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {kLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookMarked className="h-4 w-4" />} {hadithNum.trim() ? 'Fetch hadith' : 'Browse hadiths'}
            </button>
          </form>
          {kData !== null && (
            <pre className="max-h-[460px] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
              {JSON.stringify(kData, null, 2)}
            </pre>
          )}
        </div>
      )}

      {/* 4. IslamHouse Library (API v3 — Free & Open) */}
      {sub === 'islamhouse' && <IslamHouseTab notify={notify} />}
    </div>
  );
}
