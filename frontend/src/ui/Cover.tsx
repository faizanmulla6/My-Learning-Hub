/** Stands in for a thumbnail: a plain bound cover with the title on it. */
export function Cover({ title }: { title: string }) {
  return (
    <span className="cover ornament" aria-hidden="true">
      <span dir="auto">{title}</span>
    </span>
  )
}
