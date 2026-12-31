export type OutputLanguage = 'English' | 'Urdu' | 'Roman Urdu' | 'Arabic';

export interface Lecture {
  id: number;
  youtube_video_id: string;
  playlist_id: number | null;
  url: string;
  title: string;
  channel: string;
  duration_seconds: number;
  thumbnail_url: string;
  subject: string;
  course: string;
  topic: string;
  status: string;
  error_message: string;
  spoken_language: string;
  output_language: OutputLanguage;
  is_bookmarked: number;
  is_completed: number;
  last_watched_seconds: number;
  course_order?: number;
  local_file_path?: string;
  created_at: string;
  updated_at: string;
  short_summary?: string;
  segment_count?: number;
  flashcard_count?: number;
  attachment_count?: number;
}

export interface TranscriptSegment {
  id: number;
  lecture_id: number;
  seq_index: number;
  start_seconds: number;
  duration_seconds: number;
  timestamp_str: string;
  text: string;
  is_corrected: number;
  speaker?: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
  topic: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChapterItem {
  gist: string;
  headline: string;
  summary: string;
  start: number;
  end: number;
}

export interface SentimentResult {
  text: string;
  start: number;
  end: number;
  sentiment: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
  confidence: number;
  speaker?: string | null;
}

export interface EntityItem {
  entityType: string;
  text: string;
  start: number;
  end: number;
}

export interface KeyPhraseItem {
  text: string;
  count: number;
  rank: number;
  timestamps: { start: number; end: number }[];
}

export interface TranscriptionIntelligence {
  chapters?: ChapterItem[];
  summary?: string;
  sentimentAnalysis?: SentimentResult[];
  entities?: EntityItem[];
  keyPhrases?: KeyPhraseItem[];
  contentSafety?: { results?: unknown[]; summary?: Record<string, unknown> };
  topics?: { results?: unknown[]; summary?: Record<string, unknown> };
}

export interface AIFeatures {
  autoChapters: boolean;
  summarization: boolean;
  sentimentAnalysis: boolean;
  entityDetection: boolean;
  keyPhrases: boolean;
  contentModeration: boolean;
  topicDetection: boolean;
}

export interface HighlightItem {
  id: string;
  text: string;
  color: 'amber' | 'emerald' | 'cobalt' | 'rose';
  note?: string;
}

export type StructuredNoteBlock =
  | { type: 'subheading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'numbered'; items: string[] }
  | {
      type: 'mermaid';
      kind?: string;
      title?: string;
      code: string;
      caption?: string;
    }
  | {
      type: 'quran';
      arabic: string;
      translation: string;
      reference: string;
      tafsir_note?: string;
      external?: boolean;
      canonical_locked?: boolean;
    }
  | {
      type: 'hadith';
      arabic: string;
      translation: string;
      reference: string;
      grading?: string;
      grading_scholar?: string;
      external?: boolean;
    }
  | {
      type: 'scholar';
      name?: string;
      arabic?: string;
      translation: string;
      reference: string;
      external?: boolean;
    }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'callout'; tone?: 'info' | 'warning' | 'insight'; label?: string; text: string };

export interface StructuredNoteSection {
  heading: string;
  heading_en?: string;
  blocks: StructuredNoteBlock[];
}

export interface RevisionPack {
  keywords?: string[];
  mnemonics?: string[];
  fill_in_blanks?: { prompt: string; answer: string }[];
  quick_summary?: string;
}

export interface StructuredStudyNotes {
  schema_version?: number;
  language?: string;
  title: string;
  overview: string;
  sections: StructuredNoteSection[];
  definitions?: { term: string; arabic?: string; meaning: string; context?: string }[];
  comparisons?: { title?: string; headers: string[]; rows: string[][] }[];
  verified_references?: { kind: string; reference: string; detail?: string }[];
  revision_pack?: RevisionPack;
  key_takeaways?: string[];
  qa_list?: { question: string; answer: string }[];
  unclear_points?: string[];
}

export interface LectureNotes {
  id: number;
  lecture_id: number;
  ai_markdown: string;
  concise_markdown: string;
  structured_notes_json?: string;
  short_summary: string;
  personal_markdown: string;
  personal_explanations: string;
  personal_questions: string;
  personal_corrections: string;
  highlights: HighlightItem[];
  linked_lecture_ids: number[];
  ai_provider: string;
  ai_model: string;
  updated_at: string;
}

export interface Attachment {
  id: number;
  lecture_id: number;
  title: string;
  file_type: 'pdf' | 'audio' | 'link' | 'reference';
  file_path: string;
  url: string;
  created_at: string;
}

export interface Flashcard {
  id: number;
  lecture_id: number;
  front: string;
  back: string;
  topic: string;
  ease_factor: number;
  interval_days: number;
  repetitions: number;
  next_review_date: string;
  last_reviewed_at: string;
  created_at: string;
  lecture_title?: string;
  subject?: string;
  course?: string;
}

export interface VerifiedTafsirEntry {
  source: string;
  text: string;
}

export interface VerifiedQuranItem {
  type: 'quran';
  include?: boolean;
  quote_in_notes: string;
  reference: string;
  status: string;
  verified_arabic: string;
  verified_translation: string;
  tafsir_summary?: string;
  tafsirs?: VerifiedTafsirEntry[];
  asbab_nuzul?: string;
  source_url: string;
}

export interface VerifiedHadithItem {
  type: 'hadith';
  include?: boolean;
  quote_in_notes: string;
  reference: string;
  status: string;
  grading?: string;
  grading_scholar?: string;
  verified_text: string;
  source_title: string;
  source_url: string;
}

export interface VerifiedSalafItem {
  type: 'salaf_tafsir';
  include?: boolean;
  quote_in_notes: string;
  reference: string;
  status: string;
  verified_text: string;
  source_title: string;
  source_url: string;
}

export interface VerifiedEvidence {
  quran?: VerifiedQuranItem[];
  hadith?: VerifiedHadithItem[];
  salaf_tafsir?: VerifiedSalafItem[];
}

export interface LectureDetailResponse {
  lecture: Lecture;
  transcript: TranscriptSegment[];
  notes: LectureNotes;
  attachments: Attachment[];
  flashcards: Flashcard[];
  intelligence?: TranscriptionIntelligence;
  verified_evidence?: VerifiedEvidence;
}

export interface PlaylistPreview {
  youtube_playlist_id: string;
  title: string;
  channel: string;
  url: string;
  videos: {
    youtube_video_id: string;
    url: string;
    title: string;
    channel: string;
    duration_seconds: number;
    thumbnail_url: string;
    already_imported: boolean;
    existing_lecture_id?: number;
    playlist_index?: number;
    upload_date?: string;
  }[];
}

/** Keys never leave the server. The page only learns whether one is set. */
export interface KeyFacts {
  key_set: boolean;
  key_hint: string;
  key_source: '' | 'saved' | 'environment';
}

export interface ProviderConfig extends Partial<KeyFacts> {
  label?: string;
  /** Only ever sent, never received. Leave out to keep the saved key. */
  api_key?: string;
  model?: string;
  base_url?: string;
}

export interface McpServerConfig extends Partial<KeyFacts> {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  /** Only ever sent, never received. */
  api_key?: string;
  clear_key?: boolean;
}

export interface FontPreferences {
  // English (LTR)
  main_heading: string;
  sub_heading: string;
  body_text: string;
  reference_text: string;
  exam_en_heading: string;
  exam_en_prompt: string;
  exam_en_options: string;
  exam_en_explanation: string;
  exam_en_size: string;
  // Urdu (RTL)
  urdu_heading: string;
  urdu_body: string;
  urdu_translation: string;
  urdu_reference: string;
  exam_ur_heading: string;
  exam_ur_prompt: string;
  exam_ur_options: string;
  exam_ur_explanation: string;
  exam_ur_size: string;
  // Roman Urdu (LTR)
  roman_urdu_body: string;
  roman_urdu_reference: string;
  exam_ru_heading: string;
  exam_ru_prompt: string;
  exam_ru_options: string;
  exam_ru_explanation: string;
  exam_ru_size: string;
  // Arabic (RTL)
  quran_arabic: string;
  hadith_arabic: string;
  arabic_body: string;
  arabic_reference: string;
  books_arabic: string;
  matn_arabic: string;
  exam_ar_heading: string;
  exam_ar_prompt: string;
  exam_ar_options: string;
  exam_ar_explanation: string;
  exam_ar_size: string;
}

export interface McpFeaturesConfig {
  include_asbab: boolean;
  multi_tafsir: boolean;
  hadith_grading: boolean;
  classical_citations: boolean;
  use_cached_evidence: boolean;
}

export interface NotePrefs {
  depth: 'brief' | 'standard' | 'exhaustive';
  level: 'beginner' | 'intermediate' | 'advanced';
  style: 'bullets' | 'balanced' | 'paragraphs';
  takeaways: number;
  questions: number;
  definitions: boolean;
  comparisons: boolean;
  practical_lessons: boolean;
  memorise: boolean;
  mindmap: boolean;
  timestamps: boolean;
  completeness_check: boolean;
  extra: string;
}

export interface AppSettings {
  note_prefs?: NotePrefs;
  setup_completed?: boolean;
  active_provider: string;
  providers: Record<string, ProviderConfig>;
  daily_target_minutes: number;
  daily_target_cards: number;
  default_output_language: OutputLanguage;
  obsidian_vault_path: string;
  mcp_server_url: string;
  /** Only ever sent, never received. */
  mcp_api_key?: string;
  mcp_api_key_set?: boolean;
  image_reading?: string;
  mcp_personal_notes?: string;
  appearance?: Record<string, string>;
  setup_progress?: Record<string, 'done' | 'skipped'>;
  mcp_servers: McpServerConfig[];
  mcp_features?: McpFeaturesConfig;
  font_preferences?: FontPreferences;
  detailed_prompt_template?: string;
  concise_prompt_template?: string;
  default_detailed_prompt?: string;
  default_concise_prompt?: string;
  lang_rules?: Record<string, string>;
  default_lang_rules?: Record<string, string>;
}

export interface UserAccount {
  id: number;
  email: string;
  name: string;
  created_at?: string;
}

export interface StudyPlanTask {
  title: string;
  lecture_id: number | null;
  minutes: number;
  type?: 'lecture' | 'revision' | 'quiz';
  done: boolean;
}

export interface StudyPlanDay {
  day: number;
  date?: string;
  label: string;
  focus: string;
  tasks: StudyPlanTask[];
}

export interface StudyPlan {
  id: number;
  title: string;
  course: string;
  deadline: string;
  daily_minutes: number;
  days: StudyPlanDay[];
  created_at: string;
  updated_at: string;
}

export interface HeatmapDay {
  date: string;
  minutes: number;
  count: number;
}

export interface ProgressDashboard {
  targets: {
    daily_minutes: number;
    daily_cards: number;
    today_minutes: number;
    today_cards: number;
  };
  summary: {
    total_lectures: number;
    completed_lectures: number;
    total_flashcards: number;
    due_flashcards: number;
  };
  streaks?: {
    current: number;
    longest: number;
  };
  heatmap?: HeatmapDay[];
  weekly_report: {
    date: string;
    day: string;
    minutes: number;
    cards: number;
  }[];
  course_completion: {
    course: string;
    subject: string;
    total: number;
    completed: number;
  }[];
  resume_lecture: Lecture | null;
  revision_history: {
    id: number;
    lecture_id: number | null;
    lecture_title: string | null;
    activity_type: string;
    details: string;
    duration_minutes: number;
    created_at: string;
  }[];
}
