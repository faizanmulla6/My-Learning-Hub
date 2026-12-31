import { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  Circle,
  ListChecks,
  Loader2,
  Trash2,
} from 'lucide-react';
import { api } from '../../api';
import { PlanActions, TodayPanel, WeakAreas } from './PlanTools';
import type { Lecture, StudyPlan, StudyPlanTask } from '../../types';

const TASK_TYPE_LABELS: Record<NonNullable<StudyPlanTask['type']>, string> = {
  lecture: 'Lecture',
  revision: 'Revision',
  quiz: 'Quiz',
};

interface Props {
  lectures: Lecture[];
  onOpenLecture: (id: number) => void;
}

export function StudyPlanView({ lectures, onOpenLecture }: Props) {
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const [course, setCourse] = useState('All Courses');
  const [title, setTitle] = useState('');
  const [dailyMinutes, setDailyMinutes] = useState(45);
  const [deadline, setDeadline] = useState('');

  const [mode, setMode] = useState<'smart' | 'ai'>('smart');
  const [startDate, setStartDate] = useState('');
  const [studyDays, setStudyDays] = useState([0, 1, 2, 3, 4, 5, 6]);
  const [revisionEvery, setRevisionEvery] = useState(4);

  const courseOptions = useMemo(
    () => Array.from(new Set(lectures.map((l) => l.course || 'Uncategorized'))).sort(),
    [lectures]
  );

  const loadPlans = async () => {
    setLoading(true);
    try {
      setPlans(await api.listStudyPlans());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPlans();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setError('');
    try {
      const created = await api.generateStudyPlan({
        title: title.trim() || `${course} Study Plan`,
        course,
        daily_minutes: dailyMinutes,
        deadline,
        mode,
        start_date: startDate,
        study_days: studyDays,
        revision_every: revisionEvery,
      });
      if (created.warning) window.alert(created.warning);
      setPlans((prev) => [created, ...prev]);
      setTitle('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleToggle = async (planId: number, dayIdx: number, taskIdx: number) => {
    try {
      const res = await api.toggleStudyPlanTask(planId, dayIdx, taskIdx);
      setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, days: res.days } : p)));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleReschedule = async (planId: number) => {
    try {
      const res = await api.rescheduleStudyPlan(planId, studyDays, revisionEvery);
      setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, days: res.days } : p)));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleWeak = async (planId: number) => {
    try {
      const res = await api.addWeakAreas(planId);
      setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, days: res.days } : p)));
      window.alert(
        res.added
          ? `Added ${res.added} revision task(s).`
          : res.found
            ? 'These weak areas are already in the plan.'
            : 'No weak areas found for this plan.'
      );
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDelete = async (planId: number) => {
    if (!window.confirm('Delete this study plan?')) return;
    try {
      await api.deleteStudyPlan(planId);
      setPlans((prev) => prev.filter((p) => p.id !== planId));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">Study plan</h1>

      {/* Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl border border-line bg-surface p-5 space-y-4"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-2">Course</label>
            <select
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs"
            >
              <option value="All Courses">All courses</option>
              {courseOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-2">Plan title (optional)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Ramadan Revision Plan"
              className="w-full rounded-lg border border-line-strong px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-2">Daily minutes</label>
            <input
              type="number"
              min={15}
              max={360}
              value={dailyMinutes}
              onChange={(e) => setDailyMinutes(Number(e.target.value) || 45)}
              className="w-full rounded-lg border border-line-strong px-3 py-2 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-2">Target date (optional)</label>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full rounded-lg border border-line-strong px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-2">
          <label>
            Planner{' '}
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'smart' | 'ai')}
              className="rounded border border-line-strong px-2 py-1"
            >
              <option value="smart">Smart schedule (offline)</option>
              <option value="ai">AI plan</option>
            </select>
          </label>
          {mode === 'smart' && (
            <label>
              Start{' '}
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded border border-line-strong px-2 py-1"
              />
            </label>
          )}
          <label>
            Revision after every{' '}
            <input
              type="number"
              min={0}
              max={14}
              value={revisionEvery}
              onChange={(e) => setRevisionEvery(Number(e.target.value))}
              className="w-14 rounded border border-line-strong px-2 py-1"
            />{' '}
            study days
          </label>
          <span className="inline-flex gap-1">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((name, i) => (
              <button
                type="button"
                key={name}
                onClick={() =>
                  setStudyDays((d) =>
                    d.includes(i) ? (d.length > 1 ? d.filter((x) => x !== i) : d) : [...d, i]
                  )
                }
                className={`rounded border px-2 py-1 ${
                  studyDays.includes(i) ? 'border-accent bg-accent-soft font-semibold text-accent-ink' : 'border-line-strong'
                }`}
              >
                {name}
              </button>
            ))}
          </span>
        </div>

        <div className="flex items-center justify-end gap-2">
          {mode === 'ai' && (
            <p className="mr-auto text-2xs text-ink-3">
              Uses your active AI provider (configured in Settings, under AI Providers).
            </p>
          )}
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-on-accent hover:bg-accent-strong disabled:opacity-60"
          >
            {generating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ListChecks className="h-4 w-4" />
            )}
            {generating ? 'Generating plan...' : 'Generate study plan'}
          </button>
        </div>
      </form>

      <WeakAreas onOpenLecture={onOpenLecture} />

      <TodayPanel plans={plans} onToggle={handleToggle} onOpenLecture={onOpenLecture} />

      {error && (
        <div className="rounded-xl border border-bad-line bg-bad-soft px-4 py-2.5 text-xs text-bad-ink">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center text-xs text-ink-3">
          Loading study plans...
        </div>
      ) : plans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface py-14 text-center space-y-2">
          <CalendarCheck className="mx-auto h-9 w-9 text-ink-3" />
          <p className="text-sm font-semibold text-ink-2">No study plans yet</p>
          <p className="text-xs text-ink-3">
            Pick a course above and click <strong>Generate study plan</strong> to create a structured daily checklist.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {plans.map((plan) => {
            const totalTasks = plan.days.reduce((a, d) => a + (d.tasks?.length || 0), 0);
            const doneTasks = plan.days.reduce(
              (a, d) => a + (d.tasks?.filter((t) => t.done).length || 0),
              0
            );
            const pct = totalTasks ? Math.round((doneTasks / totalTasks) * 100) : 0;

            return (
              <div
                key={plan.id}
                className="rounded-2xl border border-line bg-surface p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-ink">{plan.title}</h2>
                    <p className="flex flex-wrap gap-x-3 text-xs text-ink-3">
                      <span>{plan.course}</span>
                      <span>{plan.daily_minutes} min/day</span>
                      {plan.deadline && <span>Target: {plan.deadline}</span>}
                      <span className="tabular-nums">{doneTasks}/{totalTasks} tasks ({pct}%)</span>
                    </p>
                  </div>
                  <PlanActions
                    plan={plan}
                    onReschedule={() => void handleReschedule(plan.id)}
                    onAddWeak={() => void handleWeak(plan.id)}
                  />
                  <button
                    onClick={() => handleDelete(plan.id)}
                    title="Delete study plan"
                    aria-label="Delete study plan"
                    className="rounded-lg border border-bad-line bg-bad-soft px-2.5 py-1.5 text-xs font-medium text-bad-ink hover:bg-bad-line"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="h-1.5 w-full overflow-hidden bg-subtle">
                  <div
                    className="h-full bg-ok transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {plan.days.map((day, dIdx) => (
                    <div
                      key={dIdx}
                      className="rounded-xl bg-sunken p-3.5 space-y-2"
                    >
                      <div>
                        <div className="text-xs font-bold text-ink">
                          {day.label || `Day ${day.day || dIdx + 1}`}
                        </div>
                        {day.focus && (
                          <div className="text-2xs text-ink-3">{day.focus}</div>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {(day.tasks || []).map((task, tIdx) => (
                          <div
                            key={tIdx}
                            className="flex items-start gap-2 rounded-lg bg-surface px-2.5 py-2 text-xs"
                          >
                            <button aria-label="Done" aria-pressed={!!task.done}
                              onClick={() => handleToggle(plan.id, dIdx, tIdx)}
                              className="mt-0.5 shrink-0 text-ok-ink"
                            >
                              {task.done ? (
                                <CheckCircle2 className="h-4 w-4" />
                              ) : (
                                <Circle className="h-4 w-4 text-ink-3" />
                              )}
                            </button>
                            <div className="flex-1 min-w-0">
                              <span
                                className={
                                  task.done
                                    ? 'line-through text-ink-3'
                                    : 'text-ink font-medium'
                                }
                              >
                                {task.title}
                              </span>
                              <div className="mt-0.5 flex items-center gap-2 text-2xs text-ink-3">
                                <span>{task.minutes || 30} min</span>
                                {task.type && (
                                  <span className="font-semibold text-ink-2">
                                    {TASK_TYPE_LABELS[task.type]}
                                  </span>
                                )}
                                {task.lecture_id && (
                                  <button
                                    onClick={() => onOpenLecture(task.lecture_id!)}
                                    className="font-semibold text-accent-ink hover:underline"
                                  >
                                    Open lecture
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
