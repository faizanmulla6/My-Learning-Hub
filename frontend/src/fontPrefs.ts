import type { FontPreferences } from './types';

export const DEFAULT_FONT_PREFERENCES: FontPreferences = {
  main_heading: 'Plus Jakarta Sans',
  sub_heading: 'Plus Jakarta Sans',
  body_text: 'Plus Jakarta Sans',
  roman_urdu_body: 'Plus Jakarta Sans',
  quran_arabic: 'Amiri Quran',
  hadith_arabic: 'Scheherazade New',
  urdu_translation: 'Noto Nastaliq Urdu',
  urdu_body: 'Noto Naskh Arabic',
  arabic_body: 'Amiri',
  reference_text: 'Plus Jakarta Sans',
};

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
  root.setProperty('--font-main-heading', wrapFont(p.main_heading, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-sub-heading', wrapFont(p.sub_heading, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-body', wrapFont(p.body_text, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty('--font-roman-urdu', wrapFont(p.roman_urdu_body, "'Plus Jakarta Sans', sans-serif"));
  root.setProperty(
    '--font-quran-arabic',
    wrapFont(p.quran_arabic, "'KFGQPC Uthmanic HAFS', 'Digital Khatt V1', 'Amiri Quran', 'Scheherazade New', serif")
  );
  root.setProperty(
    '--font-hadith-arabic',
    wrapFont(p.hadith_arabic, "'Amiri', 'Scheherazade New', 'Noto Naskh Arabic', serif")
  );
  root.setProperty(
    '--font-urdu-translation',
    wrapFont(p.urdu_translation, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif")
  );
  root.setProperty(
    '--font-urdu-body',
    wrapFont(p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")
  );
  root.setProperty(
    '--font-arabic-body',
    wrapFont(p.arabic_body, "'Amiri', 'Noto Naskh Arabic', 'Noto Sans Arabic', serif")
  );
  root.setProperty('--font-reference', wrapFont(p.reference_text, "'Plus Jakarta Sans', sans-serif"));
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
      --font-quran-arabic: ${wrapFont(p.quran_arabic, "'KFGQPC Uthmanic HAFS', 'Digital Khatt V1', 'Amiri Quran', 'Scheherazade New', serif")};
      --font-urdu-translation: ${wrapFont(p.urdu_translation, "'Noto Naskh Arabic', 'Noto Sans Arabic', serif")};
      --font-urdu-body: ${wrapFont(p.urdu_body, "'Noto Naskh Arabic', 'Noto Sans Arabic', 'Amiri', sans-serif")};
      --font-arabic-body: ${wrapFont(p.arabic_body, "'Amiri', 'Noto Naskh Arabic', serif")};
      --font-reference: ${wrapFont(p.reference_text, "'Plus Jakarta Sans', sans-serif")};
    }
  `;
}
