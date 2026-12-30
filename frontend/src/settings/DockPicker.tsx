import { useId } from 'react'
import { DOCK_LABELS, moveDock, resetNavigation, resizeNav } from '../navigation/dock'
import { DOCKS, useAppearance } from '../theme/appearance.ts'
import { Switch } from '../ui/fields'

export function DockPicker() {
  const { dock, size } = useAppearance()
  const name = useId()
  const side = dock === 'left' || dock === 'right'
  return (
    <div className="space-y-4">
      <fieldset className="dock-grid">
        <legend className="sr-only">Navigation position</legend>
        {DOCKS.map((id) => (
          <label key={id} className="dock-card">
            <input type="radio" name={name} checked={dock === id} onChange={() => moveDock(id)} />
            <span className="dock-picture" data-dock={id} aria-hidden="true">
              <i />
              <b />
            </span>
            {DOCK_LABELS[id]}
          </label>
        ))}
      </fieldset>
      {side && (
        <Switch
          label="Icons only"
          hint="A narrow bar. Names appear when you point at an icon."
          checked={size === 'compact'}
          onChange={(on) => resizeNav(on ? 'compact' : 'full')}
        />
      )}
      <p className="hint">
        You can also drag the grip on the bar to any edge, or right-click the bar. On a phone the bar is always at the top.
      </p>
      <button type="button" className="btn" onClick={resetNavigation}>
        Reset navigation
      </button>
    </div>
  )
}
