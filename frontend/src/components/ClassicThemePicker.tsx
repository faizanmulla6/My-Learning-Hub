import { setAppearance, useAppearance } from '../theme/appearance.ts';
import { UI_THEME_OPTIONS, classicTheme } from '../uiTheme';

/** Classic's four themes. The saved appearance is the only record of which one is chosen. */
export function ClassicThemePicker({ className = 'sm:grid-cols-2' }: { className?: string }) {
  const shown = classicTheme(useAppearance().theme);

  return (
    <div className={`grid grid-cols-1 gap-3 ${className}`}>
      {UI_THEME_OPTIONS.map((t) => {
        const active = shown === t.id;
        return (
          <button
            key={t.id}
            type="button"
            aria-pressed={active}
            onClick={() => setAppearance({ theme: t.id })}
            className={`rounded-xl border p-3.5 text-left transition ${
              active ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-line bg-surface hover:bg-subtle'
            }`}
          >
            <span className="mb-2 flex items-center gap-1.5">
              {t.swatches.map((hex) => (
                <span key={hex} className="h-4 w-4 rounded-full border border-line-strong" style={{ backgroundColor: hex }} />
              ))}
              {active && (
                <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-on-accent">Active</span>
              )}
            </span>
            <span className="block text-xs font-bold text-ink">{t.name}</span>
            <span className="mt-0.5 block text-[11px] text-ink-3">{t.subtitle}</span>
          </button>
        );
      })}
    </div>
  );
}
