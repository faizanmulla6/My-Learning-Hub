import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Spinner } from '../assistant/ConnectionResult'
import { type ApiError, asApiError } from '../http'
import { routeHash } from '../navigation/route'
import { CheckRow } from '../setup/CheckList'
import { type SetupStatus, type SetupStep, setupApi } from '../setup/setup-api'
import { ErrorNotice } from '../ui/Notice'
import { changeSettings, flushSettings } from './settings-store'
import { SheetSection } from './SheetSection'

/** Which settings page fixes a check, and which setup step skipping it belongs to. */
const FIX: Record<string, { section: string; label: string; skip?: SetupStep }> = {
  assistant: { section: 'assistant', label: 'Choose an assistant', skip: 'assistant' },
  whisper: { section: 'transcription', label: 'Open transcription', skip: 'whisper' },
  assemblyai: { section: 'transcription', label: 'Set up AssemblyAI', skip: 'assemblyai_tool' },
}

export function SystemSection({ onRunSetup }: { onRunSetup: () => void }) {
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    setBusy(true)
    try {
      setStatus(await setupApi.status())
      setError(null)
    } catch (caught) {
      setError(asApiError(caught))
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => void load(), [load])
  const skip = async (step: SetupStep) => {
    changeSettings({ setup_progress: { [step]: 'skipped' } })
    await flushSettings().catch(() => {})
    await load()
  }

  return (
    <>
      <SheetSection
        title="What is working"
        about="Nothing here is required. Reading, your own notes and flashcards work without any of it."
        aside={
          <button type="button" className="btn" disabled={busy} onClick={load}>
            {busy ? <Spinner /> : <RefreshCw className="h-4 w-4" />}
            Check again
          </button>
        }
      >
        {error && <ErrorNotice error={error} />}
        {!status && !error && <p className="hint">Checking this computer</p>}
        {status && (
          <div className="ledger">
            {status.checks.map((item) => {
              const fix = FIX[item.id]
              const step = fix?.skip
              return (
                <CheckRow
                  key={item.id}
                  item={item}
                  actions={
                    fix &&
                    item.state !== 'ready' && (
                      <>
                        <a className="btn" href={routeHash('settings', fix.section)}>
                          {fix.label}
                        </a>
                        {step && item.state !== 'skipped' && (
                          <button type="button" className="btn btn-quiet" onClick={() => skip(step)}>
                            Skip this
                          </button>
                        )}
                      </>
                    )
                  }
                />
              )
            })}
          </div>
        )}
      </SheetSection>
      <SheetSection title="Setup guide" about="The steps you saw the first time. Anything already done is kept.">
        <button type="button" className="btn" onClick={onRunSetup}>
          Run setup again
        </button>
      </SheetSection>
    </>
  )
}
