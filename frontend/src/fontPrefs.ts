import { loadFonts } from './font-loading';
import type { FontPreferences } from './types';

export const DEFAULT_FONT_PREFERENCES: FontPreferences = {
  // English (LTR)
  main_heading: 'Plus Jakarta Sans',
  sub_heading: 'Plus Jakarta Sans',
  body_text: 'Plus Jakarta Sans',
  reference_text: 'Plus Jakarta Sans',
  exam_en_heading: 'Plus Jakarta Sans',
  exam_en_prompt: 'Plus Jakarta Sans',
  exam_en_options: 'Plus Jakarta Sans',
  exam_en_explanation: 'Plus Jakarta Sans',
  exam_en_size: '1',
  // Urdu (RTL)
  urdu_heading: 'Noto Naskh Arabic',
  urdu_body: 'Noto Naskh Arabic',
  urdu_translation: 'Noto Naskh Arabic',
  urdu_reference: 'Noto Naskh Arabic',
  exam_ur_heading: 'Noto Naskh Arabic',
  exam_ur_prompt: 'Noto Naskh Arabic',
  exam_ur_options: 'Noto Naskh Arabic',
  exam_ur_explanation: 'Noto Naskh Arabic',
  exam_ur_size: '1.12',
  // Roman Urdu (LTR)
  roman_urdu_body: 'Plus Jakarta Sans',
  roman_urdu_reference: 'Plus Jakarta Sans',
  exam_ru_heading: 'Plus Jakarta Sans',
  exam_ru_prompt: 'Plus Jakarta Sans',
  exam_ru_options: 'Plus Jakarta Sans',
  exam_ru_explanation: 'Plus Jakarta Sans',
  exam_ru_size: '1',
  // Arabic (RTL)
  quran_arabic: 'Digital Khatt V1',
  hadith_arabic: 'Amiri',
  arabic_body: 'Amiri',
  arabic_reference: 'Amiri',
  books_arabic: 'Amiri',
  matn_arabic: 'Scheherazade New',
  exam_ar_heading: 'Amiri',
  exam_ar_prompt: 'Scheherazade New',
  exam_ar_options: 'Scheherazade New',
  exam_ar_explanation: 'Amiri',
  exam_ar_size: '1.45',
};

export const EXAM_SIZE_OPTIONS: { value: string; label: string }[] = [
  { value: '0.88', label: 'Compact (88%)' },
  { value: '0.95', label: 'Small (95%)' },
  { value: '1', label: 'Standard (100%)' },
  { value: '1.08', label: 'Comfortable (108%)' },
  { value: '1.12', label: 'Medium Large (112%)' },
  { value: '1.22', label: 'Large (122%)' },
  { value: '1.35', label: 'Extra Large (135%)' },
  { value: '1.45', label: 'Arabic Comfort (145%)' },
  { value: '1.6', label: 'Arabic Large (160%)' },
  { value: '1.75', label: 'Display (175%)' },
];

export const LATIN_FONT_OPTIONS = [
  'Plus Jakarta Sans',
  'Inter',
  'Poppins',
  'Source Serif 4',
  'Lora',
  'Merriweather',
  'Playfair Display',
  'Roboto Slab',
  'Georgia',
  'JetBrains Mono',
  'system-ui',
];

export const QURAN_ARABIC_FONT_OPTIONS = [
  'Amiri Quran',
  'Scheherazade New',
  'KFGQPC Uthmanic HAFS',
  'Digital Khatt V1',
  'Amiri',
  'Noto Naskh Arabic',
  'Noto Sans Arabic',
  'Lateef',
  'Markazi Text',
  'Harmattan',
  'Cairo',
  'Tajawal',
  'Reem Kufi',
];

export const URDU_FONT_OPTIONS = [
  'Jameel Noori Nastaleeq',
  'Gulzar',
  'Noto Nastaliq Urdu',
  'Noto Naskh Arabic',
  'Noto Sans Arabic',
  'Mirza',
  'Amiri',
  'Scheherazade New',
  'Lateef',
  'Harmattan',
  'Cairo',
  'Tajawal',
];

function wrapFont(fontName: string, fallbacks: string): string {
  const safe = (fontName || '').replace(/['"]/g, '');
  if (!safe) return fallbacks;
  return `'${safe}', ${fallbacks}`;
}

export function applyFontPreferences(prefs?: Partial<FontPreferences>): void {
  const p: FontPreferences = { ...DEFAULT_FONT_PREFERENCES, ...(prefs || {}) };
  const root = document.documentElement.style;
  loadFonts(Object.values(p));
  // The interface has its own font unless the reader picked one for body text.
  if (p.body_text === DEFAULT_FONT_PREFERENCES.body_text) root.removeProperty('--font-ui');
  else root.setProperty('--font-ui', wrapFont(p.body_text, "'IBM Plex Sans', 'IBM Plex Sans Arabic', sans-serif"));
  root.setProperty('--font-main-heading', wrapFont(p.main_heading, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-sub-heading', wrapFont(p.sub_heading, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-body', wrapFont(p.body_text, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-roman-urdu', wrapFont(p.roman_urdu_body, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-roman-urdu-reference', wrapFont(p.roman_urdu_reference || p.reference_text, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty(
    '--font-quran-arabic',
    wrapFont(p.quran_arabic, "'KFGQPC Uthmanic HAFS', 'Digital Khatt V1', 'Amiri Quran', 'Scheherazade New', serif")
  );
  root.setProperty(
    '--font-hadith-arabic',
    wrapFont(p.hadith_arabic, "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif")
  );
  root.setProperty(
    '--font-books-arabic',
    wrapFont(p.books_arabic || p.arabic_body, "'Amiri', 'Noto Naskh Arabic', 'Noto Sans Arabic', serif")
  );
  root.setProperty(
    '--font-matn-arabic',
    wrapFont(p.matn_arabic || p.hadith_arabic, "'Scheherazade New', 'Amiri', 'Noto Naskh Arabic', serif")
  );
  root.setProperty(
    '--font-urdu-translation',
    wrapFont(p.urdu_translation, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif")
  );
  root.setProperty(
    '--font-urdu-heading',
    wrapFont(p.urdu_heading || p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")
  );
  root.setProperty(
    '--font-urdu-body',
    wrapFont(p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")
  );
  root.setProperty(
    '--font-urdu-reference',
    wrapFont(p.urdu_reference || p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")
  );
  root.setProperty(
    '--font-arabic-body',
    wrapFont(p.arabic_body, "'Amiri', 'Noto Naskh Arabic', 'Noto Sans Arabic', serif")
  );
  root.setProperty(
    '--font-arabic-reference',
    wrapFont(p.arabic_reference || p.arabic_body, "'Amiri', 'Noto Naskh Arabic', 'Noto Sans Arabic', serif")
  );
  root.setProperty('--font-reference', wrapFont(p.reference_text, "'Plus Jakarta Sans', sans-serif"));

  // Exam Fonts — English (LTR)
  root.setProperty('--font-exam-en-heading', wrapFont(p.exam_en_heading, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-exam-en-prompt', wrapFont(p.exam_en_prompt, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-exam-en-options', wrapFont(p.exam_en_options, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-exam-en-explanation', wrapFont(p.exam_en_explanation, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--size-exam-en', `${parseFloat(p.exam_en_size) || 1}rem`);

  // Exam Fonts — Urdu (RTL)
  root.setProperty('--font-exam-ur-heading', wrapFont(p.exam_ur_heading, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif"));
  root.setProperty('--font-exam-ur-prompt', wrapFont(p.exam_ur_prompt, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif"));
  root.setProperty('--font-exam-ur-options', wrapFont(p.exam_ur_options, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif"));
  root.setProperty('--font-exam-ur-explanation', wrapFont(p.exam_ur_explanation, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif"));
  root.setProperty('--size-exam-ur', `${parseFloat(p.exam_ur_size) || 1.12}rem`);

  // Exam Fonts — Roman Urdu (LTR)
  root.setProperty('--font-exam-ru-heading', wrapFont(p.exam_ru_heading, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-exam-ru-prompt', wrapFont(p.exam_ru_prompt, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-exam-ru-options', wrapFont(p.exam_ru_options, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-exam-ru-explanation', wrapFont(p.exam_ru_explanation, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--size-exam-ru', `${parseFloat(p.exam_ru_size) || 1}rem`);

  // Exam Fonts — Arabic (RTL)
  root.setProperty('--font-exam-ar-heading', wrapFont(p.exam_ar_heading, "'Amiri', 'Scheherazade New', serif"));
  root.setProperty('--font-exam-ar-prompt', wrapFont(p.exam_ar_prompt, "'Scheherazade New', 'Amiri', serif"));
  root.setProperty('--font-exam-ar-options', wrapFont(p.exam_ar_options, "'Scheherazade New', 'Amiri', serif"));
  root.setProperty('--font-exam-ar-explanation', wrapFont(p.exam_ar_explanation, "'Amiri', 'Noto Naskh Arabic', serif"));
  root.setProperty('--size-exam-ar', `${parseFloat(p.exam_ar_size) || 1.45}rem`);
}

export function buildPdfFontCss(origin: string, prefs?: Partial<FontPreferences>): string {
  const p: FontPreferences = { ...DEFAULT_FONT_PREFERENCES, ...(prefs || {}) };
  return `
    @font-face { font-family: 'Amiri Quran'; src: url('${origin}/fonts/AmiriQuran-Regular.ttf') format('truetype'); font-display: swap; }
    @font-face { font-family: 'Scheherazade New'; src: url('${origin}/fonts/ScheherazadeNew-Regular.ttf') format('truetype'); font-weight: 400; font-display: swap; }
    @font-face { font-family: 'Scheherazade New'; src: url('${origin}/fonts/ScheherazadeNew-Bold.ttf') format('truetype'); font-weight: 700; font-display: swap; }
    @font-face { font-family: 'KFGQPC Uthmanic HAFS'; src: url('${origin}/fonts/KFGQPCUthmanicHafs.woff2') format('woff2'); font-display: swap; }
    @font-face { font-family: 'Digital Khatt V1'; src: url('${origin}/fonts/DigitalKhattQuranicV1.otf') format('opentype'); font-display: swap; }
    @font-face { font-family: 'Jameel Noori Nastaleeq'; src: url('${origin}/fonts/JameelNooriNastaleeqKasheeda.ttf') format('truetype'); font-display: swap; }
    @font-face { font-family: 'Gulzar'; src: url('${origin}/fonts/Gulzar-Regular.ttf') format('truetype'); font-display: swap; }
    @font-face { font-family: 'Noto Nastaliq Urdu'; src: url('${origin}/fonts/NotoNastaliqUrdu-Regular.ttf') format('truetype'); font-weight: 400; font-display: swap; }
    @font-face { font-family: 'Noto Nastaliq Urdu'; src: url('${origin}/fonts/NotoNastaliqUrdu-Bold.ttf') format('truetype'); font-weight: 700; font-display: swap; }
    :root {
      --font-main-heading: ${wrapFont(p.main_heading, "'Plus Jakarta Sans', sans-serif")};
      --font-sub-heading: ${wrapFont(p.sub_heading, "'Plus Jakarta Sans', sans-serif")};
      --font-body: ${wrapFont(p.body_text, "'Plus Jakarta Sans', sans-serif")};
      --font-roman-urdu: ${wrapFont(p.roman_urdu_body, "'Plus Jakarta Sans', sans-serif")};
      --font-roman-urdu-reference: ${wrapFont(p.roman_urdu_reference || p.reference_text, "'Plus Jakarta Sans', sans-serif")};
      --font-quran-arabic: ${wrapFont(p.quran_arabic, "'KFGQPC Uthmanic HAFS', 'Digital Khatt V1', 'Amiri Quran', 'Scheherazade New', serif")};
      --font-hadith-arabic: ${wrapFont(p.hadith_arabic, "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif")};
      --font-books-arabic: ${wrapFont(p.books_arabic || p.arabic_body, "'Amiri', 'Noto Naskh Arabic', serif")};
      --font-matn-arabic: ${wrapFont(p.matn_arabic || p.hadith_arabic, "'Scheherazade New', 'Amiri', serif")};
      --font-urdu-heading: ${wrapFont(p.urdu_heading || p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")};
      --font-urdu-translation: ${wrapFont(p.urdu_translation, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif")};
      --font-urdu-body: ${wrapFont(p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")};
      --font-urdu-reference: ${wrapFont(p.urdu_reference || p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")};
      --font-arabic-body: ${wrapFont(p.arabic_body, "'Amiri', 'Noto Naskh Arabic', serif")};
      --font-arabic-reference: ${wrapFont(p.arabic_reference || p.arabic_body, "'Amiri', 'Noto Naskh Arabic', serif")};
      --font-reference: ${wrapFont(p.reference_text, "'Plus Jakarta Sans', sans-serif")};
    }
  `;
}
