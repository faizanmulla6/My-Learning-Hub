import { CheckCircle2, CircleAlert, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ApiError } from '../http'

const LOOK = {
  info: { icon: Info, box: '', ink: 'text-ink-3' },
  ok: { icon: CheckCircle2, box: 'notice-ok', ink: 'text-ok-ink' },
  warn: { icon: TriangleAlert, box: 'notice-warn', ink: 'text-warn-ink' },
  bad: { icon: CircleAlert, box: 'notice-bad', ink: 'text-bad-ink' },
}
export type Tone = keyof typeof LOOK

interface Props {
  tone?: Tone
  title?: ReactNode
  children?: ReactNode
  actions?: ReactNode
}

export function Notice({ tone = 'info', title, children, actions }: Props) {
  const { icon: Icon, box, ink } = LOOK[tone]
  return (
    <div className={`notice ${box}`} role={tone === 'bad' ? 'alert' : 'status'}>
      <Icon className={`h-4 w-4 ${ink}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-ink-2">{children}</div>}
        {actions && <div className="flex flex-wrap gap-2 pt-1.5">{actions}</div>}
      </div>
    </div>
  )
}

export function ErrorNotice({ error, actions }: { error: ApiError; actions?: ReactNode }) {
  return (
    <Notice tone="bad" title={error.message} actions={actions}>
      {error.hint && <p>{error.hint}</p>}
      {error.detail && <Details>{error.detail}</Details>}
    </Notice>
  )
}

export function Details({ children, label = 'Technical details' }: { children: ReactNode; label?: string }) {
  return (
    <details className="text-ink-2">
      <summary className="w-fit text-[0.8125rem] underline decoration-line-strong underline-offset-4">{label}</summary>
      <div className="log mt-2">{children}</div>
    </details>
  )
}
