export type UiMode = 'classic' | 'modern'

/** index.html and modern.html read this key before anything loads, and send people to the other page. */
const KEY = 'mlh_ui_mode'

/** The page being shown is the answer. Storage can be empty, blocked, or changed by another tab. */
export function getUiMode(): UiMode {
  return window.location.pathname.endsWith('/modern.html') ? 'modern' : 'classic'
}

export function switchUiMode(mode: UiMode): void {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // Blocked storage: the switch still works, and lasts until the app is opened again.
  }
  // Replace, so Back goes to the page before the switch and not to the same page in the other interface.
  window.location.replace(`${mode === 'modern' ? '/modern.html' : '/'}${window.location.hash}`)
}
