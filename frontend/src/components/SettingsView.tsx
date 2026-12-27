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
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { api } from '../api';
import {
  DEFAULT_FONT_PREFERENCES,
  LATIN_FONT_OPTIONS,
  QURAN_ARABIC_FONT_OPTIONS,
  URDU_FONT_OPTIONS,
  applyFontPreferences,
} from '../fontPrefs';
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

type SettingsSection = 'providers' | 'prompts' | 'fonts' | 'study' | 'mcp';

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
        const fontFields: {
          key: keyof FontPreferences;
          label: string;
          desc: string;
          options: string[];
        }[] = [
          {
            key: 'main_heading',
            label: 'Main Heading (H1 / H2)',
            desc: 'Used for lecture title & major topic headings',
            options: LATIN_FONT_OPTIONS,
          },
          {
            key: 'sub_heading',
            label: 'Sub Heading (H3)',
            desc: 'Used for subtopics and section titles',
            options: LATIN_FONT_OPTIONS,
          },
          {
            key: 'body_text',
            label: 'English Notes Body',
            desc: 'Main explanation paragraphs, bullets & tables in English',
            options: LATIN_FONT_OPTIONS,
          },
          {
            key: 'roman_urdu_body',
            label: 'Roman Urdu Notes Body',
            desc: 'Dedicated font when notes are generated in Roman Urdu',
            options: LATIN_FONT_OPTIONS,
          },
          {
            key: 'quran_arabic',
            label: 'Quran Ayat (Arabic Script)',
            desc: 'Native Uthmani Quranic script with Harakat (e.g. Digital Khatt V1, Amiri Quran)',
            options: QURAN_ARABIC_FONT_OPTIONS,
          },
          {
            key: 'hadith_arabic',
            label: 'Hadith & Arabic Quotes (Arabic Script)',
            desc: 'Separate font for Hadith & classical Arabic statements (never uses Urdu Nastaleeq)',
            options: QURAN_ARABIC_FONT_OPTIONS,
          },
          {
            key: 'urdu_translation',
            label: 'Urdu Translations (Ayah / Hadith)',
            desc: 'Translation lines underneath Arabic quotes (Noto Naskh Arabic, Gulzar, Jameel Noori...)',
            options: URDU_FONT_OPTIONS,
          },
          {
            key: 'urdu_body',
            label: 'Urdu Notes Body (RTL)',
            desc: 'Main paragraphs when notes language is set to Urdu',
            options: URDU_FONT_OPTIONS,
          },
          {
            key: 'arabic_body',
            label: 'Arabic Notes Body (RTL)',
            desc: 'Main paragraphs when notes language is set to Arabic',
            options: QURAN_ARABIC_FONT_OPTIONS,
          },
          {
            key: 'reference_text',
            label: 'References & Citations',
            desc: 'Bottom-left citation lines & source badges',
            options: LATIN_FONT_OPTIONS,
          },
        ];

        return (
          <div className="space-y-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Font Preferences</h3>
                  <p className="text-xs text-slate-500">
                    Choose local &amp; web fonts independently for every part of your notes and PDF exports. Changes preview live — click <strong>Save Settings</strong> to persist.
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

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {fontFields.map((f) => (
                  <div key={f.key} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">{f.label}</label>
                    <p className="text-[11px] text-slate-500">{f.desc}</p>
                    <select
                      value={fp[f.key]}
                      onChange={(e) => setFont(f.key, e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                    >
                      {f.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Preview Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Live Preview (Applies to Notes &amp; A4 PDF Export)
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
                  <p className="quote-ref-line">[Surah Ghafir 40:60 — Dalail.ai Tafsir]</p>
                </blockquote>
                <span className="external-source-mark">
                  External source · not in speaker transcript
                </span>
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
