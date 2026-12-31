import { Check, Minus } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AssistantPanel } from '../assistant/AssistantPanel'
import { BrandMark } from '../navigation/Brand'
import { UiModePicker } from '../components/UiModePicker'
import { DockPicker } from '../settings/DockPicker'
import { ObsidianField } from '../settings/FilesSection'
import { changeSettings, flushSettings, useSettings } from '../settings/settings-store'
import { SheetSection } from '../settings/SheetSection'
import { StudyFields } from '../settings/StudySection'
import { setAppearance } from '../theme/appearance.ts'
import { UI_THEME_OPTIONS, applyUiTheme, getStoredUiTheme, type UiThemeId } from '../uiTheme'
import { TranscriptionPanel } from '../transcription/TranscriptionPanel'
import type { SetupStep } from './setup-api'

const STEPS: { id: Extract<SetupStep, 'look' | 'assistant' | 'transcription' | 'study'>; name: string; title: string; about: string; without: string }[] = [
  {
    id: 'look',
    name: 'Look',
    title: 'Make it yours',
    about: 'Choose a theme and where the navigation sits.',
    without: 'Skip and it follows your system’s light or dark setting, with the navigation on the left.',
  },
  {
    id: 'assistant',
    name: 'AI assistant',
    title: 'Who should write your notes?',
    about: 'Choose what you already have. One is enough, and you can switch at any time.',
    without: 'Skip and you can still import, read, highlight, write notes and revise. Written notes, flashcards, quizzes and answers stay off.',
  },
  {
    id: 'transcription',
    name: 'Transcription',
    title: 'Audio without captions',
    about: 'Only needed for recordings and videos that have no captions.',
    without: 'Skip and lectures with YouTube captions or a pasted transcript still work. Other audio cannot be turned into text.',
  },
  {
    id: 'study',
    name: 'Study goals',
    title: 'How much each day?',
    about: 'A small goal you keep is better than a large one you do not.',
    without: 'Skip and the usual goals are used.',
  },
]

/** First run and "Run setup again". Every step can be skipped and picked up later. */
export function SetupGuide({ onClose }: { onClose: () => void }) {
  const { settings } = useSettings()
  const progress = settings?.setup_progress ?? {}
  // Come back to the first step not dealt with yet.
  const [index, setIndex] = useState(() => {
    const next = STEPS.findIndex((s) => !progress[s.id])
    return next === -1 ? 0 : next
  })
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const step = STEPS[index]
  const last = index === STEPS.length - 1

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
    return () => element?.close()
  }, [])
  // Move focus to the new step
  useEffect(() => {
    heading.current?.focus()
    heading.current?.closest('.setup-body')?.scrollTo(0, 0)
  }, [index])

  const close = () => {
    changeSettings({ setup_completed: true })
    void flushSettings().catch(() => {})
    onClose()
  }
  const move = (result: 'done' | 'skipped') => {
    changeSettings({ setup_progress: { ...progress, [step.id]: result } })
    if (last) close()
    else setIndex(index + 1)
  }

  return (
    <dialog
      ref={dialog}
      className="setup"
      aria-label="Setup"
      onCancel={(event) => {
        // Children such as the file picker also send cancel, and it bubbles in React.
        if (event.target !== dialog.current) return
        event.preventDefault()
        close()
      }}
    >
      <header className="setup-head">
        <span className="flex items-center gap-2.5 font-display text-xl font-semibold" style={{ '--nav-mark': 'var(--rubric)' } as React.CSSProperties}>
          <BrandMark />
          My Learning Hub
        </span>
        <nav className="setup-steps" aria-label="Setup steps">
          {STEPS.map((s, i) => (
            <button key={s.id} type="button" aria-current={i === index ? 'step' : undefined} onClick={() => setIndex(i)}>
              {i === index ? (
                <span className="nuqta" aria-hidden="true" />
              ) : progress[s.id] === 'done' ? (
                <Check className="h-3.5 w-3.5 text-ok-ink" aria-label="Done" />
              ) : progress[s.id] === 'skipped' ? (
                <Minus className="h-3.5 w-3.5 text-ink-3" aria-label="Skipped" />
              ) : null}
              {s.name}
            </button>
          ))}
        </nav>
        <button type="button" className="btn btn-quiet" onClick={close}>
          Skip setup
        </button>
      </header>
      <div className="setup-body">
        <div className="mx-auto max-w-3xl">
          <h1 ref={heading} tabIndex={-1} className="outline-none!">
            {step.title}
          </h1>
          <p className="mt-1 mb-8 text-ink-2">{step.about}</p>
          {step.id === 'look' && (
            <>
              <SheetSection title="Interface style">
                <UiModePicker />
              </SheetSection>
              <SheetSection title="Theme">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {UI_THEME_OPTIONS.map((t) => {
                    const active = getStoredUiTheme() === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          applyUiTheme(t.id as UiThemeId)
                          setAppearance({ theme: t.id })
                        }}
                        className={`rounded-xl border p-3.5 text-left transition ${
                          active
                            ? 'border-accent bg-accent-soft ring-1 ring-accent'
                            : 'border-line bg-surface hover:bg-subtle'
                        }`}
                      >
                        <div className="mb-2 flex items-center gap-1.5">
                          {t.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="h-4 w-4 rounded-full border border-line-strong"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <div className="text-xs font-bold text-ink">{t.name}</div>
                        <div className="text-[11px] text-ink-3">{t.subtitle}</div>
                      </button>
                    )
                  })}
                </div>
              </SheetSection>
              <SheetSection title="Navigation">
                <DockPicker />
              </SheetSection>
            </>
          )}
          {step.id === 'assistant' && <AssistantPanel />}
          {step.id === 'transcription' && <TranscriptionPanel />}
          {step.id === 'study' && settings && (
            <div className="space-y-6">
              <StudyFields settings={settings} />
              <ObsidianField settings={settings} />
            </div>
          )}
        </div>
      </div>
      <footer className="setup-foot">
        <p className="hint max-w-xl">{step.without} You can come back from Settings, System check.</p>
        <div className="flex gap-2">
          {index > 0 && (
            <button type="button" className="btn" onClick={() => setIndex(index - 1)}>
              Back
            </button>
          )}
          <button type="button" className="btn" onClick={() => move('skipped')}>
            Skip this step
          </button>
          <button type="button" className="btn btn-primary" onClick={() => move('done')}>
            {last ? 'Finish' : 'Continue'}
          </button>
        </div>
      </footer>
    </dialog>
  )
}
