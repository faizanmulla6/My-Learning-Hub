import { FileText, Pin, PinOff, Search } from 'lucide-react'
import { useState } from 'react'
import { setAppearance, useAppearance } from '../theme/appearance.ts'
import type { Lecture } from '../types'
import { Menu, type MenuPosition, menuBeside } from '../ui/Menu'
import { BrandMark } from './Brand'
import { DESTINATIONS, type Destination, GROUPS, SETTINGS } from './destinations'
import { NavItem } from './NavItem'
import { type Route, routeHash } from './route'

interface Props {
  route: Route
  recent: Lecture[]
  onFind: () => void
  onItemMenu: (at: MenuPosition, item: Destination) => void
}

export function Taskbar({ route, recent, onFind, onItemMenu }: Props) {
  const { pinned } = useAppearance()
  const [launcher, setLauncher] = useState<MenuPosition | null>(null)
  const pins = pinned.split(',').filter(Boolean)
  const shown = pins
    .map((id) => DESTINATIONS.find((item) => item.id === id))
    .filter((item): item is Destination => item !== undefined)
  // Where you are always has a place on the bar, pinned or not.
  const here = DESTINATIONS.find((item) => item.id === route.view)
  if (here && !shown.includes(here)) shown.push(here)

  const togglePin = (id: string) =>
    setAppearance({ pinned: (pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id]).join(',') })

  return (
    <div className="nav-row">
      <button
        type="button"
        className="nav-item nav-launch"
        aria-haspopup="menu"
        aria-expanded={launcher !== null}
        onClick={(event) => setLauncher(menuBeside(event.currentTarget))}
      >
        <BrandMark />
        <span className="taskbar-text">Menu</span>
      </button>
      {shown.map((item) => (
        <NavItem
          key={item.id}
          item={item}
          iconOnly
          current={item.id === route.view}
          onContextMenu={(event) => {
            event.preventDefault()
            event.stopPropagation()
            onItemMenu(menuBeside(event.currentTarget), item)
          }}
        />
      ))}
      {recent.length > 0 && <span className="nav-divider" aria-hidden="true" />}
      {recent.map((lecture) => {
        const open = route.view === 'studio' && route.detail === String(lecture.id)
        return (
          <a key={lecture.id} href={routeHash('studio', lecture.id)} className="nav-item nav-lecture" title={lecture.title} aria-current={open ? 'page' : undefined}>
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span className="truncate" dir="auto">
              {lecture.title}
            </span>
            {open && <span className="nuqta" aria-hidden="true" />}
          </a>
        )
      })}
      {launcher && (
        <Menu label="All places" at={launcher} onClose={() => setLauncher(null)} className="launcher">
          <button
            type="button"
            role="menuitem"
            className="menu-item border border-line-strong"
            onClick={() => {
              setLauncher(null)
              onFind()
            }}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Find a page or lecture
          </button>
          {[...GROUPS, { name: 'App', items: [SETTINGS] }].map((group) => (
            <div key={group.name} role="group" aria-label={group.name}>
              <p className="menu-label">{group.name}</p>
              {group.items.map((item) => (
                <div key={item.id} className="flex">
                  <a role="menuitem" className="menu-item" href={routeHash(item.id)} onClick={() => setLauncher(null)}>
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </a>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={pins.includes(item.id)}
                    aria-label={`Keep ${item.label} on the taskbar`}
                    title={pins.includes(item.id) ? 'Unpin from taskbar' : 'Pin to taskbar'}
                    className="menu-item w-auto text-ink-3"
                    onClick={() => togglePin(item.id)}
                  >
                    {pins.includes(item.id) ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                  </button>
                </div>
              ))}
            </div>
          ))}
        </Menu>
      )}
    </div>
  )
}
