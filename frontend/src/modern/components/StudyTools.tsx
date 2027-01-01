import { useState } from 'react';
import { Clock } from 'lucide-react';
import type { PlayerControl } from '../../components/playerControl';

const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');

const seconds = (stamp: string) => stamp.split(':').reduce((total, n) => total * 60 + Number(n), 0);

export function StudyTools({ text, onChange, player }: {
  text: string;
  onChange: (text: string) => void;
  player: PlayerControl;
}) {
  const [message, setMessage] = useState('');
  const stamps = Array.from(new Set(text.match(/\[\d{2}:\d{2}:\d{2}\]/g) || []));

  const insert = () => {
    const t = player.getTime();
    if (t === null) return setMessage('Press play first.');
    setMessage('');
    onChange(`${text}${text && !text.endsWith('\n') ? '\n' : ''}[${clock(Math.floor(t))}] `);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <button type="button" className="inline-flex items-center gap-1 rounded border border-line-strong px-2 py-1 font-semibold" onClick={insert}>
        <Clock className="h-3.5 w-3.5" /> Insert timestamp
      </button>
      <label>
        Speed{' '}
        <select aria-label="Playback speed" defaultValue="1" onChange={(e) => player.setRate(Number(e.target.value))} className="rounded border border-line-strong px-1 py-1">
          {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => <option key={r} value={r}>{r}×</option>)}
        </select>
      </label>
      {stamps.map((s) => (
        <button type="button" key={s} className="tabular-nums text-accent-ink underline" onClick={() => player.seek(seconds(s.slice(1, -1)))}>
          {s.slice(1, -1)}
        </button>
      ))}
      {message && <span className="text-bad-ink">{message}</span>}
    </div>
  );
}
