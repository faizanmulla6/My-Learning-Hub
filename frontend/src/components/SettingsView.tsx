import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Activity,
  BookOpen,
  Bot,
  FileCode2,
  Loader2,
  PlugZap,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Cpu,
  Trash2,
  Type,
} from 'lucide-react';
import { api } from '../api';
import { AssistantPanel } from '../assistant/AssistantPanel';
import { DockPicker } from '../settings/DockPicker';
import { LibraryAccess } from '../settings/LibraryAccess';
import { SystemSection } from '../settings/SystemSection';
import { go } from '../navigation/route';
import { classicSection, SECTION_ADDRESS } from '../settings/classic-sections';
import { changedFields, type Draft } from '../settings/draft';
import { changeSettings, flushSettings, useSettings as useSettingsStore } from '../settings/settings-store';
import { type ApiError, asApiError } from '../http';
import { ErrorNotice } from '../ui/Notice';
import { TranscriptionPanel } from '../transcription/TranscriptionPanel';
import { ClassicThemePicker } from './ClassicThemePicker';
import { BackupPanel } from './BackupPanel';
import { UiModePicker } from '../settings/UiModePicker';
import {
  DEFAULT_FONT_PREFERENCES,
  EXAM_SIZE_OPTIONS,
  LATIN_FONT_OPTIONS,
  QURAN_ARABIC_FONT_OPTIONS,
  URDU_FONT_OPTIONS,
  applyFontPreferences,
} from '../fontPrefs';
import { NotesSettings } from './NotesSettings';
import { READER_THEMES, getStoredReaderTheme, setStoredReaderTheme, type ReaderThemeId } from '../readerTheme';
import type { AppSettings, FontPreferences, McpServerConfig, OutputLanguage } from '../types';

interface Props {
  initialSection?: string;
  onSaved?: (settings: AppSettings) => void;
  onDataReset?: () => void;
  onRunSetup?: () => void;
}

export function SettingsView({ initialSection, onSaved, onDataReset, onRunSetup }: Props) {
  // The store has what is saved. The draft has only what was edited here and still needs Save.
  const { settings: storeSettings } = useSettingsStore();
  const [draft, setDraft] = useState<Draft>({});
  const settings: AppSettings | null = storeSettings && { ...storeSettings, ...draft };
  const dirty = Object.keys(draft).length > 0;
  const setSettings = (update: (prev: AppSettings | null) => AppSettings | null) =>
    setDraft((prev) => {
      if (!storeSettings) return prev;
      const shown = { ...storeSettings, ...prev };
      return { ...prev, ...changedFields(shown, update(shown) ?? shown) };
    });
  // The address decides the tab, so links, Back and the interface switch all land in the right place.
  const section = classicSection(initialSection);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [saveError, setSaveError] = useState<ApiError | null>(null);

  const [mcpTesting, setMcpTesting] = useState<string | null>(null);
  const [mcpStatus, setMcpStatus] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [syncingObsidian, setSyncingObsidian] = useState(false);
  const [obsidianSyncMsg, setObsidianSyncMsg] = useState('');
  const [selectedLangRule, setSelectedLangRule] = useState<OutputLanguage>('English');
  const [selectedFontLang, setSelectedFontLang] = useState<'all' | 'en' | 'ur' | 'ru' | 'ar'>('en');

  // Reloading, closing or switching interface would drop the draft, so let the browser ask first.
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);

  if (!settings) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading Settings...
      </div>
    );
  }

  /** Returns whether everything reached the server. */
  const handleSave = async (): Promise<boolean> => {
    const sent = draft;
    setSaving(true);
    setSaveError(null);
    try {
      if (dirty) changeSettings(sent);
      await flushSettings();
      // Synchronous, so the "leave page?" question is gone before a caller goes on to leave.
      flushSync(() => setDraft((now) => changedFields(sent, now)));
      onSaved?.(settings);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
      return true;
    } catch (error) {
      setSaveError(asApiError(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveBeforeSwitch = async () => {
    if (!dirty) return true;
    return window.confirm('Some settings are not saved yet. Save them and switch?') && handleSave();
  };

  const autoSaveTab = section === 'providers' || section === 'system' || section === 'claude';

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Settings
          </h1>
        </div>

        {(!autoSaveTab || dirty) && (
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {!dirty && savedToast ? 'Settings saved' : 'Save settings'}
          </button>
        )}
      </div>
      {saveError && <ErrorNotice error={saveError} />}

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
        {([
          { id: 'providers', label: 'AI providers', icon: Cpu },
          { id: 'notes', label: 'Notes settings', icon: SlidersHorizontal },
          { id: 'prompts', label: 'Note prompts', icon: FileCode2 },
          { id: 'fonts', label: 'Fonts and appearance', icon: Type },
          { id: 'study', label: 'Study, files and backup', icon: BookOpen },
          { id: 'system', label: 'System and audio', icon: Activity },
          { id: 'mcp', label: 'MCP verification', icon: PlugZap },
          { id: 'claude', label: 'Claude access', icon: Bot },
        ] as const).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              aria-current={section === t.id ? 'page' : undefined}
              onClick={() => go('settings', SECTION_ADDRESS[t.id])}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                section === t.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* SECTION 1: AI PROVIDERS (PR #1 Multi-Provider System) */}
      {section === 'providers' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <AssistantPanel />
        </div>
      )}

      {/* SECTION: SYSTEM CHECK & AUDIO TRANSCRIPTION (PR #1) */}
      {section === 'system' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <SystemSection onRunSetup={onRunSetup ?? (() => {})} />
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <TranscriptionPanel />
          </div>
        </div>
      )}

      {/* SECTION: CLAUDE DESKTOP / CODE READ-ONLY MCP ACCESS (PR #1) */}
      {section === 'claude' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <LibraryAccess settings={storeSettings || settings} />
        </div>
      )}

      {section === 'notes' && (
        <NotesSettings
          value={settings.note_prefs}
          onChange={(note_prefs) => setSettings((prev) => (prev ? { ...prev, note_prefs } : prev))}
        />
      )}

      {/* SECTION 2: EDITABLE NOTE PROMPT TEMPLATES */}
      {section === 'prompts' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Detailed notes prompt
                </h3>
                <p className="text-xs text-slate-500">
                  Used when &ldquo;Use 8-section academic format&rdquo; is on.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) =>
                    prev
                      ? {
                          ...prev,
                          detailed_prompt_template: prev.default_detailed_prompt || '',
                        }
                      : prev
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to default
              </button>
            </div>
            <textarea
              rows={14}
              value={settings.detailed_prompt_template || ''}
              onChange={(e) =>
                setSettings((prev) =>
                  prev ? { ...prev, detailed_prompt_template: e.target.value } : prev
                )
              }
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3.5 font-mono-ts text-xs leading-relaxed focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Concise notes prompt
                </h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) =>
                    prev
                      ? {
                          ...prev,
                          concise_prompt_template: prev.default_concise_prompt || '',
                        }
                      : prev
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to default
              </button>
            </div>
            <textarea
              rows={14}
              value={settings.concise_prompt_template || ''}
              onChange={(e) =>
                setSettings((prev) =>
                  prev ? { ...prev, concise_prompt_template: e.target.value } : prev
                )
              }
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3.5 font-mono-ts text-xs leading-relaxed focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Instructions for each language
                </h3>
                <p className="text-xs text-slate-500">
                  Added to both prompts when you write notes in that language.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSettings((prev) => {
                    if (!prev) return prev;
                    return {
                      ...prev,
                      lang_rules: {
                        ...(prev.lang_rules || {}),
                        [selectedLangRule]:
                          prev.default_lang_rules?.[selectedLangRule] || '',
                      },
                    };
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset {selectedLangRule}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {(['English', 'Urdu', 'Roman Urdu', 'Arabic'] as OutputLanguage[]).map((lg) => (
                <button
                  key={lg}
                  type="button"
                  onClick={() => setSelectedLangRule(lg)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    selectedLangRule === lg
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {lg}
                </button>
              ))}
            </div>

            <textarea
              rows={7}
              value={settings.lang_rules?.[selectedLangRule] || ''}
              onChange={(e) =>
                setSettings((prev) =>
                  prev
                    ? {
                        ...prev,
                        lang_rules: {
                          ...(prev.lang_rules || {}),
                          [selectedLangRule]: e.target.value,
                        },
                      }
                    : prev
                )
              }
              className="w-full rounded-xl border border-slate-300 bg-slate-50/50 p-3.5 font-mono-ts text-xs leading-relaxed focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* SECTION 3: STUDY TARGETS, OBSIDIAN & BACKUP */}
      {section === 'study' && (
        <div className="space-y-5">
          <BackupPanel />
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Minutes to study each day
              </label>
              <input
                type="number"
                min={5}
                max={480}
                value={settings.daily_target_minutes}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, daily_target_minutes: Number(e.target.value) || 30 } : prev
                  )
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Flashcards to study each day
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={settings.daily_target_cards}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev ? { ...prev, daily_target_cards: Number(e.target.value) || 15 } : prev
                  )
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Notes language
              </label>
              <select
                value={settings.default_output_language}
                onChange={(e) =>
                  setSettings((prev) =>
                    prev
                      ? { ...prev, default_output_language: e.target.value as OutputLanguage }
                      : prev
                  )
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              >
                <option value="English">English</option>
                <option value="Urdu">Urdu (اردو)</option>
                <option value="Roman Urdu">Roman Urdu</option>
                <option value="Arabic">Arabic (العربية)</option>
              </select>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Obsidian vault folder
            </label>
            <input
              type="text"
              value={settings.obsidian_vault_path || ''}
              onChange={(e) =>
                setSettings((prev) =>
                  prev ? { ...prev, obsidian_vault_path: e.target.value } : prev
                )
              }
              placeholder="e.g. D:\ObsidianVault"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono-ts focus:border-blue-500 focus:outline-none"
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={syncingObsidian || !settings.obsidian_vault_path?.trim()}
                onClick={async () => {
                  setSyncingObsidian(true);
                  setObsidianSyncMsg('');
                  try {
                    const res = await api.syncAllToObsidian(settings.obsidian_vault_path);
                    setObsidianSyncMsg(`Synced ${res.synced} lecture notes to ${res.vault_path}`);
                  } catch (err) {
                    setObsidianSyncMsg((err as Error).message);
                  } finally {
                    setSyncingObsidian(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                {syncingObsidian ? 'Copying...' : 'Copy all notes to Obsidian'}
              </button>
              {obsidianSyncMsg && (
                <span className="text-xs text-slate-600">{obsidianSyncMsg}</span>
              )}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Delete study data</h3>
                <p className="text-xs text-slate-500">
                  Deletes every lecture, transcript, note, flashcard and uploaded file. Settings, keys and prompts are kept.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {resetDone && (
                  <span className="text-xs font-semibold text-emerald-700">
                    Study data deleted.
                  </span>
                )}
                {confirmReset ? (
                  <>
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={async () => {
                        setResetting(true);
                        try {
                          await api.resetStudyData();
                          setConfirmReset(false);
                          setResetDone(true);
                          onDataReset?.();
                          setTimeout(() => setResetDone(false), 3000);
                        } finally {
                          setResetting(false);
                        }
                      }}
                      className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                    >
                      {resetting ? 'Deleting...' : 'Delete all study data'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete study data
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* SECTION: FONTS & LANGUAGES */}
      {section === 'fonts' && (() => {
        const fp: FontPreferences = {
          ...DEFAULT_FONT_PREFERENCES,
          ...(settings.font_preferences || {}),
        };
        const setFont = (key: keyof FontPreferences, value: string) => {
          const next = { ...fp, [key]: value };
          setSettings((prev) => (prev ? { ...prev, font_preferences: next } : prev));
          applyFontPreferences(next);
        };

        type FontFieldDef = {
          key: keyof FontPreferences;
          label: string;
          desc: string;
          kind: 'font' | 'size';
          options: { value: string; label: string }[];
          sample?: { text: string; dir?: 'rtl' | 'ltr'; lang?: string };
        };

        const toFontOpts = (list: string[]) => list.map((x) => ({ value: x, label: x }));

        const langGroups: {
          id: 'en' | 'ur' | 'ru' | 'ar';
          label: string;
          nativeLabel: string;
          notesFields: FontFieldDef[];
          examFields: FontFieldDef[];
        }[] = [
          {
            id: 'en',
            label: 'English',
            nativeLabel: 'English',
            notesFields: [
              {
                key: 'main_heading',
                label: 'Main headings',
                desc: 'Lecture titles & major section headings',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: '1. Overview & Objectives', dir: 'ltr' },
              },
              {
                key: 'sub_heading',
                label: 'Subheadings',
                desc: 'Subtopics, card titles & sub-sections',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: '1.1 Core Principles of Tawheed', dir: 'ltr' },
              },
              {
                key: 'body_text',
                label: 'Notes and app text',
                desc: 'General prose, lists, tables & study cards',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Knowledge must precede speech and righteous action.', dir: 'ltr' },
              },
              {
                key: 'reference_text',
                label: 'References',
                desc: 'English citation lines, tags & chips',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: '[Surah Al-Asr 103:1–3 · Verified]', dir: 'ltr' },
              },
            ],
            examFields: [
              {
                key: 'exam_en_heading',
                label: 'Headings and topics',
                desc: 'Exam title, score banner & module headings',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Comprehensive Mastery Exam', dir: 'ltr' },
              },
              {
                key: 'exam_en_prompt',
                label: 'Questions',
                desc: 'Question stem shown on every English exam card',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Which four matters are obligatory to learn?', dir: 'ltr' },
              },
              {
                key: 'exam_en_options',
                label: 'Answers',
                desc: 'MCQ buttons, word bank chips, match pairs & text box',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Knowledge, Action, Da’wah, Patience', dir: 'ltr' },
              },
              {
                key: 'exam_en_explanation',
                label: 'Explanations and feedback',
                desc: 'Revealed answers, explanations & AI Study Diagnosis',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Strong grasp of foundational proofs.', dir: 'ltr' },
              },
              {
                key: 'exam_en_size',
                label: 'Text size',
                desc: 'Base font size for English exam questions & explanations',
                kind: 'size',
                options: EXAM_SIZE_OPTIONS.filter((o) => Number(o.value) <= 1.25),
              },
            ],
          },
          {
            id: 'ur',
            label: 'Urdu',
            nativeLabel: 'اردو',
            notesFields: [
              {
                key: 'urdu_heading',
                label: 'Headings',
                desc: 'Titles, section banners & sub-headings in Urdu notes',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'اہم حقائق، حوالہ جات اور تصدیق شدہ حوالے', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'urdu_body',
                label: 'Notes',
                desc: 'Main paragraphs, lists, tables & Q&A in Urdu',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'علم، عمل، دعوت اور صبر دین کی بنیادی باتیں ہیں۔', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'urdu_translation',
                label: 'Ayah and hadith translations',
                desc: 'Translation lines underneath Quran & Hadith Arabic quotes',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'اور تمہارے رب نے فرمایا: مجھے پکارو، میں تمہاری دعا قبول کروں گا۔', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'urdu_reference',
                label: 'References',
                desc: 'Prevents missing glyphs when Urdu text appears in Quran/Hadith references',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'سورۃ البقرہ، 2:229 — طلاق دو مرتبہ ہے کا حکم۔', dir: 'rtl', lang: 'ur' },
              },
            ],
            examFields: [
              {
                key: 'exam_ur_heading',
                label: 'Headings and topics',
                desc: 'Urdu topic labels & module headings in exams',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'توحید اور عبادت کی اقسام', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_prompt',
                label: 'Questions',
                desc: 'Urdu question text on every exam card',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'اس جملے میں ایک غلط لفظ کی نشاندہی کریں:', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_options',
                label: 'Answers',
                desc: 'MCQ buttons, fill-in-blank chips, match dropdowns & tiles',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'ارکانِ اسلام · ارکانِ ایمان · احسان', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_explanation',
                label: 'Explanations and feedback',
                desc: 'AI Study Diagnosis, strengths, topics to revise & explanations',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'علم کی اہمیت کے بارے میں درست فہم حاصل ہوا۔', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_size',
                label: 'Text size',
                desc: 'Base font size for Urdu exam prompts, options & AI feedback',
                kind: 'size',
                options: EXAM_SIZE_OPTIONS.filter((o) => Number(o.value) >= 0.95 && Number(o.value) <= 1.45),
              },
            ],
          },
          {
            id: 'ru',
            label: 'Roman Urdu',
            nativeLabel: 'Roman Urdu',
            notesFields: [
              {
                key: 'roman_urdu_body',
                label: 'Notes',
                desc: 'Paragraphs, lists & translations in Roman Urdu notes',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Ilm ke baghair amal durust nahi hota.', dir: 'ltr' },
              },
              {
                key: 'roman_urdu_reference',
                label: 'References',
                desc: 'Reference titles & details in Roman Urdu notes',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Surah Al-Baqarah 2:229 — Talaq ka hukm', dir: 'ltr' },
              },
            ],
            examFields: [
              {
                key: 'exam_ru_heading',
                label: 'Headings and topics',
                desc: 'Roman Urdu exam headings & topic chips',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Usool-e-Salasah Imtehan', dir: 'ltr' },
              },
              {
                key: 'exam_ru_prompt',
                label: 'Questions',
                desc: 'Question stems written in Roman Urdu',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Ibadat ki sab se ahem shart kya hai?', dir: 'ltr' },
              },
              {
                key: 'exam_ru_options',
                label: 'Answers',
                desc: 'MCQ buttons, word bank chips & text answers',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Ikhlas · Ittiba-e-Sunnat', dir: 'ltr' },
              },
              {
                key: 'exam_ru_explanation',
                label: 'Explanations and feedback',
                desc: 'Answer key explanations & AI study diagnosis',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Aap ka jawab bilkul durust hai.', dir: 'ltr' },
              },
              {
                key: 'exam_ru_size',
                label: 'Text size',
                desc: 'Base font size for Roman Urdu exam questions',
                kind: 'size',
                options: EXAM_SIZE_OPTIONS.filter((o) => Number(o.value) <= 1.25),
              },
            ],
          },
          {
            id: 'ar',
            label: 'Arabic',
            nativeLabel: 'العربية',
            notesFields: [
              {
                key: 'quran_arabic',
                label: 'Quran',
                desc: 'Pure Arabic Quranic verses only (never applied to Urdu summaries)',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'وَمَا خَلَقْتُ الْجِنَّ وَالْإِنسَ إِلَّا لِيَعْبُدُونِ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'hadith_arabic',
                label: 'Hadith and scholars’ quotes',
                desc: 'Pure Arabic Hadith matns & scholarly quotations',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'arabic_body',
                label: 'Notes and tafsir',
                desc: 'Arabic lecture prose, headings, definitions & tafsir passages',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'اعْلَمْ رَحِمَكَ اللَّهُ أَنَّهُ يَجِبُ عَلَيْنَا تَعَلُّمُ أَرْبَعِ مَسَائِلَ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'arabic_reference',
                label: 'References',
                desc: 'Pure Arabic reference titles & non-verse Arabic notes',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'صحيح البخاري، كتاب الإيمان', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'books_arabic',
                label: 'Books',
                desc: 'Dedicated font for classical book titles & reading pages',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'شرح العقيدة الطحاوية - عبد العزيز الراجحي', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'matn_arabic',
                label: 'Hifz and mutoon',
                desc: 'Dedicated font for memorization & timestamp-synced matn texts',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'الأُصُولُ الثَّلَاثَةُ الَّتِي يَجِبُ عَلَى الإِنْسَانِ مَعْرِفَتُهَا', dir: 'rtl', lang: 'ar' },
              },
            ],
            examFields: [
              {
                key: 'exam_ar_heading',
                label: 'Headings and topics',
                desc: 'Arabic module titles & topic labels in exams',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'الأُصُولُ الثَّلَاثَةُ وَأَدِلَّتُهَا', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_prompt',
                label: 'Questions, and Arabic quotes in any exam',
                desc: 'Arabic exam stems & embedded Arabic quotes in any exam',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'مَا مَعْنَى الْحَنِيفِيَّةِ مِلَّةِ إِبْرَاهِيمَ؟', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_options',
                label: 'Answers',
                desc: 'Arabic MCQ options, tiles, word bank & error-spot tokens',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'إِفْرَادُ اللَّهِ بِالْعِبَادَةِ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_explanation',
                label: 'Explanations and feedback',
                desc: 'Arabic explanations, answer keys & AI diagnosis',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'التَّوْحِيدُ أَعْظَمُ مَا أَمَرَ اللَّهُ بِهِ.', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_size',
                label: 'Text size',
                desc: 'Base font size for Arabic exam prompts & options',
                kind: 'size',
                options: EXAM_SIZE_OPTIONS.filter((o) => Number(o.value) >= 1.12),
              },
            ],
          },
        ];

        const visibleGroups =
          selectedFontLang === 'all'
            ? langGroups
            : langGroups.filter((g) => g.id === selectedFontLang);

        const renderFieldCard = (f: FontFieldDef) => (
          <div
            key={f.key}
            className="space-y-2"
          >
            <label htmlFor={`font-${f.key}`} title={f.desc} className="block text-xs font-semibold text-slate-800">
              {f.label}
            </label>
            <select
              id={`font-${f.key}`}
              value={fp[f.key]}
              onChange={(e) => setFont(f.key, e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
            >
              {f.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {f.sample && (
              <div
                dir={f.sample.dir}
                lang={f.sample.lang}
                style={{
                  fontFamily:
                    f.sample.lang === 'ar'
                      ? `'${fp[f.key]}', 'Amiri', 'Noto Naskh Arabic', serif`
                      : f.sample.lang === 'ur'
                      ? `'${fp[f.key]}', 'Noto Naskh Arabic', serif`
                      : `'${fp[f.key]}', 'Plus Jakarta Sans', sans-serif`,
                  lineHeight: f.sample.dir === 'rtl' ? 1.95 : 1.5,
                  fontSize: f.sample.lang === 'ar' ? '1.15rem' : f.sample.lang === 'ur' ? '0.98rem' : '0.82rem',
                }}
                className="px-1 text-slate-700"
              >
                {f.sample.text}
              </div>
            )}
          </div>
        );

        return (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Interface</h3>
                <p className="text-xs text-slate-500">
                  Both use the same library, notes and settings.
                </p>
              </div>
              <UiModePicker beforeSwitch={saveBeforeSwitch} />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Navigation</h3>
              </div>
              <DockPicker />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Theme</h3>
                <p className="text-xs text-slate-500">
                  Changes straight away, and applies to Modern too.
                </p>
              </div>
              <ClassicThemePicker className="sm:grid-cols-2 lg:grid-cols-4" />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Book reader colours</h3>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {READER_THEMES.map((rt) => {
                  const active = getStoredReaderTheme() === rt.id;
                  return (
                    <button
                      key={rt.id}
                      type="button"
                      onClick={() => {
                        setStoredReaderTheme(rt.id as ReaderThemeId);
                        setSettings((prev) => (prev ? { ...prev } : prev));
                      }}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? 'border-blue-600 ring-2 ring-blue-600'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                      style={{ backgroundColor: rt.surface, color: rt.text }}
                    >
                      <div className="mb-1.5 flex items-center justify-between">
                        <span
                          className="h-3.5 w-3.5 rounded-full border border-slate-400/50"
                          style={{ backgroundColor: rt.accent }}
                        />
                        {active && (
                          <span className="text-[10px] font-bold" style={{ color: rt.accent }}>
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold">{rt.name}</div>
                      <div
                        dir="rtl"
                        className="mt-1 text-right text-sm"
                        style={{ fontFamily: 'var(--font-books-arabic)', color: rt.text }}
                      >
                        بِسْمِ اللَّهِ
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Language-Wise Font Preferences (Notes + Exams + Sizes) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Fonts for each language
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSettings((prev) =>
                      prev ? { ...prev, font_preferences: { ...DEFAULT_FONT_PREFERENCES } } : prev
                    );
                    applyFontPreferences(DEFAULT_FONT_PREFERENCES);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset fonts
                </button>
              </div>

              {/* Language Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
                {[
                  { id: 'en', label: 'English' },
                  { id: 'ur', label: 'Urdu (اردو)' },
                  { id: 'ru', label: 'Roman Urdu' },
                  { id: 'ar', label: 'Arabic (العربية)' },
                  { id: 'all', label: 'All languages' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedFontLang(tab.id as 'all' | 'en' | 'ur' | 'ru' | 'ar')}
                    className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition ${
                      selectedFontLang === tab.id
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Language Groups */}
              <div className="space-y-6">
                {visibleGroups.map((group) => (
                  <div key={group.id} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900">
                        {group.label}
                        {group.nativeLabel !== group.label ? ` (${group.nativeLabel})` : ''}
                      </h4>
                    </div>

                    {/* Notes & Reading */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-500">
                        Notes, books and quotes
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {group.notesFields.map(renderFieldCard)}
                      </div>
                    </div>

                    {/* Exams */}
                    <div className="space-y-2 border-t border-slate-200/70 pt-3">
                      <div className="text-xs font-bold text-slate-600">
                        Exams
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {group.examFields.map(renderFieldCard)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Preview Card (Notes + Exam) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <h4 className="text-sm font-bold text-slate-900">
                Preview
              </h4>

              <div className="study-prose rounded-xl border border-slate-200 bg-white p-5">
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
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="text-[11px] font-bold text-slate-500">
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

              <div className="ce-doc rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-3" dir="ltr">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="ce-badge rounded-md bg-slate-900 px-2 py-0.5 font-mono-ts font-bold text-white">Q01</span>
                  <span className="ce-badge rounded-full bg-blue-50 px-2.5 py-0.5 font-bold text-blue-700">MCQ</span>
                  <span className="ce-badge rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">Exam Preview</span>
                </div>
                {(selectedFontLang === 'en' || selectedFontLang === 'all') && (
                  <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3.5">
                    <p className="ce-prompt font-semibold text-slate-900">What are the four matters every Muslim must learn?</p>
                    <p className="ce-en-option text-slate-700">A) Knowledge, Action, Calling to it, Patience</p>
                    <p className="ce-explanation text-slate-600">AI Advice: Excellent recall of Surah Al-Asr and its proofs.</p>
                  </div>
                )}
                {(selectedFontLang === 'ur' || selectedFontLang === 'all') && (
                  <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3.5">
                    <p dir="rtl" lang="ur" className="ce-urdu-prompt font-semibold text-slate-900">اس جملے میں ایک غلط لفظ کی نشاندہی کریں:</p>
                    <p dir="rtl" lang="ur" className="ce-urdu text-slate-700">ارکانِ اسلام · ارکانِ ایمان · احسان</p>
                    <p dir="rtl" lang="ur" className="ce-explanation-ur text-slate-600">آپ نے زیادہ تر سوالات کے درست جواب دیے۔ کتاب کا ایک بار پھر مطالعہ کریں۔</p>
                  </div>
                )}
                {(selectedFontLang === 'ru' || selectedFontLang === 'all') && (
                  <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3.5 ce-roman">
                    <p className="ce-prompt font-semibold text-slate-900">Tawheed ki sab se ahem qism kaun si hai?</p>
                    <p className="ce-ru-option text-slate-700">A) Tawheed al-Uluhiyyah · B) Tawheed al-Rububiyyah</p>
                    <p className="ce-explanation text-slate-600">AI Advice: Aap ke buniyadi concepts bilkul clear hain.</p>
                  </div>
                )}
                {(selectedFontLang === 'ar' || selectedFontLang === 'all') && (
                  <div className="space-y-1.5 rounded-lg border border-slate-200 bg-white p-3.5">
                    <p dir="rtl" lang="ar" className="ce-arabic-prompt text-slate-900">مَا أَعْظَمُ مَا أَمَرَ اللَّهُ بِهِ؟</p>
                    <p dir="rtl" lang="ar" className="ce-arabic-option text-slate-700">التَّوْحِيدُ: إِفْرَادُ اللَّهِ بِالْعِبَادَةِ</p>
                    <p dir="rtl" lang="ar" className="ce-explanation-ar text-slate-600">أَحْسَنْتَ! هَذَا هُوَ أَصْلُ الدِّينِ الَّذِي خَلَقَ اللَّهُ الْخَلْقَ لِأَجْلِهِ.</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* SECTION 4: MCP SERVERS */}
      {section === 'mcp' && (
        <div className="space-y-5">
          {/* MCP Verification Features Toggles */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Checks to run</h3>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {[
                {
                  key: 'include_asbab' as const,
                  title: 'Ayat and Asbab al-Nuzul',
                  desc: 'Adds why an ayah was revealed, from Dalail.ai.',
                },
                {
                  key: 'multi_tafsir' as const,
                  title: 'Compare tafsirs',
                  desc: 'Shows Dalail.ai and Tafsir.net side by side.',
                },
                {
                  key: 'hadith_grading' as const,
                  title: 'Hadith gradings',
                  desc: 'Shows the grading and the scholar who gave it.',
                },
                {
                  key: 'classical_citations' as const,
                  title: 'Classical books and Salaf citations',
                  desc: 'Checks quotes against Khizanat Al-Maarif and Qaf.ai.',
                },
                {
                  key: 'use_cached_evidence' as const,
                  title: 'Reuse saved evidence',
                  desc: 'Uses what you approved in the Evidence tab and sends no new requests.',
                },
              ].map((feat) => {
                const currentFeats = settings.mcp_features || {
                  include_asbab: true,
                  multi_tafsir: true,
                  hadith_grading: true,
                  classical_citations: true,
                  use_cached_evidence: true,
                };
                const enabled = currentFeats[feat.key] !== false;
                return (
                  <label
                    key={feat.key}
                    className="flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) =>
                        setSettings((prev) =>
                          prev
                            ? {
                                ...prev,
                                mcp_features: {
                                  include_asbab: currentFeats.include_asbab !== false,
                                  multi_tafsir: currentFeats.multi_tafsir !== false,
                                  hadith_grading: currentFeats.hadith_grading !== false,
                                  classical_citations: currentFeats.classical_citations !== false,
                                  use_cached_evidence: currentFeats.use_cached_evidence !== false,
                                  [feat.key]: e.target.checked,
                                },
                              }
                            : prev
                        )
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{feat.title}</div>
                      <div className="text-[11px] text-slate-500">{feat.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">MCP servers</h3>
              <p className="text-xs text-slate-500">
                Used for a lecture’s Libraries tab and for cross-checking Quran and hadith.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setSettings((prev) =>
                  prev
                    ? {
                        ...prev,
                        mcp_servers: [
                          ...(prev.mcp_servers || []),
                          {
                            id: `mcp-${Date.now()}`,
                            name: 'New server',
                            url: '',
                            api_key: '',
                            enabled: true,
                          },
                        ],
                      }
                    : prev
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-white px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add server
            </button>
          </div>

          <div className="space-y-3">
            {(settings.mcp_servers || []).map((srv, idx) => {
              const status = mcpStatus[srv.id];
              const updateSrv = (patch: Partial<McpServerConfig>) => {
                setSettings((prev) => {
                  if (!prev) return prev;
                  const next = [...(prev.mcp_servers || [])];
                  next[idx] = { ...next[idx], ...patch };
                  return { ...prev, mcp_servers: next };
                });
              };
              return (
                <div
                  key={srv.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="checkbox"
                        checked={srv.enabled}
                        onChange={(e) => updateSrv({ enabled: e.target.checked })}
                        aria-label={`Use ${srv.name}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <input
                        type="text"
                        value={srv.name}
                        onChange={(e) => updateSrv({ name: e.target.value })}
                        aria-label="Server name"
                        placeholder="Server name"
                        className="flex-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) =>
                          prev
                            ? {
                                ...prev,
                                mcp_servers: (prev.mcp_servers || []).filter(
                                  (s) => s.id !== srv.id
                                ),
                              }
                            : prev
                        )
                      }
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Remove server"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="url"
                      value={srv.url}
                      onChange={(e) => updateSrv({ url: e.target.value })}
                      aria-label="Server address"
                      placeholder="https://..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono-ts focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type="password"
                      aria-label="Key"
                      value={srv.api_key || ''}
                      onChange={(e) => updateSrv({ api_key: e.target.value })}
                      placeholder={srv.key_set ? 'A key is saved. Paste a new one to replace it' : 'Key, if it needs one'}
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono-ts focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={mcpTesting === srv.id || !srv.url.trim()}
                      onClick={async () => {
                        setMcpTesting(srv.id);
                        try {
                          // The page never receives a saved key, so an unedited server is tested by id
                          // and the server adds the key. A key never follows an edited address.
                          const saved = storeSettings?.mcp_servers?.find((s) => s.id === srv.id);
                          const edited = Boolean(srv.api_key) || saved?.url !== srv.url;
                          const res = await api.listMcpTools(
                            edited ? { url: srv.url, api_key: srv.api_key } : { server_id: srv.id }
                          );
                          setMcpStatus((prev) => ({
                            ...prev,
                            [srv.id]: {
                              ok: true,
                              msg: `Connected (${res.tools.length} ${res.tools.length === 1 ? 'tool' : 'tools'})`,
                            },
                          }));
                        } catch (err) {
                          setMcpStatus((prev) => ({
                            ...prev,
                            [srv.id]: { ok: false, msg: (err as Error).message },
                          }));
                        } finally {
                          setMcpTesting(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                    >
                      <PlugZap className="h-3 w-3 text-blue-600" />
                      {mcpTesting === srv.id ? 'Testing...' : 'Test connection'}
                    </button>
                    {status && (
                      <span
                        className={`text-[11px] font-medium ${
                          status.ok ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {status.msg}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
