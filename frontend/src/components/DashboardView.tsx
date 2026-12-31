import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Clock,
  GraduationCap,
  Layers,
  ListVideo,
  Play,
  PlusCircle,
  Sparkles,
} from 'lucide-react';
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
  activeProviderLabel: string;
  onNavigate: (view: AppView) => void;
  onOpenLecture: (id: number) => void;
}

export function DashboardView({
  lectures,
  activeProviderLabel,
  onNavigate,
  onOpenLecture,
}: Props) {
  const [dash, setDash] = useState<ProgressDashboard | null>(null);

  useEffect(() => {
    api.getProgressDashboard().then(setDash).catch(() => {});
  }, [lectures.length]);

  const uniqueCourses = new Set(lectures.map((l) => l.course || 'Uncategorized')).size;
  const notesReadyCount = lectures.filter((l) => l.status === 'notes_ready').length;
  const completedLectures = dash?.summary.completed_lectures ?? 0;
  const dueCards = dash?.summary.due_flashcards ?? 0;
  const totalCards = dash?.summary.total_flashcards ?? 0;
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
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              My Learning Hub
            </h1>
            <p className="text-xs text-slate-500">
              Active AI: <span className="font-semibold text-slate-700">{activeProviderLabel}</span> •{' '}
              {completedLectures}/{lectures.length} lectures completed
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {resumeLecture && (
            <button
              onClick={() => onOpenLecture(resumeLecture.id)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Play className="h-3.5 w-3.5 text-blue-600" />
              Resume: {resumeLecture.title.slice(0, 28)}
              {resumeLecture.title.length > 28 ? '...' : ''}
            </button>
          )}
          <button
            onClick={() => onNavigate('import')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Import Lecture / Playlist
          </button>
        </div>
      </div>

      {/* 4 Compact KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Courses & Lectures</span>
            <ListVideo className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {uniqueCourses}{' '}
            <span className="text-xs font-medium text-slate-400">
              courses ({lectures.length} lec)
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>AI Study Notes</span>
            <Sparkles className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {notesReadyCount}{' '}
            <span className="text-xs font-medium text-slate-400">/ {lectures.length} ready</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Flashcards Today</span>
            <Layers className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="text-xl font-bold text-slate-900">
            {todayCards}/{dailyCardTarget}{' '}
            <span className="text-xs font-medium text-slate-400">({dueCards} due / {totalCards})</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600"
              style={{
                width: `${Math.min(100, Math.round((todayCards / Math.max(1, dailyCardTarget)) * 100))}%`,
              }}
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Daily Study Target</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-slate-900">
            {todayMinutes}{' '}
            <span className="text-xs font-medium text-slate-400">/ {dailyTarget} min</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-amber-500"
              style={{
                width: `${Math.min(100, Math.round((todayMinutes / Math.max(1, dailyTarget)) * 100))}%`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Weekly Learning Report & Course Completion */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Weekly Learning Activity
            </h2>
            <span className="text-[11px] text-slate-400">Last 7 days</span>
          </div>
          <div className="flex h-36 items-end justify-between gap-2 pt-2">
            {(dash?.weekly_report || []).map((day) => {
              const heightPct = Math.max(6, Math.round((day.minutes / maxWeeklyMinutes) * 100));
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-1">
                  <span className="font-mono-ts text-[10px] text-slate-500">{day.minutes}m</span>
                  <div className="flex h-20 w-full items-end justify-center">
                    <div
                      className="w-6 rounded-t-md bg-blue-600/85 transition-all"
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
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Course Completion
            </h2>
            <button
              onClick={() => onNavigate('courses')}
              className="text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Open Courses →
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
                      <span className="shrink-0 font-mono-ts text-slate-600">
                        {c.completed}/{c.total} ({pct}%)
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

      {/* GitHub-Style Study Streak Heatmap (#1) */}
      {dash?.heatmap && dash.heatmap.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Daily Study Streak Heatmap</h2>
              <p className="text-[11px] text-slate-500">Last 24 weeks of study activity</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-bold text-emerald-800">
                🔥 Current Streak: {dash.streaks?.current || 0} day{dash.streaks?.current === 1 ? '' : 's'}
              </span>
              <span className="rounded-full bg-slate-50 border border-slate-200 px-3 py-1 font-semibold text-slate-700">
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
                    className={`h-3 w-3 rounded-[3px] ${color}`}
                  />
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-end gap-1.5 text-[10px] text-slate-400">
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

      {/* Quick Actions */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          {
            view: 'courses' as AppView,
            title: 'Browse Courses',
            desc: 'Grid view of all courses & lectures',
            icon: ListVideo,
            color: 'text-blue-600 bg-blue-50',
          },
          {
            view: 'library' as AppView,
            title: 'Knowledge Library',
            desc: 'Search notes, transcripts & connections',
            icon: BookOpen,
            color: 'text-emerald-600 bg-emerald-50',
          },
          {
            view: 'flashcards' as AppView,
            title: 'Study Flashcards',
            desc: `${dueCards} cards due across courses`,
            icon: Layers,
            color: 'text-indigo-600 bg-indigo-50',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.view}
              onClick={() => onNavigate(card.view)}
              className="group flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-blue-400"
            >
              <div className="flex items-center gap-3">
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${card.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700">
                    {card.title}
                  </div>
                  <div className="text-[11px] text-slate-500">{card.desc}</div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-blue-600" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
