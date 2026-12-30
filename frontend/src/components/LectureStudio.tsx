import { memo, useEffect, useMemo, useRef, useState } from 'react';
import mermaid from 'mermaid';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileAudio,
  FileText,
  HelpCircle,
  Highlighter,
  Keyboard,
  Layers,
  Link2,
  ListChecks,
  Loader2,
  MessageSquare,
  NotebookPen,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { buildPdfFontCss } from '../fontPrefs';
import IntelligencePanel from './IntelligencePanel';
import VerifiedEvidencePanel from './VerifiedEvidencePanel';
import { StructuredNotesView } from './StructuredNotesView';
import { StudyResourcePane } from './CourseResources';
import { usePlayerControl } from './playerControl';
import { StudyTools } from './StudyTools';
import type {
  AIFeatures,
  ChatMessage,
  HighlightItem,
  Lecture,
  LectureDetailResponse,
  OutputLanguage,
  QuizQuestion,
  StructuredStudyNotes,
  TranscriptSegment,
  VerifiedEvidence,
} from '../types';

interface Props {
  lectureId: number;
  allLectures: Lecture[];
  onBack: () => void;
  onOpenLecture: (id: number) => void;
  onUpdated: () => void;
  onOpenSettings: () => void;
}

type StudioTab = 'ai_notes' | 'personal' | 'attachments' | 'flashcards' | 'intelligence' | 'evidence' | 'quiz' | 'chat' | 'mcp';

const DEFAULT_AAI_FEATURES: AIFeatures = {
  autoChapters: false,
  summarization: false,
  sentimentAnalysis: false,
  entityDetection: false,
  keyPhrases: false,
  contentModeration: false,
  topicDetection: false,
};

const AAI_FEATURE_LABELS: { key: keyof AIFeatures; label: string }[] = [
  { key: 'summarization', label: 'Summarization' },
  { key: 'sentimentAnalysis', label: 'Sentiment' },
  { key: 'entityDetection', label: 'Entities' },
  { key: 'keyPhrases', label: 'Key phrases' },
  { key: 'contentModeration', label: 'Moderation' },
  { key: 'topicDetection', label: 'Topics' },
];

const KEYBOARD_SHORTCUTS = [
  { key: 'Space', action: 'Play / Pause (local audio)' },
  { key: '← / →', action: 'Skip back / forward 5s' },
  { key: 'Shift + ← / →', action: 'Skip back / forward 30s' },
  { key: 'M', action: 'Mute / Unmute audio' },
  { key: '0–9', action: 'Jump to 0%–90%' },
  { key: 'Ctrl / ⌘ + F', action: 'Focus transcript search' },
  { key: 'Esc', action: 'Clear search / Close modal' },
  { key: '?', action: 'Toggle shortcuts guide' },
];

const SPOKEN_LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  ur: 'Urdu',
  ar: 'Arabic',
  hi: 'Hindi',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  tr: 'Turkish',
  id: 'Indonesian',
  manual: 'Manual transcript',
};

const REFERENCE_STATUS_LABELS: Record<string, string> = {
  verified: 'Verified',
  partial: 'Partial match',
  not_found: 'Not found',
  needs_key: 'Needs API key',
};

const ATTACHMENT_TYPE_LABELS: Record<string, string> = {
  pdf: 'PDF',
  audio: 'Audio',
  link: 'Link',
  reference: 'Reference',
  image: 'Image',
};

const SPEAKER_BADGE_COLORS: Record<string, string> = {
  A: 'bg-blue-100 text-blue-800',
  B: 'bg-emerald-100 text-emerald-800',
  C: 'bg-purple-100 text-purple-800',
  D: 'bg-amber-100 text-amber-800',
  E: 'bg-rose-100 text-rose-800',
  F: 'bg-cyan-100 text-cyan-800',
};

const NOTE_MAKING_TOOL_NAMES = new Set([
  // Qaf.ai
  'qaf_search_passages',
  'qaf_get_passage',
  // Dalail.ai Tafsir
  'get_ayah',
  'explain_ayah',
  'get_tafsir',
  'compare_tafsirs',
  'get_asbab_nuzul',
  'search_by_theme',
  'search_in_tafsir',
  'search_qa',
  // Tafsir.net
  'fetch_ayah',
  'fetch_tafsir',
  'fetch_nuzool_reason',
  'analyze_word',
  'search_quran_text',
  // Khizanat Al-Maarif
  'study_ayah',
  'study_hadith',
  'study_topic',
  'study_word',
  'verify_quotes',
  'search_by_concept',
  // Al-Maktaba al-Shamela
  'shamela_find',
  'shamela_find_scoped',
  'shamela_open',
  'shamela_open_many',
  // Hdith.com & Hadathna (search / lookup tools)
  'search_hadiths',
  'search_hadith',
  'get_hadith',
  'search',
  // Tech & Repo Docs
  'resolve-library-id',
  'query-docs',
  'get-library-docs',
  'ask_question',
]);

const HIGHLIGHT_COLORS: Record<HighlightItem['color'], string> = {
  amber: 'bg-amber-100 border-amber-300 text-amber-900',
  emerald: 'bg-emerald-100 border-emerald-300 text-emerald-900',
  cobalt: 'bg-blue-100 border-blue-300 text-blue-900',
  rose: 'bg-rose-100 border-rose-300 text-rose-900',
};

mermaid.initialize({
  startOnLoad: false,
  theme: 'neutral',
  securityLevel: 'strict',
  flowchart: { useMaxWidth: true },
  mindmap: { useMaxWidth: true },
});

function sanitizeMermaidCode(raw: string): string {
  let normalized = (raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/\t/g, '  ')
    // Convert Unicode arrows (from LaTeX cleanup or AI output) back to ASCII Mermaid arrows
    .replace(/[\u27f6\u2192\u2794\u27a1]/g, '-->')
    .replace(/[\u21d2\u27f9]/g, '==>')
    .replace(/[\u27f5\u2190]/g, '<--')
    .replace(/[\u2194\u27f7]/g, '<-->')
    .replace(/\u2014|\u2013/g, '-')
    .trim();

  if (!/^mindmap\b/i.test(normalized)) {
    // Auto-quote unquoted flowchart/graph node labels containing punctuation like : ' / ( ) ,
    normalized = normalized.replace(
      /([A-Za-z0-9_]+)\[(?!["'])([^\]\n]*[:'/(),&][^\]\n]*)\]/g,
      (_m, id: string, label: string) => `${id}["${label.replace(/"/g, "'").trim()}"]`
    );
    return normalized;
  }
  const lines = normalized.split('\n');
  const out: string[] = [lines[0].trim()];
  for (let i = 1; i < lines.length; i++) {
    const ln = lines[i];
    if (!ln.trim()) continue;
    const indent = ln.match(/^(\s*)/)?.[1] || '  ';
    let body = ln.trim();
    // Skip lines already using valid shaped root/node syntax with quotes
    if (/^root\(\(.*\)\)$/.test(body) || /^root\(".*"\)$/.test(body)) {
      out.push(`${indent}${body}`);
      continue;
    }
    // Wrap root(...) safely
    const rootMatch = body.match(/^root\((.+)\)$/i);
    if (rootMatch) {
      const inner = rootMatch[1].replace(/"/g, "'").trim();
      out.push(`${indent}root(("${inner}"))`);
      continue;
    }
    // Strip characters that break Mermaid mindmap lexer unless quoted
    if (/[()[\]{}:;"']/.test(body)) {
      body = body.replace(/[()[\]{}]/g, ' ').replace(/["']/g, '').replace(/\s+/g, ' ').trim();
    }
    out.push(`${indent}${body}`);
  }
  return out.join('\n');
}

function MermaidBlock({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const id = `mmd-${Math.random().toString(36).slice(2, 9)}`;
    const clean = sanitizeMermaidCode(code);
    mermaid
      .render(id, clean)
      .then((res) => {
        if (active) {
          setSvg(res.svg);
          setFailed(false);
        }
      })
      .catch(() => {
        const orphan = document.getElementById(`d${id}`);
        if (orphan) orphan.remove();
        // Second-chance fallback: convert simple indented mindmap into a clean flowchart LR
        if (/^mindmap\b/i.test(clean)) {
          try {
            const mLines = clean.split('\n').slice(1).filter((l) => l.trim());
            const fcLines = ['flowchart LR'];
            const stack: { indent: number; nodeId: string }[] = [];
            mLines.forEach((ln, idx) => {
              const indent = (ln.match(/^(\s*)/)?.[1] || '').length;
              const label = ln
                .trim()
                .replace(/^root\(\("?|"?\)\)$/g, '')
                .replace(/["'()[\]{}]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              const nid = `N${idx}`;
              fcLines.push(`  ${nid}["${label}"]`);
              while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
                stack.pop();
              }
              if (stack.length > 0) {
                fcLines.push(`  ${stack[stack.length - 1].nodeId} --> ${nid}`);
              }
              stack.push({ indent, nodeId: nid });
            });
            const fid = `mmd-fb-${Math.random().toString(36).slice(2, 9)}`;
            mermaid
              .render(fid, fcLines.join('\n'))
              .then((res) => {
                if (active) {
                  setSvg(res.svg);
                  setFailed(false);
                }
              })
              .catch(() => {
                const o2 = document.getElementById(`d${fid}`);
                if (o2) o2.remove();
                if (active) {
                  setSvg('');
                  setFailed(true);
                }
              });
            return;
          } catch {
            // fall through
          }
        }
        if (active) {
          setSvg('');
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (!svg) {
    return (
      <div className="my-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
        {failed && (
          <div className="mb-1.5 text-[10px] font-semibold text-slate-700">
            Diagram source (auto-format unavailable)
          </div>
        )}
        <pre className="overflow-x-auto text-xs">
          <code>{code}</code>
        </pre>
      </div>
    );
  }
  return (
    <div
      ref={ref}
      className="my-3 overflow-x-auto rounded-lg border border-slate-200 bg-white p-3 [&_svg]:max-w-full [&_svg]:h-auto [&_svg]:mx-auto"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

function normalizeArabicMarkdown(md: string): string {
  if (!md) return md;
  // Clean any stray inline "###" tokens (keep proper heading lines intact)
  const cleanedMd = md.replace(/(^|\n)(\s*#{1,6}\s+)/g, '$1$2').replace(/([^\n#])###\s*/g, '$1');
  const lines = cleanedMd.split('\n');
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    out.push(cur);
    const next = lines[i + 1];
    if (
      next !== undefined &&
      cur.trimStart().startsWith('>') &&
      next.trimStart().startsWith('>')
    ) {
      const curBody = cur.replace(/^\s*>\s?/, '').trim();
      const nextBody = next.replace(/^\s*>\s?/, '').trim();
      if (curBody && nextBody) {
        const curHasAr = ARABIC_CHAR_RE.test(curBody);
        const nextHasAr = ARABIC_CHAR_RE.test(nextBody);
        const nextIsRef = /^\*?\[.+\]\*?$/.test(nextBody);
        if (curHasAr !== nextHasAr || nextIsRef) {
          out.push('>');
        }
      }
    }
  }
  return out.join('\n');
}

function isUrduText(text: string): boolean {
  // Urdu-specific Perso-Arabic letters (not used in Quranic Arabic)
  return /[\u0679\u067E\u0686\u0688\u0691\u0698\u06A9\u06AF\u06BA\u06BE\u06C1-\u06C3\u06CC\u06D2\u06D3]/.test(text);
}

function isPredominantlyArabic(text: string): boolean {
  const arMatches = text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || [];
  const latMatches = text.match(/[A-Za-z]/g) || [];
  return arMatches.length >= 6 && arMatches.length >= latMatches.length * 1.5;
}

const EXTERNAL_SOURCE_RE = /^\[?\s*External Source\s*[—–\-:]\s*Not in Speaker Transcript\s*\]?:?\s*/i;

function hasArabicHarakat(text: string): boolean {
  // Arabic diacritics (fatha, damma, kasra, shadda, sukun, tanween, etc.)
  const m = text.match(/[\u064B-\u065F\u0670]/g) || [];
  return m.length >= 4;
}

function splitMixedArabicUrdu(text: string): { arabic: string; urdu: string } | null {
  // Detect lines where an Arabic quote (with Harakat) is immediately followed by Urdu translation ("کہ ...")
  if (!hasArabicHarakat(text) || !isUrduText(text)) return null;
  const splitMatch = text.match(/^([\s\S]+?)\s+(?=کہ\s|یعنی\s|ترجمہ[:\s]|کا\s+ترجمہ|اس\s+کا\s+مفہوم)/);
  if (splitMatch && hasArabicHarakat(splitMatch[1])) {
    return {
      arabic: splitMatch[1].trim(),
      urdu: text.slice(splitMatch[1].length).trim(),
    };
  }
  return null;
}

function isHeadingsRtl(children: React.ReactNode): boolean {
  const extract = (node: React.ReactNode): string => {
    if (typeof node === 'string') return node;
    if (typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extract).join('');
    if (node && typeof node === 'object' && 'props' in node) {
      return extract((node as { props?: { children?: React.ReactNode } }).props?.children);
    }
    return '';
  };
  const txt = extract(children).trim();
  const ar = (txt.match(/[\u0600-\u06FF]/g) || []).length;
  return ar >= 2;
}

const markdownComponents = {
  code({ className, children }: { className?: string; children?: React.ReactNode }) {
    const match = /language-(\w+)/.exec(className || '');
    const text = String(children || '').replace(/\n$/, '');
    if (match?.[1] === 'mermaid') {
      return <MermaidBlock code={text} />;
    }
    return <code className={className}>{children}</code>;
  },
  h1({ children }: { children?: React.ReactNode }) {
    return <h1 dir={isHeadingsRtl(children) ? 'rtl' : 'ltr'}>{children}</h1>;
  },
  h2({ children }: { children?: React.ReactNode }) {
    return <h2 dir={isHeadingsRtl(children) ? 'rtl' : 'ltr'}>{children}</h2>;
  },
  h3({ children }: { children?: React.ReactNode }) {
    return <h3 dir={isHeadingsRtl(children) ? 'rtl' : 'ltr'}>{children}</h3>;
  },
  p({ children }: { children?: React.ReactNode }) {
    const extractText = (node: React.ReactNode): string => {
      if (typeof node === 'string') return node;
      if (typeof node === 'number') return String(node);
      if (Array.isArray(node)) return node.map(extractText).join('');
      if (node && typeof node === 'object' && 'props' in node) {
        return extractText((node as { props?: { children?: React.ReactNode } }).props?.children);
      }
      return '';
    };
    const full = extractText(children).trim();

    // Tiny subtle bottom mark when line is purely the External Source marker
    if (/^\*?\[?\s*External Source\s*[—–\-:]\s*Not in Speaker Transcript\s*\]?\*?\.?$/i.test(full)) {
      return (
        <span className="external-source-mark">
          External source · not in speaker transcript
        </span>
      );
    }

    // Legacy notes with bulky prefix -> move tiny mark to the bottom of the sentence
    if (EXTERNAL_SOURCE_RE.test(full)) {
      const cleaned = full.replace(EXTERNAL_SOURCE_RE, '').trim();
      const splitLegacy = splitMixedArabicUrdu(cleaned);
      if (splitLegacy) {
        return (
          <div className="space-y-1">
            <p className="hadith-quote-block" dir="rtl">{splitLegacy.arabic}</p>
            <p className="urdu-translation-block" dir="rtl">{splitLegacy.urdu}</p>
            <span className="external-source-mark">External source · not in speaker transcript</span>
          </div>
        );
      }
      const useUrdu = isUrduText(cleaned) && !hasArabicHarakat(cleaned);
      const useArabic = !useUrdu && isPredominantlyArabic(cleaned);
      return (
        <div className="space-y-0.5">
          <p
            className={
              useUrdu
                ? 'urdu-translation-block'
                : useArabic
                ? 'arabic-quote-block'
                : ''
            }
            dir={useUrdu || useArabic ? 'rtl' : undefined}
          >
            {cleaned}
          </p>
          <span className="external-source-mark">
            External source · not in speaker transcript
          </span>
        </div>
      );
    }

    // Mixed Arabic quote (with Harakat) + Urdu translation on the same line -> split cleanly!
    const mixed = splitMixedArabicUrdu(full);
    if (mixed) {
      return (
        <div className="space-y-1">
          <p className="hadith-quote-block" dir="rtl">{mixed.arabic}</p>
          <p className="urdu-translation-block" dir="rtl">{mixed.urdu}</p>
        </div>
      );
    }

    // Pure Arabic with Harakat (Quran vs Hadith/quote) -> NEVER force into Urdu Nastaleeq!
    if (isPredominantlyArabic(full) && hasArabicHarakat(full)) {
      const isQuran = /[﴿﴾ۖۗۘۙۚۛۜ]/.test(full);
      return (
        <p className={isQuran ? 'arabic-quote-block' : 'hadith-quote-block'} dir="rtl">
          {children}
        </p>
      );
    }

    // Pure Urdu translation lines -> dedicated Urdu translation font
    if (isUrduText(full) && isPredominantlyArabic(full)) {
      return (
        <p className="urdu-translation-block" dir="rtl">
          {children}
        </p>
      );
    }
    if (isPredominantlyArabic(full)) {
      return (
        <p className="hadith-quote-block" dir="rtl">
          {children}
        </p>
      );
    }
    if (/^\[.+\]$/.test(full)) {
      return <p className="quote-ref-line">{children}</p>;
    }
    return <p>{children}</p>;
  },
};

const StudyMarkdown = memo(function StudyMarkdown({ markdown }: { markdown: string }) {
  const normalized = useMemo(() => normalizeArabicMarkdown(markdown), [markdown]);
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
      {normalized}
    </ReactMarkdown>
  );
});

export function LectureStudio({
  lectureId,
  allLectures,
  onBack,
  onOpenLecture,
  onUpdated,
  onOpenSettings,
}: Props) {
  const [detail, setDetail] = useState<LectureDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<StudioTab>('ai_notes');
  const notesArticleRef = useRef<HTMLElement>(null);

  // Video seek state
  const [playerStart, setPlayerStart] = useState<number>(0);
  const [playerKey, setPlayerKey] = useState<number>(0);
  const [autoplay, setAutoplay] = useState<boolean>(false);

  // Transcript search & edit
  const [txSearch, setTxSearch] = useState('');
  const [editingSegId, setEditingSegId] = useState<number | null>(null);
  const [editingSegText, setEditingSegText] = useState('');
  const [reextracting, setReextracting] = useState(false);
  const [showManualTx, setShowManualTx] = useState(false);
  const [manualTxText, setManualTxText] = useState('');
  const [savingManualTx, setSavingManualTx] = useState(false);
  const [showAssemblyAI, setShowAssemblyAI] = useState(false);
  const [aaiAudioUrl, setAaiAudioUrl] = useState('');
  const [aaiSpeakerLabels, setAaiSpeakerLabels] = useState(false);
  const [aaiLanguage, setAaiLanguage] = useState('auto');
  const [aaiFeatures, setAaiFeatures] = useState<AIFeatures>(DEFAULT_AAI_FEATURES);
  const [aaiTranscribing, setAaiTranscribing] = useState(false);
  const [txCopied, setTxCopied] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [intelAnalyzing, setIntelAnalyzing] = useState(false);
  const [intelError, setIntelError] = useState('');
  const [linkSearch, setLinkSearch] = useState('');
  const [linkSubject, setLinkSubject] = useState('All');
  const [linkCourse, setLinkCourse] = useState('All');
  const [evidenceVerifying, setEvidenceVerifying] = useState(false);
  const [evidenceSaving, setEvidenceSaving] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const txSearchInputRef = useRef<HTMLInputElement>(null);
  // Multi-format export menu
  const [exportFormat, setExportFormat] = useState<'md' | 'txt' | 'srt' | 'vtt' | 'csv' | 'json' | 'zip'>('md');
  // Interactive Quiz (StudyLens)
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [quizCount, setQuizCount] = useState<number>(8);
  const [quizGenerating, setQuizGenerating] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizError, setQuizError] = useState('');
  // Interactive Lecture Q&A Chat (StudyLens)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [showWhisper, setShowWhisper] = useState(false);
  const [whisperModel, setWhisperModel] = useState('base');
  const [whisperTranscribing, setWhisperTranscribing] = useState(false);
  const [whisperProgress, setWhisperProgress] = useState<{
    percent: number;
    eta_seconds: number | null;
    stage: string;
  } | null>(null);

  const [showGeminiTx, setShowGeminiTx] = useState(false);
  const [geminiTranscribing, setGeminiTranscribing] = useState(false);
  const [geminiProgress, setGeminiProgress] = useState<{
    percent: number;
    eta_seconds: number | null;
    stage: string;
  } | null>(null);
  const [aaiProgress, setAaiProgress] = useState<{
    percent: number;
    eta_seconds: number | null;
    stage: string;
  } | null>(null);

  // AI Notes generation
  const [outputLang, setOutputLang] = useState<OutputLanguage>('English');
  const [includePersonalCtx, setIncludePersonalCtx] = useState(true);
  const [verifyWithMcp, setVerifyWithMcp] = useState(true);
  const [useIntelligence, setUseIntelligence] = useState(true);
  const [useStructuredFormatter, setUseStructuredFormatter] = useState(true);
  const [usePredefinedPrompt, setUsePredefinedPrompt] = useState(true);
  const [showCustomPrompt, setShowCustomPrompt] = useState(false);
  const [customInstructions, setCustomInstructions] = useState('');
  const [noteFormat, setNoteFormat] = useState<'detailed' | 'concise'>('detailed');
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const [generatingConcise, setGeneratingConcise] = useState(false);
  const [notesError, setNotesError] = useState('');
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [autoToast, setAutoToast] = useState('');
  const autoCompletedRef = useRef(false);

  useEffect(() => {
    autoCompletedRef.current = false;
    setAutoToast('');
  }, [lectureId]);
  const [editingAiNotes, setEditingAiNotes] = useState(false);

  // Personal Notebook state
  const [aiMarkdown, setAiMarkdown] = useState('');
  const [conciseMarkdown, setConciseMarkdown] = useState('');
  const [personalMd, setPersonalMd] = useState('');
  const [personalExp, setPersonalExp] = useState('');
  const [personalQ, setPersonalQ] = useState('');
  const [personalCorr, setPersonalCorr] = useState('');
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [linkedIds, setLinkedIds] = useState<number[]>([]);
  const [newHighlightText, setNewHighlightText] = useState('');
  const [newHighlightColor, setNewHighlightColor] = useState<HighlightItem['color']>('amber');
  const [savingNotes, setSavingNotes] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [obsidianMsg, setObsidianMsg] = useState('');

  const videoBox = useRef<HTMLDivElement>(null);
  const { control: playerControl, connect: connectPlayer } = usePlayerControl(videoBox, (sec) => {
    setPlayerStart(Math.floor(sec));
    setAutoplay(true);
    setPlayerKey((k) => k + 1);
  });

  // Remember the video position so the lesson reopens where it was left.
  const playerRef = useRef(playerControl);
  useEffect(() => {
    playerRef.current = playerControl;
  });
  useEffect(() => {
    let last = -1;
    const timer = window.setInterval(() => {
      const t = Math.floor(playerRef.current.getTime() ?? 0);
      if (t < 5 || t === last) return;
      last = t;
      void api.updateLecture(lectureId, { last_watched_seconds: t }).catch(() => {});
    }, 10000);
    return () => window.clearInterval(timer);
  }, [lectureId]);

  const [useLinked, setUseLinked] = useState(() => localStorage.getItem('mlh.useLinked') !== 'no');

  // Study layouts
  const [layout, setLayout] = useState<'classic' | 'side' | 'study'>(
    () => (localStorage.getItem('mlh.layout') as 'classic' | 'side' | 'study') || 'classic'
  );
  const [leftPct, setLeftPct] = useState(() => Number(localStorage.getItem('mlh.leftPct')) || 50);
  const [videoPct, setVideoPct] = useState(() => Number(localStorage.getItem('mlh.videoPct')) || 55);
  const [fullScreen, setFullScreen] = useState(false);
  const [noteStatus, setNoteStatus] = useState('');
  const pendingNote = useRef<{ id: number; text: string } | null>(null);
  const noteTimer = useRef<number | undefined>(undefined);

  const flushNote = () => {
    window.clearTimeout(noteTimer.current);
    const pending = pendingNote.current;
    if (!pending) return;
    pendingNote.current = null;
    api
      .saveNotes(pending.id, { personal_markdown: pending.text })
      .then(() => setNoteStatus('Saved'))
      .catch(() => {
        pendingNote.current = pendingNote.current ?? pending;
        setNoteStatus('Not saved. Keep typing to retry.');
      });
  };

  const editStudyNote = (text: string) => {
    setPersonalMd(text);
    setNoteStatus('Saving…');
    pendingNote.current = { id: lectureId, text };
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(flushNote, 1200);
  };

  // Save anything still pending when leaving this lecture.
  useEffect(() => flushNote, [lectureId]);

  const chooseLayout = (next: 'classic' | 'side' | 'study') => {
    flushNote();
    setLayout(next);
    localStorage.setItem('mlh.layout', next);
    if (next === 'classic') setFullScreen(false);
  };

  const startDrag = (axis: 'x' | 'y') => (e: React.PointerEvent<HTMLDivElement>) => {
    const handle = e.currentTarget;
    const box = handle.parentElement!.getBoundingClientRect();
    handle.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const raw = axis === 'x' ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height;
      const pct = Math.round(Math.min(75, Math.max(25, raw * 100)));
      (axis === 'x' ? setLeftPct : setVideoPct)(pct);
      localStorage.setItem(axis === 'x' ? 'mlh.leftPct' : 'mlh.videoPct', String(pct));
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('lostpointercapture', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', stop);
  };

  // Attachments
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);

  // Flashcards
  const [generatingCards, setGeneratingCards] = useState(false);
  const [cardFront, setCardFront] = useState('');
  const [cardBack, setCardBack] = useState('');
  const [cardTopic, setCardTopic] = useState('');

  // MCP Tools
  const [mcpTools, setMcpTools] = useState<
    { name: string; description?: string; server_id?: string; server_name?: string }[]
  >([]);
  const [showAllMcpTools, setShowAllMcpTools] = useState(false);
  const [mcpLoadingTools, setMcpLoadingTools] = useState(false);
  const [selectedMcpTool, setSelectedMcpTool] = useState<string>('');
  const [selectedMcpServerId, setSelectedMcpServerId] = useState<string>('');
  const [mcpQuickQuery, setMcpQuickQuery] = useState('');
  const [mcpArgsJson, setMcpArgsJson] = useState('{\n  "query": ""\n}');
  const [mcpRunning, setMcpRunning] = useState(false);
  const [mcpOutput, setMcpOutput] = useState('');

  // Quran & Hadith Cross-Check
  const [verifyingRefs, setVerifyingRefs] = useState(false);
  const [verifyReport, setVerifyReport] = useState<VerifiedEvidence | null>(null);

  const loadReqRef = useRef(0);
  const whisperAbortRef = useRef(false);

  const loadDetail = async () => {
    const reqId = ++loadReqRef.current;
    whisperAbortRef.current = true;
    setLoading(true);
    setNotesError('');
    setChatMessages([]);
    setChatInput('');
    setChatError('');
    setQuizQuestions([]);
    setQuizAnswers({});
    setQuizError('');
    setVerifyReport(null);
    setIntelError('');
    setEvidenceError('');
    setObsidianMsg('');
    setTxSearch('');
    setEditingSegId(null);
    setEditingAiNotes(false);
    setMcpOutput('');
    try {
      const data = await api.getLectureDetail(lectureId);
      if (reqId !== loadReqRef.current) return;
      setDetail(data);
      setOutputLang(data.lecture.output_language || 'English');
      setPlayerStart(Math.floor(data.lecture.last_watched_seconds || 0));
      setAutoplay(false);
      setAiMarkdown(data.notes?.ai_markdown || '');
      setConciseMarkdown(data.notes?.concise_markdown || '');
      setPersonalMd(data.notes?.personal_markdown || '');
      setPersonalExp(data.notes?.personal_explanations || '');
      setPersonalQ(data.notes?.personal_questions || '');
      setPersonalCorr(data.notes?.personal_corrections || '');
      setHighlights(data.notes?.highlights || []);
      setLinkedIds(data.notes?.linked_lecture_ids || []);
    } catch (err) {
      if (reqId === loadReqRef.current) setNotesError((err as Error).message || 'Failed to load lecture.');
    } finally {
      if (reqId === loadReqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
    return () => {
      whisperAbortRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lectureId]);

  const filteredTranscript = useMemo(() => {
    if (!detail) return [];
    const q = txSearch.trim().toLowerCase();
    if (!q) return detail.transcript;
    return detail.transcript.filter(
      (seg) => seg.text.toLowerCase().includes(q) || seg.timestamp_str.includes(q)
    );
  }, [detail, txSearch]);

  const jumpToTimestamp = async (seconds: number) => {
    const sec = Math.max(0, Math.floor(seconds));
    setPlayerStart(sec);
    setAutoplay(true);
    setPlayerKey((k) => k + 1);
    await api.updateLecture(lectureId, { last_watched_seconds: sec }).catch(() => {});
  };

  const handleSaveSegment = async (seg: TranscriptSegment) => {
    if (!editingSegText.trim()) return;
    const updated = await api.updateTranscriptSegment(seg.id, editingSegText.trim());
    setDetail((prev) =>
      prev
        ? {
            ...prev,
            transcript: prev.transcript.map((s) => (s.id === seg.id ? updated : s)),
          }
        : prev
    );
    setEditingSegId(null);
  };

  const handleReextract = async () => {
    setReextracting(true);
    try {
      const res = await api.extractTranscript(lectureId);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              lecture: { ...prev.lecture, spoken_language: res.spoken_language, status: 'transcript_ready' },
              transcript: res.transcript,
            }
          : prev
      );
      onUpdated();
    } catch (err) {
      setNotesError((err as Error).message);
    } finally {
      setReextracting(false);
    }
  };

  const handleAssemblyAITranscribe = async (file?: File) => {
    setAaiTranscribing(true);
    setNotesError('');
    const estTotalSec = Math.max(45, Math.min(240, Math.round((detail?.lecture.duration_seconds || 600) * 0.12)));
    const startedAt = Date.now();
    setAaiProgress({ percent: 5, eta_seconds: null, stage: 'Uploading audio to AssemblyAI...' });
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const pct = Math.min(92, Math.max(5, Math.round((elapsed / estTotalSec) * 90) + 5));
      const eta = elapsed < 4 ? null : Math.max(5, estTotalSec - elapsed);
      const stage =
        elapsed < 6
          ? 'Uploading audio to AssemblyAI...'
          : elapsed < 14
          ? 'Submitting transcription job...'
          : pct < 80
          ? 'Transcribing audio with AssemblyAI...'
          : 'Extracting timestamps & speaker labels...';
      setAaiProgress({ percent: pct, eta_seconds: eta, stage });
    }, 1000);
    try {
      const targetUrl = aaiAudioUrl.trim() || detail?.lecture.url || '';
      const res = await api.transcribeWithAssemblyAI(lectureId, {
        file,
        audio_url: file ? undefined : targetUrl,
        speaker_labels: aaiSpeakerLabels,
        language: aaiLanguage,
        ai_features: aaiFeatures,
      });
      setAaiProgress({ percent: 100, eta_seconds: 0, stage: 'Completed!' });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              lecture: {
                ...prev.lecture,
                spoken_language: res.spoken_language,
                status: 'transcript_ready',
                error_message: '',
              },
              transcript: res.transcript,
              intelligence: res.intelligence || prev.intelligence,
            }
          : prev
      );
      setShowAssemblyAI(false);
      setAaiAudioUrl('');
      onUpdated();
    } catch (err) {
      setNotesError((err as Error).message);
    } finally {
      window.clearInterval(timer);
      setAaiTranscribing(false);
      setTimeout(() => setAaiProgress(null), 1500);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        if (txSearchInputRef.current) {
          e.preventDefault();
          txSearchInputRef.current.focus();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (showShortcuts) setShowShortcuts(false);
        else if (txSearch) setTxSearch('');
        return;
      }
      if (inInput) return;
      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }
      const mediaEl = document.querySelector('audio, video') as HTMLMediaElement | null;
      if (!mediaEl) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (mediaEl.paused) void mediaEl.play().catch(() => {});
        else mediaEl.pause();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        mediaEl.currentTime = Math.max(0, mediaEl.currentTime - (e.shiftKey ? 30 : 5));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        mediaEl.currentTime = Math.min(mediaEl.duration || 0, mediaEl.currentTime + (e.shiftKey ? 30 : 5));
      } else if (e.key.toLowerCase() === 'm') {
        mediaEl.muted = !mediaEl.muted;
      } else if (/^[0-9]$/.test(e.key) && mediaEl.duration) {
        mediaEl.currentTime = (Number(e.key) / 10) * mediaEl.duration;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showShortcuts, txSearch]);

  const formatEta = (sec: number | null) => {
    if (sec === null || sec < 0) return 'Calculating...';
    if (sec < 60) return `${sec}s`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  };

  const handleWhisperTranscribe = async (file?: File) => {
    setWhisperTranscribing(true);
    setNotesError('');
    setWhisperProgress({
      percent: 1,
      eta_seconds: null,
      stage: file ? 'Uploading file...' : 'Loading stored local audio...',
    });
    try {
      whisperAbortRef.current = false;
      const startLecId = lectureId;
      const { job_id } = await api.transcribeWithWhisper(
        lectureId,
        file,
        whisperModel
      );

      while (!whisperAbortRef.current) {
        await new Promise((r) => setTimeout(r, 1000));
        if (whisperAbortRef.current) break;
        const job = await api.getWhisperJobStatus(job_id);
        if (whisperAbortRef.current || startLecId !== lectureId) break;
        setWhisperProgress({
          percent: job.percent,
          eta_seconds: job.eta_seconds,
          stage: job.stage,
        });
        if (job.status === 'done') {
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  lecture: {
                    ...prev.lecture,
                    spoken_language: job.spoken_language || 'auto',
                    status: 'transcript_ready',
                    error_message: '',
                  },
                  transcript: job.transcript || [],
                }
              : prev
          );
          setShowWhisper(false);
          setWhisperProgress(null);
          onUpdated();
          break;
        }
        if (job.status === 'error') {
          throw new Error(job.error || 'Whisper transcription failed.');
        }
      }
    } catch (err) {
      setNotesError((err as Error).message);
      setWhisperProgress(null);
    } finally {
      setWhisperTranscribing(false);
    }
  };

  const handleSaveManualTranscript = async () => {
    if (!manualTxText.trim()) return;
    setSavingManualTx(true);
    try {
      const res = await api.saveManualTranscript(lectureId, manualTxText.trim());
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              lecture: {
                ...prev.lecture,
                spoken_language: res.spoken_language,
                status: 'transcript_ready',
                error_message: '',
              },
              transcript: res.transcript,
            }
          : prev
      );
      setShowManualTx(false);
      setManualTxText('');
      onUpdated();
    } catch (err) {
      setNotesError((err as Error).message);
    } finally {
      setSavingManualTx(false);
    }
  };

  const handleGeminiTranscribe = async (file?: File) => {
    setGeminiTranscribing(true);
    setNotesError('');
    const estTotalSec = Math.max(40, Math.min(200, Math.round((detail?.lecture.duration_seconds || 600) * 0.1)));
    const startedAt = Date.now();
    setGeminiProgress({ percent: 5, eta_seconds: null, stage: 'Uploading audio to Gemini...' });
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const pct = Math.min(92, Math.max(5, Math.round((elapsed / estTotalSec) * 90) + 5));
      const eta = elapsed < 4 ? null : Math.max(5, estTotalSec - elapsed);
      const stage =
        elapsed < 6
          ? 'Uploading audio to Gemini...'
          : elapsed < 14
          ? 'Processing audio stream...'
          : pct < 80
          ? 'Transcribing audio with Gemini...'
          : 'Formatting timestamped segments...';
      setGeminiProgress({ percent: pct, eta_seconds: eta, stage });
    }, 1000);
    try {
      const res = await api.transcribeWithGemini(lectureId, file);
      setGeminiProgress({ percent: 100, eta_seconds: 0, stage: 'Completed!' });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              lecture: {
                ...prev.lecture,
                spoken_language: res.spoken_language,
                status: 'transcript_ready',
                error_message: '',
              },
              transcript: res.transcript,
            }
          : prev
      );
      setShowGeminiTx(false);
      onUpdated();
    } catch (err) {
      setNotesError((err as Error).message);
    } finally {
      window.clearInterval(timer);
      setGeminiTranscribing(false);
      setTimeout(() => setGeminiProgress(null), 1500);
    }
  };

  const handleGenerateNotes = async () => {
    setGeneratingNotes(true);
    setNotesError('');
    try {
      const res = await api.generateNotes(
        lectureId,
        outputLang,
        includePersonalCtx,
        usePredefinedPrompt,
        customInstructions,
        verifyWithMcp,
        useIntelligence,
        useStructuredFormatter,
        useLinked
      );
      setAiMarkdown(res.notes.ai_markdown);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              lecture: { ...prev.lecture, status: 'notes_ready', output_language: outputLang },
              notes: res.notes,
            }
          : prev
      );
      onUpdated();
    } catch (err) {
      setNotesError((err as Error).message);
    } finally {
      setGeneratingNotes(false);
    }
  };

  const handleGenerateConcise = async () => {
    setGeneratingConcise(true);
    setNotesError('');
    try {
      const res = await api.generateConciseNotes(lectureId, outputLang, useLinked);
      setConciseMarkdown(res.notes.concise_markdown || '');
      setDetail((prev) =>
        prev ? { ...prev, notes: res.notes } : prev
      );
      onUpdated();
    } catch (err) {
      setNotesError((err as Error).message);
    } finally {
      setGeneratingConcise(false);
    }
  };

  const handleSaveNotebook = async () => {
    setSavingNotes(true);
    try {
      const updated = await api.saveNotes(lectureId, {
        ai_markdown: aiMarkdown,
        concise_markdown: conciseMarkdown,
        personal_markdown: personalMd,
        personal_explanations: personalExp,
        personal_questions: personalQ,
        personal_corrections: personalCorr,
        highlights,
        linked_lecture_ids: linkedIds,
      });
      setDetail((prev) => (prev ? { ...prev, notes: updated } : prev));
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
      onUpdated();
    } finally {
      setSavingNotes(false);
    }
  };

  const addHighlight = () => {
    if (!newHighlightText.trim()) return;
    setHighlights((prev) => [
      ...prev,
      { id: `${Date.now()}`, text: newHighlightText.trim(), color: newHighlightColor },
    ]);
    setNewHighlightText('');
  };

  const toggleLinkedLecture = (targetId: number) => {
    setLinkedIds((prev) =>
      prev.includes(targetId) ? prev.filter((id) => id !== targetId) : [...prev, targetId]
    );
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const att = await api.uploadAttachmentFile(lectureId, file);
      setDetail((prev) =>
        prev ? { ...prev, attachments: [att, ...prev.attachments] } : prev
      );
      onUpdated();
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkTitle.trim() || !linkUrl.trim()) return;
    const att = await api.addAttachmentLink(lectureId, {
      title: linkTitle.trim(),
      url: linkUrl.trim(),
      file_type: 'reference',
    });
    setDetail((prev) =>
      prev ? { ...prev, attachments: [att, ...prev.attachments] } : prev
    );
    setLinkTitle('');
    setLinkUrl('');
    onUpdated();
  };

  const handleDeleteAttachment = async (attId: number) => {
    await api.deleteAttachment(attId);
    setDetail((prev) =>
      prev
        ? { ...prev, attachments: prev.attachments.filter((a) => a.id !== attId) }
        : prev
    );
    onUpdated();
  };

  const handleGenerateFlashcards = async () => {
    setGeneratingCards(true);
    setNotesError('');
    try {
      const created = await api.generateFlashcards(lectureId);
      setDetail((prev) =>
        prev ? { ...prev, flashcards: [...prev.flashcards, ...created] } : prev
      );
      onUpdated();
    } catch (err) {
      setNotesError((err as Error).message);
    } finally {
      setGeneratingCards(false);
    }
  };

  const handleAddManualCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardFront.trim() || !cardBack.trim()) return;
    const created = await api.createFlashcard(lectureId, {
      front: cardFront.trim(),
      back: cardBack.trim(),
      topic: cardTopic.trim() || 'General',
    });
    setDetail((prev) =>
      prev ? { ...prev, flashcards: [...prev.flashcards, created] } : prev
    );
    setCardFront('');
    setCardBack('');
    setCardTopic('');
    onUpdated();
  };

  const handleToggleBookmark = async () => {
    if (!detail) return;
    const nextVal = detail.lecture.is_bookmarked ? 0 : 1;
    const updated = await api.updateLecture(lectureId, { is_bookmarked: nextVal });
    setDetail((prev) => (prev ? { ...prev, lecture: updated } : prev));
    onUpdated();
  };

  const handleToggleComplete = async () => {
    if (!detail) return;
    const nextVal = detail.lecture.is_completed ? 0 : 1;
    const updated = await api.updateLecture(lectureId, { is_completed: nextVal });
    if (nextVal === 1) {
      await api.logStudyActivity({
        lecture_id: lectureId,
        activity_type: 'lecture_study',
        details: `Completed lecture: ${detail.lecture.title}`,
        duration_minutes: Math.max(10, Math.round((detail.lecture.duration_seconds || 600) / 60)),
      });
    }
    setDetail((prev) => (prev ? { ...prev, lecture: updated } : prev));
    onUpdated();
  };

  if (!loading && !detail) {
    return (
      <div className="mx-auto mt-10 max-w-md space-y-3 rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
        <p className="text-sm font-bold text-slate-900">Could not open Lecture Studio</p>
        <p className="text-xs text-rose-700">
          {notesError || 'Lecture not found. The server may be running from a different database folder.'}
        </p>
        <div className="flex justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => void loadDetail()}
            className="rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (loading || !detail) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading Lecture Studio...
      </div>
    );
  }

  const { lecture, flashcards } = detail;
  const attachments = detail.attachments.filter(
    (a) => !(a.file_type === 'audio' && a.url === lecture.url)
  );
  const isRtl = outputLang === 'Urdu' || outputLang === 'Arabic';

  const handleExportPdf = () => {
    const contentHtml = notesArticleRef.current?.innerHTML || '';
    if (!contentHtml.trim()) {
      setNotesError('Generate notes before exporting to PDF.');
      return;
    }
    const win = window.open('', '_blank', 'width=960,height=780');
    if (!win) {
      window.print();
      return;
    }
    const dirAttr = isRtl ? 'rtl' : 'ltr';
    const rtlClass = isRtl ? 'rtl-content' : '';
    const formatLabel = noteFormat === 'detailed' ? 'Detailed Study Notes' : 'Concise Revision Notes';
    const liveSnCss = Array.from(document.styleSheets)
      .flatMap((sheet) => {
        try {
          return Array.from(sheet.cssRules || []).map((r) => r.cssText);
        } catch {
          return [];
        }
      })
      .filter((t) => t.includes('.sn-') || t.includes('.external-source-mark'))
      .join('\n');
    const escHtml = (s: string) =>
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const safeCourseCss = String(lecture.course || '').replace(/[\\"\r\n]/g, ' ');
    const isStructuredExport = contentHtml.includes('sn-doc');
    win.document.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(lecture.title)} — ${escHtml(formatLabel)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Amiri+Quran&family=Amiri:wght@400;700&family=Cairo:wght@400;600;700&family=Harmattan:wght@400;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Lateef:wght@400;600;700&family=Lora:ital,wght@0,400;0,600;1,400&family=Markazi+Text:wght@400;600;700&family=Merriweather:wght@400;700&family=Mirza:wght@400;600;700&family=Noto+Naskh+Arabic:wght@400;500;600;700&family=Noto+Sans+Arabic:wght@400;500;600;700&family=Playfair+Display:wght@500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Poppins:wght@400;500;600;700&family=Reem+Kufi:wght@400;600;700&family=Roboto+Slab:wght@400;600;700&family=Scheherazade+New:wght@400;700&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet" />
  <style>
    ${buildPdfFontCss(window.location.origin)}
    :root {
      --font-main-heading: ${getComputedStyle(document.documentElement).getPropertyValue('--font-main-heading') || "'Plus Jakarta Sans', sans-serif"};
      --font-sub-heading: ${getComputedStyle(document.documentElement).getPropertyValue('--font-sub-heading') || "'Plus Jakarta Sans', sans-serif"};
      --font-body: ${getComputedStyle(document.documentElement).getPropertyValue('--font-body') || "'Plus Jakarta Sans', sans-serif"};
      --font-roman-urdu: ${getComputedStyle(document.documentElement).getPropertyValue('--font-roman-urdu') || "'Plus Jakarta Sans', sans-serif"};
      --font-roman-urdu-reference: ${getComputedStyle(document.documentElement).getPropertyValue('--font-roman-urdu-reference') || "'Plus Jakarta Sans', sans-serif"};
      --font-quran-arabic: ${getComputedStyle(document.documentElement).getPropertyValue('--font-quran-arabic') || "'KFGQPC Uthmanic HAFS', 'Digital Khatt V1', serif"};
      --font-hadith-arabic: ${getComputedStyle(document.documentElement).getPropertyValue('--font-hadith-arabic') || "'Amiri', serif"};
      --font-books-arabic: ${getComputedStyle(document.documentElement).getPropertyValue('--font-books-arabic') || "'Amiri', serif"};
      --font-matn-arabic: ${getComputedStyle(document.documentElement).getPropertyValue('--font-matn-arabic') || "'Scheherazade New', serif"};
      --font-urdu-heading: ${getComputedStyle(document.documentElement).getPropertyValue('--font-urdu-heading') || "'Noto Naskh Arabic', sans-serif"};
      --font-urdu-translation: ${getComputedStyle(document.documentElement).getPropertyValue('--font-urdu-translation') || "'Noto Naskh Arabic', sans-serif"};
      --font-urdu-body: ${getComputedStyle(document.documentElement).getPropertyValue('--font-urdu-body') || "'Noto Naskh Arabic', sans-serif"};
      --font-urdu-reference: ${getComputedStyle(document.documentElement).getPropertyValue('--font-urdu-reference') || "'Noto Naskh Arabic', sans-serif"};
      --font-arabic-body: ${getComputedStyle(document.documentElement).getPropertyValue('--font-arabic-body') || "'Amiri', serif"};
      --font-arabic-reference: ${getComputedStyle(document.documentElement).getPropertyValue('--font-arabic-reference') || "'Amiri', serif"};
      --font-reference: ${getComputedStyle(document.documentElement).getPropertyValue('--font-reference') || "'Plus Jakarta Sans', sans-serif"};
    }
    @page {
      size: A4 portrait;
      margin: 16mm 13mm 16mm 13mm;
      @bottom-left {
        content: "My Learning Hub • ${safeCourseCss}";
        font-family: var(--font-reference, 'Plus Jakarta Sans', sans-serif);
        font-size: 8pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: var(--font-reference, 'Plus Jakarta Sans', sans-serif);
        font-size: 8pt;
        font-weight: 600;
        color: #334155;
      }
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #1e293b; font-family: var(--font-body, 'Plus Jakarta Sans', sans-serif); overflow: visible !important; }
    .page-border { position: fixed; inset: 0; border: 1pt solid #94a3b8; border-radius: 3pt; pointer-events: none; z-index: 100; }
    .doc-wrap { padding: 5mm 6mm; width: 100%; }
    .meta-box { border: 1px solid #cbd5e1; background: #f8fafc; border-radius: 8px; padding: 10px 14px; margin-bottom: 14px; break-inside: avoid; }
    .meta-title { font-size: 13pt; font-weight: 800; color: #0f172a; margin-bottom: 4px; }
    .meta-row { font-size: 8.5pt; color: #475569; display: flex; flex-wrap: wrap; gap: 12px; }
    .study-prose { width: 100%; max-width: 100%; font-size: 9.8pt; line-height: 1.65; color: #1e293b; font-family: var(--font-body); }
    .study-prose p, .study-prose li { font-family: inherit; }
    .study-prose.rtl-content,
    .study-prose.rtl-content p,
    .study-prose.rtl-content li { direction: rtl; text-align: right; font-family: var(--font-urdu-body); font-size: 10.5pt; line-height: 1.95; }
    .study-prose.rtl-content td,
    .study-prose.rtl-content th { font-family: var(--font-urdu-body); font-size: 9.2pt; line-height: 1.8; }
    .urdu-translation-block { font-family: var(--font-urdu-body); direction: rtl; text-align: right; font-size: 10.5pt; line-height: 1.95; color: #1e293b; padding-top: 0; }
    .study-prose blockquote .urdu-translation-block { font-family: var(--font-urdu-translation); font-size: 10.8pt; line-height: 2.0; color: #334155; padding-top: 2px; }
    .external-source-mark { display: inline-block; margin-top: 2px; font-size: 6.5pt; color: #64748b; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 999px; padding: 1px 6px; direction: ltr; text-align: left; }
    .study-prose h1, .study-prose h2, .study-prose h3, .study-prose h4 { unicode-bidi: isolate; }
    .study-prose h1 { font-family: var(--font-main-heading); font-size: 14pt; font-weight: 800; color: #0f172a; background: linear-gradient(135deg, #eff6ff, #f8fafc, #ecfdf5); border: 1px solid #bfdbfe; border-bottom: 2.5px solid #2563eb; border-radius: 8px; padding: 8px 12px; margin: 0 0 12px; break-after: avoid; }
    .study-prose h2 { font-family: var(--font-main-heading); font-size: 11.2pt; font-weight: 700; color: #1d4ed8; background: #f0f7ff; border-inline-start: 4px solid #2563eb; border-top: 1px solid #dbeafe; border-inline-end: 1px solid #dbeafe; border-bottom: 1px solid #dbeafe; border-radius: 6px; padding: 5px 10px; margin: 14px 0 8px; break-after: avoid; }
    .study-prose h3 { font-family: var(--font-sub-heading); font-size: 10.2pt; font-weight: 700; color: #0f766e; border-bottom: 1px dashed #99f6e4; padding-bottom: 3px; margin: 11px 0 6px; break-after: avoid; }
    .study-prose p { margin: 5px 0; orphans: 3; widows: 3; }
    .study-prose strong { color: #1e3a8a; background: #eef2ff; padding: 0 3px; border-radius: 3px; }
    .study-prose.rtl-content strong { background: transparent; padding: 0; border-radius: 0; color: #1e3a8a; font-weight: 700; }
    .study-prose ul, .study-prose ol { margin: 5px 0 8px; padding-inline-start: 20px; }
    .study-prose ul { list-style-type: disc !important; }
    .study-prose ul ul { list-style-type: circle !important; }
    .study-prose ol { list-style-type: decimal !important; }
    .study-prose li { display: list-item !important; margin: 3px 0; break-inside: avoid; }
    .study-prose li::marker { color: #2563eb; font-weight: 700; }
    .study-prose hr { border: none; border-top: 1.5px dashed #cbd5e1; margin: 12px 0; }
    .study-prose blockquote { background: #f8fafc; border: 1px solid #e2e8f0; border-inline-start: 3.5px solid #6366f1; border-radius: 7px; padding: 9px 12px; margin: 9px 0; break-inside: avoid; display: flex; flex-direction: column; gap: 4px; }
    .study-prose blockquote p { margin: 0; }
    .study-prose blockquote blockquote { border: none !important; background: transparent !important; padding: 0 !important; margin: 0 !important; border-radius: 0 !important; }
    .arabic-quote-block { font-family: var(--font-quran-arabic); direction: rtl; text-align: right; font-size: 14.5pt; line-height: 2.2; color: #0f172a; border-bottom: 1px dashed #cbd5e1; padding-bottom: 4px; }
    .hadith-quote-block { font-family: var(--font-hadith-arabic); direction: rtl; text-align: right; font-size: 13pt; line-height: 2.15; color: #0f172a; border-bottom: 1px dashed #cbd5e1; padding-bottom: 4px; }
    .quote-ref-line { font-family: var(--font-reference); direction: ltr; text-align: left; font-size: 7.8pt; color: #4f46e5; font-weight: 600; font-style: italic; border: none; border-top: 1px solid #e2e8f0; padding-top: 4px; margin-top: 4px; background: transparent; border-radius: 0; }
    .study-prose table { width: 100%; border-collapse: separate; border-spacing: 0; margin: 10px 0; font-size: 8.8pt; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; }
    .study-prose thead { display: table-header-group; }
    .study-prose th { background: #eff6ff; color: #1e3a8a; font-weight: 700; padding: 6px 8px; border-bottom: 1px solid #cbd5e1; border-inline-end: 1px solid #e2e8f0; text-align: start; }
    .study-prose td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; border-inline-end: 1px solid #e2e8f0; text-align: start; }
    .study-prose tr { break-inside: avoid; page-break-inside: avoid; }
    .study-prose tbody tr:nth-child(even) { background: #f8fafc; }
    .study-prose code { font-family: 'JetBrains Mono', monospace; font-size: 8pt; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe; padding: 1px 4px; border-radius: 4px; }
    .study-prose svg { max-width: 100%; height: auto; break-inside: avoid; }
    ${liveSnCss}
    /* Allow long prose, tables & revision packs to flow across page breaks without leaving blank pages */
    .sn-body-p, .sn-table-wrap, .sn-revision-pack { break-inside: auto !important; page-break-inside: auto !important; }
    .sn-body-p { orphans: 3; widows: 3; }
    .sn-table thead { display: table-header-group; }
    .sn-table tr, .sn-rev-block { break-inside: avoid !important; page-break-inside: avoid !important; }
  </style>
</head>
<body>
  <div class="page-border"></div>
  <div class="doc-wrap">
    <div class="meta-box">
      <div class="meta-title">${escHtml(lecture.title)}</div>
      <div class="meta-row">
        <span><strong>Subject:</strong> ${escHtml(lecture.subject)}</span>
        <span><strong>Course:</strong> ${escHtml(lecture.course)}</span>
        <span><strong>Format:</strong> ${escHtml(formatLabel)}</span>
        <span><strong>Language:</strong> ${escHtml(outputLang)}</span>
        <span><strong>Date:</strong> ${escHtml(new Date().toLocaleDateString())}</span>
      </div>
    </div>
    <article dir="${dirAttr}" class="${isStructuredExport ? 'sn-article' : `study-prose ${rtlClass}`}">${contentHtml}</article>
  </div>
  <script>
    Promise.all([document.fonts.ready]).then(() => setTimeout(() => { window.print(); }, 250));
  </script>
</body>
</html>`);
    win.document.close();
  };

  const layoutSwitcher = (
    <div className="no-print inline-flex items-center gap-1 text-xs font-semibold">
      {([['classic', 'Classic'], ['side', 'Side by side'], ['study', 'Study desk']] as const).map(([key, label]) => (
        <button
          key={key}
          onClick={() => chooseLayout(key)}
          className={`rounded-lg border px-2.5 py-1.5 ${
            layout === key ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-700'
          }`}
        >
          {label}
        </button>
      ))}
      {layout !== 'classic' && (
        <button
          onClick={() => setFullScreen((v) => !v)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
        >
          {fullScreen ? 'Exit full screen' : 'Full screen'}
        </button>
      )}
    </div>
  );

  let structured: StructuredStudyNotes | null = null;
  try {
    const raw = detail.notes?.structured_notes_json;
    structured = raw ? (JSON.parse(raw) as StructuredStudyNotes) : null;
  } catch {
    structured = null;
  }
  const paneDetailed = structured?.sections?.length ? (
    <article className="sn-article">
      <StructuredNotesView data={structured} outputLanguage={outputLang} />
    </article>
  ) : (
    <article dir={isRtl ? 'rtl' : 'ltr'} className={`study-prose ${isRtl ? 'rtl-content' : 'font-serif-study'}`}>
      <StudyMarkdown markdown={aiMarkdown || 'No detailed notes yet. Generate them in Classic view.'} />
    </article>
  );
  const paneConcise = (
    <article dir={isRtl ? 'rtl' : 'ltr'} className={`study-prose ${isRtl ? 'rtl-content' : 'font-serif-study'}`}>
      <StudyMarkdown markdown={conciseMarkdown || 'No concise notes yet. Generate them in Classic view.'} />
    </article>
  );

  return (
    <div className="space-y-4">
      {/* Subtle fixed border shown around every printed PDF page */}
      <div className="print-page-frame hidden" aria-hidden="true" />

      {/* Studio Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            title="Back to library"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold text-slate-900">{lecture.title}</h1>
            <p className="flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>{lecture.channel}</span>
              <span>{lecture.subject} / {lecture.course}</span>
              {lecture.spoken_language && lecture.spoken_language !== 'auto' && (
                <span>
                  Spoken: {SPOKEN_LANGUAGE_LABELS[lecture.spoken_language] || lecture.spoken_language}
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(() => {
            const siblings = allLectures
              .filter((l) => (l.course || 'Uncategorized') === (lecture.course || 'Uncategorized'))
              .sort((a, b) => {
                const oa = a.course_order || 0;
                const ob = b.course_order || 0;
                if (oa > 0 && ob > 0) return oa - ob;
                if (oa > 0) return -1;
                if (ob > 0) return 1;
                return a.id - b.id;
              });
            const pos = siblings.findIndex((l) => l.id === lecture.id);
            if (siblings.length <= 1 || pos < 0) return null;
            const prevLec = pos > 0 ? siblings[pos - 1] : null;
            const nextLec = pos < siblings.length - 1 ? siblings[pos + 1] : null;
            return (
              <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                <button
                  disabled={!prevLec}
                  onClick={() => prevLec && onOpenLecture(prevLec.id)}
                  title={prevLec ? `Previous: ${prevLec.title}` : 'First lecture in course'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="border-x border-slate-200 bg-white px-2.5 py-1.5 tabular-nums text-[11px] font-semibold text-slate-600">
                  {pos + 1} / {siblings.length}
                </span>
                <button
                  disabled={!nextLec}
                  onClick={() => nextLec && onOpenLecture(nextLec.id)}
                  title={nextLec ? `Next: ${nextLec.title}` : 'Last lecture in course'}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white disabled:opacity-40"
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })()}

          <button
            onClick={handleToggleBookmark}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              lecture.is_bookmarked
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            {lecture.is_bookmarked ? 'Bookmarked' : 'Bookmark'}
          </button>

          <button
            onClick={handleToggleComplete}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              lecture.is_completed
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {lecture.is_completed ? 'Completed' : 'Mark complete'}
          </button>

          <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white">
            <select
              value={exportFormat}
              onChange={(e) => setExportFormat(e.target.value as typeof exportFormat)}
              className="bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 border-r border-slate-200 focus:outline-none"
              title="Select export format"
            >
              <option value="md">.MD notes</option>
              <option value="txt">.TXT transcript</option>
              <option value="srt">.SRT subtitles</option>
              <option value="vtt">.VTT WebVTT</option>
              <option value="csv">.CSV table</option>
              <option value="json">.JSON data</option>
              <option value="zip">.ZIP all-in-one</option>
            </select>
            <a
              href={`/api/lectures/${lectureId}/export?format=${exportFormat}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </a>
          </div>

          <button
            onClick={async () => {
              setObsidianMsg('');
              setNotesError('');
              try {
                const res = await api.exportToObsidian(lectureId);
                setObsidianMsg(`Saved to Obsidian: ${res.path}`);
                setTimeout(() => setObsidianMsg(''), 5000);
              } catch (err) {
                setNotesError((err as Error).message);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100"
          >
            <BookOpen className="h-3.5 w-3.5" />
            Save to Obsidian
          </button>

          <button
            onClick={() => setShowShortcuts(true)}
            title="Keyboard shortcuts (?)"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Keyboard className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {obsidianMsg && (
        <div className="no-print rounded-xl border border-purple-200 bg-purple-50 px-4 py-2.5 text-xs font-medium text-purple-900">
          {obsidianMsg}
        </div>
      )}

      {/* Main Split Workspace */}
      {layout === 'classic' && (
        <div className="no-print flex flex-wrap items-center justify-end gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={useLinked}
              onChange={(e) => {
                setUseLinked(e.target.checked);
                localStorage.setItem('mlh.useLinked', e.target.checked ? 'yes' : 'no');
              }}
            />
            Use linked Mutoon &amp; Books for AI notes
          </label>
          {layoutSwitcher}
        </div>
      )}
      <div
        className={
          layout === 'classic'
            ? 'grid grid-cols-1 gap-5 lg:grid-cols-12'
            : `study-grid study-mode-${layout}${fullScreen ? ' study-full' : ''}`
        }
        style={{ '--left': `${leftPct}%`, '--video': `${videoPct}%` } as React.CSSProperties}
      >
        {/* LEFT PANE: Video Player + Transcript Manager (Module 02) */}
        <div className={layout === 'classic' ? 'no-print space-y-4 lg:col-span-5' : 'no-print study-left'}>
          {/* The player keeps the same place in the tree so switching layout does not restart it. */}
          <div
            className="study-video"
            ref={videoBox}
            onLoadedMetadataCapture={(e) => {
              if (playerStart > 0) (e.target as HTMLMediaElement).currentTime = playerStart;
            }}
          >
          {lecture.youtube_video_id.startsWith('local_') ? (() => {
            const isLocalVideo = /\.(mp4|webm|mkv)(\?|$)/i.test(lecture.local_file_path || lecture.url || '');
            const orderedSiblings = allLectures
              .filter((l) => (l.course || 'Uncategorized') === (lecture.course || 'Uncategorized'))
              .sort((a, b) => {
                const oa = a.course_order || 0;
                const ob = b.course_order || 0;
                if (oa > 0 && ob > 0) return oa - ob;
                if (oa > 0) return -1;
                if (ob > 0) return 1;
                return a.id - b.id;
              });
            const sIdx = orderedSiblings.findIndex((l) => l.id === lecture.id);
            const nextSibling = sIdx >= 0 && sIdx < orderedSiblings.length - 1 ? orderedSiblings[sIdx + 1] : null;

            const handleMediaProgress = (el: HTMLMediaElement) => {
              if (!el.duration || el.duration < 10) return;
              const pct = el.currentTime / el.duration;
              if (pct >= 0.9 && !autoCompletedRef.current && lecture.is_completed !== 1) {
                autoCompletedRef.current = true;
                api.updateLecture(lecture.id, { is_completed: 1 }).then(() => {
                  setDetail((prev) =>
                    prev ? { ...prev, lecture: { ...prev.lecture, is_completed: 1 } } : prev
                  );
                  onUpdated();
                  setAutoToast('Auto-marked complete (90% reached)!');
                  setTimeout(() => setAutoToast(''), 4000);
                }).catch(() => {});
              }
            };

            const handleMediaEnded = () => {
              if (autoAdvance && nextSibling) {
                setAutoToast(`Advancing to: ${nextSibling.title}`);
                setTimeout(() => {
                  setAutoToast('');
                  onOpenLecture(nextSibling.id);
                }, 1500);
              }
            };

            return (
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-5 text-center space-y-3">
                <div>
                  <div className="text-sm font-bold text-slate-900">{lecture.title}</div>
                  <div className="flex flex-wrap justify-center gap-x-3 text-xs text-slate-500">
                    <span>{isLocalVideo ? 'Local video lecture' : 'Local audio lecture'}</span>
                    <span>{lecture.course}</span>
                  </div>
                </div>
                {isLocalVideo ? (
                  <video
                    controls
                    src={lecture.url}
                    onTimeUpdate={(e) => handleMediaProgress(e.currentTarget)}
                    onEnded={handleMediaEnded}
                    className="w-full rounded-lg bg-black max-h-64"
                  />
                ) : (
                  <audio
                    controls
                    src={lecture.url}
                    onTimeUpdate={(e) => handleMediaProgress(e.currentTarget)}
                    onEnded={handleMediaEnded}
                    className="w-full"
                  />
                )}
                <div className="flex w-full items-center justify-between text-[11px] text-slate-600 pt-0.5">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoAdvance}
                      onChange={(e) => setAutoAdvance(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    Auto-complete (90%) &amp; advance to next
                  </label>
                  {autoToast && (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                      {autoToast}
                    </span>
                  )}
                </div>
              </div>
            );
          })() : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-black aspect-video">
              <iframe
                key={playerKey}
                className="h-full w-full"
                src={`https://www.youtube.com/embed/${lecture.youtube_video_id}?start=${playerStart}&autoplay=${
                  autoplay ? 1 : 0
                }&rel=0&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
                onLoad={connectPlayer}
                title={lecture.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          )}

          </div>

          {layout === 'study' && (
            <>
              <div className="study-divider-y" onPointerDown={startDrag('y')} title="Drag to resize" />
              <div className="study-notes rounded-xl border border-slate-200 bg-white p-2">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700">Personal notes</span>
                  <span className="text-slate-500">{noteStatus}</span>
                </div>
                <StudyTools text={personalMd} onChange={editStudyNote} player={playerControl} />
                <textarea
                  dir="auto"
                  value={personalMd}
                  onChange={(e) => editStudyNote(e.target.value)}
                  placeholder="Write your notes while you watch…"
                  className="w-full flex-1 resize-none rounded-lg border border-slate-300 p-3 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {/* Transcript Manager */}
          <div style={layout === 'classic' ? undefined : { display: 'none' }} className="flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="shrink-0">
                <h2
                  className="text-sm font-semibold text-slate-900"
                  title="Click any timestamp to jump. Edit a segment to correct captions."
                >
                  Transcript
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => {
                    setShowGeminiTx((v) => !v);
                    setShowWhisper(false);
                    setShowAssemblyAI(false);
                    setShowManualTx(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                >
                  Gemini
                </button>
                <button
                  onClick={() => {
                    setShowWhisper((v) => !v);
                    setShowGeminiTx(false);
                    setShowAssemblyAI(false);
                    setShowManualTx(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                >
                  Whisper
                </button>
                <button
                  onClick={() => {
                    setShowAssemblyAI((v) => !v);
                    setShowWhisper(false);
                    setShowManualTx(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                >
                  AssemblyAI
                </button>
                <button
                  onClick={() => {
                    setShowManualTx((v) => !v);
                    setShowWhisper(false);
                    setShowAssemblyAI(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Paste
                </button>
                <button
                  onClick={async () => {
                    setVerifyingRefs(true);
                    setNotesError('');
                    try {
                      const rep = await api.verifyReferences(lectureId, 'transcript');
                      setVerifyReport(rep);
                      setActiveTab('ai_notes');
                    } catch (err) {
                      setNotesError((err as Error).message);
                    } finally {
                      setVerifyingRefs(false);
                    }
                  }}
                  disabled={verifyingRefs || detail.transcript.length === 0}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                  title="Cross-check Quran & Hadith across whole transcript"
                >
                  {verifyingRefs ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                  Cross-check
                </button>
                <button
                  onClick={handleReextract}
                  disabled={reextracting}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  title="Re-extract YouTube captions"
                >
                  <RefreshCw className={`h-3 w-3 ${reextracting ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {showGeminiTx && (
              <div className="border-b border-slate-200 bg-blue-50/50 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-blue-900">
                    Transcribe audio or video with Gemini (free tier eligible)
                  </p>
                  <button
                    onClick={() => handleGeminiTranscribe()}
                    disabled={geminiTranscribing}
                    className="rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {geminiTranscribing
                      ? 'Transcribing...'
                      : lecture.youtube_video_id.startsWith('local_') || lecture.url.startsWith('/api/uploads/')
                      ? 'Transcribe stored audio'
                      : 'Transcribe lecture'}
                  </button>
                </div>
                {lecture.youtube_video_id.startsWith('local_') || lecture.url.startsWith('/api/uploads/') ? (
                  <p className="text-[11px] text-slate-600">
                    Stored local audio detected — uploads directly to Gemini (no re-upload needed).
                  </p>
                ) : (
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Or upload audio/video (.mp3, .mp4, .wav, .m4a):</span>
                    <label className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50">
                      {geminiTranscribing ? 'Uploading...' : 'Upload & transcribe'}
                      <input
                        type="file"
                        accept=".mp3,.mp4,.wav,.m4a,.webm,.ogg"
                        disabled={geminiTranscribing}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleGeminiTranscribe(f);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
                {geminiProgress && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-blue-900">
                      <span>{geminiProgress.stage}</span>
                      <span className="flex flex-wrap gap-x-3 tabular-nums">
                        <span>{geminiProgress.percent}%</span>
                        <span>Est. remaining: {formatEta(geminiProgress.eta_seconds)}</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
                      <div
                        className="h-full rounded-full bg-blue-600 transition-all duration-300"
                        style={{ width: `${geminiProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {showWhisper && (
              <div className="border-b border-slate-200 bg-emerald-50/50 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-emerald-900">
                    Local OpenAI Whisper transcription (offline)
                  </p>
                  <select
                    value={whisperModel}
                    onChange={(e) => setWhisperModel(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px]"
                  >
                    <option value="tiny">Tiny (fastest)</option>
                    <option value="base">Base (balanced)</option>
                    <option value="small">Small (better accuracy)</option>
                    <option value="medium">Medium (high accuracy)</option>
                  </select>
                </div>
                {lecture.youtube_video_id.startsWith('local_') || lecture.url.startsWith('/api/uploads/') ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2">
                    <span className="text-[11px] text-slate-700">
                      Stored local audio detected — transcribes directly offline (no re-upload needed).
                    </span>
                    <button
                      onClick={() => handleWhisperTranscribe()}
                      disabled={whisperTranscribing}
                      className="rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      {whisperTranscribing ? 'Transcribing...' : 'Transcribe stored audio'}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Upload audio/video (.mp3, .mp4, .wav, .m4a):</span>
                    <label className="cursor-pointer rounded-md bg-emerald-700 px-2.5 py-1 font-semibold text-white hover:bg-emerald-800">
                      {whisperTranscribing ? 'Transcribing...' : 'Upload & transcribe'}
                      <input
                        type="file"
                        accept=".mp3,.mp4,.wav,.m4a,.webm,.ogg"
                        disabled={whisperTranscribing}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleWhisperTranscribe(f);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
                {whisperProgress && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-emerald-900">
                      <span>{whisperProgress.stage}</span>
                      <span className="flex flex-wrap gap-x-3 tabular-nums">
                        <span>{whisperProgress.percent}%</span>
                        <span>Est. remaining: {formatEta(whisperProgress.eta_seconds)}</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${whisperProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {showAssemblyAI && (
              <div className="border-b border-slate-200 bg-indigo-50/50 p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-indigo-900">
                    Transcribe audio or video with AssemblyAI
                  </p>
                  <button
                    onClick={onOpenSettings}
                    className="text-[11px] font-semibold text-indigo-700 hover:underline"
                  >
                    Configure API key
                  </button>
                </div>
                {lecture.youtube_video_id.startsWith('local_') || lecture.url.startsWith('/api/uploads/') ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2">
                    <span className="text-[11px] text-slate-700">
                      Stored local audio detected — uploads directly to AssemblyAI (no re-upload needed).
                    </span>
                    <button
                      onClick={() => handleAssemblyAITranscribe()}
                      disabled={aaiTranscribing}
                      className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {aaiTranscribing ? 'Transcribing...' : 'Transcribe stored audio'}
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={aaiAudioUrl}
                      onChange={(e) => setAaiAudioUrl(e.target.value)}
                      placeholder="Optional audio URL (leave empty to use this lecture's YouTube link)"
                      className="flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      onClick={() => handleAssemblyAITranscribe()}
                      disabled={aaiTranscribing}
                      className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    >
                      {aaiTranscribing
                        ? 'Transcribing...'
                        : aaiAudioUrl.trim()
                        ? 'Transcribe URL'
                        : 'Transcribe lecture'}
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-indigo-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={aaiSpeakerLabels}
                      onChange={(e) => setAaiSpeakerLabels(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Speaker diarization (A, B, C...)
                  </label>
                  <select
                    value={aaiLanguage}
                    onChange={(e) => setAaiLanguage(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                  >
                    <option value="auto">Auto-detect language</option>
                    <option value="en">English</option>
                    <option value="ur">Urdu</option>
                    <option value="ar">Arabic</option>
                    <option value="hi">Hindi</option>
                    <option value="fr">French</option>
                    <option value="de">German</option>
                    <option value="es">Spanish</option>
                    <option value="tr">Turkish</option>
                    <option value="id">Indonesian</option>
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {AAI_FEATURE_LABELS.map((f) => (
                    <label
                      key={f.key}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium cursor-pointer ${
                        aaiFeatures[f.key]
                          ? 'border-indigo-400 bg-indigo-100 text-indigo-900'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={aaiFeatures[f.key]}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAaiFeatures((prev) => {
                            const next = { ...prev, [f.key]: checked };
                            if (f.key === 'autoChapters' && checked) next.summarization = false;
                            if (f.key === 'summarization' && checked) next.autoChapters = false;
                            return next;
                          });
                        }}
                        className="hidden"
                      />
                      {f.label}
                    </label>
                  ))}
                </div>
                {!(lecture.youtube_video_id.startsWith('local_') || lecture.url.startsWith('/api/uploads/')) && (
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>Or upload a local file (.mp3, .mp4, .wav, .m4a, .webm):</span>
                    <label className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50">
                      {aaiTranscribing ? 'Uploading...' : 'Upload & transcribe'}
                      <input
                        type="file"
                        accept=".mp3,.mp4,.wav,.m4a,.webm,.ogg"
                        disabled={aaiTranscribing}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleAssemblyAITranscribe(f);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
                {aaiProgress && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-medium text-indigo-900">
                      <span>{aaiProgress.stage}</span>
                      <span className="flex flex-wrap gap-x-3 tabular-nums">
                        <span>{aaiProgress.percent}%</span>
                        <span>Est. remaining: {formatEta(aaiProgress.eta_seconds)}</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-100">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                        style={{ width: `${aaiProgress.percent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {showManualTx && (
              <div className="border-b border-slate-200 bg-slate-50 p-3 space-y-2">
                <p className="text-[11px] font-medium text-slate-700">
                  Paste transcript (with or without [HH:MM:SS] timestamps) or upload .txt / .srt / .vtt:
                </p>
                <textarea
                  rows={5}
                  value={manualTxText}
                  onChange={(e) => setManualTxText(e.target.value)}
                  placeholder="[00:00:05] Welcome to today's lecture..."
                  className="w-full rounded-md border border-slate-300 bg-white p-2 text-xs focus:border-blue-500 focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="file"
                    accept=".txt,.srt,.vtt"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setManualTxText(await f.text());
                      }
                    }}
                    className="text-[11px] text-slate-600"
                  />
                  <button
                    onClick={handleSaveManualTranscript}
                    disabled={savingManualTx || !manualTxText.trim()}
                    className="rounded-md bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {savingManualTx ? 'Saving...' : 'Save transcript'}
                  </button>
                </div>
              </div>
            )}

            <div className="border-b border-slate-100 px-4 py-2.5 space-y-2">
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    ref={txSearchInputRef}
                    type="text"
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    placeholder="Search transcript words or timestamps... (Ctrl+F)"
                    className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>
                {detail.transcript.length > 0 && (
                  <>
                    <button
                      onClick={() => {
                        const txt = detail.transcript
                          .map((s) => `[${s.timestamp_str}] ${s.speaker ? `[Speaker ${s.speaker}] ` : ''}${s.text}`)
                          .join('\n');
                        navigator.clipboard.writeText(txt).then(() => {
                          setTxCopied(true);
                          setTimeout(() => setTxCopied(false), 2000);
                        });
                      }}
                      title="Copy full transcript"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {txCopied ? 'Copied!' : 'Copy'}
                    </button>
                    <button
                      onClick={async () => {
                        if (!window.confirm('Clear the existing transcript for this lecture? This cannot be undone.')) return;
                        try {
                          await api.clearTranscript(lectureId);
                          setDetail((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  lecture: {
                                    ...prev.lecture,
                                    status: 'transcript_pending',
                                    spoken_language: 'auto',
                                    error_message: '',
                                  },
                                  transcript: [],
                                }
                              : prev
                          );
                          setTxSearch('');
                          onUpdated();
                        } catch (err) {
                          setNotesError((err as Error).message);
                        }
                      }}
                      title="Clear existing transcript"
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </button>
                  </>
                )}
              </div>
              {detail.transcript.length > 0 && (() => {
                const words = detail.transcript.reduce((acc, s) => acc + (s.text.trim() ? s.text.trim().split(/\s+/).length : 0), 0);
                const readMin = Math.max(1, Math.round(words / 200));
                const speakers = new Set(detail.transcript.map((s) => (s.speaker || '').trim()).filter(Boolean));
                const durMin = lecture.duration_seconds > 0 ? lecture.duration_seconds / 60 : 0;
                const wpm = durMin > 0.5 ? Math.round(words / durMin) : 0;
                return (
                  <div className="flex flex-wrap items-center gap-x-3 text-[10px] font-medium tabular-nums text-slate-500">
                    <span>{words.toLocaleString()} words</span>
                    <span>{detail.transcript.length} segments</span>
                    <span>~{readMin} min read</span>
                    {wpm > 0 && <span>{wpm} WPM</span>}
                    {speakers.size > 0 && (
                      <span>
                        {speakers.size} speaker{speakers.size === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto">
              {filteredTranscript.length === 0 ? (
                <div className="p-6 text-center space-y-2.5 text-xs text-slate-500">
                  <p>
                    {detail.transcript.length === 0
                      ? lecture.error_message || 'No transcript available for this video.'
                      : 'No matching transcript segments.'}
                  </p>
                  {detail.transcript.length === 0 && (
                    <button
                      onClick={() => setShowManualTx(true)}
                      className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      Paste or upload transcript
                    </button>
                  )}
                </div>
              ) : (
                filteredTranscript.map((seg) => (
                  <div key={seg.id} className="group px-4 py-2.5 hover:bg-slate-50/80">
                    <div className="flex items-start gap-2.5">
                      <button
                        onClick={() => jumpToTimestamp(seg.start_seconds)}
                        className="mt-0.5 shrink-0 rounded bg-blue-50 px-1.5 py-0.5 tabular-nums text-[11px] font-medium text-blue-700 hover:bg-blue-100"
                      >
                        {seg.timestamp_str}
                      </button>

                      {editingSegId === seg.id ? (
                        <div className="flex-1 space-y-1.5">
                          <textarea
                            rows={2}
                            value={editingSegText}
                            onChange={(e) => setEditingSegText(e.target.value)}
                            className="w-full rounded border border-blue-400 p-1.5 text-xs focus:outline-none"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleSaveSegment(seg)}
                              className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => setEditingSegId(null)}
                              className="rounded bg-slate-200 px-2.5 py-1 text-[11px] text-slate-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-1 items-start justify-between gap-2">
                          <p className="text-xs leading-relaxed text-slate-700">
                            {seg.speaker && (
                              <span
                                className={`mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  SPEAKER_BADGE_COLORS[seg.speaker] || 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                Speaker {seg.speaker}
                              </span>
                            )}
                            {seg.text}
                            {seg.is_corrected === 1 && (
                              <span className="ml-1.5 rounded bg-emerald-50 px-1 py-0.5 text-[10px] font-medium text-emerald-700">
                                Edited
                              </span>
                            )}
                          </p>
                          <button
                            onClick={() => {
                              setEditingSegId(seg.id);
                              setEditingSegText(seg.text);
                            }}
                            className="opacity-0 group-hover:opacity-100 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                            title="Correct transcript"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {layout !== 'classic' && (
          <>
            <div className="study-divider-x" onPointerDown={startDrag('x')} title="Drag to resize" />
            <StudyResourcePane
              key={lecture.course || 'Uncategorized'}
              course={lecture.course || 'Uncategorized'}
              lectureId={lectureId}
              detailedNotes={paneDetailed}
              conciseNotes={paneConcise}
              attachments={detail.attachments}
              player={playerControl}
              onOpenLecture={onOpenLecture}
              toolbar={layoutSwitcher}
              fullScreen={fullScreen}
            />
          </>
        )}

        {/* RIGHT PANE */}
        <div style={layout === 'classic' ? undefined : { display: 'none' }} className="space-y-4 lg:col-span-7">
          {/* Recommended Learning Hub Workflow Bar */}
          <div className="no-print grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-2.5 sm:grid-cols-4">
            <div
              className={`rounded-lg border px-2.5 py-2 text-xs ${
                detail.transcript.length > 0
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              <div className="font-semibold">Lecture transcript</div>
            </div>
            <button
              onClick={() => {
                setActiveTab('ai_notes');
                setNoteFormat('detailed');
              }}
              className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                activeTab === 'ai_notes' && noteFormat === 'detailed'
                  ? 'border-blue-500 bg-blue-50 text-blue-900'
                  : aiMarkdown
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="font-semibold">Detailed notes</div>
            </button>
            <button
              onClick={() => {
                setActiveTab('ai_notes');
                setNoteFormat('concise');
              }}
              className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                activeTab === 'ai_notes' && noteFormat === 'concise'
                  ? 'border-blue-500 bg-blue-50 text-blue-900'
                  : conciseMarkdown
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="font-semibold">Revision notes</div>
            </button>
            <button
              onClick={() => setActiveTab('flashcards')}
              className={`rounded-lg border px-2.5 py-2 text-left text-xs transition ${
                activeTab === 'flashcards'
                  ? 'border-blue-500 bg-blue-50 text-blue-900'
                  : flashcards.length > 0
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <div className="font-semibold">Self-assessment</div>
            </button>
          </div>

          {/* Tabs */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap gap-1">
              {[
                { id: 'ai_notes', label: 'AI study notes', icon: NotebookPen },
                { id: 'personal', label: 'Personal notebook', icon: BookOpen },
                { id: 'attachments', label: `References (${attachments.length})`, icon: Paperclip },
                { id: 'flashcards', label: `Flashcards (${flashcards.length})`, icon: Layers },
                {
                  id: 'evidence',
                  label: `Evidence (${
                    (detail.verified_evidence?.quran?.length || 0) +
                    (detail.verified_evidence?.hadith?.length || 0) +
                    (detail.verified_evidence?.salaf_tafsir?.length || 0)
                  })`,
                  icon: ShieldCheck,
                },
                { id: 'intelligence', label: 'Intelligence', icon: Activity },
                { id: 'quiz', label: 'Quiz', icon: HelpCircle },
                { id: 'chat', label: 'Ask AI', icon: MessageSquare },
                { id: 'mcp', label: 'MCP tools', icon: Link2 },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id as StudioTab)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      activeTab === t.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            {(activeTab === 'personal' || editingAiNotes) && (
              <button
                onClick={handleSaveNotebook}
                disabled={savingNotes}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {savingNotes ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                {savedNotice ? 'Saved!' : 'Save notebook'}
              </button>
            )}
          </div>

          {notesError && (
            <div className="no-print flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
              <span>{notesError}</span>
              <button
                onClick={onOpenSettings}
                className="shrink-0 rounded-md border border-rose-300 bg-white px-3 py-1 font-semibold text-rose-800 hover:bg-rose-100"
              >
                Open AI settings
              </button>
            </div>
          )}

          {/* TAB 1: AI STUDY ASSISTANT (Module 03) */}
          {activeTab === 'ai_notes' && (
            <div className="print-clean-container rounded-xl border border-slate-200 bg-white">
              <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      onClick={() => setNoteFormat('detailed')}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        noteFormat === 'detailed'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Detailed notes
                    </button>
                    <button
                      onClick={() => setNoteFormat('concise')}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                        noteFormat === 'concise'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Concise revision
                    </button>
                  </div>

                  <select
                    value={outputLang}
                    onChange={(e) => setOutputLang(e.target.value as OutputLanguage)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value="English">English</option>
                    <option value="Urdu">Urdu (اردو)</option>
                    <option value="Roman Urdu">Roman Urdu</option>
                    <option value="Arabic">Arabic (العربية)</option>
                  </select>

                  {noteFormat === 'detailed' ? (
                    <>
                      <button
                        onClick={handleGenerateNotes}
                        disabled={generatingNotes || detail.transcript.length === 0}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 ${
                          editingAiNotes
                            ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            : 'bg-blue-600 text-white hover:bg-blue-700'
                        }`}
                      >
                        {generatingNotes ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <NotebookPen className="h-3.5 w-3.5" />
                        )}
                        {aiMarkdown ? 'Regenerate detailed notes' : 'Generate detailed notes'}
                      </button>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 select-none">
                        <input
                          type="checkbox"
                          checked={includePersonalCtx}
                          onChange={(e) => setIncludePersonalCtx(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        Include my notes & references
                      </label>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 select-none">
                        <input
                          type="checkbox"
                          checked={verifyWithMcp}
                          onChange={(e) => setVerifyWithMcp(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                        />
                        Verify Quran & Hadith (MCP)
                      </label>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 select-none">
                        <input
                          type="checkbox"
                          checked={useIntelligence}
                          onChange={(e) => setUseIntelligence(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                        />
                        Use transcript intelligence
                      </label>

                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 select-none">
                        <input
                          type="checkbox"
                          checked={usePredefinedPrompt}
                          onChange={(e) => setUsePredefinedPrompt(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                        Use 8-section academic format
                      </label>

                      <label
                        className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 select-none"
                        title="AI returns plain structured JSON; the app applies exact fonts, colors, single-border quote cards, and uniform RTL/LTR formatting."
                      >
                        <input
                          type="checkbox"
                          checked={useStructuredFormatter}
                          onChange={(e) => setUseStructuredFormatter(e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-indigo-300 text-indigo-600"
                        />
                        Auto-format (app fonts and cards)
                      </label>

                      <button
                        type="button"
                        onClick={() => setShowCustomPrompt((v) => !v)}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {showCustomPrompt ? 'Hide prompt' : 'Custom prompt'}
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={handleGenerateConcise}
                      disabled={generatingConcise || detail.transcript.length === 0}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60 ${
                        editingAiNotes
                          ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {generatingConcise ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <NotebookPen className="h-3.5 w-3.5" />
                      )}
                      {conciseMarkdown ? 'Regenerate concise notes' : 'Generate concise notes'}
                    </button>
                  )}
                </div>

                {(noteFormat === 'detailed' ? aiMarkdown : conciseMarkdown) && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => {
                        setVerifyingRefs(true);
                        setNotesError('');
                        try {
                          const rep = await api.verifyReferences(lectureId, noteFormat);
                          setVerifyReport(rep);
                        } catch (err) {
                          setNotesError((err as Error).message);
                        } finally {
                          setVerifyingRefs(false);
                        }
                      }}
                      disabled={verifyingRefs}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                    >
                      {verifyingRefs ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {verifyingRefs ? 'Cross-checking...' : 'Cross-check Quran & Hadith'}
                    </button>

                    <button
                      onClick={() => setEditingAiNotes((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {editingAiNotes ? 'Preview notes' : 'Edit notes'}
                    </button>
                  </div>
                )}
              </div>

              {showCustomPrompt && noteFormat === 'detailed' && (
                <div className="no-print border-b border-slate-200 bg-slate-50 px-5 py-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">
                      {usePredefinedPrompt
                        ? 'Additional instructions (added on top of 8-section format)'
                        : 'Custom note format and instructions (8-section format disabled)'}
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    value={customInstructions}
                    onChange={(e) => setCustomInstructions(e.target.value)}
                    title="Optional: customize structure, tone, or length"
                    placeholder="e.g. Write clean bullet-point notes with practical examples and 5 quiz questions only..."
                    className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}

              {verifyReport && (() => {
                const isMostlyAr = (s?: string) => {
                  const t = (s || '').trim();
                  if (!t) return false;
                  const ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
                  const la = (t.match(/[A-Za-z]/g) || []).length;
                  return ar > 0 && (la === 0 || ar > la);
                };
                return (
                <div className="no-print border-b border-slate-200 bg-emerald-50/40 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      Quran & Hadith cross-check report
                    </h3>
                    <button
                      onClick={() => setVerifyReport(null)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      Close
                    </button>
                  </div>

                  {(verifyReport.quran || []).length === 0 && (verifyReport.hadith || []).length === 0 ? (
                    <p className="text-xs text-slate-600">
                      No explicit Quran Ayah or Hadith references were detected in these notes.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {(verifyReport.quran || []).map((q, idx) => (
                        <div
                          key={`q-${idx}`}
                          className="rounded-lg bg-white p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="app-ref-text text-xs font-bold text-slate-900">
                              Quran: {q.reference}
                            </span>
                            <span
                              className={`app-ref-text rounded px-2 py-0.5 text-[10px] font-semibold ${
                                q.status === 'verified'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : q.status === 'partial'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {REFERENCE_STATUS_LABELS[q.status] || q.status}
                            </span>
                          </div>
                          {q.quote_in_notes && (
                            <p dir={isMostlyAr(q.quote_in_notes) ? 'rtl' : 'ltr'} className={`text-slate-600 ${isMostlyAr(q.quote_in_notes) ? 'app-quran-arabic text-right !text-[1.2rem]' : 'app-body-text text-xs'}`}>
                              <strong dir="ltr" className="mr-1 font-sans text-xs">In notes:</strong>
                              {q.quote_in_notes}
                            </p>
                          )}
                          {q.verified_arabic && (
                            <p dir="rtl" lang="ar" className="app-quran-arabic rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-right text-slate-900">
                              {q.verified_arabic}
                            </p>
                          )}
                          {q.verified_translation && (
                            <p className="app-body-text text-xs text-emerald-900">
                              <strong>Verified (Sahih Int.):</strong> {q.verified_translation}
                            </p>
                          )}
                          {q.tafsir_summary && (
                            <p dir={isMostlyAr(q.tafsir_summary) ? 'rtl' : 'auto'} className={`rounded bg-slate-50 p-2.5 text-slate-700 whitespace-pre-line ${isMostlyAr(q.tafsir_summary) ? 'app-arabic-body text-right' : 'app-body-text text-xs'}`}>
                              {q.tafsir_summary}
                            </p>
                          )}
                          {q.source_url && (
                            <a
                              href={q.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              View on Quran.com
                            </a>
                          )}
                        </div>
                      ))}

                      {(verifyReport.hadith || []).map((h, idx) => (
                        <div
                          key={`h-${idx}`}
                          className="rounded-lg bg-white p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="app-ref-text text-xs font-bold text-slate-900">
                              Hadith: {h.reference}
                            </span>
                            <span
                              className={`app-ref-text rounded px-2 py-0.5 text-[10px] font-semibold ${
                                h.status === 'verified'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {REFERENCE_STATUS_LABELS[h.status] || h.status}
                            </span>
                          </div>
                          {h.quote_in_notes && (
                            <p dir={isMostlyAr(h.quote_in_notes) ? 'rtl' : 'ltr'} className={`text-slate-600 ${isMostlyAr(h.quote_in_notes) ? 'app-hadith-arabic text-right' : 'app-body-text text-xs'}`}>
                              <strong dir="ltr" className="mr-1 font-sans text-xs">In notes:</strong>
                              {h.quote_in_notes}
                            </p>
                          )}
                          {h.source_title && (
                            <p className="app-ref-text text-xs font-semibold text-indigo-900">
                              Source match: {h.source_title}
                            </p>
                          )}
                          {h.verified_text && (
                            <p dir={isMostlyAr(h.verified_text) ? 'rtl' : 'auto'} className={`rounded bg-slate-50 p-2.5 text-slate-800 whitespace-pre-line ${isMostlyAr(h.verified_text) ? 'app-hadith-arabic text-right' : 'app-body-text text-xs'}`}>
                              {h.verified_text}
                            </p>
                          )}
                          {h.source_url && (
                            <a
                              href={h.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="app-ref-text inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Open source in Qaf / Turath
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                );
              })()}

              <div className="print-clean-container p-6">
                {/* Print-only metadata header for clean PDF booklet export */}
                <div className="hidden print:block mb-4 rounded-md border border-slate-300 bg-slate-50 px-4 py-3 text-[9.5pt] text-slate-700">
                  <div className="font-bold text-slate-900 text-[11pt] mb-1">
                    {lecture.title}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[8.5pt] text-slate-600">
                    <span><strong>Subject:</strong> {lecture.subject}</span>
                    <span><strong>Course:</strong> {lecture.course}</span>
                    <span><strong>Format:</strong> {noteFormat === 'detailed' ? 'Detailed Notes' : 'Concise Revision Notes'}</span>
                    <span><strong>Language:</strong> {outputLang}</span>
                    <span><strong>Date:</strong> {new Date().toLocaleDateString()}</span>
                  </div>
                  <div className="mt-0.5 text-[8pt] text-slate-500 break-all">
                    <strong>Source:</strong> {lecture.url}
                  </div>
                </div>

                {noteFormat === 'detailed' ? (
                  !aiMarkdown ? (
                    <div className="py-12 text-center space-y-3">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Detailed study notes
                      </h3>
                      <p className="mx-auto max-w-md text-xs text-slate-500">
                        Generates complete explanations, definitions, comparisons, examples, and revision questions in English, Urdu, or Arabic.
                      </p>
                    </div>
                  ) : editingAiNotes ? (
                    <textarea
                      rows={22}
                      dir={isRtl ? 'rtl' : 'ltr'}
                      value={aiMarkdown}
                      onChange={(e) => setAiMarkdown(e.target.value)}
                      className={`w-full rounded-lg border border-slate-300 p-4 font-mono-ts text-xs leading-relaxed focus:border-blue-500 focus:outline-none ${
                        isRtl ? 'rtl-content' : ''
                      }`}
                    />
                  ) : (
                    (() => {
                      const rawJson = detail.notes?.structured_notes_json;
                      if (rawJson && rawJson.trim()) {
                        try {
                          const parsed = JSON.parse(rawJson) as StructuredStudyNotes;
                          if (parsed && (parsed.sections?.length || parsed.overview)) {
                            return (
                              <article ref={notesArticleRef} className="sn-article">
                                <StructuredNotesView data={parsed} outputLanguage={outputLang} />
                              </article>
                            );
                          }
                        } catch {
                          // Fall back to Markdown renderer cleanly
                        }
                      }
                      return (
                        <article
                          ref={notesArticleRef}
                          className={`study-prose ${isRtl ? 'rtl-content' : 'font-serif-study'}`}
                        >
                          <StudyMarkdown markdown={aiMarkdown} />
                        </article>
                      );
                    })()
                  )
                ) : !conciseMarkdown ? (
                  <div className="py-12 text-center space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Concise revision notes
                    </h3>
                    <p className="mx-auto max-w-md text-xs text-slate-500">
                      Generates a crisp, high-yield cheat sheet with core bullets, key terms, timestamps, and rapid recall prompts.
                    </p>
                  </div>
                ) : editingAiNotes ? (
                  <textarea
                    rows={18}
                    dir={isRtl ? 'rtl' : 'ltr'}
                    value={conciseMarkdown}
                    onChange={(e) => setConciseMarkdown(e.target.value)}
                    className={`w-full rounded-lg border border-slate-300 p-4 font-mono-ts text-xs leading-relaxed focus:border-blue-500 focus:outline-none ${
                      isRtl ? 'rtl-content' : ''
                    }`}
                  />
                ) : (
                  <article
                    ref={notesArticleRef}
                    className={`study-prose ${isRtl ? 'rtl-content' : 'font-serif-study'}`}
                  >
                    <StudyMarkdown markdown={conciseMarkdown} />
                  </article>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PERSONAL NOTEBOOK (Module 04) */}
          {activeTab === 'personal' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50/60 px-3.5 py-2.5">
                  <div className="text-xs text-blue-900">
                    <span className="font-semibold">Attach a handwritten note image or PDF:</span>{' '}
                    Text is extracted automatically (OCR / PDF) and included when generating AI Notes.
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                    <Paperclip className="h-3.5 w-3.5" />
                    Upload image / PDF
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        try {
                          const fd = new FormData();
                          fd.append('file', f);
                          fd.append('title', f.name);
                          const isImg = /\.(png|jpe?g|webp)$/i.test(f.name);
                          fd.append('file_type', isImg ? 'image' : 'pdf');
                          const created = await fetch(`/api/lectures/${lectureId}/attachments`, {
                            method: 'POST',
                            body: fd,
                          }).then(async (r) => {
                            const d = await r.json();
                            if (!r.ok) throw new Error(d.error || 'Upload failed');
                            return d;
                          });
                          setDetail((prev) =>
                            prev ? { ...prev, attachments: [created, ...prev.attachments] } : prev
                          );
                          setPersonalMd((prev) =>
                            prev
                              ? `${prev}\n\n[Attached ${isImg ? 'Image' : 'PDF'}: ${f.name}]`
                              : `[Attached ${isImg ? 'Image' : 'PDF'}: ${f.name}]`
                          );
                          onUpdated();
                        } catch (err) {
                          setNotesError((err as Error).message);
                        }
                      }}
                    />
                  </label>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Personal study notes (Markdown)
                  </label>
                  <textarea
                    rows={7}
                    dir={isRtl ? 'rtl' : 'ltr'}
                    value={personalMd}
                    onChange={(e) => setPersonalMd(e.target.value)}
                    placeholder="Write your own summary, key takeaways, or study reflections..."
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      My explanations
                    </label>
                    <textarea
                      rows={4}
                      value={personalExp}
                      onChange={(e) => setPersonalExp(e.target.value)}
                      placeholder="Explain difficult concepts in your own words..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Questions & doubts
                    </label>
                    <textarea
                      rows={4}
                      value={personalQ}
                      onChange={(e) => setPersonalQ(e.target.value)}
                      placeholder="Questions to ask or research later..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Corrections & errata
                    </label>
                    <textarea
                      rows={4}
                      value={personalCorr}
                      onChange={(e) => setPersonalCorr(e.target.value)}
                      placeholder="Note any lecturer slips or transcript fixes..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Highlight Important Concepts */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <Highlighter className="h-4 w-4 text-amber-500" />
                  Highlighted concepts
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newHighlightText}
                    onChange={(e) => setNewHighlightText(e.target.value)}
                    placeholder="Add a key concept or quote to highlight..."
                    className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  <select
                    value={newHighlightColor}
                    onChange={(e) => setNewHighlightColor(e.target.value as HighlightItem['color'])}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  >
                    <option value="amber">Amber</option>
                    <option value="emerald">Emerald</option>
                    <option value="cobalt">Cobalt</option>
                    <option value="rose">Rose</option>
                  </select>
                  <button
                    type="button"
                    onClick={addHighlight}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Highlight
                  </button>
                </div>
                {highlights.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {highlights.map((h) => (
                      <span
                        key={h.id}
                        className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          HIGHLIGHT_COLORS[h.color]
                        }`}
                      >
                        {h.text}
                        <button
                          onClick={() =>
                            setHighlights((prev) => prev.filter((item) => item.id !== h.id))
                          }
                          className="opacity-60 hover:opacity-100"
                          title="Remove highlight"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Link Notes from Different Lectures (Compact Search + Filters) */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                    <Link2 className="h-4 w-4 text-blue-600" />
                    Connect related lectures ({linkedIds.length} linked)
                  </div>
                </div>

                {/* Currently Linked Pills */}
                {linkedIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {linkedIds.map((id) => {
                      const target = allLectures.find((l) => l.id === id);
                      if (!target) return null;
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenLecture(id)}
                            className="inline-flex items-center gap-1 hover:underline"
                            title="Open linked lecture"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {target.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleLinkedLecture(id)}
                            className="text-blue-500 hover:text-rose-600"
                            title="Unlink lecture"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Search + Subject & Course Dropdowns */}
                {(() => {
                  const otherLecs = allLectures.filter((l) => l.id !== lectureId);
                  const subjList = Array.from(new Set(otherLecs.map((l) => l.subject || 'General'))).sort();
                  const courseList = Array.from(
                    new Set(
                      otherLecs
                        .filter((l) => linkSubject === 'All' || (l.subject || 'General') === linkSubject)
                        .map((l) => l.course || 'Uncategorized')
                    )
                  ).sort();
                  const q = linkSearch.trim().toLowerCase();
                  const showResults = q.length > 0 || linkSubject !== 'All' || linkCourse !== 'All';
                  const matches = showResults
                    ? otherLecs
                        .filter((l) => {
                          if (linkSubject !== 'All' && (l.subject || 'General') !== linkSubject) return false;
                          if (linkCourse !== 'All' && (l.course || 'Uncategorized') !== linkCourse) return false;
                          if (!q) return true;
                          return (
                            l.title.toLowerCase().includes(q) ||
                            (l.course || '').toLowerCase().includes(q) ||
                            (l.subject || '').toLowerCase().includes(q)
                          );
                        })
                        .slice(0, 25)
                    : [];

                  return (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="relative">
                          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="text"
                            value={linkSearch}
                            onChange={(e) => setLinkSearch(e.target.value)}
                            placeholder="Search lectures to link..."
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
                          />
                        </div>
                        <select
                          value={linkSubject}
                          onChange={(e) => {
                            setLinkSubject(e.target.value);
                            setLinkCourse('All');
                          }}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
                        >
                          <option value="All">All subjects</option>
                          {subjList.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <select
                          value={linkCourse}
                          onChange={(e) => setLinkCourse(e.target.value)}
                          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
                        >
                          <option value="All">All courses</option>
                          {courseList.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      {showResults ? (
                        matches.length === 0 ? (
                          <p className="text-xs text-slate-500 py-1">No matching lectures found.</p>
                        ) : (
                          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/40">
                            {matches.map((l) => {
                              const active = linkedIds.includes(l.id);
                              return (
                                <button
                                  key={l.id}
                                  type="button"
                                  onClick={() => toggleLinkedLecture(l.id)}
                                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                                    active
                                      ? 'bg-blue-50 font-semibold text-blue-800'
                                      : 'hover:bg-white text-slate-700'
                                  }`}
                                >
                                  <span className="flex min-w-0 items-center gap-1.5">
                                    {active ? (
                                      <Check className="h-3 w-3 shrink-0" />
                                    ) : (
                                      <Plus className="h-3 w-3 shrink-0" />
                                    )}
                                    <span className="truncate">{l.title}</span>
                                  </span>
                                  <span className="shrink-0 text-[10px] text-slate-400">
                                    {l.course}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )
                      ) : (
                        <p className="text-[11px] text-slate-400">
                          Search, or pick a subject or course, to connect related lectures.
                        </p>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* TAB 3: ATTACHMENTS & REFERENCES */}
          {activeTab === 'attachments' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-lg bg-slate-50 p-4">
                  <p className="text-xs font-semibold text-slate-800">
                    Upload PDF slides or audio lecture
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Saved locally in your knowledge library
                  </p>
                  <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
                    {uploadingFile ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Paperclip className="h-3.5 w-3.5" />
                    )}
                    Choose PDF / audio file
                    <input
                      type="file"
                      accept=".pdf,.mp3,.wav,.m4a,.ogg"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <form onSubmit={handleAddLink} className="rounded-lg bg-slate-50 p-4 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800">Add reference link</p>
                  <input
                    type="text"
                    required
                    value={linkTitle}
                    onChange={(e) => setLinkTitle(e.target.value)}
                    placeholder="Reference title (e.g. Paper / Textbook)"
                    className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <div className="flex gap-2">
                    <input
                      type="url"
                      required
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-md border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                    >
                      Add link
                    </button>
                  </div>
                </form>
              </div>

              <div className="divide-y divide-slate-100">
                {attachments.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    No PDFs, audio files, or references attached yet.
                  </p>
                ) : (
                  attachments.map((att) => (
                    <div key={att.id} className="flex items-center justify-between py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {att.file_type === 'audio' ? (
                          <FileAudio className="h-4 w-4 text-emerald-600 shrink-0" />
                        ) : att.file_type === 'pdf' ? (
                          <FileText className="h-4 w-4 text-rose-600 shrink-0" />
                        ) : (
                          <ExternalLink className="h-4 w-4 text-blue-600 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="truncate block text-sm font-medium text-slate-800 hover:text-blue-600"
                          >
                            {att.title}
                          </a>
                          <span className="text-[11px] text-slate-400">
                            {ATTACHMENT_TYPE_LABELS[att.file_type] || att.file_type}
                          </span>
                        </div>
                      </div>
                      <button
                        onClick={() => handleDeleteAttachment(att.id)}
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 4: LECTURE FLASHCARDS */}
          {activeTab === 'flashcards' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Lecture flashcards</h3>
                  <p className="text-xs text-slate-500">
                    Generate spaced-repetition cards from your AI notes or add custom ones.
                  </p>
                </div>
                <button
                  onClick={handleGenerateFlashcards}
                  disabled={generatingCards || !aiMarkdown}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {generatingCards ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Layers className="h-3.5 w-3.5" />
                  )}
                  Generate AI flashcards
                </button>
              </div>

              <form
                onSubmit={handleAddManualCard}
                className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-4"
              >
                <input
                  type="text"
                  required
                  value={cardFront}
                  onChange={(e) => setCardFront(e.target.value)}
                  placeholder="Front (Question / Term)"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  required
                  value={cardBack}
                  onChange={(e) => setCardBack(e.target.value)}
                  placeholder="Back (Answer)"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={cardTopic}
                  onChange={(e) => setCardTopic(e.target.value)}
                  placeholder="Topic"
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add card
                </button>
              </form>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {flashcards.map((fc) => (
                  <div key={fc.id} className="rounded-lg bg-slate-50 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-slate-500">
                        {fc.topic || 'General'}
                      </span>
                      <button
                        onClick={async () => {
                          await api.deleteFlashcard(fc.id);
                          setDetail((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  flashcards: prev.flashcards.filter((c) => c.id !== fc.id),
                                }
                              : prev
                          );
                        }}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-xs font-semibold text-slate-900">{fc.front}</p>
                    <p className="text-xs text-slate-600">{fc.back}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: TWO-PASS VERIFIED EVIDENCE PANEL */}
          {activeTab === 'evidence' && (
            <VerifiedEvidencePanel
              evidence={detail.verified_evidence}
              verifying={evidenceVerifying}
              saving={evidenceSaving}
              error={evidenceError}
              onRunPass1={async (src) => {
                setEvidenceVerifying(true);
                setEvidenceError('');
                try {
                  const rep = await api.verifyReferences(lectureId, src);
                  setDetail((prev) =>
                    prev ? { ...prev, verified_evidence: rep } : prev
                  );
                } catch (err) {
                  setEvidenceError((err as Error).message);
                } finally {
                  setEvidenceVerifying(false);
                }
              }}
              onSave={async (next: VerifiedEvidence) => {
                setDetail((prev) =>
                  prev ? { ...prev, verified_evidence: next } : prev
                );
                setEvidenceSaving(true);
                setEvidenceError('');
                try {
                  await api.saveVerifiedEvidence(lectureId, next);
                } catch (err) {
                  setEvidenceError((err as Error).message);
                } finally {
                  setEvidenceSaving(false);
                }
              }}
              onGoToNotes={() => setActiveTab('ai_notes')}
            />
          )}

          {/* TAB: TRANSCRIPTR INTELLIGENCE */}
          {activeTab === 'intelligence' && (
            <IntelligencePanel
              intelligence={detail.intelligence}
              hasTranscript={detail.transcript.length > 0}
              analyzing={intelAnalyzing}
              error={intelError}
              onAnalyze={async () => {
                setIntelAnalyzing(true);
                setIntelError('');
                try {
                  const res = await api.analyzeIntelligence(lectureId);
                  setDetail((prev) =>
                    prev ? { ...prev, intelligence: res.intelligence } : prev
                  );
                } catch (err) {
                  setIntelError((err as Error).message);
                } finally {
                  setIntelAnalyzing(false);
                }
              }}
              onJump={(sec) => jumpToTimestamp(sec)}
            />
          )}

          {/* TAB: INTERACTIVE MCQ QUIZ */}
          {activeTab === 'quiz' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Lecture quiz (multiple choice)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Test your understanding with AI-generated questions grounded strictly in this lecture.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={quizCount}
                    onChange={(e) => setQuizCount(Number(e.target.value))}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <option value={5}>5 questions</option>
                    <option value={8}>8 questions</option>
                    <option value={10}>10 questions</option>
                    <option value={12}>12 questions</option>
                  </select>
                  {quizQuestions.length > 0 && (
                    <button
                      onClick={() => setQuizAnswers({})}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      setQuizGenerating(true);
                      setQuizError('');
                      try {
                        const res = await api.generateQuiz(lectureId, quizCount);
                        setQuizQuestions(res.questions || []);
                        setQuizAnswers({});
                      } catch (err) {
                        setQuizError((err as Error).message);
                      } finally {
                        setQuizGenerating(false);
                      }
                    }}
                    disabled={quizGenerating}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {quizGenerating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <ListChecks className="h-3.5 w-3.5" />
                        {quizQuestions.length > 0 ? 'New quiz' : 'Generate quiz'}
                      </>
                    )}
                  </button>
                </div>
              </div>

              {quizError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {quizError}
                </div>
              )}

              {quizQuestions.length > 0 && (() => {
                const answered = Object.keys(quizAnswers).length;
                const correct = quizQuestions.reduce(
                  (acc, q, i) => acc + (quizAnswers[i] === q.correct_index ? 1 : 0),
                  0
                );
                return (
                  <div className="flex items-center justify-between rounded-lg bg-blue-50/70 px-4 py-2.5 text-xs">
                    <span className="font-semibold text-blue-900">
                      Progress: {answered} / {quizQuestions.length} answered
                    </span>
                    <span className="font-bold text-emerald-700">
                      Score: {correct} / {quizQuestions.length}
                      {answered === quizQuestions.length && quizQuestions.length > 0
                        ? ` (${Math.round((correct / quizQuestions.length) * 100)}%)`
                        : ''}
                    </span>
                  </div>
                );
              })()}

              {quizQuestions.length === 0 ? (
                <div className="rounded-xl bg-slate-50 p-8 text-center text-xs text-slate-500">
                  Click <strong>Generate quiz</strong> to create interactive multiple-choice questions from this lecture.
                </div>
              ) : (
                <div className="space-y-4">
                  {quizQuestions.map((q, qIdx) => {
                    const chosen = quizAnswers[qIdx];
                    const isAnswered = chosen !== undefined;
                    return (
                      <div
                        key={qIdx}
                        className="rounded-xl bg-slate-50 p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-slate-900 leading-relaxed">
                            {qIdx + 1}. {q.question}
                          </p>
                          {q.topic && (
                            <span className="shrink-0 text-[10px] font-medium text-slate-500">
                              {q.topic}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {q.options.map((opt, oIdx) => {
                            const isSelected = chosen === oIdx;
                            const isCorrect = oIdx === q.correct_index;
                            let cls =
                              'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40';
                            if (isAnswered) {
                              if (isCorrect) {
                                cls = 'border-emerald-400 bg-emerald-50 text-emerald-900 font-semibold';
                              } else if (isSelected && !isCorrect) {
                                cls = 'border-rose-400 bg-rose-50 text-rose-900';
                              } else {
                                cls = 'border-slate-200 bg-white/60 text-slate-400';
                              }
                            }
                            return (
                              <button
                                key={oIdx}
                                disabled={isAnswered}
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
                                }
                                className={`rounded-lg border px-3 py-2 text-left text-xs transition ${cls}`}
                              >
                                <span className="mr-1.5 font-bold">
                                  {String.fromCharCode(65 + oIdx)}.
                                </span>
                                {opt}
                              </button>
                            );
                          })}
                        </div>
                        {isAnswered && q.explanation && (
                          <div className="rounded-lg bg-white px-3 py-2 text-[11px] text-slate-600">
                            <span className="font-semibold text-slate-800">Explanation: </span>
                            {q.explanation}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB: INTERACTIVE LECTURE Q&A CHAT */}
          {activeTab === 'chat' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col gap-3 min-h-[420px]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Ask AI about this lecture
                  </h3>
                  <p className="text-xs text-slate-500">
                    Answers are grounded in this lecture&apos;s transcript, study notes, and personal notes.
                  </p>
                </div>
                {chatMessages.length > 0 && (
                  <button
                    onClick={() => setChatMessages([])}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                  >
                    Clear chat
                  </button>
                )}
              </div>

              {chatError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {chatError}
                </div>
              )}

              <div className="flex-1 max-h-[380px] overflow-y-auto space-y-3 rounded-lg bg-slate-50/60 p-3">
                {chatMessages.length === 0 ? (
                  <div className="p-6 text-center space-y-2">
                    <p className="text-xs text-slate-500">
                      Try asking a question about the lecture:
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {[
                        'Summarize the main argument in 5 bullets',
                        'What Quran or Hadith references were mentioned?',
                        'Explain the key concepts simply',
                      ].map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => setChatInput(prompt)}
                          className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] text-slate-700 hover:border-blue-300 hover:text-blue-700"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  chatMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-800 study-prose'
                        }`}
                      >
                        {msg.role === 'assistant' ? (
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {msg.content}
                          </ReactMarkdown>
                        ) : (
                          msg.content
                        )}
                      </div>
                    </div>
                  ))
                )}
                {chatLoading && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Thinking...
                    </div>
                  </div>
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const q = chatInput.trim();
                  if (!q || chatLoading) return;
                  const nextHistory: ChatMessage[] = [...chatMessages, { role: 'user', content: q }];
                  setChatMessages(nextHistory);
                  setChatInput('');
                  setChatLoading(true);
                  setChatError('');
                  try {
                    const res = await api.askLectureQuestion(lectureId, q, chatMessages);
                    setChatMessages([...nextHistory, { role: 'assistant', content: res.answer }]);
                  } catch (err) {
                    setChatError((err as Error).message);
                  } finally {
                    setChatLoading(false);
                  }
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask anything about this lecture..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={chatLoading || !chatInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  Send
                </button>
              </form>
            </div>
          )}

          {/* TAB 5: MCP TOOLS */}
          {activeTab === 'mcp' && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Connected MCP server tools
                  </h3>
                  <p className="text-xs text-slate-500">
                    Query external knowledge bases or verification tools and insert results into your personal notebook.
                  </p>
                </div>
                <button
                  onClick={async () => {
                    setMcpLoadingTools(true);
                    setNotesError('');
                    try {
                      const res = await api.listMcpTools();
                      const loaded = res.tools || [];
                      setMcpTools(loaded);
                      const curated = loaded.filter(
                        (t) =>
                          NOTE_MAKING_TOOL_NAMES.has(t.name) ||
                          /search|explain|tafsir|hadith|study|verify|query|ask/i.test(t.name)
                      );
                      const initialList = curated.length > 0 ? curated : loaded;
                      if (initialList.length > 0) {
                        setSelectedMcpTool(initialList[0].name);
                        setSelectedMcpServerId(initialList[0].server_id || '');
                      }
                    } catch (err) {
                      setNotesError((err as Error).message);
                    } finally {
                      setMcpLoadingTools(false);
                    }
                  }}
                  disabled={mcpLoadingTools}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-60 ${
                    mcpTools.length > 0
                      ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {mcpLoadingTools ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Load tools from enabled servers
                </button>
              </div>

              {/* Quick Shamela Classical Library tool buttons */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-emerald-50/50 px-3 py-2">
                <span className="text-[11px] font-semibold text-emerald-900 mr-1">Shamela quick tools:</span>
                {[
                  { tool: 'shamela_find', label: 'Find in Shamela' },
                  { tool: 'shamela_find_scoped', label: 'Scoped search' },
                  { tool: 'shamela_open', label: 'Open page' },
                  { tool: 'shamela_open_many', label: 'Open many pages' },
                ].map((btn) => (
                  <button
                    key={btn.tool}
                    type="button"
                    onClick={() => {
                      setSelectedMcpServerId('shamela-mcp');
                      setSelectedMcpTool(btn.tool);
                      setMcpTools((prev) => {
                        if (prev.some((t) => t.name === btn.tool && t.server_id === 'shamela-mcp')) return prev;
                        return [
                          ...prev,
                          {
                            name: btn.tool,
                            description: `Shamela MCP tool (${btn.label})`,
                            server_id: 'shamela-mcp',
                            server_name: 'Shamela Classical Library MCP',
                          },
                        ];
                      });
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                      selectedMcpServerId === 'shamela-mcp' && selectedMcpTool === btn.tool
                        ? 'bg-emerald-600 text-white'
                        : 'border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              {mcpTools.length > 0 && (() => {
                const visibleTools = showAllMcpTools
                  ? mcpTools
                  : mcpTools.filter(
                      (t) =>
                        NOTE_MAKING_TOOL_NAMES.has(t.name) ||
                        (/^(search|explain|study|verify|compare|fetch_tafsir|get_tafsir|get_ayah|fetch_ayah|analyze_word|query-docs|ask_question)/i.test(
                          t.name
                        ) &&
                          !/issue|version|overview|stat|random|list_/i.test(t.name))
                    );
                return (
                <div className="space-y-3 rounded-lg bg-slate-50 p-4">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium text-slate-700">
                        Select note-making tool ({visibleTools.length})
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          checked={showAllMcpTools}
                          onChange={(e) => setShowAllMcpTools(e.target.checked)}
                          className="h-3 w-3 rounded border-slate-300 text-blue-600"
                        />
                        Show all ({mcpTools.length})
                      </label>
                    </div>
                    <select
                      value={`${selectedMcpServerId}::${selectedMcpTool}`}
                      onChange={(e) => {
                        const [sid, tname] = e.target.value.split('::');
                        setSelectedMcpServerId(sid);
                        setSelectedMcpTool(tname);
                      }}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      {visibleTools.map((t) => (
                        <option
                          key={`${t.server_id || 'default'}::${t.name}`}
                          value={`${t.server_id || ''}::${t.name}`}
                        >
                          [{t.server_name || 'MCP'}] {t.name}
                          {t.description ? ` — ${t.description.slice(0, 80)}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Quick query or keyword
                    </label>
                    <input
                      type="text"
                      value={mcpQuickQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMcpQuickQuery(val);
                        setMcpArgsJson(
                          JSON.stringify(
                            selectedMcpTool === 'qaf_get_passage'
                              ? { id: val }
                              : selectedMcpTool === 'study_hadith'
                              ? { text: val, depth: 'مختصر', max_chars: 8000 }
                              : { query: val },
                            null,
                            2
                          )
                        );
                      }}
                      placeholder={
                        selectedMcpTool === 'qaf_get_passage'
                          ? 'Paste passage ID...'
                          : 'Type Arabic or English search keyword (e.g. التوبة)...'
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                    />
                    {(() => {
                      const suggestions: { label: string; value: string; surah?: number; ayah?: number; kind: string }[] = [];
                      const seen = new Set<string>();
                      const add = (label: string, value: string, kind: string, surah?: number, ayah?: number) => {
                        const k = value.toLowerCase();
                        if (!value || seen.has(k) || suggestions.length >= 12) return;
                        seen.add(k);
                        suggestions.push({ label, value, kind, surah, ayah });
                      };
                      // 1. Verified Quran & Hadith references
                      for (const q of detail.verified_evidence?.quran || []) {
                        const m = (q.reference || '').match(/(\d{1,3}):(\d{1,3})/);
                        add(
                          q.reference,
                          q.quote_in_notes || q.reference,
                          'quran',
                          m ? Number(m[1]) : undefined,
                          m ? Number(m[2]) : undefined
                        );
                      }
                      for (const h of detail.verified_evidence?.hadith || []) {
                        add(
                          (h.quote_in_notes || h.reference).slice(0, 32),
                          h.quote_in_notes || h.reference,
                          'hadith'
                        );
                      }
                      // 2. Intelligence key phrases & entities
                      for (const kp of detail.intelligence?.keyPhrases || []) {
                        add(kp.text, kp.text, 'phrase');
                      }
                      for (const ent of detail.intelligence?.entities || []) {
                        add(ent.text, ent.text, 'entity');
                      }
                      // 3. Fallback: top meaningful keywords from title & transcript
                      if (suggestions.length < 6) {
                        const stop = new Set(['that','this','with','from','have','they','what','your','will','been','were','when','more','into','also','about','their','there','would','which','could','them','then','than','some','only','very','just','like','make','does','were','said','here','mein','hain','aur','kya','nahi','hai','ke','ka','ki','ko','se','par','ho','tha','kar','bhi','ye','wo','hum','ap','jo']);
                        const rawText = [lecture.title, ...detail.transcript.slice(0, 120).map((s) => s.text)].join(' ');
                        const freq = new Map<string, number>();
                        for (const w of rawText.split(/[\s,.;:!?()\[\]{}"'«»]+/)) {
                          const clean = w.trim();
                          if (clean.length < 4 || stop.has(clean.toLowerCase()) || /^\d+$/.test(clean)) continue;
                          freq.set(clean, (freq.get(clean) || 0) + 1);
                        }
                        Array.from(freq.entries())
                          .sort((a, b) => b[1] - a[1])
                          .slice(0, 8)
                          .forEach(([word]) => add(word, word, 'keyword'));
                      }
                      if (suggestions.length === 0) return null;
                      return (
                        <div className="mt-2 space-y-1">
                          <div className="text-[10px] font-semibold text-slate-600">
                            Suggested from this lecture (click to fill query):
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {suggestions.map((sg, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setMcpQuickQuery(sg.value);
                                  let argsObj: Record<string, unknown>;
                                  if (selectedMcpTool === 'qaf_get_passage') {
                                    argsObj = { id: sg.value };
                                  } else if (selectedMcpTool === 'study_hadith') {
                                    argsObj = { text: sg.value, depth: 'مختصر', max_chars: 8000 };
                                  } else if (
                                    sg.surah &&
                                    sg.ayah &&
                                    /explain_ayah|fetch_tafsir|get_ayah|get_asbab_nuzul/i.test(selectedMcpTool)
                                  ) {
                                    argsObj =
                                      selectedMcpTool === 'explain_ayah'
                                        ? { surah: sg.surah, ayah: sg.ayah, tafsirBookId: 'muyassar', includeAsbab: true }
                                        : { surah: sg.surah, ayah: sg.ayah };
                                  } else {
                                    argsObj = { query: sg.value };
                                  }
                                  setMcpArgsJson(JSON.stringify(argsObj, null, 2));
                                }}
                                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                                  sg.kind === 'quran'
                                    ? 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                                    : sg.kind === 'hadith'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                    : sg.kind === 'entity' || sg.kind === 'phrase'
                                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {sg.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Arguments (JSON)
                    </label>
                    <textarea
                      rows={4}
                      value={mcpArgsJson}
                      onChange={(e) => setMcpArgsJson(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white p-2.5 font-mono-ts text-xs"
                    />
                  </div>

                  <button
                    onClick={async () => {
                      setMcpRunning(true);
                      setNotesError('');
                      try {
                        const parsed = JSON.parse(mcpArgsJson || '{}');
                        const res = await api.callMcpTool(
                          selectedMcpTool,
                          parsed,
                          selectedMcpServerId || undefined
                        );
                        setMcpOutput(JSON.stringify(res.result, null, 2));
                      } catch (err) {
                        setNotesError((err as Error).message);
                      } finally {
                        setMcpRunning(false);
                      }
                    }}
                    disabled={mcpRunning || !selectedMcpTool}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    {mcpRunning ? 'Running tool...' : 'Run MCP tool'}
                  </button>
                </div>
                );
              })()}

              {mcpOutput && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">MCP tool output</span>
                    <button
                      onClick={() => {
                        setPersonalExp((prev) =>
                          prev
                            ? `${prev}\n\n[MCP: ${selectedMcpTool}]\n${mcpOutput}`
                            : `[MCP: ${selectedMcpTool}]\n${mcpOutput}`
                        );
                        setActiveTab('personal');
                      }}
                      className="rounded-md border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                    >
                      Insert into personal notebook
                    </button>
                  </div>
                  <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono-ts text-xs text-slate-100">
                    {mcpOutput}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Keyboard Shortcuts Modal (Transcriptr) */}
      {showShortcuts && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Keyboard shortcuts</h3>
              <button
                onClick={() => setShowShortcuts(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {KEYBOARD_SHORTCUTS.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-50"
                >
                  <span className="text-slate-600">{s.action}</span>
                  <kbd className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono-ts text-[11px] font-semibold text-slate-800">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
