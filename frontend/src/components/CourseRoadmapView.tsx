import { Captions, CheckCircle2, Circle, FileText, Play } from 'lucide-react';
import type { Lecture } from '../types';

interface Props {
  lectures: Lecture[];
  onOpenLecture: (id: number) => void;
}

export function CourseRoadmapView({ lectures, onOpenLecture }: Props) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6">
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
                    isDone ? 'bg-emerald-400' : 'bg-slate-200'
                  }`}
                />
              )}

              {/* Milestone node */}
              <div
                className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                  isDone
                    ? 'border-emerald-500 bg-emerald-500 text-white'
                    : hasNotes
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : hasTx
                    ? 'border-amber-400 bg-amber-50 text-amber-700'
                    : 'border-slate-300 bg-white text-slate-500'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <span className="font-mono-ts">{idx + 1}</span>
                )}
              </div>

              {/* Lesson card */}
              <button
                type="button"
                onClick={() => onOpenLecture(lec.id)}
                className={`group flex flex-1 flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${
                  isDone
                    ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400'
                    : hasNotes
                    ? 'border-blue-200 bg-blue-50/30 hover:border-blue-400'
                    : 'border-slate-200 bg-slate-50/50 hover:border-blue-300 hover:bg-white'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-700">
                    {lec.title}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 font-medium ${
                        hasTx ? 'text-emerald-700' : 'text-slate-400'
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
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-700">
                        <FileText className="h-3 w-3" />
                        AI notes ready
                      </span>
                    )}
                    {isDone && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-700">
                        Completed
                      </span>
                    )}
                  </div>
                </div>

                <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 group-hover:border-blue-300 group-hover:text-blue-700">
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
