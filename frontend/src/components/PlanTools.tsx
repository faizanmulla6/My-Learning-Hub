import { useEffect, useState } from 'react';
import type { StudyPlan } from '../types';

const localDate = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

export function TodayPanel({ plans, onToggle, onOpenLecture }: {
  plans: StudyPlan[];
  onToggle: (planId: number, day: number, task: number) => void;
  onOpenLecture: (id: number) => void;
}) {
  const today = localDate();
  const due = plans.flatMap((plan) =>
    plan.days.flatMap((day, d) =>
      day.tasks
        .map((task, t) => ({ plan, day, task, d, t }))
        .filter((x) => day.date && (day.date === today || (day.date < today && !x.task.done)))
    )
  );
  if (!due.length) return null;
  const overdue = due.filter((x) => x.day.date! < today).length;
  return (
    <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs">
      <h2 className="text-sm font-bold text-slate-900">
        Today{overdue > 0 && <span className="ml-2 text-rose-700">{overdue} overdue</span>}
      </h2>
      {due.map(({ plan, task, d, t }) => (
        <div key={`${plan.id}-${d}-${t}`} className="mt-2 flex items-center gap-2">
          <input type="checkbox" checked={task.done} onChange={() => onToggle(plan.id, d, t)} />
          <span className={task.done ? 'flex-1 text-slate-400 line-through' : 'flex-1 text-slate-800'}>
            {task.title} ({task.minutes} min)
          </span>
          {task.lecture_id && (
            <button className="font-semibold text-accent-ink" onClick={() => onOpenLecture(task.lecture_id!)}>Open lecture</button>
          )}
        </div>
      ))}
    </div>
  );
}

function exportCalendar(plan: StudyPlan) {
  const clean = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, ' ');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const events = plan.days.filter((d) => d.date).map((d) => [
    'BEGIN:VEVENT',
    `UID:plan${plan.id}-${d.day}@mylearninghub`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${d.date!.replace(/-/g, '')}`,
    `SUMMARY:${clean(plan.title)} - Day ${d.day}`,
    `DESCRIPTION:${clean(d.tasks.map((t) => t.title).join(' | '))}`,
    'END:VEVENT',
  ].join('\r\n'));
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MyLearningHub//EN', ...events, 'END:VCALENDAR'].join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'study-plan.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PlanActions({ plan, onReschedule, onAddWeak }: { plan: StudyPlan; onReschedule: () => void; onAddWeak: () => void }) {
  if (!plan.days.some((d) => d.date)) return null;
  const style = 'rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium';
  return (
    <span className="ml-auto inline-flex gap-2">
      <button type="button" className={style} onClick={onAddWeak}>Add weak areas</button>
      <button type="button" className={style} onClick={onReschedule} title="Move unfinished tasks to today onwards">Reschedule</button>
      <button type="button" className={style} onClick={() => exportCalendar(plan)}>Add to calendar</button>
    </span>
  );
}

interface WeakArea {
  course: string;
  topic: string;
  lecture_id: number | null;
  reason: string;
}

export function WeakAreas({ onOpenLecture }: { onOpenLecture: (id: number) => void }) {
  const [areas, setAreas] = useState<WeakArea[]>([]);
  useEffect(() => {
    fetch('/api/weak-areas')
      .then((r) => r.json())
      .then((d) => setAreas(d.areas || []))
      .catch(() => {});
  }, []);
  if (!areas.length) return null;
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs">
      <h2 className="text-sm font-bold text-slate-900">Weak areas ({areas.length})</h2>
      <div className="max-h-48 overflow-auto">
        {areas.map((a) => (
          <div key={`${a.course}-${a.topic}-${a.reason}`} className="mt-2 flex items-center gap-2">
            <span className="flex flex-1 flex-wrap gap-x-3 text-slate-800">
              <strong>{a.topic}</strong>
              <span>{a.course}</span>
              <span>{a.reason}</span>
            </span>
            {a.lecture_id && (
              <button className="font-semibold text-blue-700" onClick={() => onOpenLecture(a.lecture_id!)}>Revise</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
