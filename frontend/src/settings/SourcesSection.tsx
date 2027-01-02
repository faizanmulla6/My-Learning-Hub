import { Check, Plus } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { api } from '../api'
import { Spinner } from '../assistant/ConnectionResult'
import { ApiError, asApiError } from '../http'
import type { AppSettings, McpFeaturesConfig, McpServerConfig } from '../types'
import { Dialog } from '../ui/Dialog'
import { Field, SecretInput, Switch } from '../ui/fields'
import { ErrorNotice } from '../ui/Notice'
import { changeSettings, flushSettings } from './settings-store'
import { SheetSection } from './SheetSection'

const FEATURES: { key: keyof McpFeaturesConfig; label: string; hint: string }[] = [
  { key: 'include_asbab', label: 'Reasons for revelation', hint: 'Adds the context an ayah was revealed in, from Dalail.ai.' },
  { key: 'multi_tafsir', label: 'Compare two or more tafsirs', hint: 'Asks Dalail.ai and Tafsir.net, and sets them side by side.' },
  { key: 'hadith_grading', label: 'Hadith grading', hint: 'Shows whether a hadith is sahih, hasan or da’if, and who graded it.' },
  { key: 'classical_citations', label: 'Quotes from scholars and classical books', hint: 'Checks them in Khizanat al-Maarif and Qaf.ai.' },
  { key: 'use_cached_evidence', label: 'Reuse evidence already checked', hint: 'Faster. Turn off to ask the libraries again every time.' },
]

type Test = { state: 'busy' } | { state: 'ok'; tools: number } | { state: 'failed'; error: ApiError }

function ServerForm({ server, onClose, onSave }: { server: McpServerConfig; onClose: () => void; onSave: (next: McpServerConfig) => Promise<void> }) {
  const [name, setName] = useState(server.name)
  const [url, setUrl] = useState(server.url)
  const [key, setKey] = useState('')
  const [clear, setClear] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSave({ ...server, name: name.trim(), url: url.trim(), ...(key.trim() ? { api_key: key.trim() } : {}), ...(clear ? { clear_key: true } : {}) })
      onClose()
    } catch (caught) {
      setError(asApiError(caught))
      setBusy(false)
    }
  }
  return (
    <Dialog title={server.url ? `Edit ${server.name}` : 'Add a library'} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Name">{(ids) => <input {...ids} className="field" required value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Address" hint="The MCP address the library gives you.">
          {(ids) => <input {...ids} type="url" className="field font-mono text-sm" required placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />}
        </Field>
        <Field label="Key, if it needs one" hint={server.key_set ? `A key ending in ${server.key_hint || '…'} is saved. Leave empty to keep it.` : undefined}>
          {(ids) => <SecretInput {...ids} value={key} disabled={clear} onChange={(e) => setKey(e.target.value)} />}
        </Field>
        {server.key_set && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={clear} onChange={(e) => setClear(e.target.checked)} />
            Remove the saved key
          </label>
        )}
        {error && <ErrorNotice error={error} />}
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy && <Spinner />}
            Save
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function SourcesSection({ settings }: { settings: AppSettings }) {
  const [editing, setEditing] = useState<McpServerConfig | null>(null)
  const [removing, setRemoving] = useState('')
  const [tests, setTests] = useState<Record<string, Test>>({})
  const servers = settings.mcp_servers ?? []
  const features = Object.fromEntries(FEATURES.map((f) => [f.key, settings.mcp_features?.[f.key] !== false])) as unknown as McpFeaturesConfig

  const saveServer = async (next: McpServerConfig) => {
    const known = servers.some((s) => s.id === next.id)
    changeSettings({ mcp_servers: known ? servers.map((s) => (s.id === next.id ? next : s)) : [...servers, next] })
    await flushSettings()
    setTests(({ [next.id]: _, ...rest }) => rest)
  }
  const test = async (server: McpServerConfig) => {
    setTests((all) => ({ ...all, [server.id]: { state: 'busy' } }))
    let outcome: Test
    try {
      await flushSettings()
      const { ok, tools, errors } = await api.listMcpTools({ server_id: server.id })
      if (!ok) throw new ApiError(`${server.name} did not answer.`, { hint: 'Check its address and key, then test again.', detail: errors?.join('\n') })
      outcome = { state: 'ok', tools: tools.length }
    } catch (caught) {
      outcome = { state: 'failed', error: asApiError(caught) }
    }
    setTests((all) => ({ ...all, [server.id]: outcome }))
  }

  return (
    <>
      <SheetSection title="Checking quotations" about="What to look up when you check the Quran and hadith in a lecture.">
        <p className="margin-note mb-3">The quotations being checked are sent to the libraries that are turned on below.</p>
        <div className="divide-y divide-line [&>*]:py-3">
          {FEATURES.map((f) => (
            <Switch key={f.key} label={f.label} hint={f.hint} checked={features[f.key]} onChange={(on) => changeSettings({ mcp_features: { ...features, [f.key]: on } })} />
          ))}
        </div>
      </SheetSection>
      <SheetSection
        title="Connected libraries"
        about="Any library that offers an MCP address can be added."
        aside={
          <button type="button" className="btn" onClick={() => setEditing({ id: `mcp-${Date.now()}`, name: '', url: '', enabled: true })}>
            <Plus className="h-4 w-4" />
            Add a library
          </button>
        }
      >
        <div className="ledger">
          {servers.length === 0 && <p className="hint py-6">No libraries yet.</p>}
          {servers.map((server) => {
            const result = tests[server.id]
            return (
              <div key={server.id} className="space-y-3 py-4">
                <Switch
                  label={server.name}
                  hint={
                    <span className="break-all">
                      {server.url}
                      {server.key_set && ', key saved'}
                    </span>
                  }
                  checked={server.enabled}
                  onChange={(enabled) => changeSettings({ mcp_servers: servers.map((s) => (s.id === server.id ? { ...s, enabled } : s)) })}
                />
                <div className="flex flex-wrap items-center gap-2">
                  {removing === server.id ? (
                    <>
                      <span className="text-sm">Remove {server.name} and its key?</span>
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => {
                          changeSettings({ mcp_servers: servers.filter((s) => s.id !== server.id) })
                          setRemoving('')
                        }}
                      >
                        Remove
                      </button>
                      <button type="button" className="btn" onClick={() => setRemoving('')}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="btn" disabled={result?.state === 'busy'} onClick={() => test(server)}>
                        {result?.state === 'busy' && <Spinner />}
                        Test
                      </button>
                      <button type="button" className="btn" onClick={() => setEditing(server)}>
                        Edit
                      </button>
                      <button type="button" className="btn btn-quiet text-bad-ink!" onClick={() => setRemoving(server.id)}>
                        Remove
                      </button>
                      {result?.state === 'ok' && (
                        <span className="status text-ok-ink" role="status">
                          <Check className="h-4 w-4" aria-hidden="true" />
                          Working, {result.tools} tools
                        </span>
                      )}
                    </>
                  )}
                </div>
                {result?.state === 'failed' && <ErrorNotice error={result.error} />}
              </div>
            )
          })}
        </div>
      </SheetSection>
      {editing && <ServerForm server={editing} onClose={() => setEditing(null)} onSave={saveServer} />}
    </>
  )
}
