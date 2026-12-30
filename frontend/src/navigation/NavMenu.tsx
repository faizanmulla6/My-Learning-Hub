import { Check, Palette, Pin, PinOff, RotateCcw } from 'lucide-react'
import { Menu, type MenuPosition } from '../ui/Menu'
import { DOCKS, setAppearance, useAppearance } from '../theme/appearance.ts'
import type { Destination } from './destinations'
import { DOCK_LABELS, moveDock, resetNavigation, resizeNav } from './dock'
import { go } from './route'

interface Props {
  at: MenuPosition
  onClose: () => void
  /** Set when opened from a taskbar item. */
  item?: Destination
}

export function NavMenu({ at, onClose, item }: Props) {
  const { dock, size, pinned } = useAppearance()
  const pins = pinned.split(',').filter(Boolean)
  const isPinned = item && pins.includes(item.id)
  const side = dock === 'left' || dock === 'right'
  const run = (action: () => void) => () => {
    onClose()
    action()
  }

  return (
    <Menu label="Navigation options" at={at} onClose={onClose}>
      {item && (
        <button
          type="button"
          role="menuitem"
          className="menu-item"
          onClick={run(() =>
            setAppearance({ pinned: (isPinned ? pins.filter((id) => id !== item.id) : [...pins, item.id]).join(',') }),
          )}
        >
          {isPinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
          {isPinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
        </button>
      )}
      <p className="menu-label" role="presentation">
        Navigation position
      </p>
      {DOCKS.map((id) => (
        <button
          key={id}
          type="button"
          role="menuitemradio"
          aria-checked={dock === id}
          className="menu-item"
          onClick={run(() => moveDock(id))}
        >
          <Check className={`h-4 w-4 ${dock === id ? '' : 'invisible'}`} />
          {DOCK_LABELS[id]}
        </button>
      ))}
      <hr className="my-1 border-line" />
      {side && (
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={size === 'compact'}
          className="menu-item"
          onClick={run(() => resizeNav(size === 'compact' ? 'full' : 'compact'))}
        >
          <Check className={`h-4 w-4 ${size === 'compact' ? '' : 'invisible'}`} />
          Icons only
        </button>
      )}
      <button type="button" role="menuitem" className="menu-item" onClick={run(resetNavigation)}>
        <RotateCcw className="h-4 w-4" />
        Reset navigation
      </button>
      <button type="button" role="menuitem" className="menu-item" onClick={run(() => go('settings', 'appearance'))}>
        <Palette className="h-4 w-4" />
        Appearance settings
      </button>
    </Menu>
  )
}
