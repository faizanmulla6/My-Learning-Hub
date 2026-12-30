import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type { AppSettings, NotePrefs, OutputLanguage } from '../types'
import { Choices, Field, Switch } from '../ui/fields'
import { changeSettings } from './settings-store'
import { SheetSection } from './SheetSection'

const DEFAULTS: NotePrefs = {
  depth: 'standard', level: 'intermediate', style: 'balanced', takeaways: 0, questions: 0,
  definitions: true, comparisons: true, practical_lessons: false, memorise: false,
  mindmap: true, timestamps: true, completeness_check: false, extra: '',
}

const CHOICES = [
  { key: 'depth', label: 'Depth of detailed notes', options: [['brief', 'Brief'], ['standard', 'Standard'], ['exhaustive', 'Exhaustive']] },
  { key: 'level', label: 'Reader level', options: [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced student']] },
  { key: 'style', label: 'Writing style of detailed notes', options: [['bullets', 'Bullets'], ['balanced', 'Balanced'], ['paragraphs', 'Paragraphs']] },
] as const

const TOGGLES = [
  ['completeness_check', 'Completeness check', 'A second AI pass compares the notes with the transcript and adds what was missed. It uses at least twice as much of your AI allowance and takes longer.'],
  ['definitions', 'Definitions and terms', ''],
  ['comparisons', 'Comparison tables', ''],
  ['practical_lessons', 'Practical lessons', 'Only advice the lecturer actually gave.'],
  ['memorise', 'To memorise list', 'Ayat, Ahadith, Duas, definitions and classifications.'],
  ['mindmap', 'Mind map (revision notes)', ''],
  ['timestamps', 'Timestamps (revision notes)', ''],
] as const


const LANGUAGES: OutputLanguage[] = ['English', 'Urdu', 'Roman Urdu', 'Arabic']
/** Typing saves when it pauses. */
const PAUSE = 900

function Reset({ onClick, children, disabled }: { onClick: () => void; children: string; disabled?: boolean }) {
  return (
    <button type="button" className="btn" onClick={onClick} disabled={disabled}>
      <RotateCcw className="h-4 w-4" />
      {children}
    </button>
  )
}

export function NotesSection({ settings }: { settings: AppSettings }) {
  const [language, setLanguage] = useState<OutputLanguage>('English')
  const prefs: NotePrefs = { ...DEFAULTS, ...settings.note_prefs }
  const set = (patch: Partial<NotePrefs>, wait = 0) => changeSettings({ note_prefs: { ...prefs, ...patch } }, wait)
  const rules = settings.lang_rules ?? {}
  const templates = [
    {
      title: 'Detailed notes prompt',
      about: 'What the assistant is told when it writes detailed notes.',
      key: 'detailed_prompt_template',
      usual: settings.default_detailed_prompt,
    },
    {
      title: 'Revision notes prompt',
      about: 'What the assistant is told when it writes short revision notes.',
      key: 'concise_prompt_template',
      usual: settings.default_concise_prompt,
    },
  ] as const

  return (
    <>
      <SheetSection
        title="How notes are written"
        about="Used the next time you generate notes. Notes you already have do not change."
        aside={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => set({ depth: 'exhaustive', completeness_check: true, memorise: true, questions: 10 })}>
              Use best quality
            </button>
            <Reset onClick={() => changeSettings({ note_prefs: DEFAULTS })}>Reset</Reset>
          </div>
        }
      >
        <div className="space-y-5">
          {CHOICES.map((choice) => (
            <Choices
              key={choice.key}
              label={choice.label}
              value={prefs[choice.key] as string}
              options={choice.options.map(([value, label]) => ({ value: value as string, label }))}
              onChange={(value) => set({ [choice.key]: value })}
            />
          ))}
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ['takeaways', 'Key takeaways', [0, 5, 7, 10, 15]],
                ['questions', 'Revision questions', [0, 5, 10, 15, 20]],
              ] as const
            ).map(([key, label, numbers]) => (
              <Field key={key} label={label}>
                {(ids) => (
                  <select {...ids} className="field" value={prefs[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>
                    {numbers.map((n) => (
                      <option key={n} value={n}>
                        {n || 'Automatic'}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            ))}
          </div>
        </div>
      </SheetSection>
      <SheetSection title="What notes include">
        <div className="divide-y divide-line [&>*]:py-3">
          {TOGGLES.map(([key, label, hint]) => (
            <Switch key={key} label={label} hint={hint} checked={prefs[key]} onChange={(on) => set({ [key]: on })} />
          ))}
        </div>
      </SheetSection>
      <SheetSection title="Your own instructions" about="Added to every set of notes.">
        <textarea
          aria-label="Your own instructions"
          rows={3}
          maxLength={2000}
          className="field"
          value={prefs.extra}
          placeholder="Example: Show differences between the madhahib in a table."
          onChange={(e) => set({ extra: e.target.value }, PAUSE)}
        />
      </SheetSection>
      {templates.map(({ title, about, key, usual }) => (
        <SheetSection
          key={key}
          title={title}
          about={about}
          aside={
            <Reset disabled={!usual || settings[key] === usual} onClick={() => changeSettings({ [key]: usual ?? '' })}>
              Reset prompt
            </Reset>
          }
        >
          <textarea
            aria-label={title}
            rows={12}
            className="field font-mono text-xs"
            value={settings[key] ?? ''}
            onChange={(e) => changeSettings({ [key]: e.target.value }, PAUSE)}
          />
        </SheetSection>
      ))}
      <SheetSection
        title="Rules for each language"
        about="Extra instructions used only when notes are written in that language."
        aside={
          <Reset
            disabled={rules[language] === settings.default_lang_rules?.[language]}
            onClick={() => changeSettings({ lang_rules: { ...rules, [language]: settings.default_lang_rules?.[language] ?? '' } })}
          >
            {`Reset ${language}`}
          </Reset>
        }
      >
        <Choices label="Language" hideLabel value={language} options={LANGUAGES.map((l) => ({ value: l, label: l }))} onChange={setLanguage} />
        <textarea
          aria-label={`Rules for ${language}`}
          rows={7}
          className="field mt-3 font-mono text-xs"
          value={rules[language] ?? ''}
          onChange={(e) => changeSettings({ lang_rules: { ...rules, [language]: e.target.value } }, PAUSE)}
        />
      </SheetSection>
    </>
  )
}
