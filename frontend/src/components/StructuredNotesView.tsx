import type { StructuredNoteBlock, StructuredStudyNotes } from '../types';

interface Props {
  data: StructuredStudyNotes;
  outputLanguage: string;
}

function isRtlLang(lang: string): boolean {
  return lang === 'Urdu' || lang === 'Arabic';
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
    case 'paragraph':
      return (
        <p key={idx} className="sn-body-p">
          {block.text}
        </p>
      );

    case 'bullets':
      return (
        <ul key={idx} className="sn-list sn-bullets">
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      );

    case 'numbered':
      return (
        <ol key={idx} className="sn-list sn-numbered">
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      );

    case 'quran':
      return (
        <div key={idx} className="sn-quote-card sn-quote-quran">
          {block.arabic ? (
            <p className="sn-quran-arabic" dir="rtl" lang="ar">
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
          {block.tafsir_note ? (
            <p className="sn-tafsir-note" dir={isRtl ? 'rtl' : 'ltr'}>
              {block.tafsir_note}
            </p>
          ) : null}
          {(block.reference || block.external) ? (
            <div className="sn-quote-footer" dir="ltr">
              <span className="sn-quote-kind sn-kind-quran">Quran</span>
              {block.reference ? <span className="sn-quote-ref">{block.reference}</span> : null}
              {block.external ? (
                <span className="external-source-mark">External source · not in transcript</span>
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
          <div className="sn-quote-footer" dir="ltr">
            <span className="sn-quote-kind sn-kind-hadith">Hadith</span>
            {block.reference ? <span className="sn-quote-ref">{block.reference}</span> : null}
            {block.grading ? (
              <span className={gradingBadgeClass(block.grading)}>
                {block.grading}
                {block.grading_scholar ? ` — ${block.grading_scholar}` : ''}
              </span>
            ) : null}
            {block.external ? (
              <span className="external-source-mark">External source · not in transcript</span>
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
            <div className="sn-quote-footer" dir="ltr">
              <span className="sn-quote-kind sn-kind-scholar">Scholar</span>
              {block.reference ? <span className="sn-quote-ref">{block.reference}</span> : null}
              {block.external ? (
                <span className="external-source-mark">External source · not in transcript</span>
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
                {block.headers.map((h, i) => (
                  <th key={i}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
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
  const rootClass = isRtl ? 'sn-doc sn-rtl' : lang === 'Roman Urdu' ? 'sn-doc sn-roman' : 'sn-doc sn-ltr';

  let sectionNum = 1;
  const labels = {
    overview: isRtl ? 'خلاصہ' : 'Overview',
    overviewEn: isRtl ? 'Overview' : undefined,
    defs: isRtl ? 'اہم تعریفات اور اصطلاحات' : 'Definitions & Terminology',
    defsEn: isRtl ? 'Definitions' : undefined,
    comps: isRtl ? 'روابط اور موازنہ' : 'Comparisons & Relationships',
    compsEn: isRtl ? 'Comparisons' : undefined,
    refs: isRtl ? 'اہم حقائق، حوالہ جات اور تصدیق شدہ حوالے' : 'Verified References',
    refsEn: isRtl ? 'Verified References' : undefined,
    takeaways: isRtl ? 'اہم نکات' : 'Key Takeaways',
    takeawaysEn: isRtl ? 'Key Takeaways' : undefined,
    qa: isRtl ? 'اصلاحی و تشریحی سوالات اور جوابات' : 'Revision Questions & Answers',
    qaEn: isRtl ? 'Revision Q&A' : undefined,
    unclear: isRtl ? 'غیر واضح یا غیر تصدیق شدہ نکات' : 'Unclear or Unverified Points',
    unclearEn: isRtl ? 'Unclear Points' : undefined,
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
              enLabel={isRtl ? sec.heading_en : undefined}
              isRtl={isRtl}
            />
          ) : null}
          <div className="sn-section-body">
            {(sec.blocks || []).map((b, bIdx) => renderBlock(b, bIdx, isRtl, lang))}
          </div>
        </section>
      ))}

      {/* Definitions Table */}
      {data.definitions && data.definitions.length > 0 ? (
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* Comparisons */}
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

      {/* Verified References */}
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
              const hasArabicDetail = /[\u0600-\u06FF]/.test(v.detail || '');
              return (
                <li key={i} className="sn-ref-item">
                  <div className="sn-ref-head" dir="ltr">
                    <span className={`sn-quote-kind sn-kind-${v.kind || 'scholar'}`}>
                      {(v.kind || 'ref').toUpperCase()}
                    </span>
                    <span className="sn-ref-text">{v.reference}</span>
                    {v.detail && !hasArabicDetail ? (
                      <span className="sn-ref-detail">— {v.detail}</span>
                    ) : null}
                  </div>
                  {v.detail && hasArabicDetail ? (
                    <div
                      className={
                        v.kind === 'quran'
                          ? 'sn-ref-arabic-detail sn-ref-quran'
                          : 'sn-ref-arabic-detail sn-ref-hadith'
                      }
                      dir="rtl"
                      lang="ar"
                    >
                      {v.detail}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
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
                <div className="sn-qa-a">{qa.answer}</div>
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
