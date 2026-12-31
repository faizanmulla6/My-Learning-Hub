import { useEffect, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import { api } from '../../api';
import type { PlayerControl } from '../../components/playerControl';

export interface Passage {
  id: number;
  title: string;
  arabic_text: string;
  translation_en: string;
}

interface Point {
  lecture_id: number;
  passage_id: number;
  start_seconds: number;
  end_seconds: number | null;
  lecture_title: string;
}

export interface SyncProps {
  lectureId: number;
  player: PlayerControl;
  onOpenLecture: (id: number) => void;
}

const clock = (s: number) =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':');

function parseClock(text: string): number | null {
  const parts = text.trim().split(':');
  if (!text.trim() || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
}

export function SyncedMatn({ matn, sync }: { matn: { id: number; passages: Passage[] }; sync: SyncProps }) {
  const { lectureId, player, onOpenLecture } = sync;
  const [points, setPoints] = useState<Point[]>([]);
  const [size, setSize] = useState(24);
  const [showTranslation, setShowTranslation] = useState(true);
  const [marking, setMarking] = useState(false);
  const [autoStop, setAutoStop] = useState(true);
  const [now, setNow] = useState(-1);
  const [error, setError] = useState('');
  const stopAt = useRef<number | null>(null);
  const playerRef = useRef(player);
  useEffect(() => {
    playerRef.current = player;
  });

  const load = () =>
    fetch(`/api/sync-points?matn_id=${matn.id}`)
      .then((r) => r.json())
      .then((d) => setPoints(d.points || []))
      .catch(() => setError('Could not load the timings.'));

  useEffect(() => {
    stopAt.current = null;
    void load();
  }, [matn.id, lectureId]);

  const here = points.filter((p) => p.lecture_id === lectureId).sort((a, b) => a.start_seconds - b.start_seconds);
  const endOf = (p: Point) =>
    p.end_seconds ?? here.find((x) => x.start_seconds > p.start_seconds)?.start_seconds ?? null;

  // Follow the video: highlight the passage being explained and stop at its end.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = playerRef.current.getTime();
      if (t === null) return;
      setNow(t);
      if (stopAt.current !== null && t >= stopAt.current) {
        // A large jump means the person moved elsewhere, so do not pause them.
        if (t - stopAt.current < 3) playerRef.current.pause();
        stopAt.current = null;
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, []);

  const request = async (method: 'PUT' | 'DELETE', body: object) => {
    const res = await fetch('/api/sync-points', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setError(res.ok ? '' : data.error || 'Could not save the timing.');
    await load();
  };

  const save = (passageId: number, start: number, end: number | null) =>
    request('PUT', { lecture_id: lectureId, passage_id: passageId, start_seconds: start, end_seconds: end });

  const currentTime = () => {
    const t = player.getTime();
    if (t === null) {
      setError('The player is not ready. Press play, or type the time.');
      return null;
    }
    return Math.floor(t);
  };

  const play = (p: Point) => {
    stopAt.current = autoStop ? endOf(p) : null;
    player.seek(p.start_seconds);
  };

  const openElsewhere = async (p: Point) => {
    await api.updateLecture(p.lecture_id, { last_watched_seconds: p.start_seconds }).catch(() => {});
    onOpenLecture(p.lecture_id);
  };

  const timeBox = (label: string, value: number | null, onSet: (v: number | null) => void, key: string) => (
    <label className="inline-flex items-center gap-1">
      {label}
      <input
        key={`${key}:${value}`}
        defaultValue={value === null ? '' : clock(value)}
        placeholder="mm:ss"
        onBlur={(e) => {
          const next = parseClock(e.target.value);
          if (next !== value) onSet(next);
        }}
        className="w-20 rounded border border-line-strong px-1.5 py-1 tabular-nums"
      />
    </label>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <button className="rounded border px-2 py-1" title="Smaller Arabic text" onClick={() => setSize((s) => Math.max(16, s - 2))}>A−</button>
        <button className="rounded border px-2 py-1" title="Larger Arabic text" onClick={() => setSize((s) => Math.min(48, s + 2))}>A+</button>
        <label className="inline-flex items-center gap-1">
          <input type="checkbox" checked={showTranslation} onChange={(e) => setShowTranslation(e.target.checked)} />
          Translation
        </label>
        <label className="inline-flex items-center gap-1">
          <input type="checkbox" checked={autoStop} onChange={(e) => { setAutoStop(e.target.checked); stopAt.current = null; }} />
          Stop at end
        </label>
        <button
          onClick={() => setMarking((v) => !v)}
          className={`rounded-lg border px-2.5 py-1 font-semibold ${marking ? 'border-accent bg-accent-soft text-accent-ink' : ''}`}
        >
          {marking ? 'Done marking' : 'Mark timings'}
        </button>
      </div>
      {error && <p className="text-xs text-bad-ink">{error}</p>}

      {matn.passages.map((p) => {
        const mine = here.find((x) => x.passage_id === p.id);
        const others = points.filter((x) => x.passage_id === p.id && x.lecture_id !== lectureId);
        const end = mine ? endOf(mine) : null;
        const active = !!mine && now >= mine.start_seconds && (end === null || now < end);
        return (
          <section key={p.id} className={`rounded-lg border p-2 ${active ? 'border-accent-line bg-accent-soft' : 'border-transparent border-b-line'}`}>
            <div className="flex items-center justify-between gap-2 text-xs text-ink-3">
              <h4 className="font-semibold">{p.title}</h4>
              {mine && (
                <button onClick={() => play(mine)} className="inline-flex items-center gap-1 font-semibold tabular-nums text-accent-ink">
                  <Play className="h-3 w-3" /> {clock(mine.start_seconds)}
                </button>
              )}
            </div>
            <p
              dir="rtl"
              lang="ar"
              onClick={() => mine && !marking && play(mine)}
              title={mine ? 'Play the explanation' : undefined}
              className={mine && !marking ? 'cursor-pointer' : ''}
              style={{ fontFamily: 'var(--font-matn-arabic)', fontSize: size, lineHeight: 2.2 }}
            >
              {p.arabic_text}
            </p>
            {showTranslation && p.translation_en && <p className="text-sm text-ink-2">{p.translation_en}</p>}
            {others.map((o) => (
              <button key={o.lecture_id} onClick={() => void openElsewhere(o)} className="mr-2 text-xs text-accent-ink underline">
                Explained in {o.lecture_title} at {clock(o.start_seconds)}
              </button>
            ))}
            {marking && (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <button
                  className="rounded border px-2 py-1 font-semibold"
                  onClick={() => {
                    const t = currentTime();
                    if (t !== null) void save(p.id, t, mine?.end_seconds && mine.end_seconds > t ? mine.end_seconds : null);
                  }}
                >
                  Start here
                </button>
                {mine && (
                  <>
                    <button
                      className="rounded border px-2 py-1 font-semibold"
                      onClick={() => {
                        const t = currentTime();
                        if (t !== null) void save(p.id, mine.start_seconds, t);
                      }}
                    >
                      End here
                    </button>
                    {timeBox('Start', mine.start_seconds, (v) => v !== null && void save(p.id, v, mine.end_seconds), `s${p.id}`)}
                    {timeBox('End', mine.end_seconds, (v) => void save(p.id, mine.start_seconds, v), `e${p.id}`)}
                    <button title="Remove timing" onClick={() => void request('DELETE', { lecture_id: lectureId, passage_id: p.id })}>
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
                {!mine && timeBox('Start', null, (v) => v !== null && void save(p.id, v, null), `n${p.id}`)}
              </div>
            )}
          </section>
        );
      })}
      {!matn.passages.length && <p className="text-sm text-ink-3">Add passages in the Hifz section.</p>}
    </div>
  );
}
