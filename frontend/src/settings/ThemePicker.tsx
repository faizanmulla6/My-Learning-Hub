import { useId } from 'react'
import { setAppearance, useAppearance } from '../theme/appearance.ts'
import { THEMES, type ThemeChoice, type ThemeId } from '../theme/themes.ts'
import { Field } from '../ui/fields'

/** A small page drawn with the theme's own colours, type and corners. */
function Swatch({ theme }: { theme: ThemeId }) {
  return (
    <span data-ui-theme={theme} className="theme-page" aria-hidden="true">
      <span className="theme-nav ornament">
        <i className="nuqta" />
        <i />
        <i />
        <i />
      </span>
      <span className="theme-body">
        <b>
          Notes <span lang="ar">عِلْم</span>
        </b>
        <i />
        <i />
        <span className="theme-row">
          <em />
          <u />
        </span>
      </span>
    </span>
  )
}

export function ThemePicker() {
  const { theme, light, dark } = useAppearance()
  const name = useId()
  const card = (id: ThemeChoice, title: string, about: string, picture: React.ReactNode) => (
    <label key={id} className="theme-card">
      <input type="radio" name={name} checked={theme === id} onChange={() => setAppearance({ theme: id })} />
      {picture}
      <span className="theme-name">
        {title}
        {theme === id && <span className="nuqta" aria-hidden="true" />}
      </span>
      <span className="hint block">{about}</span>
    </label>
  )
  const choices = (mode: 'light' | 'dark') => THEMES.filter((t) => t.mode === mode)

  return (
    <div className="space-y-4">
      <fieldset className="theme-grid">
        <legend className="sr-only">Theme</legend>
        {card(
          'system',
          'Match system',
          'Follows your light and dark setting',
          <span className="theme-split">
            <Swatch theme={light} />
            <Swatch theme={dark} />
          </span>,
        )}
        {THEMES.map((t) => card(t.id, t.name, t.about, <Swatch theme={t.id} />))}
      </fieldset>
      {theme === 'system' && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(['light', 'dark'] as const).map((mode) => (
            <Field key={mode} label={mode === 'light' ? 'When the system is light' : 'When the system is dark'}>
              {(ids) => (
                <select
                  {...ids}
                  className="field"
                  value={mode === 'light' ? light : dark}
                  onChange={(e) => setAppearance({ [mode]: e.target.value as ThemeId })}
                >
                  {[...choices(mode), ...choices(mode === 'light' ? 'dark' : 'light')].map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ))}
        </div>
      )}
    </div>
  )
}
