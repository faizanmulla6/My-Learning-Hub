import { FileText, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { SETTINGS_ENTRIES } from '../settings/settings-index'
import type { Lecture } from '../types'
import { Dialog } from '../ui/Dialog'
import { DESTINATIONS, SETTINGS } from './destinations'
import { routeHash } from './route'

interface Hit {
  key: string
  label: string
  place: string
  href: string
  icon: typeof Search
  text: string
}

export function QuickFind({ lectures, onClose }: { lectures: Lecture[]; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)

  const all = useMemo<Hit[]>(
    () => [
      ...DESTINATIONS.map((d) => ({ key: d.id, label: d.label, place: 'Page', href: routeHash(d.id), icon: d.icon, text: `${d.label} ${d.words}` })),
      ...SETTINGS_ENTRIES.map((s) => ({
        key: `s-${s.section}-${s.label}`,
        label: s.label,
        place: 'Setting',
        href: routeHash('settings', s.section),
        icon: SETTINGS.icon,
        text: `${s.label} ${s.words}`,
      })),
      ...lectures.map((l) => ({
        key: `l-${l.id}`,
        label: l.title,
        place: l.course || l.subject || 'Lecture',
        href: routeHash('studio', l.id),
        icon: FileText,
        text: `${l.title} ${l.course} ${l.subject} ${l.topic}`,
      })),
    ],
    [lectures],
  )
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = (words.length ? all.filter((hit) => words.every((w) => hit.text.toLowerCase().includes(w))) : all.slice(0, DESTINATIONS.length)).slice(0, 30)
  const chosen = hits[Math.min(index, hits.length - 1)]

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (step && hits.length) {
      event.preventDefault()
      const next = (Math.min(index, hits.length - 1) + step + hits.length) % hits.length
      setIndex(next)
      document.getElementById(`find-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (event.key === 'Enter' && chosen) {
      event.preventDefault()
      window.location.hash = chosen.href
      onClose()
    }
  }

  return (
    <Dialog title="Find" bare onClose={onClose} className="quick-find">
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Search className="h-4 w-4 text-ink-3" aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="find-list"
          aria-activedescendant={chosen ? `find-${hits.indexOf(chosen)}` : undefined}
          aria-label="Find a page, setting or lecture"
          placeholder="Find a page, setting or lecture"
          className="h-13 w-full bg-transparent text-base outline-none"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setIndex(0)
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <div id="find-list" role="listbox" aria-label="Results" className="max-h-[min(24rem,60dvh)] overflow-auto p-1.5">
        {hits.map((hit, i) => (
          <a
            key={hit.key}
            id={`find-${i}`}
            role="option"
            tabIndex={-1}
            aria-selected={hit === chosen}
            data-current={hit === chosen}
            href={hit.href}
            className="menu-item"
            onClick={onClose}
          >
            <hit.icon className="h-4 w-4 text-ink-3" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate" dir="auto">
              {hit.label}
            </span>
            <span className="hint shrink-0 max-w-40 truncate">{hit.place}</span>
          </a>
        ))}
        {hits.length === 0 && <p className="hint px-3 py-6 text-center">Nothing matches “{query}”.</p>}
      </div>
    </Dialog>
  )
}
