import { ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { BedrockPanel } from './BedrockPanel'
import { ChatGPTPanel } from './ChatGPTPanel'
import { ConnectionActions, ConnectionResult } from './ConnectionResult'
import { KeyPanel } from './KeyPanel'
import { LocalPanel } from './LocalPanel'
import { ProviderState } from './status'
import type { Provider } from './types'
import { useConnection } from './useConnection'

interface Props {
  provider: Provider
  active: boolean
  open: boolean
  onToggle: (open: boolean) => void
}

export function ProviderRow({ provider, active, open, onToggle }: Props) {
  const connection = useConnection(provider)
  const row = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (open) row.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  const Panel = { subscription: ChatGPTPanel, key: KeyPanel, aws: BedrockPanel, local: LocalPanel, custom: KeyPanel }[provider.group]
  return (
    <details ref={row} className="ledger-row" open={open} onToggle={(event) => onToggle(event.currentTarget.open)}>
      <summary>
        <ChevronRight className="chevron h-4 w-4" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 font-semibold">
            {provider.name}
            {active && (
              <>
                <span className="nuqta" aria-hidden="true" />
                <span className="text-[0.8438rem] font-normal text-ink-2">In use</span>
              </>
            )}
          </span>
          <span className="hint block">{provider.summary}</span>
        </span>
        <ProviderState provider={provider} busy={connection.busy === 'check'} />
      </summary>
      {open && (
        <div className="ledger-body space-y-5">
          <p className="margin-note">
            When you use it, {provider.data} {provider.billing}
          </p>
          <Panel provider={provider} connection={connection} />
          <ConnectionResult provider={provider} connection={connection} />
          {provider.configured && <ConnectionActions provider={provider} connection={connection} active={active} />}
        </div>
      )}
    </details>
  )
}
