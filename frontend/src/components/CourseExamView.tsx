import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  History,
  ListChecks,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

type QType = 'mcq' | 'tf' | 'fib' | 'match' | 'translate' | 'order' | 'spot';
type Difficulty = 'all' | 'foundational' | 'intermediate' | 'mastery';

interface ExamModule {
  id: number;
  code: string;
  name: string;
  chapters: string;
}

interface ExamQuestion {
  id: string;
  module: number;
  topic: string;
  difficulty: 'foundational' | 'intermediate' | 'mastery';
  type: QType;
  prompt: string;
  arabicPrompt?: string;
  options?: { text: string; isArabic: boolean }[];
  correctOptionIndex?: number;
  correctAnswer?: boolean;
  wordBank?: string[];
  correctText?: string;
  pairs?: { left: string; leftIsArabic: boolean; right: string }[];
  tokens?: string[];
  hint?: string;
  inputLabel?: string;
  modelAnswer?: string;
  rubricGroups?: string[][];
  words?: string[];
  erroneousIndex?: number;
  explanation: string;
}

interface SavedExam {
  id: number;
  course: string;
  title: string;
  subtitle: string;
  language: string;
  difficulty: Difficulty;
  modules: ExamModule[];
  questions: ExamQuestion[];
  last_score: number | null;
  last_max: number | null;
  last_pct: number | null;
  last_standing: string;
  attempts: number;
  created_at: string;
}

interface GradeResult {
  status: 'correct' | 'partial' | 'incorrect' | 'unanswered';
  points: number;
  userSummary: string;
  correctSummary: string;
  extraNote?: string;
}

const ALL_TYPES: QType[] = ['mcq', 'tf', 'fib', 'match', 'translate', 'order', 'spot'];

const TYPE_LABELS: Record<QType, string> = {
  mcq: 'MCQ',
  tf: 'True / false',
  fib: 'Fill blank',
  match: 'Match pairs',
  translate: 'Translate / explain',
  order: 'Sentence builder',
  spot: 'Error spot',
};

const DIFF_LABELS: Record<Difficulty, string> = {
  all: 'All levels',
  foundational: 'Foundational',
  intermediate: 'Intermediate',
  mastery: 'Mastery',
};

const STATUS_LABELS: Record<string, string> = {
  correct: 'Correct',
  partial: 'Partial',
  incorrect: 'Incorrect',
  unanswered: 'Unanswered',
};

const PROVIDER_LABELS: Record<string, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  groq: 'Groq',
  huggingface: 'Hugging Face',
  openrouter: 'OpenRouter',
  ollama: 'Ollama',
  ollama_cloud: 'Ollama Cloud',
  custom: 'Custom provider',
};

const providerLabel = (key: string) => PROVIDER_LABELS[key] || key || 'AI';

const stripTashkeel = (s: string) =>
  (s || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');

const normAr = (s: string) =>
  stripTashkeel(s || '')
    .replace(/[.,؟?!،]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const hasAr = (s: string) => /[\u0600-\u06FF]/.test(s || '');

// True ONLY when text is genuinely RTL (not an English/Roman Urdu sentence with 1 inline Arabic term).
const isMostlyRtl = (s: string): boolean => {
  const txt = (s || '').trim();
  if (!txt) return false;
  const arCount = (txt.match(/[\u0600-\u06FF]/g) || []).length;
  if (arCount === 0) return false;
  const latinCount = (txt.match(/[A-Za-z]/g) || []).length;
  if (latinCount === 0) return true;
  return arCount > latinCount * 1.1;
};

// Wrap inline Arabic runs inside LTR English/Roman Urdu sentences with <bdi> so
// parentheses and word order stay left-to-right while Arabic gets proper shaping.
function renderBidi(text: string, containerIsRtl: boolean) {
  if (!text || containerIsRtl || !hasAr(text)) return text;
  const parts = text.split(/([\u0600-\u06FF][\u0600-\u06FF\s\u064B-\u065F\u0670\u06D6-\u06ED]*[\u0600-\u06FF\u064B-\u065F\u0670]|[\u0600-\u06FF])/g);
  return parts.map((part, i) =>
    hasAr(part) ? (
      <bdi key={i} dir="rtl" lang="ar" className="ce-inline-ar">
        {part}
      </bdi>
    ) : (
      part
    )
  );
}

function shuffleArr<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

interface AiVerifyResult {
  status: 'correct' | 'partial' | 'incorrect';
  points: number;
  feedback: string;
}

interface AiVerifySummary {
  strengths: string[];
  weak_topics: string[];
  advice: string;
}

interface ExamAttempt {
  id: number;
  exam_id: number;
  course: string;
  mode: 'auto' | 'ai';
  provider: string;
  score: number;
  max_score: number;
  pct: number;
  standing: string;
  answers: Record<string, unknown>;
  results: Record<string, Partial<AiVerifyResult> & { status?: string; points?: number; feedback?: string }>;
  summary: Partial<AiVerifySummary>;
  created_at: string;
  exam_title?: string;
  exam_language?: string;
}

interface Props {
  course: string;
  subject: string;
  onBack: () => void;
}

export function CourseExamView({ course, subject, onBack }: Props) {
  const [exams, setExams] = useState<SavedExam[]>([]);
  const [activeExamId, setActiveExamId] = useState<number | null>(null);
  const [loadingList, setLoadingList] = useState(true);

  // Generator controls
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiCount, setAiCount] = useState(15);
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('all');
  const [aiLanguage, setAiLanguage] = useState('English');
  const [aiFocusTopic, setAiFocusTopic] = useState('');
  const [genTypes, setGenTypes] = useState<QType[]>(ALL_TYPES);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  // Exam runner state
  const [difficultyFilter, setDifficultyFilter] = useState<Difficulty>('all');
  const [enabledTypes, setEnabledTypes] = useState<QType[]>(ALL_TYPES);
  const [moduleFilter, setModuleFilter] = useState<number | 'all'>('all');
  const [shuffleQs, setShuffleQs] = useState(true);
  const [seed, setSeed] = useState(1);
  const [submitted, setSubmitted] = useState(false);
  const [showKeyEarly, setShowKeyEarly] = useState(false);
  const [showHints, setShowHints] = useState<Record<string, boolean>>({});
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [aiVerifying, setAiVerifying] = useState(false);
  const [aiVerifyErr, setAiVerifyErr] = useState('');
  const [aiVerifyResults, setAiVerifyResults] = useState<Record<string, AiVerifyResult>>({});
  const [aiVerifySummary, setAiVerifySummary] = useState<AiVerifySummary | null>(null);
  const [aiVerifyScore, setAiVerifyScore] = useState<{ earned: number; max: number; pct: number; standing: string; provider: string } | null>(null);

  // Exam history state
  const [history, setHistory] = useState<ExamAttempt[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyScope, setHistoryScope] = useState<'course' | 'exam'>('course');
  const [viewingAttempt, setViewingAttempt] = useState<ExamAttempt | null>(null);

  const loadHistory = async () => {
    try {
      const r = await fetch(`/api/courses/exams/history?course=${encodeURIComponent(course)}`);
      const d = await r.json();
      setHistory(Array.isArray(d.attempts) ? d.attempts : []);
    } catch {
      setHistory([]);
    }
  };

  const loadExams = async () => {
    setLoadingList(true);
    try {
      const r = await fetch(`/api/courses/exams?course=${encodeURIComponent(course)}`);
      const d = await r.json();
      const list: SavedExam[] = Array.isArray(d.exams) ? d.exams : [];
      setExams(list);
      if (list.length > 0) {
        setActiveExamId((prev) => (prev && list.some((e) => e.id === prev) ? prev : list[0].id));
      } else {
        setActiveExamId(null);
        setAiPanelOpen(true);
      }
      await loadHistory();
    } catch {
      setExams([]);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    void loadExams();
  }, [course]);

  const currentExam = useMemo(
    () => exams.find((e) => e.id === activeExamId) ?? null,
    [exams, activeExamId]
  );

  const examQuestions = useMemo(() => {
    if (!currentExam) return [];
    const typeSet = new Set(enabledTypes);
    const pool = currentExam.questions.filter((q) => {
      if (difficultyFilter !== 'all' && q.difficulty !== difficultyFilter) return false;
      if (!typeSet.has(q.type)) return false;
      return true;
    });
    return shuffleQs ? shuffleArr(pool) : pool;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentExam, difficultyFilter, enabledTypes, shuffleQs, seed]);

  const shuffledMeta = useMemo(() => {
    const meta: Record<string, { optIdx?: number[]; matchRights?: string[]; tileIdx?: number[]; words?: string[] }> = {};
    for (const q of examQuestions) {
      if (q.type === 'mcq' && q.options) {
        meta[q.id] = { optIdx: shuffleArr(q.options.map((_, i) => i)) };
      } else if (q.type === 'match' && q.pairs) {
        meta[q.id] = { matchRights: shuffleArr(q.pairs.map((p) => p.right)) };
      } else if (q.type === 'fib' && q.wordBank) {
        meta[q.id] = { words: shuffleArr(q.wordBank) };
      } else if (q.type === 'order' && q.tokens) {
        const idx = q.tokens.map((_, i) => i);
        let sh = shuffleArr(idx);
        if (sh.length >= 3 && sh.join(',') === idx.join(',')) {
          sh = [...sh.slice(1), sh[0]];
        }
        meta[q.id] = { tileIdx: sh };
      }
    }
    return meta;
  }, [examQuestions]);

  const isAnswered = (q: ExamQuestion): boolean => {
    const a = answers[q.id];
    if (a === undefined || a === null) return false;
    if (q.type === 'mcq' || q.type === 'tf' || q.type === 'spot') return true;
    if (q.type === 'fib' || q.type === 'translate') return String(a).trim().length > 0;
    if (q.type === 'match' && q.pairs) {
      const m = a as Record<number, string>;
      return Object.values(m).filter(Boolean).length === q.pairs.length;
    }
    if (q.type === 'order' && q.tokens) {
      return Array.isArray(a) && a.length === q.tokens.length;
    }
    return false;
  };

  const gradeQ = (q: ExamQuestion): GradeResult => {
    const a = answers[q.id];
    const done = isAnswered(q);

    if (q.type === 'mcq' && q.options && q.correctOptionIndex !== undefined) {
      const userOpt = done ? q.options[Number(a)] : undefined;
      const corrOpt = q.options[q.correctOptionIndex];
      const ok = done && Number(a) === q.correctOptionIndex && Boolean(corrOpt);
      return {
        status: !done ? 'unanswered' : ok ? 'correct' : 'incorrect',
        points: ok ? 1 : 0,
        userSummary: userOpt ? userOpt.text : '—',
        correctSummary: corrOpt ? corrOpt.text : '—',
      };
    }
    if (q.type === 'tf' && q.correctAnswer !== undefined) {
      const ok = done && Boolean(a) === q.correctAnswer;
      return {
        status: !done ? 'unanswered' : ok ? 'correct' : 'incorrect',
        points: ok ? 1 : 0,
        userSummary: done ? (a ? 'True' : 'False') : '—',
        correctSummary: q.correctAnswer ? 'True' : 'False',
      };
    }
    if (q.type === 'fib' && q.correctText) {
      const ok = done && normAr(String(a)) === normAr(q.correctText);
      return {
        status: !done ? 'unanswered' : ok ? 'correct' : 'incorrect',
        points: ok ? 1 : 0,
        userSummary: done ? String(a) : '—',
        correctSummary: q.correctText,
      };
    }
    if (q.type === 'spot' && q.words && q.erroneousIndex !== undefined) {
      const userWord = done ? q.words[Number(a)] : undefined;
      const corrWord = q.words[q.erroneousIndex];
      const ok = done && Number(a) === q.erroneousIndex && corrWord !== undefined;
      return {
        status: !done ? 'unanswered' : ok ? 'correct' : 'incorrect',
        points: ok ? 1 : 0,
        userSummary: userWord ?? '—',
        correctSummary: corrWord ?? '—',
      };
    }
    if (q.type === 'match' && q.pairs) {
      const m = (a && typeof a === 'object' ? a : {}) as Record<number, string>;
      let hits = 0;
      const corr: string[] = [];
      const usr: string[] = [];
      q.pairs.forEach((p, i) => {
        if (m[i] === p.right) hits++;
        corr.push(`${p.left} → ${p.right}`);
        usr.push(`${p.left} → ${m[i] || '—'}`);
      });
      const any = Object.values(m).some(Boolean);
      const pts = Number((hits / q.pairs.length).toFixed(2));
      return {
        status: !any ? 'unanswered' : hits === q.pairs.length ? 'correct' : hits > 0 ? 'partial' : 'incorrect',
        points: pts,
        userSummary: any ? usr.join(' | ') : '—',
        correctSummary: corr.join(' | '),
        extraNote: `Matched ${hits} of ${q.pairs.length} pairs.`,
      };
    }
    if (q.type === 'translate' && q.modelAnswer) {
      const txt = String(a || '').toLowerCase().trim();
      if (!txt) {
        return { status: 'unanswered', points: 0, userSummary: '—', correctSummary: q.modelAnswer };
      }
      if (!q.rubricGroups || q.rubricGroups.length === 0) {
        return { status: 'partial', points: 0.5, userSummary: String(a).trim(), correctSummary: q.modelAnswer, extraNote: 'Use "Verify answers with AI" for open-ended grading.' };
      }
      let matched = 0;
      q.rubricGroups.forEach((grp) => {
        if (grp.some((term) => txt.includes(term.toLowerCase()))) matched++;
      });
      const ratio = matched / Math.max(1, q.rubricGroups.length);
      return {
        status: ratio >= 0.78 ? 'correct' : ratio >= 0.45 ? 'partial' : 'incorrect',
        points: ratio >= 0.78 ? 1 : ratio >= 0.45 ? 0.5 : 0,
        userSummary: String(a).trim(),
        correctSummary: q.modelAnswer,
        extraNote: `Matched ${matched} of ${q.rubricGroups.length} key concepts.`,
      };
    }
    if (q.type === 'order' && q.tokens) {
      const arr = Array.isArray(a) ? (a as number[]) : [];
      const userSent = arr.map((idx) => q.tokens![idx]).join(' ');
      const target = q.tokens.join(' ');
      const ok = arr.length === q.tokens.length && normAr(userSent) === normAr(target);
      return {
        status: arr.length === 0 ? 'unanswered' : ok ? 'correct' : 'incorrect',
        points: ok ? 1 : 0,
        userSummary: arr.length > 0 ? userSent : '—',
        correctSummary: target,
      };
    }
    return { status: 'unanswered', points: 0, userSummary: '—', correctSummary: '' };
  };

  const summary = useMemo(() => {
    let earned = 0;
    let answered = 0;
    const byMod: Record<number, { earned: number; total: number }> = {};
    (currentExam?.modules || []).forEach((m) => (byMod[m.id] = { earned: 0, total: 0 }));
    examQuestions.forEach((q) => {
      if (isAnswered(q)) answered++;
      const g = gradeQ(q);
      earned += g.points;
      if (byMod[q.module]) {
        byMod[q.module].total++;
        byMod[q.module].earned += g.points;
      }
    });
    const max = examQuestions.length;
    const pct = max > 0 ? Math.round((earned / max) * 100) : 0;
    return { earned: Number(earned.toFixed(1)), max, answered, pct, byMod };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examQuestions, answers, submitted, currentExam]);

  const standing =
    summary.pct >= 90
      ? 'Mumtāz (Distinction)'
      : summary.pct >= 75
        ? 'Jayyid Jiddan (Very Good)'
        : summary.pct >= 60
          ? 'Jayyid (Pass)'
          : 'Needs Review';

  const visibleQuestions = examQuestions.filter((q) => moduleFilter === 'all' || q.module === moduleFilter);

  const handleGenerate = async () => {
    setAiError('');
    setAiLoading(true);
    try {
      const r = await fetch('/api/courses/exams/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          course,
          count: aiCount,
          difficulty: aiDifficulty,
          language: aiLanguage,
          focus_topic: aiFocusTopic,
          types: genTypes,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Exam generation failed.');
      const created: SavedExam = d.exam;
      setExams((prev) => [created, ...prev]);
      setActiveExamId(created.id);
      setAnswers({});
      setSubmitted(false);
      setShowKeyEarly(false);
      setModuleFilter('all');
      setEnabledTypes(ALL_TYPES);
      setDifficultyFilter('all');
      setAiVerifyResults({});
      setAiVerifySummary(null);
      setAiVerifyScore(null);
      setAiVerifyErr('');
      setViewingAttempt(null);
      setAiPanelOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmitExam = async () => {
    setSubmitted(true);
    setShowKeyEarly(true);
    setModuleFilter('all');
    setViewingAttempt(null);
    if (currentExam && examQuestions.length === currentExam.questions.length) {
      const resultsSnap: Record<string, GradeResult> = {};
      examQuestions.forEach((q) => {
        resultsSnap[q.id] = gradeQ(q);
      });
      try {
        const r = await fetch(`/api/courses/exams/${currentExam.id}/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            score: summary.earned,
            max: summary.max,
            pct: summary.pct,
            standing,
            answers,
            results: resultsSnap,
          }),
        });
        const d = await r.json();
        if (r.ok && d.exam) {
          setExams((prev) => prev.map((e) => (e.id === d.exam.id ? d.exam : e)));
          void loadHistory();
        }
      } catch {
        // ignore save error
      }
    }
    setTimeout(() => document.getElementById('exam-answer-key')?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  const handleDeleteExam = async (id: number) => {
    if (!window.confirm('Delete this saved exam paper?')) return;
    await fetch(`/api/courses/exams/${id}`, { method: 'DELETE' });
    setExams((prev) => {
      const next = prev.filter((e) => e.id !== id);
      if (activeExamId === id) setActiveExamId(next[0]?.id ?? null);
      return next;
    });
  };

  const exportReport = () => {
    if (!currentExam) return;
    const lines = [
      `${currentExam.title.toUpperCase()} — REPORT`,
      `Status: ${submitted ? `Graded (${summary.earned}/${summary.max} = ${summary.pct}% · ${standing})` : `In Progress (${summary.answered}/${summary.max})`}`,
      '================================================================',
      '',
    ];
    examQuestions.forEach((q, idx) => {
      const g = gradeQ(q);
      lines.push(`Q${String(idx + 1).padStart(2, '0')} [${TYPE_LABELS[q.type]} | ${DIFF_LABELS[q.difficulty]} | ${q.topic}]`);
      lines.push(`Prompt: ${q.prompt}`);
      if (q.arabicPrompt) lines.push(`Arabic: ${q.arabicPrompt}`);
      lines.push(`Your Answer: ${g.userSummary}`);
      lines.push(`Answer Key: ${g.correctSummary}`);
      lines.push(`Explanation: ${q.explanation}`);
      lines.push('----------------------------------------------------------------');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${course.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-exam-report.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerifyWithAi = async () => {
    if (!currentExam) return;
    setAiVerifyErr('');
    setAiVerifying(true);
    try {
      const payload = examQuestions.map((q) => {
        const g = gradeQ(q);
        return {
          id: q.id,
          type: q.type,
          topic: q.topic,
          prompt: q.prompt,
          arabicPrompt: q.arabicPrompt || '',
          userSummary: g.userSummary,
          correctSummary: g.correctSummary,
        };
      });
      const r = await fetch(`/api/courses/exams/${currentExam.id}/verify-answers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: payload, answers }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'AI verification failed.');
      setAiVerifyResults(d.results || {});
      setAiVerifySummary(d.summary || null);
      setAiVerifyScore({
        earned: d.earned,
        max: d.max,
        pct: d.pct,
        standing: d.standing,
        provider: d.provider || '',
      });
      setViewingAttempt(null);
      setExams((prev) =>
        prev.map((e) =>
          e.id === currentExam.id
            ? { ...e, last_score: d.earned, last_max: d.max, last_pct: d.pct, last_standing: d.standing }
            : e
        )
      );
      void loadHistory();
    } catch (err) {
      setAiVerifyErr((err as Error).message);
    } finally {
      setAiVerifying(false);
    }
  };

  const handleViewAttempt = (att: ExamAttempt) => {
    setActiveExamId(att.exam_id);
    setAnswers(att.answers || {});
    setShuffleQs(false);
    setEnabledTypes(ALL_TYPES);
    setDifficultyFilter('all');
    setModuleFilter('all');
    setSubmitted(true);
    setShowKeyEarly(true);
    setViewingAttempt(att);
    setHistoryOpen(false);
    setAiVerifyErr('');
    if (att.mode === 'ai') {
      const cleanRes: Record<string, AiVerifyResult> = {};
      Object.entries(att.results || {}).forEach(([qid, r]) => {
        if (r && r.feedback) {
          cleanRes[qid] = {
            status: (r.status === 'correct' || r.status === 'partial' ? r.status : 'incorrect'),
            points: Number(r.points ?? 0),
            feedback: r.feedback,
          };
        }
      });
      setAiVerifyResults(cleanRes);
      if (att.summary && (att.summary.advice || att.summary.strengths?.length || att.summary.weak_topics?.length)) {
        setAiVerifySummary({
          strengths: att.summary.strengths || [],
          weak_topics: att.summary.weak_topics || [],
          advice: att.summary.advice || '',
        });
      } else {
        setAiVerifySummary(null);
      }
      setAiVerifyScore({
        earned: att.score,
        max: att.max_score,
        pct: att.pct,
        standing: att.standing,
        provider: att.provider || 'AI',
      });
    } else {
      setAiVerifyResults({});
      setAiVerifySummary(null);
      setAiVerifyScore(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteAttempt = async (attemptId: number) => {
    if (!window.confirm('Delete this saved exam attempt from history?')) return;
    const r = await fetch(`/api/courses/exams/history/${attemptId}`, { method: 'DELETE' });
    const d = await r.json();
    if (r.ok) {
      setHistory((prev) => prev.filter((a) => a.id !== attemptId));
      if (d.exam) {
        setExams((prev) => prev.map((e) => (e.id === d.exam.id ? d.exam : e)));
      }
      if (viewingAttempt?.id === attemptId) setViewingAttempt(null);
    }
  };

  const resetAttempt = () => {
    setSeed((s) => s + 1);
    setAnswers({});
    setSubmitted(false);
    setShowKeyEarly(false);
    setModuleFilter('all');
    setAiVerifyResults({});
    setAiVerifySummary(null);
    setAiVerifyScore(null);
    setAiVerifyErr('');
    setViewingAttempt(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const examLang = currentExam?.language || 'English';
  const isRtlExam = examLang === 'Urdu' || examLang === 'Arabic';
  const rootClass =
    examLang === 'Roman Urdu'
      ? 'ce-doc ce-roman mx-auto max-w-5xl space-y-5'
      : 'ce-doc mx-auto max-w-5xl space-y-5';

  // Detect per-string direction & Settings exam font so Urdu/Arabic/Roman Urdu/English
  // all honor Settings -> Fonts & Languages while English/Roman Urdu with inline Arabic terms stay LTR.
  const getContentStyle = (text: string, sizeCls = '') => {
    const rtl = isMostlyRtl(text) || (isRtlExam && !/[A-Za-z]/.test(text) && text.trim().length > 0);
    if (!rtl) {
      return { dir: 'ltr' as const, lang: undefined, className: `ce-explanation ${sizeCls}`.trim() };
    }
    const useUrdu = examLang === 'Urdu';
    return {
      dir: 'rtl' as const,
      lang: useUrdu ? 'ur' : 'ar',
      className: `${useUrdu ? 'ce-explanation-ur' : 'ce-explanation-ar'} ${sizeCls}`.trim(),
    };
  };

  const getTokenClass = (text: string) => {
    if (!isMostlyRtl(text)) return examLang === 'Roman Urdu' ? 'ce-ru-option' : 'ce-en-option';
    return examLang === 'Urdu' ? 'ce-urdu' : 'ce-arabic-option';
  };

  // Always keep UI chrome LTR in crisp UI font; apply RTL/Urdu/Arabic fonts strictly to content!
  return (
    <div className={rootClass} dir="ltr">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-start gap-3">
          <button
            onClick={onBack}
            className="mt-1 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            title="Back to courses"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="ce-heading mt-0.5 text-xl font-extrabold text-slate-900 sm:text-2xl">{course}</h1>
            <div className="flex flex-wrap gap-x-3 text-xs text-slate-500">
              <span>{subject}</span>
              {currentExam?.subtitle.split(' · ').map((part) => <span key={part}>{part}</span>)}
              {currentExam && currentExam.last_pct !== null && (
                <span>Last score: {currentExam.last_pct}% ({currentExam.last_standing})</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setHistoryOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              historyOpen
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            History ({history.length})
          </button>
          <button
            onClick={() => setAiPanelOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-semibold ${
              !currentExam && !aiPanelOpen
                ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            {currentExam ? 'Generate new AI exam' : 'Generate AI exam'}
          </button>
          {currentExam && (
            <button
              onClick={exportReport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export report
            </button>
          )}
        </div>
      </div>

      {/* Saved Attempt Review Banner */}
      {viewingAttempt && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-900">
          <div className="flex flex-wrap gap-x-3">
            <span>
              Viewing saved attempt from{' '}
              <strong>{new Date(viewingAttempt.created_at).toLocaleString()}</strong>
            </span>
            <strong>{viewingAttempt.score}/{viewingAttempt.max_score} ({viewingAttempt.pct}%)</strong>
            <span>{viewingAttempt.mode === 'ai' ? `AI verified (${providerLabel(viewingAttempt.provider)})` : 'Auto-graded'}</span>
          </div>
          <button
            onClick={resetAttempt}
            className="rounded-lg border border-indigo-200 bg-white px-3 py-1 font-semibold text-indigo-700 hover:bg-indigo-100"
          >
            Start fresh attempt
          </button>
        </div>
      )}

      {/* Exam History Drawer */}
      {historyOpen && (() => {
        const filtered = historyScope === 'exam' && currentExam
          ? history.filter((h) => h.exam_id === currentExam.id)
          : history;
        return (
          <div className="rounded-2xl border border-indigo-200 bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                className="text-sm font-bold text-slate-900"
                title="Every auto-graded submission and AI verification is saved locally with full answers and feedback."
              >
                Saved exam history
              </h3>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  onClick={() => setHistoryScope('course')}
                  className={`rounded-lg border px-2.5 py-1 font-semibold ${historyScope === 'course' ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}
                >
                  All papers ({history.length})
                </button>
                {currentExam && (
                  <button
                    onClick={() => setHistoryScope('exam')}
                    className={`rounded-lg border px-2.5 py-1 font-semibold ${historyScope === 'exam' ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}
                  >
                    This paper ({history.filter((h) => h.exam_id === currentExam.id).length})
                  </button>
                )}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                No saved attempts yet. Submit an exam or run <strong>Verify answers with AI</strong> to record history.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filtered.map((att) => {
                  const pctColor =
                    att.pct >= 90
                      ? 'text-emerald-800'
                      : att.pct >= 75
                        ? 'text-blue-800'
                        : att.pct >= 60
                          ? 'text-amber-800'
                          : 'text-rose-800';
                  return (
                    <div key={att.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">
                          <span>{att.exam_title || `Exam #${att.exam_id}`}</span>
                          <span className={`text-[11px] font-bold tabular-nums ${pctColor}`}>
                            {att.pct}% ({att.score}/{att.max_score})
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {att.mode === 'ai' ? `AI verified${att.provider ? ` (${providerLabel(att.provider)})` : ''}` : 'Auto-graded'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-3 text-[11px] text-slate-500">
                          <span>{new Date(att.created_at).toLocaleString()}</span>
                          <span>{att.standing}</span>
                          {att.exam_language && <span>{att.exam_language}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleViewAttempt(att)}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          View
                        </button>
                        <button
                          onClick={() => void handleDeleteAttempt(att.id)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete attempt"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* Saved Exams Selector */}
      {exams.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500">Saved exams:</span>
          {exams.map((ex, i) => (
            <div key={ex.id} className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold ${activeExamId === ex.id ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600'}`}>
              <button
                className="inline-flex flex-wrap gap-x-2"
                onClick={() => {
                  setActiveExamId(ex.id);
                  setAnswers({});
                  setSubmitted(false);
                  setShowKeyEarly(false);
                  setModuleFilter('all');
                  setAiVerifyResults({});
                  setAiVerifySummary(null);
                  setAiVerifyScore(null);
                  setAiVerifyErr('');
                  setViewingAttempt(null);
                }}
              >
                <span>Paper #{exams.length - i}</span>
                <span className="font-medium">{ex.questions.length} questions</span>
                {ex.last_pct !== null && <span className="font-medium tabular-nums">{ex.last_pct}%</span>}
              </button>
              <button onClick={() => void handleDeleteExam(ex.id)} className="ml-1 text-slate-400 hover:text-rose-600" title="Delete exam">
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* AI Generator Panel */}
      {aiPanelOpen && (
        <div className="space-y-4 rounded-2xl border border-blue-200 bg-blue-50/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Generate comprehensive exam with AI</h3>
              <p className="text-xs text-slate-600">
                Uses all lesson notes, transcripts, personal notes &amp; linked books/mutoon across <strong>{course}</strong> (all video links excluded).
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="text-xs font-semibold text-slate-700">
              Questions
              <select value={aiCount} onChange={(e) => setAiCount(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs">
                {[10, 15, 20, 30].map((n) => <option key={n} value={n}>{n} questions</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Difficulty
              <select value={aiDifficulty} onChange={(e) => setAiDifficulty(e.target.value as Difficulty)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs">
                {(['all', 'foundational', 'intermediate', 'mastery'] as Difficulty[]).map((d) => <option key={d} value={d}>{DIFF_LABELS[d]}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Language
              <select value={aiLanguage} onChange={(e) => setAiLanguage(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs">
                {['English', 'Urdu', 'Roman Urdu', 'Arabic'].map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Focus topic (optional)
              <input value={aiFocusTopic} onChange={(e) => setAiFocusTopic(e.target.value)} placeholder="Entire course" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-slate-700">Formats:</span>
            {ALL_TYPES.map((t) => {
              const on = genTypes.includes(t);
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setGenTypes((prev) => prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t])}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${on ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600'}`}
                >
                  {TYPE_LABELS[t]}
                </button>
              );
            })}
          </div>

          {aiError && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{aiError}</div>}

          <div className="flex justify-end gap-2">
            {currentExam && (
              <button onClick={() => setAiPanelOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600">Cancel</button>
            )}
            <button
              onClick={() => void handleGenerate()}
              disabled={aiLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ListChecks className="h-4 w-4" />}
              {aiLoading ? 'Generating from entire course…' : 'Generate exam paper'}
            </button>
          </div>
        </div>
      )}

      {loadingList ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center text-xs text-slate-500">
          <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-600" /> Loading course exams…
        </div>
      ) : !currentExam ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center text-xs text-slate-500">
          Generate an exam to test yourself across <strong>{course}</strong>.
        </div>
      ) : (
        <>
          {/* Exam Controls Toolbar */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select value={difficultyFilter} onChange={(e) => setDifficultyFilter(e.target.value as Difficulty)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold">
                  {(['all', 'foundational', 'intermediate', 'mastery'] as Difficulty[]).map((d) => <option key={d} value={d}>{DIFF_LABELS[d]}</option>)}
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <input type="checkbox" checked={shuffleQs} onChange={(e) => setShuffleQs(e.target.checked)} /> Shuffle
                </label>
                <button onClick={() => setShowKeyEarly((v) => !v)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                  {showKeyEarly ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showKeyEarly ? 'Hide key' : 'Show key'}
                </button>
                <button onClick={resetAttempt} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                  <RotateCcw className="h-3.5 w-3.5" /> Reset answers
                </button>
              </div>
              <div className="text-xs font-semibold text-slate-600">
                Answered <span className="tabular-nums text-blue-700">{summary.answered}</span> / {summary.max}
              </div>
            </div>

            {/* Type Toggle Chips */}
            <div className="flex flex-wrap gap-1.5">
              {ALL_TYPES.map((t) => {
                const count = currentExam.questions.filter((q) => q.type === t).length;
                if (count === 0) return null;
                const active = enabledTypes.includes(t);
                return (
                  <button
                    key={t}
                    onClick={() => {
                      setEnabledTypes((prev) => prev.includes(t) ? (prev.length > 1 ? prev.filter((x) => x !== t) : prev) : [...prev, t]);
                      setAnswers({});
                      setSubmitted(false);
                    }}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${active ? 'border-emerald-600 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-500'}`}
                  >
                    {TYPE_LABELS[t]} ({count})
                  </button>
                );
              })}
            </div>

            {/* Module Filter Pills */}
            {currentExam.modules.length > 1 && (
              <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-2.5">
                <button
                  onClick={() => setModuleFilter('all')}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${moduleFilter === 'all' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  All modules ({examQuestions.length})
                </button>
                {currentExam.modules.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setModuleFilter(m.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${moduleFilter === m.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}
                  >
                    {m.code}: {m.chapters}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Score Banner (after submit) */}
          {submitted && (
            <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="ce-heading flex flex-wrap gap-x-3 text-2xl font-extrabold text-slate-900">
                    <span>
                      {aiVerifyScore ? aiVerifyScore.earned : summary.earned} / {aiVerifyScore ? aiVerifyScore.max : summary.max} ({aiVerifyScore ? aiVerifyScore.pct : summary.pct}%)
                    </span>
                    <span className="text-emerald-700">{aiVerifyScore ? aiVerifyScore.standing : standing}</span>
                  </div>
                  <div className="ce-badge text-xs font-semibold text-slate-600">
                    {aiVerifyScore ? `AI verified (${providerLabel(aiVerifyScore.provider)})` : 'Auto-graded'}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => void handleVerifyWithAi()}
                    disabled={aiVerifying}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold disabled:opacity-60 ${
                      aiPanelOpen
                        ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    {aiVerifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                    {aiVerifying ? 'Verifying with AI…' : aiVerifyScore ? 'Re-verify with AI' : 'Verify answers with AI'}
                  </button>
                  <button onClick={resetAttempt} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50">
                    <RefreshCw className="h-3.5 w-3.5" /> Retake exam
                  </button>
                </div>
              </div>
              {aiVerifyErr && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {aiVerifyErr}
                </div>
              )}
              {aiVerifySummary && (() => {
                const strengths = aiVerifySummary.strengths.length ? aiVerifySummary.strengths : ['Good attempt!'];
                const weakTopics = aiVerifySummary.weak_topics.length ? aiVerifySummary.weak_topics : ['All core topics look solid.'];
                const strengthsRtl = strengths.some((s) => isMostlyRtl(s));
                const weakRtl = weakTopics.some((w) => isMostlyRtl(w));
                const adviceStyle = getContentStyle(aiVerifySummary.advice);
                return (
                  <div className="grid gap-4 rounded-xl bg-white p-4 text-xs sm:grid-cols-3">
                    <div>
                      <div className="ce-badge mb-1.5 font-semibold text-slate-700">Strengths</div>
                      <ul
                        dir={strengthsRtl ? 'rtl' : 'ltr'}
                        className={`list-disc space-y-1 text-slate-800 ${strengthsRtl ? 'pr-5 pl-0 text-right' : 'pl-4'}`}
                      >
                        {strengths.map((s, i) => {
                          const st = getContentStyle(s);
                          return <li key={i} dir={st.dir} lang={st.lang} className={st.className}>{s}</li>;
                        })}
                      </ul>
                    </div>
                    <div>
                      <div className="ce-badge mb-1.5 font-semibold text-slate-700">Topics to revise</div>
                      <ul
                        dir={weakRtl ? 'rtl' : 'ltr'}
                        className={`list-disc space-y-1 text-slate-800 ${weakRtl ? 'pr-5 pl-0 text-right' : 'pl-4'}`}
                      >
                        {weakTopics.map((w, i) => {
                          const st = getContentStyle(w);
                          return <li key={i} dir={st.dir} lang={st.lang} className={st.className}>{w}</li>;
                        })}
                      </ul>
                    </div>
                    <div>
                      <div className="ce-badge mb-1.5 font-semibold text-slate-700">AI study advice</div>
                      <p dir={adviceStyle.dir} lang={adviceStyle.lang} className={`${adviceStyle.className} text-slate-800`}>
                        {aiVerifySummary.advice}
                      </p>
                    </div>
                  </div>
                );
              })()}
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {currentExam.modules.map((m) => {
                  const st = summary.byMod[m.id] || { earned: 0, total: 0 };
                  const mpct = st.total ? Math.round((st.earned / st.total) * 100) : 0;
                  return (
                    <div key={m.id} className="rounded-xl bg-white p-2.5 text-xs">
                      <div className="flex justify-between gap-2 font-bold text-slate-800">
                        <span className="flex flex-wrap gap-x-3">
                          <span>{m.code}</span>
                          <span>{m.chapters}</span>
                        </span>
                        <span>{mpct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${mpct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Questions List */}
          <div className="space-y-4">
            {visibleQuestions.map((q, idx) => {
              const g = gradeQ(q);
              const meta = shuffledMeta[q.id] || {};
              const revealed = submitted || showKeyEarly;
              const statusBorder = submitted
                ? g.status === 'correct'
                  ? 'border-emerald-400'
                  : g.status === 'partial'
                    ? 'border-amber-400'
                    : 'border-rose-300'
                : 'border-slate-200';

              return (
                <div key={q.id} className={`rounded-2xl border bg-white p-5 space-y-3 ${statusBorder}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" dir={isRtlExam ? 'rtl' : 'ltr'}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span dir="ltr" className="ce-badge font-bold tabular-nums text-slate-900">Q{idx + 1}</span>
                      <span dir="ltr" className="ce-badge font-semibold text-slate-700">{TYPE_LABELS[q.type]}</span>
                      <span dir="ltr" className="ce-badge text-slate-500">{DIFF_LABELS[q.difficulty]}</span>
                      <span className="inline-flex flex-wrap items-center gap-x-3 text-slate-500">
                        <span dir="ltr">{currentExam.modules.find((m) => m.id === q.module)?.code ?? `Module ${q.module}`}</span>
                        <span
                          dir={isMostlyRtl(q.topic) ? 'rtl' : 'ltr'}
                          lang={isMostlyRtl(q.topic) ? (examLang === 'Urdu' ? 'ur' : 'ar') : undefined}
                          className={
                            isMostlyRtl(q.topic)
                              ? examLang === 'Urdu'
                                ? 'ce-topic-rtl'
                                : 'ce-topic-ar'
                              : ''
                          }
                        >
                          {renderBidi(q.topic, isMostlyRtl(q.topic))}
                        </span>
                      </span>
                    </div>
                    {submitted && (
                      <span dir="ltr" className={`ce-badge font-bold ${g.status === 'correct' ? 'text-emerald-800' : g.status === 'partial' ? 'rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800' : 'rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800'}`}>
                        {STATUS_LABELS[g.status]} ({g.points})
                      </span>
                    )}
                  </div>

                  <p
                    dir={isRtlExam || isMostlyRtl(q.prompt) ? 'rtl' : 'ltr'}
                    lang={examLang === 'Urdu' ? 'ur' : examLang === 'Arabic' || isMostlyRtl(q.prompt) ? 'ar' : undefined}
                    className={`font-semibold text-slate-900 ${
                      examLang === 'Urdu'
                        ? 'ce-urdu-prompt'
                        : examLang === 'Arabic'
                          ? 'ce-arabic-prompt'
                          : isMostlyRtl(q.prompt)
                            ? 'ce-arabic-prompt'
                            : 'ce-prompt text-left'
                    }`}
                  >
                    {renderBidi(q.prompt, isRtlExam || isMostlyRtl(q.prompt))}
                  </p>
                  {q.arabicPrompt && (
                    <p dir="rtl" lang="ar" className="ce-arabic-prompt rounded-xl bg-slate-50 px-4 py-3 text-slate-900">
                      {q.arabicPrompt}
                    </p>
                  )}

                  {/* 1. MCQ */}
                  {q.type === 'mcq' && q.options && (
                    <div dir={isRtlExam ? 'rtl' : 'ltr'} className="grid gap-2 sm:grid-cols-2">
                      {(meta.optIdx || q.options.map((_, i) => i)).map((oi) => {
                        const opt = q.options![oi];
                        const chosen = Number(answers[q.id]) === oi && answers[q.id] !== undefined;
                        const isOptAr = isMostlyRtl(opt.text);
                        return (
                          <button
                            key={oi}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((p) => ({ ...p, [q.id]: oi }))}
                            dir={isOptAr || isRtlExam ? 'rtl' : 'ltr'}
                            lang={isOptAr ? (examLang === 'Urdu' && !opt.isArabic ? 'ur' : 'ar') : undefined}
                            className={`rounded-xl border px-3.5 py-2.5 text-left font-medium transition ${
                              isOptAr
                                ? examLang === 'Urdu' && !opt.isArabic
                                  ? 'ce-urdu text-right'
                                  : 'ce-arabic-option text-right'
                                : isRtlExam
                                  ? 'ce-urdu text-right'
                                  : examLang === 'Roman Urdu'
                                    ? 'ce-ru-option'
                                    : 'ce-en-option'
                            } ${
                              submitted && oi === q.correctOptionIndex
                                ? 'border-emerald-500 bg-emerald-50 font-bold text-emerald-900'
                                : chosen
                                  ? 'border-blue-600 bg-blue-50 font-bold text-blue-900'
                                  : 'border-slate-200 bg-slate-50/60 hover:border-blue-300'
                            }`}
                          >
                            {renderBidi(opt.text, isOptAr || isRtlExam)}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 2. True / False */}
                  {q.type === 'tf' && (
                    <div dir={isRtlExam ? 'rtl' : 'ltr'} className="flex gap-3">
                      {[true, false].map((val) => {
                        const chosen = answers[q.id] === val;
                        return (
                          <button
                            key={String(val)}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((p) => ({ ...p, [q.id]: val }))}
                            className={`rounded-xl border px-6 py-2 text-xs font-bold ${
                              submitted && q.correctAnswer === val
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                                : chosen
                                  ? 'border-blue-600 bg-blue-600 text-white'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300'
                            }`}
                          >
                            {val ? 'True' : 'False'}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 3. Fill in Blank (Word Bank) */}
                  {q.type === 'fib' && q.wordBank && (
                    <div dir={isRtlExam || isMostlyRtl(q.wordBank.join(' ')) ? 'rtl' : 'ltr'} className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        {(meta.words || q.wordBank).map((w, wi) => {
                          const chosen = answers[q.id] === w;
                          return (
                            <button
                              key={wi}
                              type="button"
                              disabled={submitted}
                              onClick={() => setAnswers((p) => ({ ...p, [q.id]: w }))}
                              dir={isMostlyRtl(w) ? 'rtl' : 'ltr'}
                              lang={isMostlyRtl(w) ? (examLang === 'Urdu' ? 'ur' : 'ar') : undefined}
                              className={`rounded-full border px-4 py-1.5 font-semibold ${getTokenClass(w)} ${
                                chosen ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300'
                              }`}
                            >
                              {renderBidi(w, isMostlyRtl(w))}
                            </button>
                          );
                        })}
                      </div>
                      {answers[q.id] !== undefined && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                          <span dir="ltr">Selected:</span>
                          <strong
                            dir={isMostlyRtl(String(answers[q.id])) ? 'rtl' : 'ltr'}
                            lang={isMostlyRtl(String(answers[q.id])) ? (examLang === 'Urdu' ? 'ur' : 'ar') : undefined}
                            className={getTokenClass(String(answers[q.id]))}
                          >
                            {renderBidi(String(answers[q.id]), isMostlyRtl(String(answers[q.id])))}
                          </strong>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4. Match Pairs */}
                  {q.type === 'match' && q.pairs && (
                    <div className="space-y-2">
                      {q.pairs.map((pair, pi) => {
                        const m = (answers[q.id] as Record<number, string>) || {};
                        const leftIsRtl = isMostlyRtl(pair.left);
                        const matchRights = meta.matchRights || q.pairs!.map((x) => x.right);
                        const rightIsRtl = isRtlExam || isMostlyRtl(matchRights.join(' '));
                        return (
                          <div key={pi} dir={isRtlExam || leftIsRtl ? 'rtl' : 'ltr'} className="grid items-center gap-2 sm:grid-cols-2">
                            <div
                              dir={leftIsRtl ? 'rtl' : 'ltr'}
                              lang={leftIsRtl ? (examLang === 'Urdu' && !pair.leftIsArabic ? 'ur' : 'ar') : undefined}
                              className={`rounded-lg bg-slate-50 px-3 py-2 font-bold text-slate-800 ${
                                leftIsRtl
                                  ? examLang === 'Urdu' && !pair.leftIsArabic
                                    ? 'ce-urdu text-right'
                                    : 'ce-arabic-option text-right'
                                  : examLang === 'Roman Urdu'
                                    ? 'ce-ru-option'
                                    : 'ce-en-option'
                              }`}
                            >
                              {renderBidi(pair.left, leftIsRtl)}
                            </div>
                            <select
                              disabled={submitted}
                              dir={rightIsRtl ? 'rtl' : 'ltr'}
                              value={m[pi] || ''}
                              onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: { ...((p[q.id] as Record<number, string>) || {}), [pi]: e.target.value } }))}
                              className={`rounded-lg border border-slate-300 bg-white px-2.5 py-2 ${rightIsRtl ? (examLang === 'Urdu' ? 'ce-urdu' : 'ce-arabic-option') : examLang === 'Roman Urdu' ? 'ce-ru-option' : 'ce-en-option'}`}
                            >
                              <option value="">Select match…</option>
                              {matchRights.map((rOpt, ri) => (
                                <option key={ri} value={rOpt}>{rOpt}</option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 5. Translate / Explain */}
                  {q.type === 'translate' && (
                    <div className="space-y-2">
                      {q.hint && (
                        <button type="button" onClick={() => setShowHints((p) => ({ ...p, [q.id]: !p[q.id] }))} className="text-[11px] font-semibold text-blue-600 hover:underline">
                          {showHints[q.id] ? 'Hide hint' : 'Show hint'}
                        </button>
                      )}
                      {showHints[q.id] && q.hint && (() => {
                        const hs = getContentStyle(q.hint);
                        return <p dir={hs.dir} lang={hs.lang} className={`rounded-lg bg-amber-50 px-3 py-2 text-amber-900 ${hs.className}`}>{q.hint}</p>;
                      })()}
                      <textarea
                        rows={2}
                        disabled={submitted}
                        dir={isRtlExam || isMostlyRtl(String(answers[q.id] || '')) ? 'rtl' : 'ltr'}
                        lang={examLang === 'Urdu' ? 'ur' : examLang === 'Arabic' || isMostlyRtl(q.prompt) ? 'ar' : undefined}
                        value={String(answers[q.id] || '')}
                        onChange={(e) => setAnswers((p) => ({ ...p, [q.id]: e.target.value }))}
                        placeholder={q.inputLabel || 'Type your answer…'}
                        className={`w-full rounded-xl border border-slate-300 p-3 ${isRtlExam ? (examLang === 'Urdu' ? 'ce-urdu text-right' : 'ce-arabic-option text-right') : examLang === 'Roman Urdu' ? 'ce-ru-option' : 'ce-en-option'}`}
                      />
                    </div>
                  )}

                  {/* 6. Sentence / Sequence Builder */}
                  {q.type === 'order' && q.tokens && (() => {
                    const picked = Array.isArray(answers[q.id]) ? (answers[q.id] as number[]) : [];
                    const tileIdx = meta.tileIdx || q.tokens.map((_, i) => i);
                    const hasRtlTokens = isRtlExam || isMostlyRtl(q.tokens.join(' '));
                    return (
                      <div className="space-y-2.5">
                        <div
                          dir={hasRtlTokens ? 'rtl' : 'ltr'}
                          className="min-h-[42px] flex flex-wrap gap-1.5 rounded-xl border border-dashed border-blue-300 bg-blue-50/40 p-2"
                        >
                          {picked.length === 0 ? (
                            <span dir="ltr" className="text-xs text-slate-400">Tap tiles below in order…</span>
                          ) : (
                            picked.map((ti) => (
                              <button
                                key={ti}
                                type="button"
                                disabled={submitted}
                                onClick={() => setAnswers((p) => ({ ...p, [q.id]: picked.filter((x) => x !== ti) }))}
                                dir={isMostlyRtl(q.tokens![ti]) ? 'rtl' : 'ltr'}
                                lang={isMostlyRtl(q.tokens![ti]) ? (examLang === 'Urdu' ? 'ur' : 'ar') : undefined}
                                className={`rounded-lg bg-blue-600 px-3 py-1 font-semibold text-white ${getTokenClass(q.tokens![ti])}`}
                              >
                                {renderBidi(q.tokens![ti], isMostlyRtl(q.tokens![ti]))}
                              </button>
                            ))
                          )}
                        </div>
                        <div dir={hasRtlTokens ? 'rtl' : 'ltr'} className="flex flex-wrap gap-1.5">
                          {tileIdx.map((ti) => {
                            const used = picked.includes(ti);
                            return (
                              <button
                                key={ti}
                                type="button"
                                disabled={submitted || used}
                                onClick={() => setAnswers((p) => ({ ...p, [q.id]: [...picked, ti] }))}
                                dir={isMostlyRtl(q.tokens![ti]) ? 'rtl' : 'ltr'}
                                lang={isMostlyRtl(q.tokens![ti]) ? (examLang === 'Urdu' ? 'ur' : 'ar') : undefined}
                                className={`rounded-lg border px-3 py-1 font-semibold ${getTokenClass(q.tokens![ti])} ${used ? 'border-slate-100 bg-slate-100 text-slate-300' : 'border-slate-200 bg-white text-slate-800 hover:border-blue-400'}`}
                              >
                                {renderBidi(q.tokens![ti], isMostlyRtl(q.tokens![ti]))}
                              </button>
                            );
                          })}
                          {picked.length > 0 && !submitted && (
                            <button type="button" onClick={() => setAnswers((p) => ({ ...p, [q.id]: [] }))} className="px-2 text-[11px] font-semibold text-rose-600 hover:underline">
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {/* 7. Error Spotting */}
                  {q.type === 'spot' && q.words && (
                    <div dir={isRtlExam || isMostlyRtl(q.words.join(' ')) ? 'rtl' : 'ltr'} className="flex flex-wrap gap-1.5">
                      {q.words.map((w, wi) => {
                        const chosen = Number(answers[q.id]) === wi && answers[q.id] !== undefined;
                        return (
                          <button
                            key={wi}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((p) => ({ ...p, [q.id]: wi }))}
                            dir={isMostlyRtl(w) ? 'rtl' : 'ltr'}
                            lang={isMostlyRtl(w) ? (examLang === 'Urdu' ? 'ur' : 'ar') : undefined}
                            className={`rounded-lg border px-3 py-1.5 font-semibold ${getTokenClass(w)} ${
                              submitted && wi === q.erroneousIndex
                                ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                                : chosen
                                  ? 'border-rose-500 bg-rose-50 text-rose-900'
                                  : 'border-slate-200 bg-slate-50 hover:border-rose-300'
                            }`}
                          >
                            {renderBidi(w, isMostlyRtl(w))}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Inline Answer / Explanation + AI Verification Feedback */}
                  {revealed && (() => {
                    const keyStyle = getContentStyle(g.correctSummary);
                    const explStyle = getContentStyle(q.explanation);
                    const aiRes = aiVerifyResults[q.id];
                    const fbStyle = aiRes ? getContentStyle(aiRes.feedback) : null;
                    return (
                      <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs space-y-2">
                        <div className={`flex flex-wrap items-center gap-1.5 font-bold text-slate-800 ${isRtlExam ? 'justify-start' : ''}`} dir={isRtlExam ? 'rtl' : 'ltr'}>
                          <span dir="ltr">Answer key:</span>
                          <span
                            dir={keyStyle.dir}
                            lang={keyStyle.lang}
                            className={`text-emerald-700 ${isMostlyRtl(g.correctSummary) ? (examLang === 'Urdu' ? 'ce-urdu' : 'ce-arabic-option') : ''}`}
                          >
                            {q.type === 'match' ? (
                              <span className="inline-flex flex-wrap gap-x-3">
                                {g.correctSummary.split(' | ').map((pair, pi) => (
                                  <span key={pi}>{renderBidi(pair, keyStyle.dir === 'rtl')}</span>
                                ))}
                              </span>
                            ) : (
                              renderBidi(g.correctSummary, keyStyle.dir === 'rtl')
                            )}
                          </span>
                        </div>
                        {g.extraNote && <div dir={isRtlExam ? 'rtl' : 'ltr'} className="text-slate-600">{g.extraNote}</div>}
                        {q.explanation && (
                          <p dir={explStyle.dir} lang={explStyle.lang} className={`${explStyle.className} text-slate-700`}>
                            {renderBidi(q.explanation, explStyle.dir === 'rtl')}
                          </p>
                        )}
                        {aiRes && fbStyle && (
                          <div className={`mt-1.5 rounded-lg px-3.5 py-2.5 space-y-1.5 ${
                            aiRes.status === 'correct'
                              ? 'bg-emerald-50 text-emerald-900'
                              : aiRes.status === 'partial'
                                ? 'bg-amber-50 text-amber-900'
                                : 'bg-rose-50 text-rose-900'
                          }`}>
                            <div dir={isRtlExam ? 'rtl' : 'ltr'} className="flex items-center">
                              <span dir="ltr" className="ce-badge inline-flex items-center gap-1 font-semibold">
                                <ShieldCheck className="h-3 w-3" />
                                AI verified: {STATUS_LABELS[aiRes.status]} ({aiRes.points})
                              </span>
                            </div>
                            <p dir={fbStyle.dir} lang={fbStyle.lang} className={fbStyle.className}>
                              {renderBidi(aiRes.feedback, fbStyle.dir === 'rtl')}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {/* Submit Button */}
          {!submitted && (
            <div className="flex justify-center pt-2 pb-6">
              <button
                onClick={() => void handleSubmitExam()}
                className={`inline-flex items-center gap-2 rounded-2xl border px-8 py-3 text-sm font-bold shadow-sm ${
                  aiPanelOpen
                    ? 'border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
                    : 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                }`}
              >
                <CheckCircle2 className="h-5 w-5" /> Submit &amp; grade exam
              </button>
            </div>
          )}

          {/* Answer Key Anchor */}
          <div id="exam-answer-key" />
        </>
      )}
    </div>
  );
}
