import { type ReactNode, useEffect, useId, useRef } from 'react'

export interface MenuPosition {
  x: number
  y: number
  /** Open upwards or towards the left when the button sits near that edge. */
  up?: boolean
  left?: boolean
}

interface Props {
  label: string
  at: MenuPosition
  onClose: () => void
  children: ReactNode
  className?: string
}

/** Where to open a menu so that it stays on the screen. */
export function menuBeside(element: Element, side: 'below' | 'beside' = 'below'): MenuPosition {
  const box = element.getBoundingClientRect()
  const up = box.top > window.innerHeight / 2
  const left = box.left > window.innerWidth / 2
  if (side === 'beside') return { x: left ? box.left - 6 : box.right + 6, y: up ? box.bottom : box.top, up, left }
  return { x: left ? box.right : box.left, y: up ? box.top - 6 : box.bottom + 6, up, left }
}

/** A popup list. Arrow keys move, letters jump, Escape closes and returns focus. */
export function Menu({ label, at, onClose, children, className = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const menu = ref.current
    if (!menu) return
    const before = document.activeElement as HTMLElement | null
    if (!menu.matches(':popover-open')) menu.showPopover()
    const first = menu.querySelector<HTMLElement>('input, [aria-checked="true"], [role^="menuitem"], button, a')
    first?.focus({ preventScroll: true })
    const onToggle = (event: Event) => {
      if ((event as ToggleEvent).newState === 'closed') close.current()
    }
    menu.addEventListener('toggle', onToggle)
    return () => {
      menu.removeEventListener('toggle', onToggle)
      if (menu.contains(document.activeElement) || document.activeElement === document.body)
        before?.focus({ preventScroll: true })
    }
  }, [])

  const onKeyDown = (event: React.KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled), a') ?? [])]
    const index = items.indexOf(document.activeElement as HTMLElement)
    const typing = document.activeElement instanceof HTMLInputElement
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    let next: HTMLElement | undefined
    if (step) next = items[(index + step + items.length) % items.length]
    else if (event.key === 'Home' && !typing) next = items[0]
    else if (event.key === 'End' && !typing) next = items.at(-1)
    else if (event.key === 'Tab') {
      onClose()
      return
    } else if (!typing && event.key.length === 1 && /\S/.test(event.key)) {
      const letter = event.key.toLowerCase()
      next = [...items.slice(index + 1), ...items].find((i) => i.textContent?.trim().toLowerCase().startsWith(letter))
    }
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  const style: React.CSSProperties = {
    position: 'fixed',
    inset: 'auto',
    margin: 0,
    maxWidth: 'calc(100vw - 1rem)',
    maxHeight: at.up ? `${at.y - 8}px` : `calc(100dvh - ${at.y + 8}px)`,
    overflow: 'auto',
    [at.left ? 'right' : 'left']: at.left ? `calc(100vw - ${at.x}px)` : at.x,
    [at.up ? 'bottom' : 'top']: at.up ? `calc(100dvh - ${at.y}px)` : at.y,
  }

  return (
    <div ref={ref} id={id} popover="auto" role="menu" aria-label={label} className={`menu ${className}`} style={style} onKeyDown={onKeyDown}>
      {children}
    </div>
  )
}
