import { useEffect, useState } from 'react'
import type { AppSettings, OutputLanguage } from '../types'
import { Field } from '../ui/fields'
import { changeSettings } from './settings-store'
import { SheetSection } from './SheetSection'

export const NOTE_LANGUAGES: { value: OutputLanguage; label: string }[] = [
  { value: 'English', label: 'English' },
  { value: 'Urdu', label: 'Urdu (اردو)' },
  { value: 'Roman Urdu', label: 'Roman Urdu' },
  { value: 'Arabic', label: 'Arabic (العربية)' },
]

interface NumberProps {
  label: string
  unit: string
  value: number
  min: number
  max: number
  onSave: (value: number) => void
}

/** Saves a number once it is finished and within range, not on every keystroke. */
function NumberField({ label, unit, value, min, max, onSave }: NumberProps) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const number = Math.round(Number(text))
    const next = text.trim() && Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : value
    setText(String(next))
    if (next !== value) onSave(next)
  }
  return (
    <Field label={label} hint={`${unit}, from ${min} to ${max}`}>
      {(ids) => (
        <input
          {...ids}
          type="number"
          inputMode="numeric"
          className="field max-w-40"
          min={min}
          max={max}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
      )}
    </Field>
  )
}

export function StudyFields({ settings }: { settings: AppSettings }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <NumberField label="Study time each day" unit="Minutes" min={5} max={480} value={settings.daily_target_minutes} onSave={(daily_target_minutes) => changeSettings({ daily_target_minutes })} />
      <NumberField label="Flashcards each day" unit="Cards" min={1} max={200} value={settings.daily_target_cards} onSave={(daily_target_cards) => changeSettings({ daily_target_cards })} />
      <Field label="Write notes in" hint="You can change this for a single lecture.">
        {(ids) => (
          <select {...ids} className="field" value={settings.default_output_language} onChange={(e) => changeSettings({ default_output_language: e.target.value as OutputLanguage })}>
            {NOTE_LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
        )}
      </Field>
    </div>
  )
}

export function StudySection({ settings }: { settings: AppSettings }) {
  return (
    <SheetSection title="Daily goals and language" about="Your goals appear on the dashboard and in the taskbar.">
      <StudyFields settings={settings} />
    </SheetSection>
  )
}
