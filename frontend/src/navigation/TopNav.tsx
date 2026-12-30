import { ChevronDown } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Menu, type MenuPosition, menuBeside } from '../ui/Menu'
import { DESTINATIONS, SETTINGS } from './destinations'
import { NavItem } from './NavItem'
import { type AppView, routeHash } from './route'

const ITEMS = DESTINATIONS.filter((item) => item !== SETTINGS)

/** Shows as many places as fit. The rest go under More. */
export function TopNav({ view }: { view: AppView }) {
  const box = useRef<HTMLDivElement>(null)
  const ruler = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(ITEMS.length)
  const [menu, setMenu] = useState<MenuPosition | null>(null)

  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => {
      const widths = [...(ruler.current?.children ?? [])].map((child) => (child as HTMLElement).offsetWidth)
      const room = element.clientWidth
      const total = widths.reduce((sum, width) => sum + width, 0)
      if (total <= room) return setFit(widths.length)
      let used = 96 // The More button.
      let count = 0
      while (count < widths.length && used + widths[count] <= room) used += widths[count++]
      setFit(count)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (ruler.current) observer.observe(ruler.current)
    return () => observer.disconnect()
  }, [])

  const isCurrent = (id: string) => id === view || (id === 'courses' && view === 'studio')
  const hidden = ITEMS.slice(fit)
  return (
    <div ref={box} className="nav-row">
      <div ref={ruler} className="nav-ruler" aria-hidden="true" inert>
        {ITEMS.map((item) => (
          <NavItem key={item.id} item={item} current={false} />
        ))}
      </div>
      {ITEMS.slice(0, fit).map((item) => (
        <NavItem key={item.id} item={item} current={isCurrent(item.id)} />
      ))}
      {hidden.length > 0 && (
        <button
          type="button"
          className="nav-item"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          onClick={(event) => setMenu(menuBeside(event.currentTarget))}
        >
          More
          {hidden.some((item) => isCurrent(item.id)) && <span className="nuqta" aria-hidden="true" />}
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {menu && (
        <Menu label="More places" at={menu} onClose={() => setMenu(null)}>
          {hidden.map((item) => (
            <a key={item.id} role="menuitem" className="menu-item" href={routeHash(item.id)} aria-current={isCurrent(item.id) ? 'page' : undefined} onClick={() => setMenu(null)}>
              <item.icon className="h-4 w-4" aria-hidden="true" />
              {item.label}
              {isCurrent(item.id) && <span className="nuqta ml-auto" aria-hidden="true" />}
            </a>
          ))}
        </Menu>
      )}
    </div>
  )
}
