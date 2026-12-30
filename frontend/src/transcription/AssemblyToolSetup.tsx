import { Check, CircleDashed, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { OutsideLink, Spinner } from '../assistant/ConnectionResult'
import { type ApiError, asApiError } from '../http'
import { changeSettings } from '../settings/settings-store'
import { type AssemblyStatus, type SetupJob, setupApi } from '../setup/setup-api'
import { Choices } from '../ui/fields'
import { Details, ErrorNotice, Notice } from '../ui/Notice'

interface Props {
  status: AssemblyStatus
  onChanged: () => Promise<void>
}

/** What is already done, worked out fresh each time, so nothing finished is asked for again. */
function Ledger({ status }: { status: AssemblyStatus }) {
  const { tool } = status
  const lines: { text: string; ok: boolean | null; note?: string }[] = [
    { text: tool.state === 'broken' ? 'Tool installed but not working' : 'Tool installed', ok: tool.installed || tool.state === 'broken' ? tool.state !== 'broken' : null, note: tool.version && `version ${tool.version}` },
    { text: 'This app can find it', ok: tool.path ? true : null, note: tool.path && !tool.on_path ? 'found outside the usual path' : '' },
    { text: tool.compatible === false ? 'Version too old' : 'Version works here', ok: tool.compatible, note: tool.compatible === false ? `needs ${tool.minimum_version} or newer` : '' },
    { text: tool.signed_in === false ? 'Not signed in' : 'Signed in', ok: tool.signed_in, note: tool.state === 'key_rejected' ? 'the saved sign-in no longer works' : '' },
    { text: tool.reachable === false ? 'AssemblyAI not reachable' : 'AssemblyAI reachable', ok: tool.reachable },
  ]
  return (
    <ul className="space-y-1 text-sm">
      {lines.map((line) => (
        <li key={line.text} className="flex items-center gap-2">
          {line.ok === true && <Check className="h-4 w-4 text-ok-ink" aria-label="Done" />}
          {line.ok === false && <TriangleAlert className="h-4 w-4 text-warn-ink" aria-label="Needs attention" />}
          {line.ok === null && <CircleDashed className="h-4 w-4 text-ink-3" aria-label="Not yet" />}
          <span className={line.ok === null ? 'text-ink-3' : ''}>{line.text}</span>
          {line.note && <span className="hint">({line.note})</span>}
        </li>
      ))}
    </ul>
  )
}

function JobView({ job, onCancel }: { job: SetupJob; onCancel: () => void }) {
  const running = job.status === 'running'
  const signIn = job.kind === 'login'
  return (
    <div className="space-y-3">
      <Notice
        tone={job.status === 'failed' ? 'bad' : job.status === 'done' ? 'ok' : 'info'}
        title={
          running
            ? signIn
              ? 'Finish signing in on AssemblyAI’s page in your browser'
              : `Installing${job.steps.length > 1 ? `, step ${job.step + 1} of ${job.steps.length}` : ''}`
            : job.status === 'failed'
              ? job.error?.error
              : job.status === 'cancelled'
                ? 'Stopped. Nothing else will run.'
                : signIn
                  ? 'Signed in.'
                  : 'Installed.'
        }
        actions={
          running && (
            <button type="button" className="btn" onClick={onCancel}>
              Stop
            </button>
          )
        }
      >
        {running && (
          <span className="inline-flex items-center gap-2 tabular-nums">
            <Spinner /> {job.seconds} seconds. You can leave this page; it carries on.
          </span>
        )}
        {job.status === 'failed' && job.error?.hint}
      </Notice>
      {job.log.length > 0 && !signIn && <Details label="What the installer says">{job.log.join('\n')}</Details>}
    </div>
  )
}

export function AssemblyToolSetup({ status, onChanged }: Props) {
  const { tool, methods } = status
  const [job, setJob] = useState(status.job)
  const [method, setMethod] = useState(methods.find((m) => m.available)?.id ?? '')
  const [agreed, setAgreed] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [busy, setBusy] = useState(false)
  const running = job?.status === 'running'

  // One poll loop per running job
  useEffect(() => {
    if (!running) return
    const timer = setInterval(async () => {
      try {
        const next = (await setupApi.job()).job
        setJob(next)
        if (next?.status !== 'running') await onChanged()
      } catch (caught) {
        setError(asApiError(caught))
      }
    }, 1200)
    return () => clearInterval(timer)
  }, [running, job?.id])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (caught) {
      setError(asApiError(caught))
    } finally {
      setBusy(false)
    }
  }
  const signIn = () => run(async () => setJob((await setupApi.login()).job))
  const chosen = methods.find((m) => m.id === method)
  const installing = ['not_installed', 'incompatible', 'broken'].includes(tool.state)
  const signingIn = ['signed_out', 'key_rejected'].includes(tool.state)

  if (tool.state === 'unsupported_system')
    return <Notice title="Not available on Windows">AssemblyAI only offers this tool for Mac and Linux. The key above does the same job.</Notice>

  return (
    <div className="space-y-5">
      <Ledger status={status} />
      {tool.others.map((other) => (
        <p key={other.path} className="margin-note">
          Also on this computer: <code className="font-mono">{other.command}</code>. {other.note}
        </p>
      ))}
      {job && <JobView job={job} onCancel={() => run(async () => setJob((await setupApi.cancel()).job))} />}
      {error && <ErrorNotice error={error} />}

      {!running && installing && (
        <div className="space-y-4">
          {tool.detail && <Details>{tool.detail}</Details>}
          {methods.some((m) => m.available) ? (
            <>
              <Choices
                label={tool.state === 'not_installed' ? 'Install with' : 'Update with'}
                value={method}
                options={methods.filter((m) => m.available).map((m) => ({ value: m.id, label: m.name }))}
                onChange={(id) => {
                  setMethod(id)
                  setAgreed(false)
                }}
              />
              {chosen && (
                <div className="space-y-2">
                  <p className="text-sm">
                    This installs: {chosen.installs} It comes from <OutsideLink href={chosen.source}>AssemblyAI’s own code page</OutsideLink>.
                  </p>
                  <pre className="log">{chosen.commands.join('\n')}</pre>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                    Run {chosen.commands.length > 1 ? 'these commands' : 'this command'} on my computer
                  </label>
                  <button type="button" className="btn btn-primary" disabled={!agreed || busy} onClick={() => run(async () => setJob((await setupApi.install(method)).job))}>
                    {busy && <Spinner />}
                    {tool.state === 'not_installed' ? 'Install' : 'Update'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <Notice title="A package manager is needed first">
              Install <OutsideLink href="https://docs.astral.sh/uv/getting-started/installation/">uv</OutsideLink> (easiest) or{' '}
              <OutsideLink href="https://brew.sh">Homebrew</OutsideLink>, then press Check again. Or skip this and use a key instead.
            </Notice>
          )}
          {methods
            .filter((m) => !m.available)
            .map((m) => (
              <p key={m.id} className="hint">
                {m.name}: {m.blocked || `needs ${m.missing.join(' and ')}, which ${m.missing.length > 1 ? 'are' : 'is'} not installed.`}
              </p>
            ))}
        </div>
      )}

      {!running && signingIn && (
        <div className="space-y-2">
          <p className="text-sm">Your browser opens AssemblyAI’s sign-in page. The tool keeps the sign-in, not this app.</p>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={signIn}>
            {busy && <Spinner />}
            Sign in to AssemblyAI
          </button>
        </div>
      )}
      {tool.state === 'offline' && <Notice tone="warn" title="AssemblyAI cannot be reached">Check your internet connection, then check again.</Notice>}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={busy || running} onClick={() => run(onChanged)}>
          {busy && <Spinner />}
          Check again
        </button>
        {tool.signed_in && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await setupApi.logout()
                setJob(null)
                await onChanged()
              })
            }
          >
            Sign out of the tool
          </button>
        )}
        {tool.state === 'not_installed' && !running && (
          <button type="button" className="btn btn-quiet" onClick={() => changeSettings({ setup_progress: { assemblyai_tool: 'skipped' } })}>
            I don’t need this
          </button>
        )}
      </div>
    </div>
  )
}
