import { useEffect, useState } from 'react'
import { ApiError, asApiError } from '../http'
import { ErrorNotice, Notice } from '../ui/Notice'
import { OutsideLink, Spinner } from './ConnectionResult'
import { ModelPicker } from './ModelPicker'
import { providerApi } from './provider-api'
import { refreshProviders } from './provider-store'
import type { Provider } from './types'
import type { Connection } from './useConnection'

const WELCOMED_KEY = 'mlh_chatgpt_plan_welcomed'
export const USAGE_URL = 'https://chatgpt.com/settings/usage'

function OpenAIMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
      <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
    </svg>
  )
}

export function ChatGPTPanel({ provider, connection }: { provider: Provider; connection: Connection }) {
  const [waiting, setWaiting] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [welcome, setWelcome] = useState(false)
  const account = provider.account

  // The sign-in finishes in another tab, so ask the app how it went.
  // Polling starts and stops with `waiting` only
  useEffect(() => {
    if (!waiting) return
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    const poll = async () => {
      try {
        const login = await providerApi.loginStatus()
        if (stopped) return
        if (login.status === 'waiting') {
          timer = setTimeout(poll, 1500)
          return
        }
        setWaiting('')
        if (login.status === 'done') {
          if (localStorage.getItem(WELCOMED_KEY) !== '1') setWelcome(true)
          await connection.change({})
        } else if (login.status === 'failed') setError(new ApiError(login.error ?? 'The sign-in did not finish.', login))
        await refreshProviders()
      } catch (caught) {
        if (stopped) return
        setWaiting('')
        setError(asApiError(caught))
      }
    }
    timer = setTimeout(poll, 1500)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [waiting])

  const signIn = async (newAccount = false) => {
    setError(null)
    // Opened before the request so the browser does not treat it as an unwanted pop-up.
    const tab = window.open('', '_blank')
    try {
      const { auth_url } = await providerApi.startLogin(newAccount)
      setWaiting(auth_url)
      if (tab) {
        tab.opener = null
        tab.location.href = auth_url
      }
    } catch (caught) {
      tab?.close()
      setError(asApiError(caught))
    }
  }

  if (waiting)
    return (
      <Notice
        title="Finish signing in on OpenAI’s page"
        actions={
          <>
            <a className="btn" href={waiting} target="_blank" rel="noreferrer">
              Open the page again
            </a>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setWaiting('')
                void providerApi.cancelLogin().catch(() => {})
              }}
            >
              Cancel
            </button>
          </>
        }
      >
        <span className="inline-flex items-center gap-2">
          <Spinner /> Waiting. This page continues by itself.
        </span>
      </Notice>
    )

  if (!account?.signed_in)
    return (
      <div className="space-y-4">
        {error && <ErrorNotice error={error} />}
        <p className="text-sm text-ink-2">
          You sign in on OpenAI’s own page and choose whether to share your plan. This app never sees your password. Using your plan this way adds
          no charge from this app; OpenAI’s limits for your plan apply.
        </p>
        <button type="button" className="btn btn-chatgpt" onClick={() => signIn()}>
          <OpenAIMark />
          Continue with ChatGPT
        </button>
      </div>
    )

  return (
    <div className="space-y-5">
      {error && <ErrorNotice error={error} />}
      {welcome && (
        <Notice
          tone="ok"
          title="You’re using your ChatGPT plan"
          actions={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                localStorage.setItem(WELCOMED_KEY, '1')
                setWelcome(false)
              }}
            >
              Got it
            </button>
          }
        >
          What you do here counts towards your ChatGPT plan’s limits, shared with other apps you connect.
        </Notice>
      )}
      <dl className="facts">
        <dt>Signed in as</dt>
        <dd>{account.email || account.name || 'Your ChatGPT account'}</dd>
        <dt>Limits</dt>
        <dd>
          Set by your ChatGPT plan. <OutsideLink href={USAGE_URL}>Manage usage</OutsideLink>
        </dd>
      </dl>
      {account.plan_shared === false && (
        <Notice
          tone="warn"
          title="Your plan is not shared with this app"
          actions={
            <button type="button" className="btn btn-chatgpt" onClick={() => signIn()}>
              <OpenAIMark />
              Continue with ChatGPT
            </button>
          }
        >
          Sign in again and allow plan usage.
        </Notice>
      )}
      {account.plan_shared !== false && (
        <ModelPicker provider={provider} value={provider.config.model ?? ''} disabled={!!connection.busy} auto onPick={(model) => connection.change({ model })} />
      )}
      <button type="button" className="link text-sm" onClick={() => signIn(true)}>
        Use a different ChatGPT account
      </button>
    </div>
  )
}
