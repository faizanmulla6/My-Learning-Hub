import { ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Spinner } from '../assistant/ConnectionResult'
import { type ApiError, asApiError } from '../http'
import { changeSettings, useSettings } from '../settings/settings-store'
import { CheckMark } from '../setup/CheckList'
import { type AssemblyStatus, type SetupStatus, setupApi } from '../setup/setup-api'
import { Switch } from '../ui/fields'
import { Details, ErrorNotice } from '../ui/Notice'
import { AssemblyKey } from './AssemblyKey'
import { AssemblyToolSetup } from './AssemblyToolSetup'

export function TranscriptionPanel() {
  const { settings } = useSettings()
  const [status, setStatus] = useState<SetupStatus | null>(null)
  const [assembly, setAssembly] = useState<AssemblyStatus | null>(null)
  const [error, setError] = useState<ApiError | null>(null)

  const load = useCallback(async () => {
    try {
      const [nextStatus, nextAssembly] = await Promise.all([setupApi.status(), setupApi.assembly()])
      setStatus(nextStatus)
      setAssembly(nextAssembly)
      setError(null)
    } catch (caught) {
      setError(asApiError(caught))
    }
  }, [])
  useEffect(() => void load(), [load])

  if (error && !status) return <ErrorNotice error={error} actions={<button type="button" className="btn" onClick={load}>Try again</button>} />
  if (!status || !assembly)
    return (
      <p className="hint flex items-center gap-2 py-8">
        <Spinner /> Checking this computer
      </p>
    )

  const whisper = status.checks.find((c) => c.id === 'whisper')
  const aai = status.checks.find((c) => c.id === 'assemblyai')
  return (
    <div>
      {error && <ErrorNotice error={error} />}
      <p className="mb-6 text-ink-2">
        YouTube captions and pasted text always work and need nothing from this page. These two are for audio without captions. You can use either, both or
        neither.
      </p>
      {whisper && (
        <section className="sheet-section">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="sheet-title">Whisper, on this computer</h2>
            <CheckMark state={whisper.state} />
          </div>
          <p className="text-sm">{whisper.meaning}</p>
          <p className="margin-note my-3">Free and offline. Your audio stays here. Slower on older computers.</p>
          {whisper.state !== 'ready' && whisper.state !== 'skipped' && <p className="mb-3 text-sm">{whisper.action}</p>}
          <div className="flex flex-wrap items-start gap-4">
            <Details>{whisper.technical}</Details>
          </div>
        </section>
      )}
      {aai && (
        <section className="sheet-section">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="sheet-title">AssemblyAI, in the cloud</h2>
            <CheckMark state={aai.state} />
          </div>
          <p className="text-sm">{aai.meaning}</p>
          <p className="margin-note my-3">
            Your audio is uploaded to AssemblyAI, which charges by the minute after any free credit. Fast, and good with several speakers.
          </p>
          <AssemblyKey status={assembly} onChanged={load} />
          <details className="ledger-row mt-5 border-y border-line" open={assembly.job?.status === 'running' || undefined}>
            <summary>
              <ChevronRight className="chevron h-4 w-4" aria-hidden="true" />
              <span className="flex-1">
                <span className="block font-semibold">Sign in without a key</span>
                <span className="hint">Uses AssemblyAI’s own command-line tool, with sign-in in your browser.</span>
              </span>
              {assembly.tool.state === 'ready' && <CheckMark state="ready" />}
            </summary>
            <div className="ledger-body">
              <AssemblyToolSetup status={assembly} onChanged={load} />
            </div>
          </details>
        </section>
      )}
      <section className="sheet-section">
        <h2 className="sheet-title mb-3">Text in pictures</h2>
        <Switch
          label="Read the text in pictures I attach"
          hint="Pictures are uploaded to OCR.space if you have set up its key, otherwise to Google Gemini if you have connected it. When off, pictures stay here and their text is not used in notes. PDFs are read on this computer either way."
          checked={settings?.image_reading !== '0'}
          disabled={!settings}
          onChange={(on) => changeSettings({ image_reading: on ? '1' : '0' })}
        />
      </section>
    </div>
  )
}
