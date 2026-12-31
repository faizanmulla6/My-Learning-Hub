import { Search } from 'lucide-react'
import { useState } from 'react'
import { asApiError, type ApiError } from '../http'
import { ErrorNotice, Notice } from '../ui/Notice'
import { OutsideLink, Spinner } from './ConnectionResult'
import { ProviderRow } from './ProviderRow'
import { providerApi } from './provider-api'
import { refreshProviders, setProviders, useProviders } from './provider-store'
import { checkedAt, ProviderState, RUNS_ON } from './status'
import type { Provider } from './types'

/** Grouped by what someone already has, because that is the question they can answer. */
const GROUPS: { title: string; about: string; ids: string[] }[] = [
  { title: 'I pay for ChatGPT', about: 'Sign in and use the plan you already have.', ids: ['chatgpt'] },
  { title: 'I want something free', about: 'Make a free account and copy a key. Limits apply.', ids: ['openrouter', 'gemini', 'groq'] },
  { title: 'I want it private, on my computer', about: 'Works offline. Needs a fairly recent computer.', ids: ['ollama', 'lmstudio', 'llamacpp', 'vllm'] },
  { title: 'I have an API key or account', about: 'You pay the company for what you use.', ids: ['anthropic', 'openai', 'bedrock', 'huggingface', 'ollama_cloud', 'custom'] },
]

function InUse({ provider }: { provider: Provider }) {
  const place = RUNS_ON[provider.runs_on]
  return (
    <section className="rounded-lg border border-line bg-surface p-5" aria-label="Assistant in use">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 className="flex items-center gap-2.5 font-display text-2xl font-semibold">
          <span className="nuqta text-lg" aria-hidden="true" />
          {provider.id === 'chatgpt' ? 'Using ChatGPT plan' : provider.name}
        </h2>
        <ProviderState provider={provider} />
      </div>
      <dl className="facts mt-3">
        <dt>Model</dt>
        <dd>{provider.config.model || (provider.id === 'chatgpt' ? 'Chosen by default' : 'Not chosen yet')}</dd>
        <dt>Runs</dt>
        <dd className="flex items-center gap-1.5">
          <place.icon className="h-3.5 w-3.5" aria-hidden="true" />
          {place.label}
        </dd>
        <dt>Cost</dt>
        <dd>{provider.config.free_only ? 'Free models only. Paid models are blocked.' : provider.billing}</dd>
        {provider.status?.checked_at && (
          <>
            <dt>Last checked</dt>
            <dd>{checkedAt(provider.status.checked_at)}</dd>
          </>
        )}
      </dl>
      <p className="margin-note mt-4">When you ask for notes or answers, {provider.data} It is only sent when you ask.</p>
    </section>
  )
}

export function AssistantPanel() {
  const { list, error, active } = useProviders()
  const [open, setOpen] = useState('')
  const [scanning, setScanning] = useState(false)
  const [scan, setScan] = useState<string | null>(null)
  const [scanError, setScanError] = useState<ApiError | null>(null)

  if (!list)
    return error ? (
      <ErrorNotice error={error} actions={<button type="button" className="btn" onClick={refreshProviders}>Try again</button>} />
    ) : (
      <p className="hint flex items-center gap-2 py-8">
        <Spinner /> Loading providers
      </p>
    )

  const lookLocally = async () => {
    setScanning(true)
    setScanError(null)
    try {
      const { found } = await providerApi.scanLocal()
      if (found.length === 0) setScan('No model server is running on this computer. Start one, then look again.')
      else {
        const names = found.map((hit) => list.providers.find((p) => p.id === hit.provider)?.name ?? hit.provider)
        setScan(`Found ${names.join(' and ')}. Press Connect to use it.`)
        setOpen(found[0].provider)
      }
    } catch (caught) {
      setScanError(asApiError(caught))
    } finally {
      setScanning(false)
    }
  }

  return (
    <div className="space-y-8">
      {active ? (
        <InUse provider={active} />
      ) : (
        <Notice title="No AI assistant yet">
          You can still import, read, highlight, write your own notes and revise. An assistant adds written notes, flashcards, quizzes and answers about a
          lecture.
        </Notice>
      )}
      {GROUPS.map((group) => (
        <section key={group.title}>
          <div className="mb-2.5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="sheet-title">{group.title}</h2>
              <p className="hint">{group.about}</p>
            </div>
            {group.ids.includes('ollama') && (
              <button type="button" className="btn" onClick={lookLocally} disabled={scanning}>
                {scanning ? <Spinner /> : <Search className="h-4 w-4" />}
                Look on this computer
              </button>
            )}
          </div>
          {group.ids.includes('ollama') && (scan || scanError) && (
            <div className="mb-3">{scanError ? <ErrorNotice error={scanError} /> : <Notice>{scan}</Notice>}</div>
          )}
          <div className="ledger">
            {group.ids.map((id) => {
              const provider = list.providers.find((p) => p.id === id)
              return (
                provider && (
                  <ProviderRow
                    key={id}
                    provider={provider}
                    active={id === list.active}
                    open={open === id}
                    onToggle={(isOpen) => setOpen((now) => (isOpen ? id : now === id ? '' : now))}
                  />
                )
              )
            })}
          </div>
        </section>
      ))}
      <p className="hint">
        Have Claude Pro or Max? Anthropic does not let other apps sign in with those plans. The Claude API above works with a key.{' '}
        <OutsideLink href="https://code.claude.com/docs/en/legal-and-compliance">Anthropic’s rules</OutsideLink>
      </p>
      {active && (
        <button type="button" className="btn" onClick={async () => setProviders(await providerApi.activate(''))}>
          Stop using an AI assistant
        </button>
      )}
    </div>
  )
}
