import { Loader2 } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { type ApiError, asApiError } from '../http'
import { ErrorNotice } from '../ui/Notice'
import { providerApi } from './provider-api'
import type { Provider, ProviderDraft, ProviderModel } from './types'

interface Props {
  provider: Provider
  draft?: ProviderDraft
  value: string
  onPick: (model: string) => void
  disabled?: boolean
  /** Fetch the list straight away. Only for local servers and lists that are free to ask for. */
  auto?: boolean
  only?: (model: ProviderModel) => boolean
}

export function ModelPicker({ provider, draft, value, onPick, disabled, auto = false, only }: Props) {
  const id = useId()
  const [text, setText] = useState(value)
  const [models, setModels] = useState<ProviderModel[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  useEffect(() => setText(value), [value])

  const load = async () => {
    setBusy(true)
    setError(null)
    try {
      setModels((await providerApi.models(provider.id, draft)).models)
    } catch (caught) {
      setError(asApiError(caught))
    } finally {
      setBusy(false)
    }
  }
  const address = draft?.base_url ?? provider.config.base_url
  // Reload when the address or sign-in changes, not on every keystroke
  useEffect(() => {
    if (auto) void load()
  }, [auto, address, provider.config.region, provider.config.auth, provider.config.profile])

  const allowed = models?.filter((m) => !only || only(m)) ?? null
  const words = text === value ? [] : text.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = allowed?.filter((m) => words.every((w) => `${m.id} ${m.label}`.toLowerCase().includes(w))) ?? []
  const commit = () => {
    if (text.trim() && text.trim() !== value) onPick(text.trim())
  }

  return (
    <div className="space-y-1.5">
      <label className="label" htmlFor={id}>
        Model
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          className="field font-mono text-sm"
          value={text}
          placeholder="Choose from the list, or type a model id"
          spellCheck={false}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            commit()
          }}
        />
        {text.trim() && text.trim() !== value ? (
          <button type="button" className="btn shrink-0" onClick={commit} disabled={disabled}>
            Use this
          </button>
        ) : (
          <button type="button" className="btn shrink-0" onClick={load} disabled={busy || disabled}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {models ? 'Refresh' : 'Show models'}
          </button>
        )}
      </div>
      {error && <ErrorNotice error={error} />}
      {allowed && allowed.length === 0 && <p className="hint">No models were found.</p>}
      {allowed && allowed.length > 0 && (
        <ul className="max-h-60 overflow-auto rounded-sm border border-line">
          {shown.slice(0, 100).map((m) => (
            <li key={m.id}>
              <button type="button" className="menu-item rounded-none" aria-pressed={m.id === value} disabled={disabled} onClick={() => onPick(m.id)}>
                {m.id === value ? <span className="nuqta" /> : <span className="w-2" />}
                <span className="min-w-0 flex-1 truncate">{m.label}</span>
                <span className="hint shrink-0">
                  {[
                    m.free && 'Free',
                    provider.group === 'local' && m.runs_on === 'cloud' && 'Runs in the cloud',
                    m.loaded === false && 'Not loaded',
                    m.note,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="hint p-3">No model in the list matches. You can still use the id you typed.</li>}
          {shown.length > 100 && <li className="hint p-3">{shown.length - 100} more. Type to narrow the list.</li>}
        </ul>
      )}
    </div>
  )
}
