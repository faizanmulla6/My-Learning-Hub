import type { FontLanguage } from './font-fields'

/** Notes, references and an exam card, in the fonts now chosen. */
export function FontPreview({ language }: { language: FontLanguage['id'] | 'all' }) {
  return (
    <div className="space-y-4">
      <div className="study-prose rounded-md border border-line bg-surface p-5">
        <h2>2. Tawheed &amp; Supplication (Dua)</h2>
        <h3>2.1 Importance of Calling Upon Allah Alone</h3>
        <p>
          This preview reflects your exact font selections across headings, subheadings, body explanations, Arabic Ayat, Urdu translations, and citations.
        </p>
        <blockquote>
          <p className="arabic-quote-block" dir="rtl">
            وَقَالَ رَبُّكُمُ ادْعُونِي أَسْتَجِبْ لَكُمْ ۚ إِنَّ الَّذِينَ يَسْتَكْبِرُونَ عَنْ عِبَادَتِي سَيَدْخُلُونَ جَهَنَّمَ دَاخِرِينَ
          </p>
          <p className="urdu-translation-block" dir="rtl">
            اور تمہارے رب نے فرمایا ہے: مجھے پکارو، میں تمہاری دعا قبول کروں گا۔
          </p>
          <p className="quote-ref-line">[Surah Ghafir 40:60 — Verified]</p>
        </blockquote>
        <span className="external-source-mark">
          External source · not in speaker transcript
        </span>
      </div>

      {/* References Section Live Preview */}
      <div className="space-y-2 rounded-md border border-line bg-sunken p-4">
        <div className="label">
          References
        </div>
        <ul className="sn-ref-list">
          <li className="sn-ref-item">
            <div className="sn-ref-head" dir="rtl">
              <span dir="ltr" className="sn-quote-kind sn-kind-quran">QURAN</span>
              <span className="sn-ref-text-ur" dir="rtl" lang="ur">سورۃ البقرہ، 2:229</span>
            </div>
            <div className="sn-ref-arabic-detail sn-ref-detail-ur" dir="rtl" lang="ur">
              طلاق دو مرتبہ ہے کا حکم۔
            </div>
          </li>
          <li className="sn-ref-item">
            <div className="sn-ref-head" dir="rtl">
              <span dir="ltr" className="sn-quote-kind sn-kind-quran">QURAN</span>
              <span className="sn-ref-text-ar" dir="rtl" lang="ar">سورة العصر 103:1-3</span>
            </div>
            <div className="sn-ref-arabic-detail sn-ref-quran" dir="rtl" lang="ar">
              ﴿وَالْعَصْرِ إِنَّ الْإِنْسَانَ لَفِي خُسْرٍ﴾
            </div>
          </li>
          <li className="sn-ref-item">
            <div className="sn-ref-head" dir="rtl">
              <span dir="ltr" className="sn-quote-kind sn-kind-hadith">HADITH</span>
              <span className="sn-ref-text-ar" dir="rtl" lang="ar">صحيح البخاري 1</span>
            </div>
            <div className="sn-ref-arabic-detail sn-ref-hadith" dir="rtl" lang="ar">
              إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى
            </div>
          </li>
          <li className="sn-ref-item">
            <div className="sn-ref-head" dir="ltr">
              <span className="sn-quote-kind sn-kind-quran">QURAN</span>
              <span className="sn-ref-text">Surah Al-Baqarah 2:229</span>
              <span className="sn-ref-detail">— Divorce is twice</span>
            </div>
          </li>
          <li className="sn-ref-item">
            <div className="sn-ref-head" dir="ltr">
              <span className="sn-quote-kind sn-kind-scholar">SCHOLAR</span>
              <span className="sn-ref-text-ru">Imam Ibn al-Qayyim</span>
              <span className="sn-ref-detail-ru">— Ilm aur amal ki ahmiyat</span>
            </div>
          </li>
        </ul>
      </div>

      <div className="ce-doc rounded-md border border-line bg-sunken p-5 space-y-3" dir="ltr">
        <div className="flex flex-wrap items-center gap-2 text-2xs">
          <span className="ce-badge rounded-md bg-inverse px-2 py-0.5 font-mono-ts font-bold text-on-inverse">Q01</span>
          <span className="ce-badge rounded-full bg-accent-soft px-2.5 py-0.5 font-bold text-accent-ink">MCQ</span>
          <span className="ce-badge rounded-full bg-subtle px-2.5 py-0.5 font-semibold text-ink-2">Exam preview</span>
        </div>
        {(language === 'en' || language === 'all') && (
          <div className="space-y-1.5 rounded-sm border border-line bg-surface p-3.5">
            <p className="ce-prompt font-semibold text-ink">What are the four matters every Muslim must learn?</p>
            <p className="ce-en-option text-ink-2">A) Knowledge, Action, Calling to it, Patience</p>
            <p className="ce-explanation text-ink-2">AI Advice: Excellent recall of Surah Al-Asr and its proofs.</p>
          </div>
        )}
        {(language === 'ur' || language === 'all') && (
          <div className="space-y-1.5 rounded-sm border border-line bg-surface p-3.5">
            <p dir="rtl" lang="ur" className="ce-urdu-prompt font-semibold text-ink">اس جملے میں ایک غلط لفظ کی نشاندہی کریں:</p>
            <p dir="rtl" lang="ur" className="ce-urdu text-ink-2">ارکانِ اسلام · ارکانِ ایمان · احسان</p>
            <p dir="rtl" lang="ur" className="ce-explanation-ur text-ink-2">آپ نے زیادہ تر سوالات کے درست جواب دیے۔ کتاب کا ایک بار پھر مطالعہ کریں۔</p>
          </div>
        )}
        {(language === 'ru' || language === 'all') && (
          <div className="space-y-1.5 rounded-sm border border-line bg-surface p-3.5 ce-roman">
            <p className="ce-prompt font-semibold text-ink">Tawheed ki sab se ahem qism kaun si hai?</p>
            <p className="ce-ru-option flex flex-wrap gap-x-3 text-ink-2">
              <span>A) Tawheed al-Uluhiyyah</span>
              <span>B) Tawheed al-Rububiyyah</span>
            </p>
            <p className="ce-explanation text-ink-2">AI Advice: Aap ke buniyadi concepts bilkul clear hain.</p>
          </div>
        )}
        {(language === 'ar' || language === 'all') && (
          <div className="space-y-1.5 rounded-sm border border-line bg-surface p-3.5">
            <p dir="rtl" lang="ar" className="ce-arabic-prompt text-ink">مَا أَعْظَمُ مَا أَمَرَ اللَّهُ بِهِ؟</p>
            <p dir="rtl" lang="ar" className="ce-arabic-option text-ink-2">التَّوْحِيدُ: إِفْرَادُ اللَّهِ بِالْعِبَادَةِ</p>
            <p dir="rtl" lang="ar" className="ce-explanation-ar text-ink-2">أَحْسَنْتَ! هَذَا هُوَ أَصْلُ الدِّينِ الَّذِي خَلَقَ اللَّهُ الْخَلْقَ لِأَجْلِهِ.</p>
          </div>
        )}
      </div>
    </div>
  )
}
