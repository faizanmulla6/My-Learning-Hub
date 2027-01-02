import { type FormEvent, useState } from 'react'
import { Field, SecretInput, Switch } from '../ui/fields'
import { OutsideLink, Spinner } from './ConnectionResult'
import { ModelPicker } from './ModelPicker'
import type { Provider, ProviderDraft } from './types'
import type { Connection } from './useConnection'

const FREE_ROUTER = 'openrouter/free'

export function KeyPanel({ provider, connection }: { provider: Provider; connection: Connection }) {
  const [key, setKey] = useState('')
  const [address, setAddress] = useState(provider.config.base_url ?? '')
  const [replacing, setReplacing] = useState(false)
  const { busy, result } = connection
  const custom = provider.group === 'custom'
  const showKey = replacing || !provider.key_set
  const draft: ProviderDraft = {
    ...(key.trim() ? { api_key: key.trim() } : {}),
    ...(provider.fields.includes('base_url') ? { base_url: address.trim() } : {}),
  }
  // What was sent is cleared or replaced once it is saved, so nothing may be typed over it meanwhile.
  const saving = busy === 'connect'
  const addressChanged = address.trim() !== (provider.config.base_url ?? '')

  const save = async (anyway = false) => {
    if (!(await connection.connect(draft, anyway))) return
    setKey('')
    setReplacing(false)
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void save()
  }

  return (
    <div className="space-y-5">
      {(showKey || custom) && (
        <form className="space-y-4" onSubmit={submit}>
          {custom && <AddressField value={address} onChange={setAddress} readOnly={saving} />}
          <Field
            label={custom ? 'API key, if the server needs one' : `${provider.name} key`}
            hint={
              <>
                {provider.key_url && <OutsideLink href={provider.key_url}>Get a key</OutsideLink>} The key is kept on this
                computer and never shown again.
              </>
            }
          >
            {(ids) => (
              <SecretInput {...ids} readOnly={saving} value={key} onChange={(e) => setKey(e.target.value)} placeholder={provider.key_set ? 'A key is saved. Paste a new one to replace it' : 'Paste the key'} />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={!!busy || (custom ? !address.trim() : !key.trim())}>
              {saving && <Spinner />}
              {provider.configured ? 'Save' : 'Connect'}
            </button>
            {replacing && (
              <button type="button" className="btn" onClick={() => setReplacing(false)}>
                Cancel
              </button>
            )}
            {result?.state === 'unreachable' && (key.trim() || addressChanged) && (
              <button type="button" className="btn" disabled={!!busy} onClick={() => save(true)}>
                Save without checking
              </button>
            )}
          </div>
        </form>
      )}

      {provider.key_set && !replacing && !custom && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span>
            {provider.key_source === 'environment' ? 'Using the key from an environment variable' : 'Key saved'}
            {provider.key_hint && (
              <>
                , ending in <code className="font-mono">{provider.key_hint}</code>
              </>
            )}
          </span>
          <button type="button" className="link" onClick={() => setReplacing(true)}>
            {provider.key_source === 'environment' ? 'Use a different key' : 'Replace key'}
          </button>
        </p>
      )}

      {provider.id === 'openrouter' && (
        <Switch
          label="Free models only"
          hint={
            provider.config.free_only
              ? 'Paid models are blocked. OpenRouter allows 20 free requests a minute and 50 a day, or 1,000 a day once you have ever bought 10 credits. At the limit the app stops and tells you.'
              : 'Paid models are allowed and use your OpenRouter credit.'
          }
          checked={provider.config.free_only !== false}
          disabled={!!busy}
          onChange={(free) =>
            connection.change(free ? { free_only: true, model: FREE_ROUTER } : { free_only: false })
          }
        />
      )}

      {(provider.key_set || custom) && provider.configured && (
        <ModelPicker
          provider={provider}
          value={provider.config.model ?? ''}
          disabled={!!busy}
          only={provider.config.free_only ? (m) => m.free === true : undefined}
          onPick={(model) => connection.change({ model })}
        />
      )}

      {!custom && provider.fields.includes('base_url') && (
        <details>
          <summary className="w-fit text-sm underline decoration-line-strong underline-offset-4">Advanced</summary>
          <form
            className="mt-3 space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              void connection.change({ base_url: address.trim() || provider.default_base_url })
            }}
          >
            <AddressField value={address} onChange={setAddress} usual={provider.default_base_url} />
            {addressChanged && (
              <div className="space-y-2">
                {provider.key_set && <p className="hint">Changing to another server removes the saved key, so it is never sent to the wrong place.</p>}
                <button type="submit" className="btn" disabled={!!busy}>
                  Save address
                </button>
              </div>
            )}
          </form>
        </details>
      )}
    </div>
  )
}

interface AddressFieldProps {
  value: string
  onChange: (value: string) => void
  usual?: string
  readOnly?: boolean
}

export function AddressField({ value, onChange, usual, readOnly }: AddressFieldProps) {
  return (
    <Field label="Server address" hint={usual ? `Normally ${usual}` : 'For example https://models.example.com/v1'}>
      {(ids) => (
        <input {...ids} readOnly={readOnly} className="field font-mono text-sm" inputMode="url" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  )
}
