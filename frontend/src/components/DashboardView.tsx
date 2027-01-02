import { Play, PlusCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AppView } from '../navigation/route';
import type { Lecture, ProgressDashboard } from '../types';

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

interface Props {
  lectures: Lecture[];
  /** Loaded once by App, which also shows it in the navigation. */
  progress: ProgressDashboard | null;
  onNavigate: (view: AppView) => void;
  onOpenLecture: (id: number) => void;
}

interface GoalProps {
  label: string;
  done: number;
  target: number;
  action?: ReactNode;
}

function Goal({ label, done, target, action }: GoalProps) {
  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
        <span>{label}</span>
        {action}
      </div>
      <div className="text-xl font-bold text-slate-900">
        {done} <span className="text-xs font-medium text-slate-500">of {target}</span>
      </div>
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label={label}
        aria-valuenow={done}
        aria-valuemin={0}
        aria-valuemax={target}
      >
        <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.min(100, (done / Math.max(1, target)) * 100)}%` }} />
      </div>
    </div>
  );
}

export function DashboardView({
  lectures,
  progress: dash,
  onNavigate,
  onOpenLecture,
}: Props) {
  const dueCards = dash?.summary.due_flashcards ?? 0;
  const todayMinutes = dash?.targets.today_minutes ?? 0;
  const dailyTarget = dash?.targets.daily_minutes ?? 45;
  const todayCards = dash?.targets.today_cards ?? 0;
  const dailyCardTarget = dash?.targets.daily_cards ?? 15;
  const resumeLecture = dash?.resume_lecture ?? lectures[0] ?? null;

  const maxWeeklyMinutes = Math.max(
    10,
    ...(dash?.weekly_report.map((w) => w.minutes) || [10])
  );

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>

        <div className="flex flex-wrap items-center gap-2">
          {resumeLecture && (
            <button
              onClick={() => onOpenLecture(resumeLecture.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Play className="h-3.5 w-3.5 text-blue-600" />
              <span className="max-w-64 truncate">Resume <bdi>{resumeLecture.title}</bdi></span>
            </button>
          )}
          <button
            onClick={() => onNavigate('import')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Import lecture or playlist
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Goal
          label="Flashcards today"
          done={todayCards}
          target={dailyCardTarget}
          action={
            dueCards > 0 && (
              <button onClick={() => onNavigate('flashcards')} className="text-xs font-semibold text-blue-600 hover:underline">
                Study {dueCards} due
              </button>
            )
          }
        />
        <Goal label="Minutes studied today" done={todayMinutes} target={dailyTarget} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Minutes studied, last 7 days
            </h2>
          </div>
          <div className="flex h-36 items-end justify-between gap-2 pt-2">
            {(dash?.weekly_report || []).map((day) => {
              const heightPct = Math.max(6, Math.round((day.minutes / maxWeeklyMinutes) * 100));
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
                  <span className="font-mono-ts text-[10px] text-slate-500">{day.minutes}</span>
                  <div className="flex h-20 w-full items-end justify-center">
                    <div
                      className="w-6 rounded-t-md bg-accent transition-all"
                      style={{ height: `${heightPct}%` }}
                      title={`${day.minutes} min, ${day.cards} cards`}
                    />
                  </div>
                  <span className="text-[11px] font-medium text-slate-600">{day.day}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Courses
            </h2>
            <button
              onClick={() => onNavigate('courses')}
              className="text-xs font-semibold text-blue-600 hover:underline"
            >
              All courses
            </button>
          </div>
          {!dash || dash.course_completion.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Courses appear here once you import a playlist or a lecture.
            </div>
          ) : (
            <div className="max-h-36 space-y-2.5 overflow-y-auto pr-1">
              {dash.course_completion.map((c) => {
                const pct = Math.round((c.completed / Math.max(1, c.total)) * 100);
                return (
                  <div key={`${c.subject}-${c.course}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-slate-800 pr-2">
                        <bdi>{c.course}</bdi>
                      </span>
                      <span className="shrink-0 font-mono-ts text-slate-600">
                        {c.completed} of {c.total}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {dash?.heatmap && dash.heatmap.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Study days, last 24 weeks</h2>
            <p className="flex gap-4 text-xs text-slate-600">
              <span>Current streak {days(dash.streaks?.current ?? 0)}</span>
              <span>Best {days(dash.streaks?.longest ?? 0)}</span>
            </p>
          </div>
          <div className="overflow-x-auto pb-1">
            <div className="inline-grid grid-flow-col grid-rows-7 gap-1">
              {dash.heatmap.map((cell) => {
                const score = cell.minutes + cell.count * 5;
                const color =
                  score === 0
                    ? 'bg-slate-100'
                    : score < 15
                    ? 'bg-emerald-200'
                    : score < 40
                    ? 'bg-emerald-400'
                    : score < 75
                    ? 'bg-emerald-500'
                    : 'bg-emerald-700';
                return (
                  <div
                    key={cell.date}
                    title={`${cell.date}: ${cell.minutes} minutes, ${cell.count} activities`}
                    className={`h-3 w-3 rounded-[3px] ${color}`}
                  />
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-end gap-1.5 text-xs text-slate-500">
            <span>Less</span>
            <span className="h-2.5 w-2.5 rounded-[2px] bg-slate-100" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-200" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-400" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-500" />
            <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-700" />
            <span>More</span>
          </div>
        </div>
      )}

    </div>
  );
}
