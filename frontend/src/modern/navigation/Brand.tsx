import { routeHash } from './route'

/** An open book under an eight-pointed star. */
export function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
      <path d="M16 3l2.1 2.9 3.5-.5-.5 3.5L24 11l-2.9 2.1.5 3.5-3.5-.5L16 19l-2.1-2.9-3.5.5.5-3.5L8 11l2.900-2.100-.5-3.500 3.500.5z" fill="var(--nav-mark)" />
      <path d="M4 18.500c4.500-.6 8.700.4 12 3.300 3.300-2.900 7.500-3.900 12-3.300v8.300c-4.500-.6-8.700.4-12 3.200-3.300-2.800-7.500-3.800-12-3.200z" fill="none" stroke="currentColor" strokeWidth="1.900" strokeLinejoin="round" />
      <path d="M16 21.800V30" stroke="currentColor" strokeWidth="1.900" />
    </svg>
  )
}

export function Brand({ iconOnly = false }: { iconOnly?: boolean }) {
  return (
    <a href={routeHash('dashboard')} className="nav-brand" aria-label={iconOnly ? 'My Learning Hub, dashboard' : undefined}>
      <BrandMark />
      {!iconOnly && <span>My Learning Hub</span>}
    </a>
  )
}
