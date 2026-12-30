import type { ReactNode } from 'react'

interface Props {
  title: string
  about?: ReactNode
  aside?: ReactNode
  children: ReactNode
}

export function SheetSection({ title, about, aside, children }: Props) {
  return (
    <section className="sheet-section">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 className="sheet-title">{title}</h2>
          {about && <p className="hint max-w-prose">{about}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  )
}
