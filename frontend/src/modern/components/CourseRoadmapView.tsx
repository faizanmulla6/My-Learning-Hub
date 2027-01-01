import { Captions, CheckCircle2, Circle, FileText, Play } from 'lucide-react';
import type { Lecture } from '../../types';

interface Props {
  lectures: Lecture[];
  onOpenLecture: (id: number) => void;
}

export function CourseRoadmapView({ lectures, onOpenLecture }: Props) {
  return (
    <div className="rounded-2xl bg-surface p-6">
      <div className="relative space-y-0">
        {lectures.map((lec, idx) => {
          const isDone = lec.is_completed === 1;
          const hasNotes = lec.status === 'notes_ready';
          const hasTx = lec.status === 'transcript_ready' || hasNotes;
          const isLast = idx === lectures.length - 1;

          return (
            <div key={lec.id} className="relative flex items-start gap-4 pb-6">
              {/* Vertical connector line */}
              {!isLast && (
                <div
                  className={`absolute left-[15px] top-8 h-[calc(100%-24px)] w-0.5 ${
                    isDone ? 'bg-ok' : 'bg-line'
                  }`}
                />
              )}

              {/* Milestone node */}
              <div
                className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                  isDone
                    ? 'border-ok bg-ok text-on-fill'
                    : hasNotes
                    ? 'border-accent bg-accent-soft text-accent-ink'
                    : hasTx
                    ? 'border-warn-line bg-warn-soft text-warn-ink'
                    : 'border-line-strong bg-surface text-ink-3'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <span className="tabular-nums">{idx + 1}</span>
                )}
              </div>

              {/* Lesson card */}
              <button
                type="button"
                onClick={() => onOpenLecture(lec.id)}
                className={`group flex flex-1 flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${
                  isDone
                    ? 'border-ok-line bg-ok-soft hover:border-ok-line'
                    : hasNotes
                    ? 'border-accent-line bg-accent-soft hover:border-accent-line'
                    : 'border-line bg-sunken hover:border-accent-line hover:bg-surface'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-ink group-hover:text-accent-ink">
                    {lec.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-2xs">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        hasTx ? 'text-ok-ink' : 'text-ink-3'
                      }`}
                    >
                      {hasTx ? (
                        <Captions className="h-3 w-3" />
                      ) : (
                        <Circle className="h-3 w-3" />
                      )}
                      {hasTx ? 'Transcript ready' : 'Transcript pending'}
                    </span>
                    {hasNotes && (
                      <span className="inline-flex items-center gap-1 font-semibold text-accent-ink">
                        <FileText className="h-3 w-3" />
                        AI notes ready
                      </span>
                    )}
                    {isDone && (
                      <span className="font-semibold text-ok-ink">
                        Completed
                      </span>
                    )}
                  </div>
                </div>

                <span className="inline-flex items-center gap-1 rounded-lg bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 group-hover:text-accent-ink">
                  <Play className="h-3.5 w-3.5" />
                  {isDone ? 'Review' : 'Study'}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
