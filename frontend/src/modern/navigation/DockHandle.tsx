import { GripVertical } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DOCKS, type Dock, useAppearance } from '../theme/appearance.ts'
import { type MenuPosition, menuBeside } from '../ui/Menu'
import { DOCK_LABELS, dockAt, moveDock } from './dock'

/** Drag it to an edge, or press it for a menu that does the same thing. */
export function DockHandle({ onMenu }: { onMenu: (at: MenuPosition) => void }) {
  const { dock } = useAppearance()
  const [target, setTarget] = useState<Dock | null>(null)
  const [dragging, setDragging] = useState(false)
  const start = useRef<{ x: number; y: number } | null>(null)
  const dragged = useRef(false)

  useEffect(() => {
    if (!dragging) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      start.current = null
      setDragging(false)
    }
    window.addEventListener('keydown', cancel, true)
    return () => window.removeEventListener('keydown', cancel, true)
  }, [dragging])

  const finish = (drop: boolean) => {
    if (drop && dragging && target && target !== dock) moveDock(target)
    start.current = null
    setDragging(false)
    setTarget(null)
  }

  return (
    <>
      <button
        type="button"
        className="nav-tool nav-handle"
        aria-label="Move navigation"
        aria-haspopup="menu"
        title="Drag to an edge, or click to choose"
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          start.current = { x: event.clientX, y: event.clientY }
          dragged.current = false
        }}
        onPointerMove={(event) => {
          if (!start.current) return
          if (!dragging) {
            if (Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) < 6) return
            dragged.current = true
            setDragging(true)
          }
          setTarget(dockAt(event.clientX, event.clientY, window.innerWidth, window.innerHeight))
        }}
        onPointerUp={() => finish(true)}
        onPointerCancel={() => finish(false)}
        onClick={(event) => {
          if (dragged.current) dragged.current = false
          else onMenu(menuBeside(event.currentTarget))
        }}
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      {dragging &&
        createPortal(
          <div className="dock-zones" aria-hidden="true">
            {DOCKS.map((id) => (
              <div key={id} className="dock-zone" data-zone={id} data-over={target === id}>
                {target === id && <span>{id === dock ? 'Leave it here' : DOCK_LABELS[id]}</span>}
              </div>
            ))}
            <p className="dock-hint">{target ? 'Let go to place it' : 'Move to an edge'}. Escape cancels.</p>
          </div>,
          document.body,
        )}
    </>
  )
}
