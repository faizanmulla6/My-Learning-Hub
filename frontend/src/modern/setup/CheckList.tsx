import { Check, CircleDashed, Minus, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { RUNS_ON } from '../assistant/status'
import type { RunsOn } from '../assistant/types'
import { Details } from '../ui/Notice'
import type { CheckState, SystemCheckItem } from './setup-api'

const LOOK: Record<CheckState, { icon: typeof Check; text: string; ink: string }> = {
  ready: { icon: Check, text: 'Ready', ink: 'text-ok-ink' },
  attention: { icon: TriangleAlert, text: 'Needs attention', ink: 'text-warn-ink' },
  missing: { icon: CircleDashed, text: 'Not set up', ink: 'text-ink-2' },
  off: { icon: CircleDashed, text: 'Not in use', ink: 'text-ink-2' },
  skipped: { icon: Minus, text: 'Skipped', ink: 'text-ink-3' },
}

export function CheckMark({ state }: { state: CheckState }) {
  const { icon: Icon, text, ink } = LOOK[state]
  return (
    <span className={`status ${ink}`}>
      <Icon className="h-4 w-4" aria-hidden="true" />
      {text}
    </span>
  )
}

/** Plain meaning first. The paths and versions are one press away. */
export function CheckRow({ item, actions }: { item: SystemCheckItem; actions?: ReactNode }) {
  const place = item.runs ? RUNS_ON[item.runs as RunsOn] : null
  return (
    <div className="space-y-2 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-semibold">
          {item.name}
          {place && item.id !== 'ffmpeg' && item.id !== 'pypdf' && item.id !== 'yt_dlp' && (
            <span className="ml-2 inline-flex items-center gap-1 text-[0.8125rem] font-normal text-ink-3">
              <place.icon className="h-3.5 w-3.5" aria-hidden="true" />
              {place.label}
            </span>
          )}
        </h3>
        <CheckMark state={item.state} />
      </div>
      <p className="text-sm">{item.meaning}</p>
      <p className="hint">{item.use}</p>
      {item.action && item.state !== 'ready' && item.state !== 'skipped' && <p className="margin-note">{item.action}</p>}
      <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
        {actions}
        {item.technical && <Details>{item.technical}</Details>}
      </div>
    </div>
  )
}
