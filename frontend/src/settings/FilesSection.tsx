import { Download, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { api } from '../api'
import { Spinner } from '../assistant/ConnectionResult'
import { type ApiError, asApiError, request } from '../http'
import type { AppSettings } from '../types'
import { Dialog } from '../ui/Dialog'
import { Field, Switch } from '../ui/fields'
import { ErrorNotice, Notice } from '../ui/Notice'
import { changeSettings, flushSettings } from './settings-store'
import { LibraryAccess } from './LibraryAccess'
import { SheetSection } from './SheetSection'

function Backup() {
  const [keys, setKeys] = useState(false)
  const [media, setMedia] = useState(true)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [done, setDone] = useState<{ safety_copy: string; missing: number } | null>(null)
  const picker = useRef<HTMLInputElement>(null)

  const restore = async () => {
    if (!file) return
    const body = new FormData()
    body.append('file', file)
    setBusy(true)
    setError(null)
    try {
      const data = await request<{ safety_copy: string; missing_media?: string[] }>('/api/restore', { method: 'POST', body })
      setDone({ safety_copy: data.safety_copy, missing: data.missing_media?.length ?? 0 })
    } catch (caught) {
      setError(asApiError(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetSection title="Backup" about="One file with your lectures, notes, flashcards and settings.">
      <div className="divide-y divide-line [&>*]:py-3">
        <Switch label="Include audio and video from local folders" hint="Makes a much larger file." checked={media} onChange={setMedia} />
        <Switch label="Include my keys" hint="Anyone who has the file can then use your accounts. ChatGPT and AWS sign-ins are never included." checked={keys} onChange={setKeys} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <a className="btn" href={`/api/backup?keys=${keys ? 1 : 0}&media=${media ? 1 : 0}`}>
          <Download className="h-4 w-4" />
          Download backup
        </a>
        <button type="button" className="btn" onClick={() => picker.current?.click()}>
          <Upload className="h-4 w-4" />
          Restore a backup
        </button>
        <input
          ref={picker}
          type="file"
          accept=".zip"
          hidden
          aria-label="Backup file"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null)
            e.target.value = ''
          }}
        />
      </div>
      {file && (
        <Dialog title={done ? 'Backup restored' : 'Replace what is here now?'} onClose={() => (done ? window.location.reload() : !busy && setFile(null))}>
          {done ? (
            <div className="space-y-4">
              <p>
                What you had before was kept at <code className="font-mono text-sm break-all">{done.safety_copy}</code>.
              </p>
              {done.missing > 0 && <Notice tone="warn">{done.missing} audio or video files were not in the backup.</Notice>}
              <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                Reload the app
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p>
                <strong>{file.name}</strong> will replace your current lectures, notes and settings. A safety copy of what you have now is made first.
              </p>
              {error && <ErrorNotice error={error} />}
              <div className="flex gap-2">
                <button type="button" className="btn btn-danger" disabled={busy} onClick={restore}>
                  {busy && <Spinner />}
                  {busy ? 'Restoring. Keep this open.' : 'Replace everything'}
                </button>
                <button type="button" className="btn" disabled={busy} onClick={() => setFile(null)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </Dialog>
      )}
    </SheetSection>
  )
}

export function ObsidianField({ settings }: { settings: AppSettings }) {
  return (
    <Field label="Obsidian vault folder" hint="The full path to the folder, for example /Users/you/Documents/Vault. Leave empty if you do not use Obsidian.">
      {(ids) => (
        <input {...ids} className="field font-mono text-sm" spellCheck={false} value={settings.obsidian_vault_path ?? ''} onChange={(e) => changeSettings({ obsidian_vault_path: e.target.value }, 900)} />
      )}
    </Field>
  )
}

export function FilesSection({ settings, onDataReset }: { settings: AppSettings; onDataReset: () => void }) {
  const [syncing, setSyncing] = useState(false)
  const [synced, setSynced] = useState('')
  const [error, setError] = useState<ApiError | null>(null)
  const [asking, setAsking] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [cleared, setCleared] = useState(false)
  const [clearError, setClearError] = useState<ApiError | null>(null)

  const sync = async () => {
    setSyncing(true)
    setSynced('')
    setError(null)
    try {
      await flushSettings()
      const { synced: count, vault_path } = await api.syncAllToObsidian(settings.obsidian_vault_path)
      setSynced(`${count} ${count === 1 ? 'lecture' : 'lectures'} written to ${vault_path}`)
    } catch (caught) {
      setError(asApiError(caught))
    } finally {
      setSyncing(false)
    }
  }
  const clear = async () => {
    setClearing(true)
    setClearError(null)
    try {
      await api.resetStudyData()
      setAsking(false)
      setCleared(true)
      onDataReset()
    } catch (caught) {
      setClearError(asApiError(caught))
    } finally {
      setClearing(false)
    }
  }

  return (
    <>
      <Backup />
      <SheetSection title="Obsidian" about="Saves notes as Markdown files with links between them.">
        <div className="space-y-3">
          <ObsidianField settings={settings} />
          <button type="button" className="btn" disabled={syncing || !settings.obsidian_vault_path?.trim()} onClick={sync}>
            {syncing && <Spinner />}
            Write all notes now
          </button>
          {synced && <Notice tone="ok">{synced}</Notice>}
          {error && <ErrorNotice error={error} />}
        </div>
      </SheetSection>
      <LibraryAccess settings={settings} />
      <SheetSection title="Delete study data" about="Removes every lecture, transcript, note, flashcard and uploaded file. Your settings, prompts, keys and libraries stay.">
        {cleared ? (
          <Notice tone="ok">All study data has been deleted.</Notice>
        ) : (
          <button type="button" className="btn btn-danger" onClick={() => setAsking(true)}>
            <Trash2 className="h-4 w-4" />
            Delete study data
          </button>
        )}
      </SheetSection>
      {asking && (
        <Dialog title="Delete all study data?" onClose={() => !clearing && setAsking(false)}>
          <div className="space-y-4">
            <p>This cannot be undone. Download a backup first if you might want any of it again.</p>
            {clearError && <ErrorNotice error={clearError} />}
            <div className="flex gap-2">
              <button type="button" className="btn btn-danger" disabled={clearing} onClick={clear}>
                {clearing && <Spinner />}
                Delete everything
              </button>
              <button type="button" className="btn" disabled={clearing} onClick={() => setAsking(false)}>
                Cancel
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  )
}
