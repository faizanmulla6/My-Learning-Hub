import { Check } from 'lucide-react'
import { getUiMode, switchUiMode, type UiMode } from '../uiMode'

const OPTIONS: { id: UiMode; title: string; about: string }[] = [
  { id: 'classic', title: 'Classic', about: 'The original layout, with four themes.' },
  { id: 'modern', title: 'Modern', about: 'The redesign, with simpler pages and ten themes.' },
]

interface Props {
  /** Runs before leaving the page. Answer false to stay, for example when saving failed. */
  beforeSwitch?: () => Promise<boolean>
}

export function UiModePicker({ beforeSwitch }: Props) {
  const current = getUiMode()
  const choose = async (mode: UiMode) => {
    if (mode === current) return
    if (beforeSwitch && !(await beforeSwitch())) return
    switchUiMode(mode)
  }

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {OPTIONS.map(({ id, title, about }) => {
        const active = current === id
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => void choose(id)}
            className={`flex flex-col justify-start rounded-xl border p-4 text-left transition ${active ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-line bg-surface hover:bg-subtle'}`}
          >
            <span className="mb-1 flex items-center justify-between gap-2 text-sm font-semibold text-ink">
              {title}
              {active && <Check className="h-4 w-4 text-accent-ink" aria-hidden="true" />}
            </span>
            <span className="block text-xs leading-relaxed text-ink-2">{about}</span>
          </button>
        )
      })}
    </div>
  )
}
