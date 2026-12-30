import { ExternalLink, Loader2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { ErrorNotice, Notice } from '../ui/Notice'
import type { Provider } from './types'
import type { Connection } from './useConnection'

export function Spinner() {
  return <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
}

export function OutsideLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className="link inline-flex items-center gap-1" href={href} target="_blank" rel="noreferrer">
      {children}
      <ExternalLink className="h-3.5 w-3.5" aria-label="opens in a new tab" />
    </a>
  )
}

/** The outcome of the last thing tried, in plain words. */
export function ConnectionResult({ provider, connection }: { provider: Provider; connection: Connection }) {
  const { error, result, reply } = connection
  const status = result ?? provider.status
  const planLimit = provider.id === 'chatgpt' && [error?.code, status?.code].includes('quota_exhausted')
  const manage = planLimit && (
    <a className="btn btn-primary" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">
      Manage usage
    </a>
  )
  return (
    <div className="space-y-3" aria-live="polite">
      {error && <ErrorNotice error={error} actions={manage} />}
      {!error && status && status.state !== 'ready' && (
        <Notice tone={status.state === 'unverified' ? 'info' : 'warn'} title={status.message} actions={manage}>
          {status.hint && <p>{status.hint}</p>}
        </Notice>
      )}
      {!error && status?.state === 'ready' && result && (
        <Notice tone="ok" title={status.message}>
          {status.hint}
        </Notice>
      )}
      {reply && (
        <Notice tone="info">
          <span dir="auto">{reply}</span>
        </Notice>
      )}
      {status && status.facts.length > 0 && (
        <dl className="facts">
          {status.facts.map((fact) => (
            <div key={fact.label} className="contents">
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** Check, test, use and disconnect: the same row for every provider once it is set up. */
export function ConnectionActions({ provider, connection, active }: { provider: Provider; connection: Connection; active: boolean }) {
  const [asking, setAsking] = useState<'' | 'try' | 'disconnect'>('')
  const { busy } = connection
  const mayCost = provider.group !== 'local' && provider.id !== 'chatgpt' && provider.config.free_only !== true
  const hasSignIn = provider.key_source === 'saved' || provider.auth === 'oauth' || provider.temporary_keys
  const freeModel = provider.config.free_only || provider.group === 'local'

  if (asking)
    return (
      <Notice
        tone="warn"
        title={asking === 'try' ? 'Send a real message?' : `Disconnect ${provider.name}?`}
        actions={
          <>
            <button
              type="button"
              className={`btn ${asking === 'try' ? 'btn-primary' : 'btn-danger'}`}
              onClick={() => {
                setAsking('')
                void (asking === 'try' ? connection.tryIt() : connection.disconnect())
              }}
            >
              {asking === 'try' ? 'Send it' : 'Disconnect'}
            </button>
            <button type="button" className="btn" onClick={() => setAsking('')}>
              Cancel
            </button>
          </>
        }
      >
        {asking === 'try'
          ? `One short sentence is sent to ${provider.name}. It may charge you a tiny amount.`
          : `This removes the sign-in from this app.${active ? ' You will have no AI assistant until you choose another one.' : ''} Your notes and lectures stay.`}
      </Notice>
    )

  return (
    <div className="flex flex-wrap gap-2">
      {!active && (
        <button type="button" className="btn btn-primary" disabled={!!busy} onClick={connection.activate}>
          {busy === 'activate' && <Spinner />}
          Use {provider.name}
        </button>
      )}
      <button type="button" className="btn" disabled={!!busy} onClick={connection.check}>
        {busy === 'check' ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
        Check connection
      </button>
      <button type="button" className="btn" disabled={!!busy || (!provider.config.model && !freeModel)} onClick={() => (mayCost ? setAsking('try') : void connection.tryIt())}>
        {busy === 'try' && <Spinner />}
        Send a test message
      </button>
      {active && !hasSignIn && (
        <button type="button" className="btn" disabled={!!busy} onClick={connection.stopUsing}>
          Stop using it
        </button>
      )}
      {hasSignIn && (
        <button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => setAsking('disconnect')}>
          {provider.auth === 'oauth' ? 'Sign out' : 'Disconnect'}
        </button>
      )}
    </div>
  )
}
