import { Check, Cloud, HardDrive, Loader2, Network, TriangleAlert, WifiOff } from 'lucide-react'
import type { Provider, RunsOn } from './types'

export const RUNS_ON: Record<RunsOn, { label: string; icon: typeof Cloud }> = {
  computer: { label: 'On this computer', icon: HardDrive },
  network: { label: 'On your network', icon: Network },
  cloud: { label: 'In the cloud', icon: Cloud },
  unknown: { label: 'Depends on the address', icon: Network },
  '': { label: 'Not set', icon: Cloud },
}

/** One or two words on how a provider is doing. Never says ready without a successful check. */
export function ProviderState({ provider, busy = false }: { provider: Provider; busy?: boolean }) {
  if (busy)
    return (
      <span className="status text-ink-3">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Checking
      </span>
    )
  if (!provider.configured) return null
  const look = {
    ready: { icon: Check, text: 'Ready', ink: 'text-ok-ink' },
    unverified: { icon: Check, text: 'Connected, not tested', ink: 'text-ink-2' },
    attention: { icon: TriangleAlert, text: 'Needs attention', ink: 'text-warn-ink' },
    unreachable: { icon: WifiOff, text: 'Not reachable', ink: 'text-warn-ink' },
    none: { icon: null, text: 'Not checked yet', ink: 'text-ink-3' },
  }[provider.status?.state ?? 'none']
  return (
    <span className={`status ${look.ink}`}>
      {look.icon && <look.icon className="h-3.5 w-3.5" aria-hidden="true" />}
      {look.text}
    </span>
  )
}

export function checkedAt(iso?: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  const today = date.toDateString() === new Date().toDateString()
  return today
    ? `today at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : date.toLocaleDateString([], { day: 'numeric', month: 'long' })
}
