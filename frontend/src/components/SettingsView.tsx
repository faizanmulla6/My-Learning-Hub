import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCode2,
  Loader2,
  PlugZap,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { api } from '../api';
import {
  DEFAULT_FONT_PREFERENCES,
  EXAM_SIZE_OPTIONS,
  LATIN_FONT_OPTIONS,
  QURAN_ARABIC_FONT_OPTIONS,
  URDU_FONT_OPTIONS,
  applyFontPreferences,
} from '../fontPrefs';
import { NotesSettings } from './NotesSettings';
import { UI_THEME_OPTIONS, applyUiTheme, getStoredUiTheme, type UiThemeId } from '../uiTheme';
import { READER_THEMES, getStoredReaderTheme, setStoredReaderTheme, type ReaderThemeId } from '../readerTheme';
import type { AppSettings, FontPreferences, McpServerConfig, OutputLanguage } from '../types';

interface Props {
  onSaved?: (settings: AppSettings) => void;
  onDataReset?: () => void;
}

const PROVIDER_ORDER = ['gemini', 'openai', 'groq', 'huggingface', 'openrouter', 'ollama', 'ollama_cloud', 'custom', 'assemblyai'];

const MODEL_SUGGESTIONS: Record<string, string[]> = {
  gemini: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'o3-mini'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
  huggingface: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct', 'mistralai/Mistral-7B-Instruct-v0.3'],
  openrouter: [
    'meta-llama/llama-3.3-70b-instruct:free',
    'google/gemma-3-27b-it:free',
    'deepseek/deepseek-chat-v3-0324:free',
  ],
  ollama: ['qwen2.5:7b', 'llama3.1', 'mistral', 'gemma3'],
  ollama_cloud: ['glm-5.3-flash', 'glm-5.4', 'kimi-k2.6', 'gemma4:31b'],
  custom: [],
  assemblyai: ['universal-2', 'best', 'nano'],
};

type SettingsSection = 'providers' | 'notes' | 'prompts' | 'fonts' | 'study' | 'mcp';

export function SettingsView({ onSaved, onDataReset }: Props) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [section, setSection] = useState<SettingsSection>('providers');
  const [selectedProvider, setSelectedProvider] = useState('gemini');
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const [testing, setTesting] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<string[]>([]);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const [mcpTesting, setMcpTesting] = useState<string | null>(null);
  const [mcpStatus, setMcpStatus] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [syncingObsidian, setSyncingObsidian] = useState(false);
  const [obsidianSyncMsg, setObsidianSyncMsg] = useState('');
  const [selectedLangRule, setSelectedLangRule] = useState<OutputLanguage>('English');
  const [selectedFontLang, setSelectedFontLang] = useState<'all' | 'en' | 'ur' | 'ru' | 'ar'>('en');

  useEffect(() => {
    api.getSettings().then((s) => {
      setSettings(s);
      setSelectedProvider(s.active_provider || 'gemini');
    });
  }, []);

  if (!settings) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Loading Settings...
      </div>
    );
  }

  const currentCfg = settings.providers[selectedProvider] || {
    label: selectedProvider,
    api_key: '',
    model: '',
    base_url: '',
  };

  const updateProviderField = (field: 'api_key' | 'model' | 'base_url', value: string) => {
    setSettings((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        providers: {
          ...prev.providers,
          [selectedProvider]: {
            ...currentCfg,
            [field]: value,
          },
        },
      };
    });
    setTestResult(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateSettings(settings);
      setSettings(updated);
      onSaved?.(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testProvider(selectedProvider, currentCfg);
      setTestResult({ ok: true, msg: res.reply || 'Connection successful.' });
    } catch (err) {
      setTestResult({ ok: false, msg: (err as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const handleFetchModels = async () => {
    setFetchingModels(true);
    setTestResult(null);
    try {
      const res = await api.listModels(selectedProvider, currentCfg);
      setFetchedModels(res.models);
      if (res.models.length > 0 && !res.models.includes(currentCfg.model)) {
        updateProviderField('model', res.models[0]);
      }
    } catch (err) {
      setTestResult({ ok: false, msg: (err as Error).message });
    } finally {
      setFetchingModels(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Settings & Integrations
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure AI providers, customize default note prompts, manage study targets, Obsidian Vault, and MCP servers.
          </p>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {savedToast ? 'All Changes Saved!' : 'Save Settings'}
        </button>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-1.5">
        {[
          { id: 'providers', label: 'AI Providers & Models', icon: Sparkles },
          { id: 'notes', label: 'Notes Settings', icon: SlidersHorizontal },
          { id: 'prompts', label: 'Note Prompt Templates', icon: FileCode2 },
          { id: 'fonts', label: 'Fonts & Languages', icon: Type },
          { id: 'study', label: 'Study Targets & Obsidian', icon: BookOpen },
          { id: 'mcp', label: `MCP Servers (${(settings.mcp_servers || []).length})`, icon: PlugZap },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setSection(t.id as SettingsSection)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                section === t.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* SECTION 1: AI PROVIDERS */}
      {section === 'providers' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-600">
              Select Provider to Configure
            </label>
            <div className="flex flex-wrap gap-2">
              {PROVIDER_ORDER.map((key) => {
                const p = settings.providers[key];
                if (!p) return null;
                const isSelected = selectedProvider === key;
                const isActive = settings.active_provider === key;
                return (
                  <button
                    key={key}
                    onClick={() => {
                      setSelectedProvider(key);
                      setFetchedModels([]);
                      setTestResult(null);
                    }}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{p.label}</span>
                    {isActive && (
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{currentCfg.label}</h3>
                <p className="text-xs text-slate-500">
                  {selectedProvider === 'ollama'
                    ? 'Runs locally via Ollama — no API key needed.'
                    : selectedProvider === 'assemblyai'
                    ? 'Used for speech-to-text transcription in Transcript Manager.'
                    : 'Keys are stored locally in your workspace SQLite database.'}
                </p>
              </div>
              {selectedProvider === 'assemblyai' ? (
                <span className="rounded-lg bg-indigo-100 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                  Transcription Service
                </span>
              ) : (
                settings.active_provider !== selectedProvider && (
                  <button
                    onClick={() =>
                      setSettings((prev) =>
                        prev ? { ...prev, active_provider: selectedProvider } : prev
                      )
                    }
                    className="rounded-lg border border-blue-600 bg-white px-3 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                  >
                    Set as Active Provider
                  </button>
                )
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">API Key</label>
                <div className="relative">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={currentCfg.api_key}
                    onChange={(e) => updateProviderField('api_key', e.target.value)}
                    placeholder={
                      selectedProvider === 'ollama' ? 'ollama (not required)' : 'Paste your API key'
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-sm focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700">Model ID</label>
                  <button
                    type="button"
                    onClick={handleFetchModels}
                    disabled={fetchingModels}
                    className="text-[11px] font-semibold text-blue-600 hover:underline disabled:opacity-60"
                  >
                    {fetchingModels ? 'Fetching...' : 'Fetch All Eligible Models'}
                  </button>
                </div>
                <input
                  type="text"
                  value={currentCfg.model}
                  onChange={(e) => updateProviderField('model', e.target.value)}
                  placeholder="e.g. gemini-2.5-flash"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
                {(fetchedModels.length > 0
                  ? fetchedModels
                  : MODEL_SUGGESTIONS[selectedProvider] || []
                ).length > 0 && (
                  <div className="mt-2 max-h-40 overflow-y-auto flex flex-wrap gap-1.5 pr-1">
                    {(fetchedModels.length > 0
                      ? fetchedModels
                      : MODEL_SUGGESTIONS[selectedProvider]
                    ).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateProviderField('model', m)}
                        className={`rounded border px-2 py-0.5 text-[11px] transition ${
                          currentCfg.model === m
                            ? 'border-blue-600 bg-blue-50 font-semibold text-blue-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-blue-400 hover:text-blue-600'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">API Base URL</label>
              <input
                type="text"
                value={currentCfg.base_url}
                onChange={(e) => updateProviderField('base_url', e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono-ts focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PlugZap className="h-3.5 w-3.5 text-blue-600" />
                )}
                Test Connection
              </button>

              {testResult && (
                <div
                  className={`flex items-center gap-1.5 text-xs font-medium ${
                    testResult.ok ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span className="max-w-lg truncate">{testResult.msg}</span>
                </div>
              )}
            </div>
          </div>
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
                  8-Section Detailed Academic Notes Prompt (Default)
                </h3>
                <p className="text-xs text-slate-500">
                  Edit the structure, headings, or rules used whenever &ldquo;Use 8-Section Academic Format&rdquo; is enabled.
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
                Reset to Default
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
                  Concise / Visual Revision Notes Prompt
                </h3>
                <p className="text-xs text-slate-500">
                  Edit the prompt used when generating Concise Revision Notes (Mermaid mind maps, MUST REMEMBER, Quick Sheet).
                </p>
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
                Reset to Default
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
                  Language Adaptation Rules (`build_prompt()`)
                </h3>
                <p className="text-xs text-slate-500">
                  Manually edit the per-language instructions appended by `build_prompt()` for English, Urdu, Roman Urdu, and Arabic.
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

      {/* SECTION 3: STUDY TARGETS & OBSIDIAN */}
      {section === 'study' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Daily Study Target (minutes)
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
                Daily Flashcard Target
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
                Default Notes Language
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
              Obsidian Vault Folder Path
            </label>
            <p className="mb-2 text-xs text-slate-500">
              Used by &ldquo;Save to Obsidian&rdquo; in Lecture Studio to export Markdown notes with YAML frontmatter and [[wikilinks]].
            </p>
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-800 hover:bg-purple-100 disabled:opacity-60"
              >
                {syncingObsidian ? 'Syncing...' : 'Sync All Notes to Obsidian'}
              </button>
              {obsidianSyncMsg && (
                <span className="text-xs font-medium text-purple-800">{obsidianSyncMsg}</span>
              )}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50/70 p-4">
              <div>
                <h3 className="text-sm font-bold text-rose-900">Reset Study Data</h3>
                <p className="text-xs text-rose-700">
                  Clears all imported lectures, playlists, transcripts, notes, flashcards, and uploaded files. Your API keys, prompt templates, and MCP servers are kept.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {resetDone && (
                  <span className="text-xs font-semibold text-emerald-700">
                    All study data cleared!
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
                      {resetting ? 'Clearing...' : 'Confirm Clear All Data'}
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
                    Reset Data
                  </button>
                )}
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
          usedIn: string;
          kind: 'font' | 'size';
          options: { value: string; label: string }[];
          sample?: { text: string; dir?: 'rtl' | 'ltr'; lang?: string };
        };

        const toFontOpts = (list: string[]) => list.map((x) => ({ value: x, label: x }));

        const langGroups: {
          id: 'en' | 'ur' | 'ru' | 'ar';
          label: string;
          nativeLabel: string;
          direction: 'LTR' | 'RTL';
          badgeClass: string;
          notesFields: FontFieldDef[];
          examFields: FontFieldDef[];
        }[] = [
          {
            id: 'en',
            label: 'English',
            nativeLabel: 'English',
            direction: 'LTR',
            badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
            notesFields: [
              {
                key: 'main_heading',
                label: 'Main Heading (H1 / H2)',
                desc: 'Lecture titles & major section headings',
                usedIn: 'Structured Notes, Markdown Notes, PDF Export',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: '1. Overview & Objectives', dir: 'ltr' },
              },
              {
                key: 'sub_heading',
                label: 'Sub Heading (H3)',
                desc: 'Subtopics, card titles & sub-sections',
                usedIn: 'Structured Notes, Markdown Notes, PDF Export',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: '1.1 Core Principles of Tawheed', dir: 'ltr' },
              },
              {
                key: 'body_text',
                label: 'Notes & App Body',
                desc: 'General prose, lists, tables & study cards',
                usedIn: 'App UI, Notes, Sources Hub (EN), Evidence Panel, Cross-Check, PDF',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Knowledge must precede speech and righteous action.', dir: 'ltr' },
              },
              {
                key: 'reference_text',
                label: 'References, Citations & Badges',
                desc: 'English citation lines, tags & chips',
                usedIn: 'References Section (EN), Quote Footers, Evidence & Cross-Check Badges, Exam Badges, PDF Headers/Footers',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: '[Surah Al-Asr 103:1–3 · Verified]', dir: 'ltr' },
              },
            ],
            examFields: [
              {
                key: 'exam_en_heading',
                label: 'Exam Heading & Topics',
                desc: 'Exam title, score banner & module headings',
                usedIn: 'Course Exam (EN)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Comprehensive Mastery Exam', dir: 'ltr' },
              },
              {
                key: 'exam_en_prompt',
                label: 'Exam Question Prompt',
                desc: 'Question stem shown on every English exam card',
                usedIn: 'Course Exam (EN)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Which four matters are obligatory to learn?', dir: 'ltr' },
              },
              {
                key: 'exam_en_options',
                label: 'Exam Options, Tiles & Inputs',
                desc: 'MCQ buttons, word bank chips, match pairs & text box',
                usedIn: 'Course Exam (EN)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Knowledge, Action, Da’wah, Patience', dir: 'ltr' },
              },
              {
                key: 'exam_en_explanation',
                label: 'Explanation, Answer Key & AI Feedback',
                desc: 'Revealed answers, explanations & AI Study Diagnosis',
                usedIn: 'Course Exam (EN)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Strong grasp of foundational proofs.', dir: 'ltr' },
              },
              {
                key: 'exam_en_size',
                label: 'English Exam Text Size',
                desc: 'Base font size for English exam questions & explanations',
                usedIn: 'Course Exam (EN)',
                kind: 'size',
                options: EXAM_SIZE_OPTIONS.filter((o) => Number(o.value) <= 1.25),
              },
            ],
          },
          {
            id: 'ur',
            label: 'Urdu',
            nativeLabel: 'اردو',
            direction: 'RTL',
            badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            notesFields: [
              {
                key: 'urdu_heading',
                label: 'Urdu Headings (H1 / H2 / H3)',
                desc: 'Titles, section banners & sub-headings in Urdu notes',
                usedIn: 'Structured Notes (Urdu), PDF Export',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'اہم حقائق، حوالہ جات اور تصدیق شدہ حوالے', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'urdu_body',
                label: 'Urdu Notes Body',
                desc: 'Main paragraphs, lists, tables & Q&A in Urdu',
                usedIn: 'Structured Notes (Urdu), Markdown (Urdu), HadeethEnc (UR), PDF Export',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'علم، عمل، دعوت اور صبر دین کی بنیادی باتیں ہیں۔', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'urdu_translation',
                label: 'Urdu Translations (Ayah / Hadith)',
                desc: 'Translation lines underneath Quran & Hadith Arabic quotes',
                usedIn: 'Quote Cards (Urdu), QuranEnc (UR), Hifz & Mutoon (UR), PDF Export',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'اور تمہارے رب نے فرمایا: مجھے پکارو، میں تمہاری دعا قبول کروں گا۔', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'urdu_reference',
                label: 'Urdu References & Citation Details',
                desc: 'Prevents missing glyphs when Urdu text appears in Quran/Hadith references',
                usedIn: 'References Section (Urdu titles & summaries), PDF Export',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'سورۃ البقرہ، 2:229 — طلاق دو مرتبہ ہے کا حکم۔', dir: 'rtl', lang: 'ur' },
              },
            ],
            examFields: [
              {
                key: 'exam_ur_heading',
                label: 'Exam Heading & Topics (Urdu)',
                desc: 'Urdu topic labels & module headings in exams',
                usedIn: 'Course Exam (UR)',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'توحید اور عبادت کی اقسام', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_prompt',
                label: 'Exam Question Prompt (Urdu)',
                desc: 'Urdu question text on every exam card',
                usedIn: 'Course Exam (UR)',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'اس جملے میں ایک غلط لفظ کی نشاندہی کریں:', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_options',
                label: 'Exam Options, Word Bank & Tiles (Urdu)',
                desc: 'MCQ buttons, fill-in-blank chips, match dropdowns & tiles',
                usedIn: 'Course Exam (UR)',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'ارکانِ اسلام · ارکانِ ایمان · احسان', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_explanation',
                label: 'Explanation, AI Feedback & Study Advice (Urdu)',
                desc: 'AI Study Diagnosis, strengths, topics to revise & explanations',
                usedIn: 'Course Exam (UR)',
                kind: 'font',
                options: toFontOpts(URDU_FONT_OPTIONS),
                sample: { text: 'علم کی اہمیت کے بارے میں درست فہم حاصل ہوا۔', dir: 'rtl', lang: 'ur' },
              },
              {
                key: 'exam_ur_size',
                label: 'Urdu Exam Text Size',
                desc: 'Base font size for Urdu exam prompts, options & AI feedback',
                usedIn: 'Course Exam (UR)',
                kind: 'size',
                options: EXAM_SIZE_OPTIONS.filter((o) => Number(o.value) >= 0.95 && Number(o.value) <= 1.45),
              },
            ],
          },
          {
            id: 'ru',
            label: 'Roman Urdu',
            nativeLabel: 'Roman Urdu',
            direction: 'LTR',
            badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
            notesFields: [
              {
                key: 'roman_urdu_body',
                label: 'Roman Urdu Notes Body',
                desc: 'Paragraphs, lists & translations in Roman Urdu notes',
                usedIn: 'Structured Notes (Roman Urdu), Quote Translations (RU), PDF Export',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Ilm ke baghair amal durust nahi hota.', dir: 'ltr' },
              },
              {
                key: 'roman_urdu_reference',
                label: 'Roman Urdu References & Citations',
                desc: 'Reference titles & details in Roman Urdu notes',
                usedIn: 'References Section (Roman Urdu), PDF Export',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Surah Al-Baqarah 2:229 — Talaq ka hukm', dir: 'ltr' },
              },
            ],
            examFields: [
              {
                key: 'exam_ru_heading',
                label: 'Exam Heading & Topics (Roman Urdu)',
                desc: 'Roman Urdu exam headings & topic chips',
                usedIn: 'Course Exam (Roman Urdu)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Usool-e-Salasah Imtehan', dir: 'ltr' },
              },
              {
                key: 'exam_ru_prompt',
                label: 'Exam Question Prompt (Roman Urdu)',
                desc: 'Question stems written in Roman Urdu',
                usedIn: 'Course Exam (Roman Urdu)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Ibadat ki sab se ahem shart kya hai?', dir: 'ltr' },
              },
              {
                key: 'exam_ru_options',
                label: 'Exam Options, Tiles & Inputs (Roman Urdu)',
                desc: 'MCQ buttons, word bank chips & text answers',
                usedIn: 'Course Exam (Roman Urdu)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Ikhlas · Ittiba-e-Sunnat', dir: 'ltr' },
              },
              {
                key: 'exam_ru_explanation',
                label: 'Explanation & AI Feedback (Roman Urdu)',
                desc: 'Answer key explanations & AI study diagnosis',
                usedIn: 'Course Exam (Roman Urdu)',
                kind: 'font',
                options: toFontOpts(LATIN_FONT_OPTIONS),
                sample: { text: 'Aap ka jawab bilkul durust hai.', dir: 'ltr' },
              },
              {
                key: 'exam_ru_size',
                label: 'Roman Urdu Exam Text Size',
                desc: 'Base font size for Roman Urdu exam questions',
                usedIn: 'Course Exam (Roman Urdu)',
                kind: 'size',
                options: EXAM_SIZE_OPTIONS.filter((o) => Number(o.value) <= 1.25),
              },
            ],
          },
          {
            id: 'ar',
            label: 'Arabic',
            nativeLabel: 'العربية',
            direction: 'RTL',
            badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
            notesFields: [
              {
                key: 'quran_arabic',
                label: 'Quran Ayat (Mushaf / Uthmani Script)',
                desc: 'Pure Arabic Quranic verses only (never applied to Urdu summaries)',
                usedIn: 'Quran Quote Cards, References (Arabic Ayat), QuranEnc, Evidence Panel, Cross-Check, PDF',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'وَمَا خَلَقْتُ الْجِنَّ وَالْإِنسَ إِلَّا لِيَعْبُدُونِ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'hadith_arabic',
                label: 'Hadith & Scholar Arabic Quotes',
                desc: 'Pure Arabic Hadith matns & scholarly quotations',
                usedIn: 'Hadith/Scholar Cards, References (Arabic Hadith), HadeethEnc (AR), Evidence Panel, Cross-Check, PDF',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'arabic_body',
                label: 'Arabic Notes & Tafsir Body',
                desc: 'Arabic lecture prose, headings, definitions & tafsir passages',
                usedIn: 'Structured Notes (Arabic), Definitions Arabic Column, Al-Sa’di & Dalail.ai Tafsir, Salaf Citations, PDF',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'اعْلَمْ رَحِمَكَ اللَّهُ أَنَّهُ يَجِبُ عَلَيْنَا تَعَلُّمُ أَرْبَعِ مَسَائِلَ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'arabic_reference',
                label: 'Arabic References & Citations',
                desc: 'Pure Arabic reference titles & non-verse Arabic notes',
                usedIn: 'References Section (Arabic titles & details), PDF Export',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'صحيح البخاري، كتاب الإيمان', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'books_arabic',
                label: 'Books Library & Shamela Reader',
                desc: 'Dedicated font for classical book titles & reading pages',
                usedIn: 'Books Library, Offline Shamela4 Reader, Shamela Live Search, Turath Theme Preview',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'شرح العقيدة الطحاوية - عبد العزيز الراجحي', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'matn_arabic',
                label: 'Hifz & Synced Mutoon Arabic',
                desc: 'Dedicated font for memorization & timestamp-synced matn texts',
                usedIn: 'Hifz & Mutoon Cards, Lecture Studio Synced Matn Panel',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'الأُصُولُ الثَّلَاثَةُ الَّتِي يَجِبُ عَلَى الإِنْسَانِ مَعْرِفَتُهَا', dir: 'rtl', lang: 'ar' },
              },
            ],
            examFields: [
              {
                key: 'exam_ar_heading',
                label: 'Exam Heading & Topics (Arabic)',
                desc: 'Arabic module titles & topic labels in exams',
                usedIn: 'Course Exam (AR)',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'الأُصُولُ الثَّلَاثَةُ وَأَدِلَّتُهَا', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_prompt',
                label: 'Exam Question Prompt & Arabic Quotes',
                desc: 'Arabic exam stems & embedded Arabic quotes in any exam',
                usedIn: 'Course Exam (AR & Inline Arabic)',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'مَا مَعْنَى الْحَنِيفِيَّةِ مِلَّةِ إِبْرَاهِيمَ؟', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_options',
                label: 'Exam Options, Word Bank & Tiles (Arabic)',
                desc: 'Arabic MCQ options, tiles, word bank & error-spot tokens',
                usedIn: 'Course Exam (AR)',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'إِفْرَادُ اللَّهِ بِالْعِبَادَةِ', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_explanation',
                label: 'Explanation, AI Feedback & Study Advice (Arabic)',
                desc: 'Arabic explanations, answer keys & AI diagnosis',
                usedIn: 'Course Exam (AR)',
                kind: 'font',
                options: toFontOpts(QURAN_ARABIC_FONT_OPTIONS),
                sample: { text: 'التَّوْحِيدُ أَعْظَمُ مَا أَمَرَ اللَّهُ بِهِ.', dir: 'rtl', lang: 'ar' },
              },
              {
                key: 'exam_ar_size',
                label: 'Arabic Exam Text Size',
                desc: 'Base font size for Arabic exam prompts & options',
                usedIn: 'Course Exam (AR)',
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
            className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2"
          >
            <div>
              <label className="block text-xs font-bold text-slate-800">{f.label}</label>
              <p className="text-[11px] text-slate-500">{f.desc}</p>
              <p className="mt-0.5 text-[10px] font-medium text-indigo-700">
                Used in: <span className="text-slate-600">{f.usedIn}</span>
              </p>
            </div>
            <select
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
                className="rounded-lg border border-dashed border-slate-200 bg-white px-3 py-1.5 text-slate-700"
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
                <h3 className="text-sm font-bold text-slate-900">UI Theme (Optional)</h3>
                <p className="text-xs text-slate-500">
                  Switch between the default Classic Cobalt UI and the optional <strong>Fahm Sanctuary</strong> themes. Changes apply instantly and save on this browser.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {UI_THEME_OPTIONS.map((t) => {
                  const active = getStoredUiTheme() === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        applyUiTheme(t.id as UiThemeId);
                        setSettings((prev) => (prev ? { ...prev } : prev));
                      }}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        active
                          ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                          : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100'
                      }`}
                    >
                      <div className="mb-2 flex items-center gap-1.5">
                        {t.swatches.map((hex, i) => (
                          <span
                            key={i}
                            className="h-4 w-4 rounded-full border border-slate-300/70"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        {active && (
                          <span className="ml-auto rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold text-slate-900">{t.name}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{t.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Book Reading Color Theme (Turath Style)</h3>
                <p className="text-xs text-slate-500">
                  Choose the default paper &amp; ink palette for reading offline Shamela4 books in <strong>Books Library</strong>. You can also switch colors live inside the reader.
                </p>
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
                    Language-Wise Fonts (Notes, Quotes, Books &amp; Exams)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Every language has its own place with separate settings for <strong>Notes</strong>, <strong>Quotes / Books</strong>, and <strong>Comprehensive Exams</strong> (including font sizes). Click <strong>Save Settings</strong> to persist.
                  </p>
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
                  Reset Defaults
                </button>
              </div>

              {/* Language Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
                {[
                  { id: 'en', label: 'English (LTR)' },
                  { id: 'ur', label: 'Urdu — اردو (RTL)' },
                  { id: 'ru', label: 'Roman Urdu (LTR)' },
                  { id: 'ar', label: 'Arabic — العربية (RTL)' },
                  { id: 'all', label: 'View All Languages' },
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
                  <div key={group.id} className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-slate-900">
                          {group.label}
                          {group.nativeLabel !== group.label ? ` (${group.nativeLabel})` : ''}
                        </h4>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${group.badgeClass}`}>
                          {group.direction}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500">
                        {group.notesFields.length} Notes/Script · {group.examFields.length} Exam Controls
                      </span>
                    </div>

                    {/* Notes & Reading */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Notes, Readings &amp; Citations
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {group.notesFields.map(renderFieldCard)}
                      </div>
                    </div>

                    {/* Exams */}
                    <div className="space-y-2 border-t border-slate-200/70 pt-3">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                        Comprehensive Exam Fonts &amp; Size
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
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Live Preview — Study Notes &amp; Exam Card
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
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  References Section Preview (Language &amp; Script Matched)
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
              <h3 className="text-sm font-bold text-slate-900">MCP Verification Features</h3>
              <p className="text-xs text-slate-500">
                Enable or disable each Islamic verification feature individually. Click <strong>Save Settings</strong> at the top to apply.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {[
                {
                  key: 'include_asbab' as const,
                  title: 'Exact Ayah + Asbab al-Nuzul',
                  desc: 'Include Revelation Context callouts from Dalail.ai (includeAsbab / get_asbab_nuzul).',
                },
                {
                  key: 'multi_tafsir' as const,
                  title: 'Compare 2+ Tafsirs Side-by-Side',
                  desc: 'Query both Dalail.ai and Tafsir.net for a Scholarly Tafsir Comparison table.',
                },
                {
                  key: 'hadith_grading' as const,
                  title: 'Hadith Authenticity Badges',
                  desc: 'Extract verified grading (Sahih/Hasan/Da’if) and grading scholar name.',
                },
                {
                  key: 'classical_citations' as const,
                  title: 'Classical Book & Salaf Citations',
                  desc: 'Verify scholar quotes against Khizanat Al-Maarif and Qaf.ai Library.',
                },
                {
                  key: 'use_cached_evidence' as const,
                  title: 'Two-Pass Cached Evidence (Pass 2)',
                  desc: 'Reuse saved & approved Evidence tab items instead of re-calling MCP servers.',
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
                    className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition ${
                      enabled
                        ? 'border-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200 bg-slate-50/50 opacity-75'
                    }`}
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
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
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
              <h3 className="text-sm font-bold text-slate-900">Connected MCP Servers</h3>
              <p className="text-xs text-slate-500">
                Enable or disable servers used by Lecture Studio → MCP Tools and Cross-Check Quran & Hadith.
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
                            name: 'New MCP Server',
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
              Add MCP Server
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
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                      <input
                        type="text"
                        value={srv.name}
                        onChange={(e) => updateSrv({ name: e.target.value })}
                        placeholder="Server Name"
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
                      title="Remove MCP Server"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="url"
                      value={srv.url}
                      onChange={(e) => updateSrv({ url: e.target.value })}
                      placeholder="https://..."
                      className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono-ts focus:border-blue-500 focus:outline-none"
                    />
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={srv.api_key}
                      onChange={(e) => updateSrv({ api_key: e.target.value })}
                      placeholder="Bearer API Key (optional)"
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
                          const res = await api.listMcpTools({
                            url: srv.url,
                            api_key: srv.api_key,
                          });
                          setMcpStatus((prev) => ({
                            ...prev,
                            [srv.id]: {
                              ok: true,
                              msg: `Connected (${res.tools.length} tools available)`,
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
                      {mcpTesting === srv.id ? 'Testing...' : 'Test Connection'}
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
