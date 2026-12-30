import { type RefObject, useLayoutEffect } from 'react'

const positions = new Map<string, number>()

/** Each page keeps its own scroll position, whichever way you come back to it. */
export function useScrollMemory(ref: RefObject<HTMLElement | null>, key: string) {
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const target = positions.get(key) ?? 0
    element.scrollTop = target

    // Pages load their content after they appear, so keep trying until there is enough to scroll.
    const content = new ResizeObserver(() => {
      if (element.scrollTop < target) element.scrollTop = target
      if (element.scrollTop >= target) content.disconnect()
    })
    if (target > 0 && element.firstElementChild) content.observe(element.firstElementChild)
    const stop = () => content.disconnect()
    const giveUp = setTimeout(stop, 4000)
    const save = () => positions.set(key, element.scrollTop)

    element.addEventListener('scroll', save, { passive: true })
    element.addEventListener('wheel', stop, { passive: true })
    element.addEventListener('pointerdown', stop)
    element.addEventListener('keydown', stop)
    return () => {
      stop()
      clearTimeout(giveUp)
      element.removeEventListener('scroll', save)
      element.removeEventListener('wheel', stop)
      element.removeEventListener('pointerdown', stop)
      element.removeEventListener('keydown', stop)
    }
  }, [ref, key])
}
