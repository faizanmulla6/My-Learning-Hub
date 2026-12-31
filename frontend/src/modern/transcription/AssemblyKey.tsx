import { type FormEvent, useState } from 'react'
import { OutsideLink, Spinner } from '../assistant/ConnectionResult'
import { providerApi } from '../assistant/provider-api'
import { type ApiError, asApiError } from '../http'
import { loadSettings, useSettings } from '../settings/settings-store'
import { type AssemblyStatus, setupApi } from '../setup/setup-api'
import { Field, SecretInput } from '../ui/fields'
import { ErrorNotice, Notice } from '../ui/Notice'

const REGIONS = [
  { url: 'https://api.assemblyai.com/v2', label: 'United States' },
  { url: 'https://api.eu.assemblyai.com/v2', label: 'European Union' },
]
const MODELS = ['universal-2', 'universal-3-5-pro', 'best', 'nano']

/** The simplest route: one key, kept in this app. */
export function AssemblyKey({ status, onChanged }: { status: AssemblyStatus; onChanged: () => Promise<void> }) {
  const { settings } = useSettings()
  const saved = settings?.providers.assemblyai
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [good, setGood] = useState('')
  const region = saved?.base_url || REGIONS[0].url
  const model = saved?.model || 'universal-2'

  const run = async (name: string, work: () => Promise<void>) => {
    setBusy(name)
    setError(null)
    setGood('')
    try {
      await work()
    } catch (caught) {
      setError(asApiError(caught))
    } finally {
      setBusy('')
    }
  }
  const save = (changes: { api_key?: string; model?: string; base_url?: string }) =>
    run('save', async () => {
      await providerApi.save('assemblyai', changes)
      await Promise.all([loadSettings(), onChanged()])
    })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run('key', async () => {
      await setupApi.checkKey(key.trim())
      await providerApi.save('assemblyai', { api_key: key.trim() })
      setKey('')
      setGood('AssemblyAI accepted the key.')
      await Promise.all([loadSettings(), onChanged()])
    })
  }

  return (
    <div className="space-y-4">
      {status.key_set && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>
            {status.key_source === 'environment' ? 'Using the key in the ASSEMBLYAI_API_KEY environment variable' : 'Key saved in this app'}
            {status.key_hint && (
              <>
                , ending in <code className="font-mono">{status.key_hint}</code>
              </>
            )}
          </span>
          <button
            type="button"
            className="btn"
            disabled={!!busy}
            onClick={() =>
              run('check', async () => {
                await setupApi.checkKey()
                setGood('AssemblyAI accepted the key.')
              })
            }
          >
            {busy === 'check' && <Spinner />}
            Check key
          </button>
          {status.key_source === 'saved' && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={!!busy}
              onClick={() =>
                run('remove', async () => {
                  await providerApi.disconnect('assemblyai')
                  await Promise.all([loadSettings(), onChanged()])
                })
              }
            >
              Remove key
            </button>
          )}
        </div>
      )}
      <form className="space-y-3" onSubmit={submit}>
        <Field
          label={status.key_set ? 'Use a different key' : 'AssemblyAI key'}
          hint={
            <>
              <OutsideLink href="https://www.assemblyai.com/dashboard/api-keys">Get a key</OutsideLink> The check is free and reads none of your files.
            </>
          }
        >
          {(ids) => <SecretInput {...ids} value={key} placeholder="Paste the key" onChange={(e) => setKey(e.target.value)} />}
        </Field>
        {key.trim() && (
          <button type="submit" className={`btn ${status.key_set ? '' : 'btn-primary'}`} disabled={!!busy}>
            {busy === 'key' && <Spinner />}
            Check and save
          </button>
        )}
      </form>
      {error && <ErrorNotice error={error} />}
      {good && <Notice tone="ok">{good}</Notice>}
      {(status.key_set || status.tool.state === 'ready') && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Where audio is processed">
            {(ids) => (
              <select {...ids} className="field" value={region} disabled={!!busy || !status.key_set} onChange={(e) => save({ base_url: e.target.value })}>
                {!REGIONS.some((r) => r.url === region) && <option value={region}>{region}</option>}
                {REGIONS.map((r) => (
                  <option key={r.url} value={r.url}>
                    {r.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Speech model" hint={<OutsideLink href="https://www.assemblyai.com/pricing">Prices and languages</OutsideLink>}>
            {(ids) => (
              <select {...ids} className="field" value={model} disabled={!!busy} onChange={(e) => save({ model: e.target.value })}>
                {[...new Set([model, ...MODELS])].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}
    </div>
  )
}
