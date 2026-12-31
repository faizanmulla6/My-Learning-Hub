import type { MouseEventHandler } from 'react'
import type { Destination } from './destinations'
import { routeHash } from './route'

interface Props {
  item: Destination
  current: boolean
  /** Icon only. The name is then the tooltip and the accessible name. */
  iconOnly?: boolean
  onContextMenu?: MouseEventHandler
}

export function NavItem({ item, current, iconOnly = false, onContextMenu }: Props) {
  const Icon = item.icon
  return (
    <a
      href={routeHash(item.id)}
      className="nav-item"
      aria-current={current ? 'page' : undefined}
      aria-label={iconOnly ? item.label : undefined}
      title={iconOnly ? item.label : undefined}
      onContextMenu={onContextMenu}
    >
      <Icon className="h-[1.15rem] w-[1.15rem]" strokeWidth={1.75} aria-hidden="true" />
      {!iconOnly && <span className="truncate">{item.label}</span>}
      {current && <span className="nuqta" aria-hidden="true" />}
    </a>
  )
}
