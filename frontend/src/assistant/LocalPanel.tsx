import { type FormEvent, useEffect, useState } from 'react'
import { Field, SecretInput, Switch } from '../ui/fields'
import { Details, Notice } from '../ui/Notice'
import { OutsideLink, Spinner } from './ConnectionResult'
import { AddressField } from './KeyPanel'
import { ModelPicker } from './ModelPicker'
import type { Provider } from './types'
import type { Connection } from './useConnection'

/** How to start each server, for when nothing answers. */
const START: Record<string, { steps: string; command?: string }> = {
  ollama: { steps: 'Open the Ollama app, or run this. Then download a model from ollama.com/library, choosing one that fits your memory.', command: 'ollama serve' },
  lmstudio: { steps: 'Open LM Studio, load a model, then turn on the server in the Developer tab.' },
  llamacpp: { steps: 'Start the server with your model file:', command: 'llama-server -m model.gguf --port 9931' },
  vllm: { steps: 'Start the server with the model you want:', command: 'vllm serve <model>' },
}

export function LocalPanel({ provider, connection }: { provider: Provider; connection: Connection }) {
  const saved = provider.config.base_url ?? provider.default_base_url
  const [address, setAddress] = useState(saved)
  const [key, setKey] = useState('')
  const { busy, result } = connection
  // What was sent is cleared or replaced once it is saved, so nothing may be typed over it meanwhile.
  const saving = busy === 'connect'
  const status = result ?? provider.status
  const help = START[provider.id]
  useEffect(() => setAddress(saved), [saved])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (await connection.connect({ base_url: address.trim(), ...(key.trim() ? { api_key: key.trim() } : {}) })) setKey('')
  }

  return (
    <div className="space-y-5">
      <form className="space-y-4" onSubmit={submit}>
        <AddressField value={address} onChange={setAddress} usual={provider.default_base_url} readOnly={saving} />
        {provider.auth === 'optional_key' && (
          <details open={provider.key_set}>
            <summary className="w-fit text-sm underline decoration-line-strong underline-offset-4">The server asks for a key</summary>
            <div className="mt-3">
              <Field label="Server key" hint={provider.key_set ? `A key ending in ${provider.key_hint || '…'} is saved.` : 'Only if you set one up yourself.'}>
                {(ids) => <SecretInput {...ids} readOnly={saving} value={key} onChange={(e) => setKey(e.target.value)} />}
              </Field>
            </div>
          </details>
        )}
        <button type="submit" className="btn btn-primary" disabled={!!busy || !address.trim()}>
          {saving && <Spinner />}
          {provider.configured ? 'Save and check' : 'Connect'}
        </button>
      </form>

      {help && (status?.state === 'unreachable' || !provider.configured) && (
        <Notice title={`If ${provider.name} is not running`}>
          <p>{help.steps}</p>
          {help.command && <pre className="log mt-2">{help.command}</pre>}
          <p className="mt-2">
            <OutsideLink href={provider.docs_url}>{provider.name} guide</OutsideLink>
          </p>
        </Notice>
      )}

      {provider.configured && status?.state !== 'unreachable' && (
        <ModelPicker provider={provider} auto value={provider.config.model ?? ''} disabled={!!busy} onPick={(model) => connection.change({ model })} />
      )}

      {provider.id === 'ollama' && provider.configured && (
        <>
          <Switch
            label="Allow Ollama models that run in the cloud"
            hint="Some Ollama models run on Ollama's servers even though Ollama is on your computer. Off means your lectures never leave it."
            checked={provider.config.allow_remote === true}
            disabled={!!busy}
            onChange={(allow_remote) => connection.change({ allow_remote })}
          />
          <Field label="Longest text to read at once" hint="Larger needs more memory. A lecture that does not fit is refused, never cut short.">
            {(ids) => (
              <select
                {...ids}
                className="field max-w-60"
                value={provider.config.max_context ?? 32768}
                disabled={!!busy}
                onChange={(e) => connection.change({ max_context: Number(e.target.value) })}
              >
                {[...new Set([8192, 16384, 32768, 65536, 131072, provider.config.max_context ?? 32768])]
                  .sort((a, b) => a - b)
                  .map((size) => (
                    <option key={size} value={size}>
                      About {(Math.round((size * 0.6) / 1000) * 1000).toLocaleString()} words
                    </option>
                  ))}
              </select>
            )}
          </Field>
        </>
      )}
      {result?.detail && <Details>{result.detail}</Details>}
    </div>
  )
}
