export type UiMode = 'classic' | 'modern';

export const UI_MODE_STORAGE_KEY = 'mlh_ui_mode';

export function getUiMode(): UiMode {
  try {
    return window.localStorage.getItem(UI_MODE_STORAGE_KEY) === 'modern' ? 'modern' : 'classic';
  } catch {
    return 'classic';
  }
}

export function switchUiMode(mode: UiMode): void {
  try {
    window.localStorage.setItem(UI_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  const hash = window.location.hash || '';
  window.location.href = mode === 'modern' ? `/modern.html${hash}` : `/${hash}`;
}
