import { ArrowLeft, Check, Search } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { AssistantPanel } from '../../assistant/AssistantPanel'
import { Spinner } from '../../assistant/ConnectionResult'
import { useProviders } from '../../assistant/provider-store'
import { DOCK_LABELS } from '../../navigation/dock'
import { routeHash } from '../../navigation/route'
import { useAppearance } from '../../theme/appearance.ts'
import { themeName } from '../../theme/themes.ts'
import { TranscriptionPanel } from '../../transcription/TranscriptionPanel'
import type { AppSettings } from '../../types'
import { ErrorNotice } from '../../ui/Notice'
import { DockPicker } from '../../settings/DockPicker'
import { FilesSection } from '../../settings/FilesSection'
import { NotesSection } from '../../settings/NotesSection'
import { ReadingSection } from '../../settings/ReadingSection'
import { isSection, SECTIONS, type SectionId, SETTINGS_ENTRIES } from '../../settings/settings-index'
import { flushSettings, loadSettings, useSettings } from '../../settings/settings-store'
import { SheetSection } from '../../settings/SheetSection'
import { SourcesSection } from '../../settings/SourcesSection'
import { StudySection } from '../../settings/StudySection'
import { SystemSection } from '../../settings/SystemSection'
import { ThemePicker } from '../../settings/ThemePicker'
import { UiModePicker } from '../../settings/UiModePicker'

/** One line on how each section is set now, so the contents page answers most questions itself. */
function useSummaries(settings: AppSettings | null): Record<SectionId, string> {
  const appearance = useAppearance()
  const { active, list } = useProviders()
  const servers = settings?.mcp_servers?.filter((s) => s.enabled).length ?? 0
  const speech = settings?.providers.assemblyai
  const depth = { brief: 'Brief', standard: 'Standard', exhaustive: 'Exhaustive' }[settings?.note_prefs?.depth ?? 'standard']
  return {
    appearance: `${appearance.theme === 'system' ? 'Matches system' : themeName(appearance.theme)}, ${DOCK_LABELS[appearance.dock].toLowerCase()}`,
    assistant: active ? `${active.name}${active.config.model ? `, ${active.config.model}` : ''}` : list ? 'None chosen' : '',
    transcription: speech?.key_set ? 'AssemblyAI key saved' : 'Captions and pasted text',
    notes: `${depth} detail`,
    reading: settings?.font_preferences?.quran_arabic ? `Quran in ${settings.font_preferences.quran_arabic}` : 'Standard fonts',
    study: settings ? `${settings.daily_target_minutes} minutes and ${settings.daily_target_cards} cards a day` : '',
    sources: servers === 1 ? '1 library on' : `${servers} libraries on`,
    files: settings?.obsidian_vault_path ? 'Obsidian connected' : 'Kept on this computer',
    system: 'See what is installed',
  }
}

function SaveState() {
  const { save, error } = useSettings()
  if (save === 'failed')
    return (
      <span className="save-state text-bad-ink!" role="alert">
        Not saved. {error?.message}
        <button type="button" className="link" onClick={() => void flushSettings().catch(() => {})}>
          Try again
        </button>
      </span>
    )
  return (
    <span className="save-state" role="status">
      {save === 'saving' && (
        <>
          <Spinner /> Saving
        </>
      )}
      {save === 'saved' && (
        <>
          <Check className="h-4 w-4 text-ok-ink" aria-hidden="true" /> Saved
        </>
      )}
    </span>
  )
}

function Contents({ settings }: { settings: AppSettings | null }) {
  const [query, setQuery] = useState('')
  const summaries = useSummaries(settings)
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = SETTINGS_ENTRIES.filter((e) => words.every((w) => `${e.label} ${e.words}`.toLowerCase().includes(w)))
  return (
    <div className="mx-auto max-w-3xl">
      <h1>Settings</h1>
      <div className="relative mt-5 mb-4">
        <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-ink-3" aria-hidden="true" />
        <input type="search" className="field h-10 pl-9" aria-label="Search settings" placeholder="Search settings" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {words.length > 0 ? (
        <ul className="ledger" aria-label="Search results">
          {hits.map((hit) => (
            <li key={hit.section + hit.label}>
              <a className="ledger-line hover:bg-sunken" href={routeHash('settings', hit.section)}>
                <span className="flex-1">{hit.label}</span>
                <span className="hint">{SECTIONS.find((s) => s.id === hit.section)?.label}</span>
              </a>
            </li>
          ))}
          {hits.length === 0 && <li className="hint py-6">No setting matches “{query}”.</li>}
        </ul>
      ) : (
        <ul className="fihrist border-y border-line">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={routeHash('settings', s.id)}>
                <s.icon className="h-[1.15rem] w-[1.15rem] text-ink-3" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  <span className="block font-semibold">{s.label}</span>
                  <span className="hint">{s.about}</span>
                </span>
                <span className="truncate text-end text-sm text-ink-2">{summaries[s.id]}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

interface Props {
  detail: string
  onDataReset: () => void
  onRunSetup: () => void
}

export function SettingsPage({ detail, onDataReset, onRunSetup }: Props) {
  const { settings, error } = useSettings()
  if (!isSection(detail)) return <Contents settings={settings} />
  const section = SECTIONS.find((s) => s.id === detail)

  const needsSettings = (draw: (settings: AppSettings) => ReactNode) => {
    if (settings) return draw(settings)
    if (error) return <ErrorNotice error={error} actions={<button type="button" className="btn" onClick={() => void loadSettings().catch(() => {})}>Try again</button>} />
    return (
      <p className="hint flex items-center gap-2 py-8">
        <Spinner /> Loading settings
      </p>
    )
  }
  const body: Record<SectionId, () => ReactNode> = {
    appearance: () => (
      <>
        <SheetSection title="Interface style" about="Switch between Classic and Modern at any time. Both use the same library, notes and settings.">
          <UiModePicker />
        </SheetSection>
        <SheetSection title="Theme" about="Changes straight away.">
          <ThemePicker />
        </SheetSection>
        <SheetSection title="Navigation">
          <DockPicker />
        </SheetSection>
      </>
    ),
    assistant: () => <AssistantPanel />,
    transcription: () => <TranscriptionPanel />,
    notes: () => needsSettings((s) => <NotesSection settings={s} />),
    reading: () => needsSettings((s) => <ReadingSection settings={s} />),
    study: () => needsSettings((s) => <StudySection settings={s} />),
    sources: () => needsSettings((s) => <SourcesSection settings={s} />),
    files: () => needsSettings((s) => <FilesSection settings={s} onDataReset={onDataReset} />),
    system: () => <SystemSection onRunSetup={onRunSetup} />,
  }
  return (
    <div className="settings-layout">
      <nav className="settings-rail" aria-label="Settings sections">
        {SECTIONS.map((s) => (
          <a key={s.id} href={routeHash('settings', s.id)} aria-current={s.id === detail ? 'page' : undefined}>
            {s.label}
            {s.id === detail && <span className="nuqta" aria-hidden="true" />}
          </a>
        ))}
      </nav>
      <div className="min-w-0 max-w-3xl">
        <a className="link mb-3 inline-flex items-center gap-1.5 text-sm" href={routeHash('settings')}>
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          All settings
        </a>
        <div className="mb-7 flex flex-wrap items-baseline justify-between gap-3">
          <h1>{section?.label}</h1>
          <SaveState />
        </div>
        {body[detail]()}
      </div>
    </div>
  )
}
