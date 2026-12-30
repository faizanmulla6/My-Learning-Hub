import { useEffect, useState } from 'react';
import { ChevronRight, Play, PlusCircle } from 'lucide-react';
import { api } from '../api';
import type { Lecture, ProgressDashboard } from '../types';

export type AppView =
  | 'dashboard'
  | 'courses'
  | 'converter'
  | 'books'
  | 'hifz'
  | 'sources'
  | 'import'
  | 'library'
  | 'studio'
  | 'flashcards'
  | 'study_plan'
  | 'settings';

interface Props {
  lectures: Lecture[];
  onNavigate: (view: AppView) => void;
  onOpenLecture: (id: number) => void;
}

export function DashboardView({
  lectures,
  onNavigate,
  onOpenLecture,
}: Props) {
  const [dash, setDash] = useState<ProgressDashboard | null>(null);

  useEffect(() => {
    api.getProgressDashboard().then(setDash).catch(() => {});
  }, [lectures.length]);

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
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Dashboard</h1>
        {resumeLecture && (
          <button
            onClick={() => onNavigate('import')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Import lecture or playlist
          </button>
        )}
      </div>

      {resumeLecture ? (
        <button
          onClick={() => onOpenLecture(resumeLecture.id)}
          title={resumeLecture.title}
          className="flex w-full flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 text-left transition hover:border-blue-400"
        >
          <span className="min-w-0 flex-1 basis-60 truncate text-xl font-bold text-slate-900">
            {resumeLecture.title}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white">
            <Play className="h-3.5 w-3.5" />
            Resume lecture
          </span>
        </button>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
          <p className="text-sm text-slate-600">Import a lecture to get study notes and flashcards.</p>
          <button
            onClick={() => onNavigate('import')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Import lecture or playlist
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <button
          onClick={() => onNavigate('flashcards')}
          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
        >
          <span className="tabular-nums">
            {dueCards === 0
              ? 'No flashcards due'
              : `${dueCards} flashcard${dueCards === 1 ? '' : 's'} due`}
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
        </button>
        {[
          { label: 'Minutes today', done: todayMinutes, target: dailyTarget },
          { label: 'Cards today', done: todayCards, target: dailyCardTarget },
        ].map((goal) => (
          <div key={goal.label} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">{goal.label}</span>
              <span className="font-semibold tabular-nums text-slate-900">
                {goal.done} of {goal.target}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden bg-slate-100">
              <div
                className="h-full bg-blue-600"
                style={{
                  width: `${Math.min(100, Math.round((goal.done / Math.max(1, goal.target)) * 100))}%`,
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Weekly Learning Report & Course Completion */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Weekly activity
            </h2>
          </div>
          <div className="flex h-36 items-end justify-between gap-2 pt-2">
            {(dash?.weekly_report || []).map((day) => {
              const heightPct = Math.max(6, Math.round((day.minutes / maxWeeklyMinutes) * 100));
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
                  <span className="tabular-nums text-[10px] text-slate-500">{day.minutes}m</span>
                  <div className="flex h-20 w-full items-end justify-center">
                    <div
                      className="w-6 bg-blue-600/85 transition-all"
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
            <h2 className="text-sm font-semibold text-slate-900">
              Course completion
            </h2>
            <button
              onClick={() => onNavigate('courses')}
              className="text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Open courses
            </button>
          </div>
          {!dash || dash.course_completion.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              Import a YouTube playlist to track course completion.
            </div>
          ) : (
            <div className="max-h-36 space-y-2.5 overflow-y-auto pr-1">
              {dash.course_completion.map((c) => {
                const pct = Math.round((c.completed / Math.max(1, c.total)) * 100);
                return (
                  <div key={`${c.subject}-${c.course}`} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium text-slate-800 pr-2">
                        {c.course} <span className="text-slate-400">({c.subject})</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-slate-600">
                        {c.completed}/{c.total} ({pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden bg-slate-100">
                      <div
                        className="h-full bg-emerald-600"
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

      {/* GitHub-Style Study Streak Heatmap (#1) */}
      {dash?.heatmap && dash.heatmap.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900" title="Last 24 weeks">
              Daily study streak
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 text-xs tabular-nums text-slate-600">
              <span>
                Current: {dash.streaks?.current || 0} day{dash.streaks?.current === 1 ? '' : 's'}
              </span>
              <span>
                Best: {dash.streaks?.longest || 0} day{dash.streaks?.longest === 1 ? '' : 's'}
              </span>
            </div>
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
                    title={`${cell.date}: ${cell.minutes}m studied, ${cell.count} activities`}
                    className={`h-3 w-3 ${color}`}
                  />
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-400">
            <span>Less</span>
            <span className="h-2.5 w-2.5 bg-slate-100" />
            <span className="h-2.5 w-2.5 bg-emerald-200" />
            <span className="h-2.5 w-2.5 bg-emerald-400" />
            <span className="h-2.5 w-2.5 bg-emerald-500" />
            <span className="h-2.5 w-2.5 bg-emerald-700" />
            <span>More</span>
          </div>
        </div>
      )}
    </div>
  );
}
