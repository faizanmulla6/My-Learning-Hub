import { Bot, LogIn, LogOut, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useProviders } from '../assistant/provider-store'
import type { ProgressDashboard, UserAccount } from '../types'
import { routeHash } from './route'

/** Which assistant answers, and whether it was working when last checked. */
export function AssistantLink({ iconOnly = false }: { iconOnly?: boolean }) {
  const { active, error } = useProviders()
  const trouble = active?.status && ['attention', 'unreachable'].includes(active.status.state)
  const name = active ? (active.id === 'chatgpt' ? 'Using ChatGPT plan' : active.name) : 'No AI assistant'
  const state = error ? 'Status unknown' : trouble ? 'Needs attention' : ''
  const text = state ? `${name}. ${state}` : name
  return (
    <a
      href={routeHash('settings', 'assistant')}
      className="nav-item nav-item-small"
      title={text}
      aria-label={iconOnly ? `AI assistant: ${text}` : undefined}
    >
      <Bot className="h-4 w-4" aria-hidden="true" />
      {!iconOnly && <span className="truncate">{name}</span>}
      {trouble && <span className="nav-alert" role="img" aria-label="Needs attention" />}
    </a>
  )
}

interface AccountProps {
  user: UserAccount | null
  onSignIn: () => void
  onSignOut: () => void
  iconOnly?: boolean
}

export function AccountControl({ user, onSignIn, onSignOut, iconOnly = false }: AccountProps) {
  if (!user)
    return (
      <button type="button" className="nav-item nav-item-small" onClick={onSignIn} title={iconOnly ? 'Sign in' : undefined} aria-label={iconOnly ? 'Sign in' : undefined}>
        <LogIn className="h-4 w-4" aria-hidden="true" />
        {!iconOnly && 'Sign in'}
      </button>
    )
  const name = user.name || user.email
  return (
    <div className="flex min-w-0 items-center">
      {!iconOnly && (
        <span className="nav-item nav-item-small min-w-0 flex-1" title={user.email}>
          <User className="h-4 w-4" aria-hidden="true" />
          <span className="truncate">{name}</span>
        </span>
      )}
      <button type="button" className="nav-tool" onClick={onSignOut} title={`Sign out ${name}`} aria-label={`Sign out ${name}`}>
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  )
}

export function TodayLink({ progress }: { progress: ProgressDashboard | null }) {
  if (!progress) return null
  const { today_minutes: done, daily_minutes: goal } = progress.targets
  const share = Math.min(1, done / Math.max(1, goal))
  return (
    <a href={routeHash('dashboard')} className="nav-item nav-item-small tabular-nums" title={`${done} of ${goal} minutes studied today`}>
      <span className="nav-meter" aria-hidden="true">
        <span style={{ height: `${share * 100}%` }} />
      </span>
      <span>
        {done}/{goal} min
      </span>
    </a>
  )
}

export function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000)
    return () => clearInterval(timer)
  }, [])
  return (
    <time className="nav-clock" dateTime={now.toISOString()} title={now.toLocaleDateString(undefined, { dateStyle: 'full' })}>
      <span>{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
      <span>{now.toLocaleDateString([], { day: 'numeric', month: 'short' })}</span>
    </time>
  )
}
