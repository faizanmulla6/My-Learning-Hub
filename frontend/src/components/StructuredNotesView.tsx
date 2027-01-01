import type { StructuredNoteBlock, StructuredStudyNotes } from '../types';
import { MermaidDiagram } from './MermaidDiagram';

interface Props {
  data: StructuredStudyNotes;
  outputLanguage: string;
}

function cleanQuranGlyphs(text?: string): string {
  if (!text) return '';
  // Remove U+06ED (small low meem) which renders as a dotted circle in KFGQPC Uthmanic HAFS
  return text.replace(/\u06ED/g, '');
}

function isRtlLang(lang: string): boolean {
  return lang === 'Urdu' || lang === 'Arabic';
}

function hasArabicScript(text?: string): boolean {
  return /[\u0600-\u06FF]/.test(text || '');
}

function isLikelyUrduText(text: string, docLang: string): boolean {
  if (!text) return false;
  // Exclusive Urdu letters/punctuation never used in pure Arabic text
  if (/[\u0679\u067E\u0686\u0688\u0691\u0698\u06A9\u06AF\u06BA\u06BE\u06C1\u06C2\u06C3\u06D2\u06D3\u06D4]/.test(text)) {
    return true;
  }
  // Quranic brackets or Uthmani markers indicate pure Arabic Quranic text
  if (/[﴿﴾ٱٰۣۡ۟۠ۢۤۥۦۧۨ]/.test(text)) return false;
  // In an Urdu document, short/unvowelled reference labels & summaries belong to Urdu
  const harakat = (text.match(/[\u064B-\u0652\u0670]/g) || []).length;
  if (docLang === 'Urdu' && harakat <= 2) return true;
  return false;
}

function kindLabel(kind: string, lang: string): string {
  const k = (kind || 'ref').toLowerCase();
  if (lang === 'Urdu') {
    if (k === 'quran') return 'قرآن';
    if (k === 'hadith') return 'حدیث';
    if (k === 'scholar') return 'قولِ عالم';
    if (k === 'diagram') return 'خاکہ';
    return 'حوالہ';
  }
  if (lang === 'Arabic') {
    if (k === 'quran') return 'قرآن';
    if (k === 'hadith') return 'حديث';
    if (k === 'scholar') return 'قول عالم';
    if (k === 'diagram') return 'مخطط';
    return 'مرجع';
  }
  return k.toUpperCase();
}

function gradingBadgeClass(grading?: string): string {
  const g = (grading || '').toLowerCase();
  if (g.includes('sahih')) return 'sn-badge sn-badge-sahih';
  if (g.includes('hasan')) return 'sn-badge sn-badge-hasan';
  if (g.includes('da') || g.includes('weak')) return 'sn-badge sn-badge-daif';
  return 'sn-badge sn-badge-unverified';
}

function SectionHeader({
  num,
  title,
  enLabel,
  isRtl,
}: {
  num: number | string;
  title: string;
  enLabel?: string;
  isRtl: boolean;
}) {
  return (
    <div className="sn-section-head" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="sn-section-head-main">
        <span className="sn-section-num" dir="ltr">
          {num}
        </span>
        <span className="sn-section-title">{title}</span>
      </div>
      {enLabel ? (
        <span className="sn-section-en" dir="ltr">
          {enLabel}
        </span>
      ) : null}
    </div>
  );
}

function renderBlock(block: StructuredNoteBlock, idx: number, isRtl: boolean, lang: string) {
  switch (block.type) {
    case 'subheading':
      return (
        <h3 key={idx} className="sn-sub-heading" dir={isRtl ? 'rtl' : 'ltr'}>
          {block.text}
        </h3>
      );

    case 'mermaid':
      return (
        <div key={idx} className="sn-diagram-card" dir="ltr">
          {(block.title || block.kind) ? (
            <div className="sn-diagram-head">
              {block.kind ? (
                <span className="sn-quote-kind sn-kind-diagram">{kindLabel(block.kind === 'diagram' ? 'diagram' : block.kind, lang)}</span>
              ) : null}
              {block.title ? <span className="sn-diagram-title">{block.title}</span> : null}
            </div>
          ) : null}
          <MermaidDiagram code={block.code} />
          {block.caption ? (
            <p className="sn-diagram-caption" dir={isRtl ? 'rtl' : 'ltr'}>
              {block.caption}
            </p>
          ) : null}
        </div>
      );

    case 'paragraph':
      return (
        <p key={idx} className="sn-body-p">
          {block.text}
        </p>
      );

    case 'bullets':
      return (
        <ul key={idx} className="sn-list sn-bullets">
          {(Array.isArray(block.items) ? block.items : []).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      );

    case 'numbered':
      return (
        <ol key={idx} className="sn-list sn-numbered">
          {(Array.isArray(block.items) ? block.items : []).map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      );

    case 'quran':
      return (
        <div key={idx} className="sn-quote-card sn-quote-quran">
          {block.arabic ? (
            <p className="sn-quran-arabic" dir="rtl" lang="ar">
              {cleanQuranGlyphs(block.arabic)}
            </p>
          ) : null}
          {block.translation ? (
            <p
              className={lang === 'Urdu' ? 'sn-translation-urdu' : 'sn-translation-ltr'}
              dir={isRtl ? 'rtl' : 'ltr'}
            >
              {block.translation}
            </p>
          ) : null}
          {block.tafsir_note ? (
            <p className="sn-tafsir-note" dir={isRtl ? 'rtl' : 'ltr'}>
              {block.tafsir_note}
            </p>
          ) : null}
          {(block.reference || block.external) ? (
            <div className="sn-quote-footer" dir={isRtl ? 'rtl' : 'ltr'}>
              <span className="sn-quote-kind sn-kind-quran">{kindLabel('quran', lang)}</span>
              {block.reference ? <span className="sn-quote-ref" dir="auto">{block.reference}</span> : null}
              {block.external ? (
                <span className="external-source-mark">
                  {lang === 'Urdu' ? 'بیرونی حوالہ' : lang === 'Arabic' ? 'مصدر خارجي' : 'External source · not in transcript'}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      );

    case 'hadith':
      return (
        <div key={idx} className="sn-quote-card sn-quote-hadith">
          {block.arabic ? (
            <p className="sn-hadith-arabic" dir="rtl" lang="ar">
              {block.arabic}
            </p>
          ) : null}
          {block.translation ? (
            <p
              className={lang === 'Urdu' ? 'sn-translation-urdu' : 'sn-translation-ltr'}
              dir={isRtl ? 'rtl' : 'ltr'}
            >
              {block.translation}
            </p>
          ) : null}
          <div className="sn-quote-footer" dir={isRtl ? 'rtl' : 'ltr'}>
            <span className="sn-quote-kind sn-kind-hadith">{kindLabel('hadith', lang)}</span>
            {block.reference ? <span className="sn-quote-ref" dir="auto">{block.reference}</span> : null}
            {block.grading ? (
              <span className={gradingBadgeClass(block.grading)} dir="ltr">
                {block.grading}
                {block.grading_scholar ? ` — ${block.grading_scholar}` : ''}
              </span>
            ) : null}
            {block.external ? (
              <span className="external-source-mark">
                {lang === 'Urdu' ? 'بیرونی حوالہ' : lang === 'Arabic' ? 'مصدر خارجي' : 'External source · not in transcript'}
              </span>
            ) : null}
          </div>
        </div>
      );

    case 'scholar':
      return (
        <div key={idx} className="sn-quote-card sn-quote-scholar">
          {block.name ? (
            <div className="sn-scholar-name" dir={isRtl ? 'rtl' : 'ltr'}>
              {block.name}
            </div>
          ) : null}
          {block.arabic ? (
            <p className="sn-hadith-arabic" dir="rtl" lang="ar">
              {block.arabic}
            </p>
          ) : null}
          {block.translation ? (
            <p
              className={lang === 'Urdu' ? 'sn-translation-urdu' : 'sn-translation-ltr'}
              dir={isRtl ? 'rtl' : 'ltr'}
            >
              {block.translation}
            </p>
          ) : null}
          {(block.reference || block.external) ? (
            <div className="sn-quote-footer" dir={isRtl ? 'rtl' : 'ltr'}>
              <span className="sn-quote-kind sn-kind-scholar">{kindLabel('scholar', lang)}</span>
              {block.reference ? <span className="sn-quote-ref" dir="auto">{block.reference}</span> : null}
              {block.external ? (
                <span className="external-source-mark">
                  {lang === 'Urdu' ? 'بیرونی حوالہ' : lang === 'Arabic' ? 'مصدر خارجي' : 'External source · not in transcript'}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      );

    case 'table':
      return (
        <div key={idx} className="sn-table-wrap">
          <table className="sn-table">
            <thead>
              <tr>
                {(Array.isArray(block.headers) ? block.headers : []).map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(Array.isArray(block.rows) ? block.rows : []).map((row, ri) => (
                <tr key={ri}>
                  {(Array.isArray(row) ? row : []).map((cell, ci) => (
                    <td key={ci}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case 'callout':
      return (
        <div key={idx} className={`sn-callout sn-callout-${block.tone || 'info'}`}>
          {block.label ? <div className="sn-callout-label">{block.label}</div> : null}
          <p className="sn-body-p">{block.text}</p>
        </div>
      );

    default:
      return null;
  }
}

export function StructuredNotesView({ data, outputLanguage }: Props) {
  const lang = data.language || outputLanguage || 'English';
  const isRtl = isRtlLang(lang);
  const rootClass =
    lang === 'Arabic'
      ? 'sn-doc sn-ar'
      : lang === 'Urdu'
      ? 'sn-doc sn-rtl'
      : lang === 'Roman Urdu'
      ? 'sn-doc sn-roman'
      : 'sn-doc sn-ltr';

  let sectionNum = 1;
  const labels = {
    overview: isRtl ? 'خلاصہ' : 'Overview',
    overviewEn: undefined,
    defs: isRtl ? 'اہم تعریفات اور اصطلاحات' : 'Definitions & Terminology',
    defsEn: undefined,
    comps: isRtl ? 'روابط اور موازنہ' : 'Comparisons & Differences of Opinion',
    compsEn: undefined,
    refs: isRtl ? 'اہم حقائق، حوالہ جات اور تصدیق شدہ حوالے' : 'References Cited',
    refsEn: undefined,
    revision: isRtl ? 'یاد دہانی اور دہرائی کا مواد' : 'Memory & Revision Material',
    revisionEn: undefined,
    takeaways: isRtl ? 'اہم نکات' : 'Key Takeaways',
    takeawaysEn: undefined,
    qa: isRtl ? 'اصلاحی و تشریحی سوالات اور جوابات' : 'Revision Questions & Answers',
    qaEn: undefined,
    unclear: isRtl ? 'غیر واضح یا غیر تصدیق شدہ نکات' : 'Unclear, Unverified or Review Points',
    unclearEn: undefined,
  };

  return (
    <div className={rootClass} dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Main Title Banner */}
      <div className="sn-title-card">
        <h1 className="sn-title">{data.title}</h1>
      </div>

      {/* Overview */}
      {data.overview ? (
        <section className="sn-section">
          <SectionHeader
            num={sectionNum++}
            title={labels.overview}
            enLabel={labels.overviewEn}
            isRtl={isRtl}
          />
          <p className="sn-body-p">{data.overview}</p>
        </section>
      ) : null}

      {/* Main Content Sections */}
      {(data.sections || []).map((sec, sIdx) => (
        <section key={sIdx} className="sn-section">
          {sec.heading ? (
            <SectionHeader
              num={sectionNum++}
              title={sec.heading}
              isRtl={isRtl}
            />
          ) : null}
          <div className="sn-section-body">
            {(sec.blocks || []).map((b, bIdx) => renderBlock(b, bIdx, isRtl, lang))}
          </div>
        </section>
      ))}

      {/* Definitions Table */}
      {data.definitions && data.definitions.length > 0 ? (() => {
        const hasContext = data.definitions.some((d) => Boolean(d.context?.trim()));
        return (
          <section className="sn-section">
            <SectionHeader
              num={sectionNum++}
              title={labels.defs}
              enLabel={labels.defsEn}
              isRtl={isRtl}
            />
            <div className="sn-table-wrap">
              <table className="sn-table">
                <thead>
                  <tr>
                    <th>{isRtl ? 'اصطلاح' : 'Term'}</th>
                    <th>{isRtl ? 'عربی' : 'Arabic'}</th>
                    <th>{isRtl ? 'مفہوم / وضاحت' : 'Meaning'}</th>
                    {hasContext ? <th>{isRtl ? 'لیکچر میں سیاق' : 'Context in the Lecture'}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {data.definitions.map((d, i) => (
                    <tr key={i}>
                      <td className="sn-td-strong">{d.term}</td>
                      <td className="sn-td-arabic" dir="rtl">
                        {d.arabic || '—'}
                      </td>
                      <td>{d.meaning}</td>
                      {hasContext ? <td>{d.context || '—'}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })() : null}

      {/* References Cited */}
      {data.verified_references && data.verified_references.length > 0 ? (
        <section className="sn-section">
          <SectionHeader
            num={sectionNum++}
            title={labels.refs}
            enLabel={labels.refsEn}
            isRtl={isRtl}
          />
          <ul className="sn-ref-list">
            {data.verified_references.map((v, i) => {
              const refText = v.reference || '';
              const detailText = v.detail || '';
              const refHasRtl = hasArabicScript(refText);
              const refIsUrdu = refHasRtl && isLikelyUrduText(refText, lang);
              const detailHasRtl = hasArabicScript(detailText);
              const detailIsUrdu = detailHasRtl && isLikelyUrduText(detailText, lang);
              const refHeadRtl = refHasRtl || isRtl;

              const refCls = refHasRtl
                ? refIsUrdu
                  ? 'sn-ref-text-ur'
                  : 'sn-ref-text-ar'
                : lang === 'Roman Urdu'
                ? 'sn-ref-text-ru'
                : 'sn-ref-text';

              const detailBlockCls = detailIsUrdu
                ? 'sn-ref-arabic-detail sn-ref-detail-ur'
                : v.kind === 'quran'
                ? 'sn-ref-arabic-detail sn-ref-quran'
                : v.kind === 'hadith'
                ? 'sn-ref-arabic-detail sn-ref-hadith'
                : 'sn-ref-arabic-detail sn-ref-detail-ar';

              return (
                <li key={i} className="sn-ref-item">
                  <div className="sn-ref-head" dir={refHeadRtl ? 'rtl' : 'ltr'}>
                    <span dir={isRtl ? 'rtl' : 'ltr'} className={`sn-quote-kind sn-kind-${v.kind || 'scholar'}`}>
                      {kindLabel(v.kind || 'scholar', lang)}
                    </span>
                    <span
                      className={refCls}
                      dir={refHasRtl ? 'rtl' : 'ltr'}
                      lang={refHasRtl ? (refIsUrdu ? 'ur' : 'ar') : undefined}
                    >
                      {refText}
                    </span>
                    {detailText && !detailHasRtl ? (
                      <span
                        className={lang === 'Roman Urdu' ? 'sn-ref-detail-ru' : 'sn-ref-detail'}
                        dir="ltr"
                      >
                        — {detailText}
                      </span>
                    ) : null}
                  </div>
                  {detailText && detailHasRtl ? (
                    <div
                      className={detailBlockCls}
                      dir="rtl"
                      lang={detailIsUrdu ? 'ur' : 'ar'}
                    >
                      {cleanQuranGlyphs(detailText)}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {/* Comparisons & Differences of Opinion */}
      {data.comparisons && data.comparisons.length > 0 ? (
        <section className="sn-section">
          <SectionHeader
            num={sectionNum++}
            title={labels.comps}
            enLabel={labels.compsEn}
            isRtl={isRtl}
          />
          {data.comparisons.map((cmp, ci) => (
            <div key={ci} className="sn-comp-block">
              {cmp.title ? <div className="sn-sub-heading">{cmp.title}</div> : null}
              <div className="sn-table-wrap">
                <table className="sn-table">
                  <thead>
                    <tr>
                      {cmp.headers.map((h, hi) => (
                        <th key={hi}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {cmp.rows.map((r, ri) => (
                      <tr key={ri}>
                        {r.map((c, ci2) => (
                          <td key={ci2}>{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {/* Memory & Revision Material (only shown when present) */}
      {data.revision_pack &&
      ((data.revision_pack.keywords && data.revision_pack.keywords.length > 0) ||
        (data.revision_pack.mnemonics && data.revision_pack.mnemonics.length > 0) ||
        (data.revision_pack.fill_in_blanks && data.revision_pack.fill_in_blanks.length > 0) ||
        data.revision_pack.quick_summary) ? (
        <section className="sn-section">
          <SectionHeader
            num={sectionNum++}
            title={labels.revision}
            enLabel={labels.revisionEn}
            isRtl={isRtl}
          />
          <div className="sn-revision-pack">
            {data.revision_pack.keywords && data.revision_pack.keywords.length > 0 ? (
              <div className="sn-rev-block">
                <div className="sn-rev-label">{isRtl ? 'اہم الفاظ' : 'Keywords'}</div>
                <div className="sn-keywords">
                  {data.revision_pack.keywords.map((kw, i) => (
                    <span key={i} className="sn-keyword-pill">{kw}</span>
                  ))}
                </div>
              </div>
            ) : null}
            {data.revision_pack.mnemonics && data.revision_pack.mnemonics.length > 0 ? (
              <div className="sn-rev-block">
                <div className="sn-rev-label">{isRtl ? 'یاد رکھنے کے اشارے' : 'Mnemonics & Memory Aids'}</div>
                <ul className="sn-list sn-bullets">
                  {data.revision_pack.mnemonics.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {data.revision_pack.fill_in_blanks && data.revision_pack.fill_in_blanks.length > 0 ? (
              <div className="sn-rev-block">
                <div className="sn-rev-label">{isRtl ? 'خالی جگہ پُر کریں' : 'Fill in the Blanks'}</div>
                <ol className="sn-list sn-numbered">
                  {data.revision_pack.fill_in_blanks.map((fb, i) => (
                    <li key={i}>
                      <span>{fb.prompt}</span>{' '}
                      {fb.answer ? <span className="sn-blank-ans">[{fb.answer}]</span> : null}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
            {data.revision_pack.quick_summary ? (
              <div className="sn-rev-block">
                <div className="sn-rev-label">{isRtl ? 'مختصر خلاصہ' : 'One-Minute Revision Summary'}</div>
                <p className="sn-body-p">{data.revision_pack.quick_summary}</p>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* Key Takeaways */}
      {data.key_takeaways && data.key_takeaways.length > 0 ? (
        <section className="sn-section">
          <SectionHeader
            num={sectionNum++}
            title={labels.takeaways}
            enLabel={labels.takeawaysEn}
            isRtl={isRtl}
          />
          <ul className="sn-list sn-bullets">
            {data.key_takeaways.map((k, i) => (
              <li key={i}>{k}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Revision Questions & Answers */}
      {data.qa_list && data.qa_list.length > 0 ? (
        <section className="sn-section">
          <SectionHeader
            num={sectionNum++}
            title={labels.qa}
            enLabel={labels.qaEn}
            isRtl={isRtl}
          />
          <div className="sn-qa-list">
            {data.qa_list.map((qa, i) => (
              <div key={i} className="sn-qa-card">
                <div className="sn-qa-q">
                  <span className="sn-qa-num" dir="ltr">
                    Q{i + 1}
                  </span>
                  <span>{qa.question}</span>
                </div>
                <div className="sn-qa-a">
                  <span className="sn-qa-ans-label">
                    {lang === 'Urdu' ? 'جواب:' : lang === 'Arabic' ? 'الإجابة:' : 'Answer:'}
                  </span>{' '}
                  {qa.answer}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Unclear Points */}
      {data.unclear_points && data.unclear_points.length > 0 ? (
        <section className="sn-section">
          <SectionHeader
            num={sectionNum++}
            title={labels.unclear}
            enLabel={labels.unclearEn}
            isRtl={isRtl}
          />
          <ul className="sn-list sn-bullets">
            {data.unclear_points.map((u, i) => (
              <li key={i}>{u}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
