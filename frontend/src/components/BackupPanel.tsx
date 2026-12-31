import { useState } from 'react';

export function BackupPanel() {
  const [keys, setKeys] = useState(false);
  const [media, setMedia] = useState(true);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const restore = async (file: File) => {
    if (!window.confirm('Restoring replaces your current lectures, notes and settings with the backup. A safety copy is made first. Continue?')) return;
    const fd = new FormData();
    fd.append('file', file);
    setBusy(true);
    setStatus('Restoring… keep this page open.');
    try {
      const res = await fetch('/api/restore', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Restore failed.');
      const missing = data.missing_media?.length ? ` ${data.missing_media.length} media file(s) were not in the backup.` : '';
      window.alert(`Restore complete. Safety copy: ${data.safety_copy}.${missing}`);
      window.location.reload();
    } catch (err) {
      setStatus((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
      <h2 className="text-sm font-semibold text-slate-900">Backup &amp; Restore</h2>
      <div className="flex flex-wrap gap-4">
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={media} onChange={(e) => setMedia(e.target.checked)} />
          Include audio and video from local folders
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input type="checkbox" checked={keys} onChange={(e) => setKeys(e.target.checked)} />
          Include API keys (keep that file private)
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={`/api/backup?keys=${keys ? 1 : 0}&media=${media ? 1 : 0}`}
          className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white"
        >
          Download backup
        </a>
        <label className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 font-semibold">
          Restore from backup
          <input
            type="file"
            accept=".zip"
            className="hidden"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void restore(file);
            }}
          />
        </label>
      </div>
      {status && <p className="break-words text-slate-600">{status}</p>}
    </div>
  );
}
