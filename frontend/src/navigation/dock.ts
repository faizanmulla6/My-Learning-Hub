import { flushSync } from 'react-dom'
import { type Appearance, DEFAULT_APPEARANCE, type Dock, setAppearance } from '../theme/appearance.ts'

export const DOCK_LABELS: Record<Dock, string> = {
  left: 'Left side',
  right: 'Right side',
  top: 'Top',
  bottom: 'Taskbar at the bottom',
}

/** The edge a dragged bar would land on. Nothing in the middle, so a drag can be abandoned. */
export function dockAt(x: number, y: number, width: number, height: number): Dock | null {
  const distances: [Dock, number][] = [
    ['left', x / width],
    ['right', 1 - x / width],
    ['top', y / height],
    ['bottom', 1 - y / height],
  ]
  const [edge, distance] = distances.reduce((a, b) => (b[1] < a[1] ? b : a))
  return distance <= 0.3 ? edge : null
}

/** The bar is drawn anew at its new edge, so keyboard users are put back on its handle. */
function keepFocus() {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) document.querySelector<HTMLElement>('.nav-handle')?.focus({ preventScroll: true })
  })
}

function move(patch: Partial<Appearance>) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (calm || !document.startViewTransition || document.hidden) {
    setAppearance(patch)
    return keepFocus()
  }
  document.startViewTransition(() => {
    flushSync(() => setAppearance(patch))
    keepFocus()
  })
}

export function moveDock(dock: Dock) {
  move({ dock })
}

export function resizeNav(size: Appearance['size']) {
  move({ size })
}

export function resetNavigation() {
  const { dock, size, pinned } = DEFAULT_APPEARANCE
  move({ dock, size, pinned })
}
