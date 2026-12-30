import { Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useAppearance } from '../theme/appearance.ts'
import type { Lecture, ProgressDashboard, UserAccount } from '../types'
import { Dialog } from '../ui/Dialog'
import type { MenuPosition } from '../ui/Menu'
import { useMediaQuery } from '../ui/useMediaQuery'
import { Brand } from './Brand'
import { type Destination, SETTINGS } from './destinations'
import { DOCK_LABELS, resizeNav } from './dock'
import { DockHandle } from './DockHandle'
import { NavItem } from './NavItem'
import { NavMenu } from './NavMenu'
import { AccountControl, AssistantLink, Clock, TodayLink } from './NavStatus'
import { QuickFind } from './QuickFind'
import type { Route } from './route'
import { SideNav } from './SideNav'
import { Taskbar } from './Taskbar'
import { TopNav } from './TopNav'
import { useScrollMemory } from './useScrollMemory'

interface Props {
  route: Route
  lectures: Lecture[]
  recent: Lecture[]
  subjects: string[]
  progress: ProgressDashboard | null
  user: UserAccount | null
  onSignIn: () => void
  onSignOut: () => void
  children: ReactNode
}

/**
 * One nav and one main, always in the same place in the page. Moving the bar only
 * changes the grid around them, so an open lecture keeps playing and keeps its place.
 */
export function NavigationShell(props: Props) {
  const { route, lectures, recent, subjects, progress, user, onSignIn, onSignOut, children } = props
  const appearance = useAppearance()
  const phone = useMediaQuery('(max-width: 767px)')
  const small = useMediaQuery('(max-width: 1023px)')
  const [menu, setMenu] = useState<{ at: MenuPosition; item?: Destination } | null>(null)
  const [finding, setFinding] = useState(false)
  const [sheet, setSheet] = useState(false)
  const main = useRef<HTMLElement>(null)
  useScrollMemory(main, `${route.view}/${route.detail}`)

  const dock = phone ? 'phone' : appearance.dock
  const side = dock === 'left' || dock === 'right'
  const iconOnly = side && (small || appearance.size === 'compact')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      event.preventDefault()
      setFinding((open) => !open)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => setSheet(false), [route, phone])

  const account = (small: boolean) => <AccountControl user={user} onSignIn={onSignIn} onSignOut={onSignOut} iconOnly={small} />
  const find = (label: boolean) => (
    <button type="button" className="nav-item nav-item-small" onClick={() => setFinding(true)} aria-label={label ? undefined : 'Find'} title="Find (Ctrl or Cmd + K)">
      <Search className="h-4 w-4" aria-hidden="true" />
      {label && 'Find'}
    </button>
  )
  const handle = <DockHandle onMenu={(at) => setMenu({ at })} />
  const settings = (label: boolean) => <NavItem item={SETTINGS} iconOnly={!label} current={route.view === 'settings'} />

  return (
    <div className="shell" data-dock={dock} data-size={iconOnly ? 'compact' : 'full'}>
      <a
        className="skip-link"
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          main.current?.focus()
        }}
      >
        Skip to page
      </a>
      <nav
        className="nav ornament no-print"
        aria-label="Main"
        onContextMenu={(event) => {
          if (phone) return
          event.preventDefault()
          setMenu({ at: { x: event.clientX, y: event.clientY, up: event.clientY > innerHeight / 2, left: event.clientX > innerWidth / 2 } })
        }}
      >
        {side && (
          <>
            <div className="nav-head">
              <Brand iconOnly={iconOnly} />
              {handle}
            </div>
            <SideNav route={route} subjects={subjects} iconOnly={iconOnly} />
            <div className="nav-foot">
              {find(!iconOnly)}
              <AssistantLink iconOnly={iconOnly} />
              {settings(!iconOnly)}
              {account(iconOnly)}
              {!small && (
                <button
                  type="button"
                  className="nav-item nav-item-small"
                  aria-label={iconOnly ? 'Show names' : undefined}
                  title={iconOnly ? 'Show names' : undefined}
                  onClick={() => resizeNav(iconOnly ? 'full' : 'compact')}
                >
                  {iconOnly ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
                  {!iconOnly && 'Icons only'}
                </button>
              )}
            </div>
          </>
        )}
        {dock === 'top' && (
          <>
            <Brand iconOnly={small} />
            <TopNav view={route.view} />
            <div className="nav-foot">
              {find(false)}
              <AssistantLink iconOnly />
              {settings(false)}
              {account(true)}
              {handle}
            </div>
          </>
        )}
        {dock === 'bottom' && (
          <>
            <Taskbar route={route} recent={recent} onFind={() => setFinding(true)} onItemMenu={(at, item) => setMenu({ at, item })} />
            <div className="nav-foot">
              {!small && <TodayLink progress={progress} />}
              {find(false)}
              <AssistantLink iconOnly={small} />
              {account(true)}
              <Clock />
              {handle}
            </div>
          </>
        )}
        {phone && (
          <>
            <Brand />
            <div className="nav-foot">
              {find(false)}
              <button type="button" className="nav-tool" aria-label="Open menu" aria-haspopup="dialog" onClick={() => setSheet(true)}>
                <MenuIcon className="h-5 w-5" />
              </button>
            </div>
          </>
        )}
      </nav>

      <main ref={main} id="main" className="page" tabIndex={-1}>
        <div className="page-content">{children}</div>
      </main>

      {sheet && phone && (
        <Dialog title="Menu" onClose={() => setSheet(false)} className="nav-sheet">
          <div className="nav nav-in-sheet" onClick={(event) => (event.target as Element).closest('a') && setSheet(false)}>
            <SideNav route={route} subjects={subjects} iconOnly={false} />
            <div className="nav-foot">
              <AssistantLink />
              {settings(true)}
              {account(false)}
            </div>
          </div>
        </Dialog>
      )}
      {menu && <NavMenu at={menu.at} item={menu.item} onClose={() => setMenu(null)} />}
      {finding && <QuickFind lectures={lectures} onClose={() => setFinding(false)} />}
      {!phone && (
        <p className="sr-only" aria-live="polite">
          Navigation: {DOCK_LABELS[appearance.dock]}
          {iconOnly ? ', icons only' : ''}
        </p>
      )}
    </div>
  )
}
