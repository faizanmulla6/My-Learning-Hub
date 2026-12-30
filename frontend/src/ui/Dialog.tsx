import { X } from 'lucide-react'
import { type ReactNode, useId, useLayoutEffect, useRef } from 'react'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  className?: string
  /** Leave out the title bar when the content brings its own. The title still names the dialog. */
  bare?: boolean
}

/** Native dialog: focus stays inside, Escape closes, focus goes back to where it was. */
export function Dialog({ title, onClose, children, className = '', bare = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  // A layout effect, because focus only returns if the dialog closes before it leaves the page.
  useLayoutEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={ref}
      className={`dialog ${className}`}
      aria-labelledby={bare ? undefined : id}
      aria-label={bare ? title : undefined}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onMouseDown={(event) => {
        if (event.target === ref.current) onClose()
      }}
    >
      {bare ? (
        children
      ) : (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={id} className="font-display text-2xl leading-tight font-semibold">
              {title}
            </h2>
            <button type="button" className="btn btn-quiet btn-icon -mt-1 -mr-2" aria-label="Close" onClick={onClose}>
              <X className="h-4 w-4" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
