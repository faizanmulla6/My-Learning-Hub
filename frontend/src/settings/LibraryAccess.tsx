import { Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { type ApiError, asApiError, request } from '../http'
import type { AppSettings } from '../types'
import { Switch } from '../ui/fields'
import { ErrorNotice, Notice } from '../ui/Notice'
import { SheetSection } from './SheetSection'
import { changeSettings } from './settings-store'

interface Details {
  python_ok: boolean
  installed: boolean
  install_command: string
  claude_code: string
  claude_desktop: string
  desktop_file: string
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState<'' | 'copied' | 'failed'>('')
  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => {
        setState('copied')
        setTimeout(() => setState(''), 2000)
      },
      () => setState('failed'),
    )
  }
  return (
    <div className="space-y-2">
      <pre className="overflow-x-auto rounded-md border border-line bg-sunken p-3 font-mono text-xs" tabIndex={0} aria-label={label}>
        {text}
      </pre>
      <button type="button" className="btn" onClick={copy}>
        {state === 'copied' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {state === 'copied' ? 'Copied' : label}
      </button>
      <span className="sr-only" role="status">
        {state === 'copied' && 'Copied'}
      </span>
      {state === 'failed' && <p className="hint">Your browser did not allow copying. Select the text and copy it yourself.</p>}
    </div>
  )
}

export function LibraryAccess({ settings }: { settings: AppSettings }) {
  const [details, setDetails] = useState<Details | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const load = useCallback(() => {
    setError(null)
    request<Details>('/api/library-access').then(setDetails, (caught) => setError(asApiError(caught)))
  }, [])
  useEffect(load, [load])

  return (
    <SheetSection
      title="Read this library from Claude"
      about="Ask Claude about your lectures, in Claude Desktop or Claude Code. It can read your lecture notes, transcripts and flashcards. It cannot change anything or see your keys."
    >
      <div className="space-y-6">
        <Notice tone="info">What Claude reads is sent to Anthropic under your own Claude account.</Notice>
        {error && (
          <ErrorNotice
            error={error}
            actions={
              <button type="button" className="btn" onClick={load}>
                Try again
              </button>
            }
          />
        )}
        {details && !details.python_ok && <Notice tone="warn">This needs Python 3.11 or newer. The rest of the app works without it.</Notice>}
        {details?.python_ok && !details.installed && (
          <div className="space-y-2">
            <p>One package is missing. Run this in a terminal, then check again.</p>
            <CopyBlock label="Copy install command" text={details.install_command} />
            <button type="button" className="btn" onClick={load}>
              Check again
            </button>
          </div>
        )}
        {details?.python_ok && details.installed && (
          <>
            <Switch
              label="Let Claude read my personal notes"
              hint="Your own notes, explanations, questions and corrections. Off unless you turn it on."
              checked={settings.mcp_personal_notes === '1'}
              onChange={(on) => changeSettings({ mcp_personal_notes: on ? '1' : '0' })}
            />
            <div className="space-y-2">
              <h3 className="font-semibold">Claude Desktop</h3>
              <p>
                In Claude, open Settings, then Developer, then Edit Config. Add this, save the file, then quit Claude and open it again. If the file already lists other servers, add only the{' '}
                <code>learning-hub</code> part.
              </p>
              {details.desktop_file && <p className="hint break-all">The file is {details.desktop_file}</p>}
              <CopyBlock label="Copy for Claude Desktop" text={details.claude_desktop} />
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">Claude Code</h3>
              <p>Run this in a terminal.</p>
              <CopyBlock label="Copy for Claude Code" text={details.claude_code} />
            </div>
          </>
        )}
      </div>
    </SheetSection>
  )
}
