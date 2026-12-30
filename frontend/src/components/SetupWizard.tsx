import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import type { AppSettings, OutputLanguage, ProviderConfig } from '../types';

const KEY_LINKS: Record<string, string> = {
  gemini: 'https://aistudio.google.com/apikey',
  openai: 'https://platform.openai.com/api-keys',
  groq: 'https://console.groq.com/keys',
  openrouter: 'https://openrouter.ai/keys',
  huggingface: 'https://huggingface.co/settings/tokens',
  ollama_cloud: 'https://ollama.com/settings/keys',
};

const STEPS = ['System check', 'AI provider', 'Optional services', 'Preferences'];
const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';
const button = 'rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold';

interface Props {
  settings: AppSettings;
  onDone: (settings: AppSettings) => void;
}

export function SetupWizard({ settings, onDone }: Props) {
  const [step, setStep] = useState(0);
  const [current, setCurrent] = useState(settings);
  const [providerKey, setProviderKey] = useState(settings.active_provider);
  const [cfg, setCfg] = useState<ProviderConfig>(
    settings.providers[settings.active_provider] || {
      label: settings.active_provider || 'AI Provider',
      api_key: '',
      model: '',
      base_url: '',
    }
  );
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [checks, setChecks] = useState<{ label: string; ok: boolean; help: string }[]>([]);
  const [assemblyKey, setAssemblyKey] = useState(settings.providers.assemblyai?.api_key || '');
  const [qafKey, setQafKey] = useState(settings.mcp_api_key || '');
  const [language, setLanguage] = useState<OutputLanguage>(settings.default_output_language);
  const [minutes, setMinutes] = useState(settings.daily_target_minutes);
  const [vault, setVault] = useState(settings.obsidian_vault_path || '');

  useEffect(() => {
    fetch('/api/setup/status')
      .then((r) => r.json())
      .then((d) => setChecks(d.checks || []))
      .catch(() => setStatus('Could not reach the server.'));
  }, []);

  const chooseProvider = (key: string) => {
    setProviderKey(key);
    setCfg(current.providers[key]);
    setModels([]);
    setStatus('');
  };

  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const test = () =>
    attempt(async () => {
      setStatus('Testing…');
      const res = await api.testProvider(providerKey, cfg);
      setStatus(res.ok ? 'Connection works.' : res.error || 'Connection failed.');
    });

  const loadModels = () =>
    attempt(async () => {
      setStatus('Loading models…');
      const res = await api.listModels(providerKey, cfg);
      setModels(res.models);
      setStatus(`${res.models.length} models found.`);
    });

  const save = async (payload: Partial<AppSettings>) => {
    const updated = await api.updateSettings(payload);
    setCurrent(updated);
    return updated;
  };

  const next = () =>
    attempt(async () => {
      if (step === 1) {
        const usable = providerKey === 'ollama' || Boolean(cfg.api_key?.trim());
        if (usable) {
          await save({ providers: { ...current.providers, [providerKey]: cfg }, active_provider: providerKey });
        }
      }
      if (step === 2) {
        await save({
          providers: {
            ...current.providers,
            assemblyai: { ...current.providers.assemblyai, api_key: assemblyKey.trim() },
          },
          mcp_api_key: qafKey.trim(),
          mcp_servers: current.mcp_servers.map((s) => (s.id === 'qaf-ai' ? { ...s, api_key: qafKey.trim() } : s)),
        });
      }
      setStatus('');
      setStep(step + 1);
    });

  const finish = (withPreferences: boolean) =>
    attempt(async () => {
      const updated = await save({
        ...(withPreferences
          ? { default_output_language: language, daily_target_minutes: minutes, obsidian_vault_path: vault.trim() }
          : {}),
        setup_completed: true,
      });
      onDone(updated);
    });

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-3">
      <div className="max-h-full w-full max-w-lg space-y-4 overflow-auto rounded-2xl bg-white p-5 shadow-xl">
        <h2 className="text-lg font-bold text-slate-900">{STEPS[step]}</h2>

        {step === 0 && (
          <ul className="space-y-2 text-sm">
            {checks.map((c) => (
              <li key={c.label} className="flex items-start gap-2">
                {c.ok ? (
                  <CheckCircle2 aria-label="Passed" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle aria-label="Needs attention" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                )}
                <div>
                  {c.label}
                  {!c.ok && <span className="block text-xs text-slate-500">{c.help}</span>}
                </div>
              </li>
            ))}
            {!checks.length && <li className="text-slate-500">Checking…</li>}
          </ul>
        )}

        {step === 1 && (
          <div className="space-y-3 text-xs font-semibold text-slate-700">
            <label className="block">
              Provider
              <select className={field} value={providerKey} onChange={(e) => chooseProvider(e.target.value)}>
                {Object.entries(current.providers)
                  .filter(([key]) => key !== 'assemblyai')
                  .map(([key, p]) => (
                    <option key={key} value={key}>{p.label}</option>
                  ))}
              </select>
            </label>
            {providerKey !== 'ollama' && (
              <label className="block">
                API key
                <input type="password" className={field} value={cfg.api_key || ''} onChange={(e) => setCfg({ ...cfg, api_key: e.target.value })} />
                {KEY_LINKS[providerKey] && (
                  <a href={KEY_LINKS[providerKey]} target="_blank" rel="noreferrer" className="text-blue-600 underline">
                    Get your key
                  </a>
                )}
              </label>
            )}
            <label className="block">
              Model
              <input className={field} list="setup-models" value={cfg.model || ''} onChange={(e) => setCfg({ ...cfg, model: e.target.value })} />
              <datalist id="setup-models">
                {models.map((m) => <option key={m} value={m} />)}
              </datalist>
            </label>
            {(providerKey === 'custom' || providerKey === 'ollama') && (
              <label className="block">
                Base URL
                <input className={field} value={cfg.base_url || ''} onChange={(e) => setCfg({ ...cfg, base_url: e.target.value })} />
              </label>
            )}
            <div className="flex gap-2">
              <button className={button} disabled={busy} onClick={test}>Test connection</button>
              <button className={button} disabled={busy} onClick={loadModels}>Load models</button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3 text-xs font-semibold text-slate-700">
            <label className="block">
              AssemblyAI key (audio transcription, optional)
              <input type="password" className={field} value={assemblyKey} onChange={(e) => setAssemblyKey(e.target.value)} />
            </label>
            <label className="block">
              Qaf.ai key (Islamic library search, optional)
              <input type="password" className={field} value={qafKey} onChange={(e) => setQafKey(e.target.value)} />
            </label>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3 text-xs font-semibold text-slate-700">
            <label className="block">
              Notes language
              <select className={field} value={language} onChange={(e) => setLanguage(e.target.value as OutputLanguage)}>
                {['English', 'Urdu', 'Roman Urdu', 'Arabic'].map((l) => <option key={l}>{l}</option>)}
              </select>
            </label>
            <label className="block">
              Daily study target (minutes)
              <input type="number" min={5} className={field} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 45)} />
            </label>
            <label className="block">
              Obsidian vault folder (optional)
              <input className={field} value={vault} onChange={(e) => setVault(e.target.value)} />
            </label>
          </div>
        )}

        {status && <p className="break-words text-xs text-slate-600">{status}</p>}

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <button className="text-xs text-slate-500 underline" disabled={busy} onClick={() => finish(false)}>
            Close setup
          </button>
          <div className="flex gap-2">
            {step > 0 && <button className={button} disabled={busy} onClick={() => { setStatus(''); setStep(step - 1); }}>Back</button>}
            <button
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
              disabled={busy}
              onClick={() => (step === STEPS.length - 1 ? void finish(true) : void next())}
            >
              {step === STEPS.length - 1 ? 'Finish setup' : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
