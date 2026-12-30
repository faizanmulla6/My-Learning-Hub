import type {
  AIFeatures,
  AppSettings,
  Attachment,
  ChatMessage,
  Flashcard,
  HighlightItem,
  Lecture,
  LectureDetailResponse,
  LectureNotes,
  OutputLanguage,
  PlaylistPreview,
  ProgressDashboard,
  ProviderConfig,
  QuizQuestion,
  StudyPlan,
  StudyPlanDay,
  TranscriptionIntelligence,
  TranscriptSegment,
  UserAccount,
  VerifiedEvidence,
} from './types';

const AUTH_TOKEN_KEY = 'mlh_auth_token';

export function getAuthToken(): string {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token: string): void {
  try {
    if (token) localStorage.setItem(AUTH_TOKEN_KEY, token);
    else localStorage.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options?.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Import
  importVideo: (payload: {
    url: string;
    subject: string;
    course: string;
    topic: string;
    output_language: OutputLanguage;
  }) =>
    request<{ duplicate: boolean; message?: string; lecture: Lecture }>(
      '/api/import/video',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  previewPlaylist: (url: string) =>
    request<PlaylistPreview>('/api/import/playlist/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),

  importPlaylist: (payload: {
    url: string;
    subject: string;
    course: string;
    output_language: OutputLanguage;
    selected_video_ids?: string[];
  }) =>
    request<{
      playlist: string;
      imported_count: number;
      skipped_count: number;
      imported: Lecture[];
    }>('/api/import/playlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  importLocalAudio: (payload: {
    files: File[];
    subject: string;
    course: string;
    topic: string;
    output_language: OutputLanguage;
  }) => {
    const fd = new FormData();
    for (const f of payload.files) {
      fd.append('files', f);
    }
    fd.append('subject', payload.subject);
    fd.append('course', payload.course);
    fd.append('topic', payload.topic);
    fd.append('output_language', payload.output_language);
    return request<{ course: string; imported_count: number; imported: Lecture[] }>(
      '/api/import/local-audio',
      { method: 'POST', body: fd }
    );
  },

  // Lectures & Library
  listLectures: (params?: {
    q?: string;
    subject?: string;
    course?: string;
    bookmarked?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.subject && params.subject !== 'All') sp.set('subject', params.subject);
    if (params?.course && params.course !== 'All') sp.set('course', params.course);
    if (params?.bookmarked) sp.set('bookmarked', '1');
    const qs = sp.toString();
    return request<Lecture[]>(`/api/lectures${qs ? `?${qs}` : ''}`);
  },

  getLectureDetail: (id: number) =>
    request<LectureDetailResponse>(`/api/lectures/${id}`),

  updateLecture: (id: number, patch: Partial<Lecture>) =>
    request<Lecture>(`/api/lectures/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),

  deleteLecture: (id: number) =>
    request<{ deleted: boolean }>(`/api/lectures/${id}`, { method: 'DELETE' }),

  renameCourse: (old_course: string, new_course: string, subject?: string) =>
    request<{ updated: number; course: string }>('/api/courses/rename', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ old_course, new_course, subject }),
    }),

  deleteCourse: (course: string) =>
    request<{ deleted: number; course: string }>('/api/courses', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ course }),
    }),

  getNotesLibrary: (params?: {
    q?: string;
    subject?: string;
    course?: string;
    bookmarked?: boolean;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.subject && params.subject !== 'All') sp.set('subject', params.subject);
    if (params?.course && params.course !== 'All') sp.set('course', params.course);
    if (params?.bookmarked) sp.set('bookmarked', '1');
    const qs = sp.toString();
    return request<{
      notes: {
        id: number;
        title: string;
        subject: string;
        course: string;
        channel: string;
        is_bookmarked: number;
        is_completed: number;
        output_language: string;
        has_detailed: boolean;
        has_concise: boolean;
        word_count: number;
        short_summary: string;
        ai_provider: string;
        ai_model: string;
        flashcard_count: number;
        updated_at: string;
        snippets: { source: string; text: string }[];
      }[];
      subjects: string[];
      courses: string[];
      transcript_only_matches: {
        lecture_id: number;
        title: string;
        subject: string;
        course: string;
        timestamp_str: string;
        text: string;
      }[];
    }>(`/api/notes-library${qs ? `?${qs}` : ''}`);
  },

  getTaxonomy: () =>
    request<{
      subjects: { subject: string; count: number }[];
      courses: { course: string; subject: string; count: number; completed: number }[];
      connections: {
        id: number;
        title: string;
        subject: string;
        course: string;
        linked_lecture_ids: number[];
        highlights: HighlightItem[];
      }[];
    }>('/api/library/taxonomy'),

  // Transcript
  extractTranscript: (id: number) =>
    request<{ spoken_language: string; transcript: TranscriptSegment[] }>(
      `/api/lectures/${id}/extract-transcript`,
      { method: 'POST' }
    ),

  updateTranscriptSegment: (segId: number, text: string) =>
    request<TranscriptSegment>(`/api/transcript-segments/${segId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    }),

  saveManualTranscript: (id: number, text: string, spoken_language = 'manual') =>
    request<{ spoken_language: string; transcript: TranscriptSegment[] }>(
      `/api/lectures/${id}/manual-transcript`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, spoken_language }),
      }
    ),

  clearTranscript: (id: number) =>
    request<{ cleared: boolean; transcript: TranscriptSegment[] }>(
      `/api/lectures/${id}/transcript`,
      { method: 'DELETE' }
    ),

  transcribeWithAssemblyAI: (
    id: number,
    payload: {
      file?: File;
      audio_url?: string;
      speaker_labels?: boolean;
      language?: string;
      ai_features?: AIFeatures;
    }
  ) => {
    if (payload.file) {
      const fd = new FormData();
      fd.append('file', payload.file);
      if (payload.speaker_labels) fd.append('speaker_labels', '1');
      if (payload.language) fd.append('language', payload.language);
      if (payload.ai_features) fd.append('ai_features', JSON.stringify(payload.ai_features));
      return request<{
        spoken_language: string;
        transcript: TranscriptSegment[];
        intelligence?: TranscriptionIntelligence;
      }>(`/api/lectures/${id}/transcribe-assemblyai`, { method: 'POST', body: fd });
    }
    return request<{
      spoken_language: string;
      transcript: TranscriptSegment[];
      intelligence?: TranscriptionIntelligence;
    }>(`/api/lectures/${id}/transcribe-assemblyai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audio_url: payload.audio_url,
        speaker_labels: !!payload.speaker_labels,
        language: payload.language || 'auto',
        ai_features: payload.ai_features || {},
      }),
    });
  },

  transcribeWithWhisper: (id: number, file?: File, model = 'base') => {
    if (file) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('model', model);
      return request<{ job_id: string }>(`/api/lectures/${id}/transcribe-whisper`, {
        method: 'POST',
        body: fd,
      });
    }
    return request<{ job_id: string }>(`/api/lectures/${id}/transcribe-whisper`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model }),
    });
  },

  getWhisperJobStatus: (jobId: string) =>
    request<{
      job_id: string;
      status: 'running' | 'done' | 'error';
      percent: number;
      eta_seconds: number | null;
      stage: string;
      error?: string;
      spoken_language?: string;
      transcript?: TranscriptSegment[];
    }>(`/api/whisper-jobs/${jobId}`),

  transcribeWithGemini: (id: number, file?: File) => {
    if (file) {
      const fd = new FormData();
      fd.append('file', file);
      return request<{ spoken_language: string; transcript: TranscriptSegment[] }>(
        `/api/lectures/${id}/transcribe-gemini`,
        { method: 'POST', body: fd }
      );
    }
    return request<{ spoken_language: string; transcript: TranscriptSegment[] }>(
      `/api/lectures/${id}/transcribe-gemini`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
    );
  },

  // AI Notes & Personal Notebook
  generateNotes: (
    id: number,
    output_language: OutputLanguage,
    include_personal_context = true,
    use_predefined_prompt = true,
    custom_instructions = '',
    verify_with_mcp = true,
    use_intelligence = true,
    use_structured_formatter = true,
    use_linked_resources = true
  ) =>
    request<{ notes: LectureNotes; status: string }>(
      `/api/lectures/${id}/generate-notes`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          output_language,
          include_personal_context,
          use_predefined_prompt,
          custom_instructions,
          verify_with_mcp,
          use_intelligence,
          use_structured_formatter,
        use_linked_resources,
        }),
      }
    ),

  generateConciseNotes: (id: number, output_language: OutputLanguage, use_linked_resources = true) =>
    request<{ notes: LectureNotes }>(
      `/api/lectures/${id}/generate-concise-notes`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ output_language, use_linked_resources }),
      }
    ),

  saveNotes: (id: number, payload: Partial<LectureNotes>) =>
    request<LectureNotes>(`/api/lectures/${id}/notes`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Attachments
  uploadAttachmentFile: async (id: number, file: File, title?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (title) fd.append('title', title);
    return request<Attachment>(`/api/lectures/${id}/attachments`, {
      method: 'POST',
      body: fd,
    });
  },

  addAttachmentLink: (
    id: number,
    payload: { title: string; url: string; file_type: 'link' | 'reference' }
  ) =>
    request<Attachment>(`/api/lectures/${id}/attachments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteAttachment: (attId: number) =>
    request<{ deleted: boolean }>(`/api/attachments/${attId}`, { method: 'DELETE' }),

  // Flashcards & Progress
  generateFlashcards: (id: number) =>
    request<Flashcard[]>(`/api/lectures/${id}/flashcards/generate`, {
      method: 'POST',
    }),

  createFlashcard: (
    id: number,
    payload: { front: string; back: string; topic: string }
  ) =>
    request<Flashcard>(`/api/lectures/${id}/flashcards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  listFlashcards: (dueOnly = false, course?: string) => {
    const sp = new URLSearchParams();
    if (dueOnly) sp.set('due', '1');
    if (course && course !== 'All') sp.set('course', course);
    const qs = sp.toString();
    return request<Flashcard[]>(`/api/flashcards${qs ? `?${qs}` : ''}`);
  },

  reviewFlashcard: (cardId: number, quality: number) =>
    request<Flashcard>(`/api/flashcards/${cardId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quality }),
    }),

  deleteFlashcard: (cardId: number) =>
    request<{ deleted: boolean }>(`/api/flashcards/${cardId}`, { method: 'DELETE' }),

  getProgressDashboard: () =>
    request<ProgressDashboard>('/api/progress/dashboard'),

  logStudyActivity: (payload: {
    lecture_id?: number;
    activity_type: string;
    details: string;
    duration_minutes: number;
  }) =>
    request<{ logged: boolean }>('/api/progress/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Settings
  getSettings: () => request<AppSettings>('/api/settings'),

  updateSettings: (payload: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  testProvider: (provider_key: string, provider_cfg: ProviderConfig) =>
    request<{ ok: boolean; reply?: string; error?: string }>(
      '/api/settings/test-provider',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider_key, provider_cfg }),
      }
    ),

  listModels: (provider_key: string, provider_cfg: ProviderConfig) =>
    request<{ models: string[] }>('/api/settings/list-models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_key, provider_cfg }),
    }),

  resetStudyData: () =>
    request<{ reset: boolean }>('/api/settings/reset-data', { method: 'POST' }),

  exportToObsidian: (lectureId: number, vault_path?: string) =>
    request<{ saved: boolean; path: string }>(
      `/api/lectures/${lectureId}/export-obsidian`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vault_path }),
      }
    ),

  syncAllToObsidian: (vault_path?: string) =>
    request<{ synced: number; vault_path: string }>('/api/obsidian/sync-all', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vault_path }),
    }),

  listMcpTools: (payload?: { server_id?: string; url?: string; api_key?: string }) =>
    request<{
      ok: boolean;
      tools: {
        name: string;
        description?: string;
        inputSchema?: Record<string, unknown>;
        server_id?: string;
        server_name?: string;
      }[];
      errors?: string[];
      error?: string;
    }>('/api/mcp/tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }),

  callMcpTool: (
    name: string,
    argumentsObj: Record<string, unknown> = {},
    server_id?: string
  ) =>
    request<{ ok: boolean; result: unknown; error?: string }>('/api/mcp/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, arguments: argumentsObj, server_id }),
    }),

  verifyReferences: (
    lectureId: number,
    source: 'detailed' | 'concise' | 'transcript' = 'detailed'
  ) =>
    request<VerifiedEvidence>(`/api/lectures/${lectureId}/verify-references`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source }),
    }),

  saveVerifiedEvidence: (lectureId: number, evidence: VerifiedEvidence) =>
    request<{ saved: boolean; verified_evidence: VerifiedEvidence }>(
      `/api/lectures/${lectureId}/verified-evidence`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(evidence),
      }
    ),

  generateQuiz: (lectureId: number, count = 8) =>
    request<{ questions: QuizQuestion[]; lecture_id: number }>(
      `/api/lectures/${lectureId}/quiz/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count }),
      }
    ),

  askLectureQuestion: (lectureId: number, question: string, history: ChatMessage[]) =>
    request<{ answer: string }>(`/api/lectures/${lectureId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history }),
    }),

  analyzeIntelligence: (lectureId: number) =>
    request<{ intelligence: TranscriptionIntelligence }>(
      `/api/lectures/${lectureId}/analyze-intelligence`,
      { method: 'POST' }
    ),

  // Auth (Optional multi-user Login / Sign Up)
  authMe: () =>
    request<{ authenticated: boolean; user: UserAccount | null }>('/api/auth/me'),

  authRegister: (payload: { name: string; email: string; password: string }) =>
    request<{ token: string; user: UserAccount }>('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  authLogin: (payload: { email: string; password: string }) =>
    request<{ token: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  authLogout: () =>
    request<{ logged_out: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Personalized AI Study Plan (#3)
  listStudyPlans: () => request<StudyPlan[]>('/api/study-plans'),

  addWeakAreas: (id: number) =>
    request<{ days: StudyPlan['days']; added: number; found: number }>(`/api/study-plans/${id}/weak-areas`, {
      method: 'POST',
    }),
  rescheduleStudyPlan: (id: number, study_days: number[], revision_every: number) =>
    request<{ id: number; days: StudyPlan['days'] }>(`/api/study-plans/${id}/reschedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ study_days, revision_every }),
    }),
  generateStudyPlan: (payload: {
    title: string;
    course: string;
    daily_minutes: number;
    deadline: string;
    mode?: 'smart' | 'ai';
    start_date?: string;
    study_days?: number[];
    revision_every?: number;
  }) =>
    request<StudyPlan & { warning?: string }>('/api/study-plans/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  toggleStudyPlanTask: (planId: number, day_index: number, task_index: number) =>
    request<{ id: number; days: StudyPlanDay[] }>(
      `/api/study-plans/${planId}/toggle-task`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ day_index, task_index }),
      }
    ),

  deleteStudyPlan: (planId: number) =>
    request<{ deleted: boolean }>(`/api/study-plans/${planId}`, { method: 'DELETE' }),

  // Scan Local Folder (#7)
  previewLocalFolder: (folder_path: string) =>
    request<{
      folder: string;
      total_files: number;
      courses: Record<
        string,
        { name: string; title: string; path: string; size_mb: number; is_video: boolean }[]
      >;
    }>('/api/import/scan-folder/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder_path }),
    }),

  importLocalFolder: (payload: {
    folder_path: string;
    subject: string;
    output_language: OutputLanguage;
  }) =>
    request<{ imported_count: number; skipped_count: number }>('/api/import/scan-folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
};
