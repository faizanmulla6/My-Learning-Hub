import { LayoutTemplate, Sparkles } from 'lucide-react'
import { getUiMode, switchUiMode, type UiMode } from '../uiMode'

const OPTIONS: { id: UiMode; title: string; about: string; badge: string; icon: typeof Sparkles }[] = [
  { id: 'classic', title: 'Classic', about: 'The original white and cobalt layout, with four themes and tabbed settings.', badge: 'Default', icon: LayoutTemplate },
  { id: 'modern', title: 'Modern', about: 'The redesign, with ten themes, searchable settings and new page layouts.', badge: 'New', icon: Sparkles },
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
      {OPTIONS.map(({ id, title, about, badge, icon: Icon }) => {
        const active = current === id
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            onClick={() => void choose(id)}
            className={`rounded-xl border p-4 text-left transition ${active ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-line bg-surface hover:bg-subtle'}`}
          >
            <span className="mb-1.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink">
                <Icon className={`h-4 w-4 ${active ? 'text-accent-ink' : 'text-ink-3'}`} aria-hidden="true" />
                {title}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-2xs font-semibold ${active ? 'bg-accent text-on-accent' : 'bg-subtle text-ink-2'}`}>
                {active ? 'Active' : badge}
              </span>
            </span>
            <span className="block text-xs leading-relaxed text-ink-2">{about}</span>
          </button>
        )
      })}
    </div>
  )
}
