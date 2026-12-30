import { RotateCcw } from 'lucide-react'
import { useId, useState } from 'react'
import { applyFontPreferences, DEFAULT_FONT_PREFERENCES } from '../fontPrefs'
import { getStoredReaderTheme, READER_THEMES, setStoredReaderTheme } from '../readerTheme'
import type { AppSettings, FontPreferences } from '../types'
import { Choices, Field } from '../ui/fields'
import { FontPreview } from './FontPreview'
import { FONT_LANGUAGES, type FontField, type FontLanguage } from './font-fields'
import { changeSettings } from './settings-store'
import { SheetSection } from './SheetSection'

const SAMPLE_SIZE: Record<string, string> = { ar: '1.3rem', ur: '1.15rem' }
const FALLBACK: Record<string, string> = {
  ar: "'Amiri', 'Noto Naskh Arabic', serif",
  ur: "'Noto Naskh Arabic', serif",
}

function FontRow({ field, value, onChange }: { field: FontField; value: string; onChange: (value: string) => void }) {
  const { sample } = field
  return (
    <div className="grid items-start gap-x-6 gap-y-2 py-4 md:grid-cols-2">
      <Field label={field.label} hint={field.desc}>
        {(ids) => (
          <select {...ids} className="field" value={value} title={`Used in: ${field.usedIn}`} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {sample && (
        <p
          dir={sample.dir}
          lang={sample.lang}
          className="self-center border-s border-line ps-4"
          style={{
            fontFamily: `'${value}', ${FALLBACK[sample.lang ?? ''] ?? "'Plus Jakarta Sans', sans-serif"}`,
            fontSize: SAMPLE_SIZE[sample.lang ?? ''],
            lineHeight: sample.dir === 'rtl' ? 1.95 : 1.5,
          }}
        >
          {sample.text}
        </p>
      )}
    </div>
  )
}

function BookColours() {
  const [chosen, setChosen] = useState(getStoredReaderTheme)
  const name = useId()
  return (
    <fieldset className="theme-grid">
      <legend className="sr-only">Book reading colours</legend>
      {READER_THEMES.map((theme) => (
        <label key={theme.id} className="theme-card">
          <input
            type="radio"
            name={name}
            checked={chosen === theme.id}
            onChange={() => {
              setStoredReaderTheme(theme.id)
              setChosen(theme.id)
            }}
          />
          <span
            className="theme-page grid-cols-1! place-items-center text-xl"
            dir="rtl"
            lang="ar"
            style={{ background: theme.surface, color: theme.text, fontFamily: 'var(--font-books-arabic)' }}
          >
            بِسْمِ اللَّهِ
          </span>
          <span className="theme-name">
            {theme.name}
            {chosen === theme.id && <span className="nuqta" aria-hidden="true" />}
          </span>
        </label>
      ))}
    </fieldset>
  )
}

export function ReadingSection({ settings }: { settings: AppSettings }) {
  const [language, setLanguage] = useState<FontLanguage['id'] | 'all'>('en')
  const fonts: FontPreferences = { ...DEFAULT_FONT_PREFERENCES, ...settings.font_preferences }
  const save = (next: FontPreferences) => {
    applyFontPreferences(next)
    changeSettings({ font_preferences: next })
  }
  const rows = (fields: FontField[]) =>
    fields.map((field) => (
      <FontRow key={field.key} field={field} value={fonts[field.key]} onChange={(value) => save({ ...fonts, [field.key]: value })} />
    ))

  return (
    <>
      <SheetSection
        title="Fonts by language"
        about="Some fonts are downloaded from Google Fonts the first time you choose them."
        aside={
          <button type="button" className="btn" onClick={() => save(DEFAULT_FONT_PREFERENCES)}>
            <RotateCcw className="h-4 w-4" />
            Reset fonts
          </button>
        }
      >
        <Choices
          label="Language"
          hideLabel
          value={language}
          onChange={setLanguage}
          options={[
            ...FONT_LANGUAGES.map((l) => ({
              value: l.id,
              label: l.nativeLabel === l.label ? l.label : `${l.label} (${l.nativeLabel})`,
            })),
            { value: 'all' as const, label: 'All' },
          ]}
        />
        {FONT_LANGUAGES.filter((l) => language === 'all' || l.id === language).map((l) => (
          <div key={l.id} className="mt-6">
            <h3 className="label">
              {l.label}: notes and reading
            </h3>
            <div className="divide-y divide-line">{rows(l.notesFields)}</div>
            <h3 className="label mt-6">{l.label}: exams</h3>
            <div className="divide-y divide-line">{rows(l.examFields)}</div>
          </div>
        ))}
      </SheetSection>
      <SheetSection title="Preview">
        <FontPreview language={language} />
      </SheetSection>
      <SheetSection title="Book reading colours" about="For books you read offline. You can also change this inside the reader.">
        <BookColours />
      </SheetSection>
    </>
  )
}
