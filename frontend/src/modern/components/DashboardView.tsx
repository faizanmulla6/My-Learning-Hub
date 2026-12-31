import { Play, Plus } from 'lucide-react'
import type { AppView } from '../../navigation/route'
import { routeHash } from '../../navigation/route'
import type { Lecture, ProgressDashboard } from '../../types'

interface Props {
  lectures: Lecture[]
  progress: ProgressDashboard | null
  onNavigate: (view: AppView) => void
  onOpenLecture: (id: number) => void
}

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`

/** 0 to 4, from nothing to a full day. */
function level(cell: { minutes: number; count: number }): number {
  const score = cell.minutes + cell.count * 5
  return [0, 15, 40, 75].filter((step) => score > step || (step > 0 && score === step)).length
}

function Goal({ label, done, target }: { label: string; done: number; target: number }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        <span className="text-ink-2 tabular-nums">
          {done} of {target}
        </span>
      </div>
      <div className="bar mt-1.5" role="progressbar" aria-label={label} aria-valuenow={done} aria-valuemin={0} aria-valuemax={target}>
        <span style={{ width: `${Math.min(100, (done / Math.max(1, target)) * 100)}%` }} />
      </div>
    </div>
  )
}

export function DashboardView({ lectures, progress, onNavigate, onOpenLecture }: Props) {
  const resume = progress?.resume_lecture ?? lectures[0] ?? null
  const targets = progress?.targets
  const due = progress?.summary.due_flashcards ?? 0
  const week = progress?.weekly_report ?? []
  const most = Math.max(10, ...week.map((day) => day.minutes))
  const courses = progress?.course_completion ?? []

  return (
    <div className="dash">
      <header className="dash-top">
        <h1>Dashboard</h1>
        <button type="button" className="btn" onClick={() => onNavigate('import')}>
          <Plus className="h-4 w-4" />
          Import a lecture
        </button>
      </header>

      <div className="dash-main">
        <section>
          {resume ? (
            <div className="dash-resume">
              <p className="hint">{resume.course || resume.subject}</p>
              <p className="dash-title" dir="auto">
                {resume.title}
              </p>
              <button type="button" className="btn btn-primary mt-4" onClick={() => onOpenLecture(resume.id)}>
                <Play className="h-4 w-4" />
                Continue lecture
              </button>
            </div>
          ) : (
            <div className="dash-resume">
              <p className="dash-title">Bring in your first lecture</p>
              <p className="mt-2 max-w-prose text-ink-2">Paste a YouTube link or add an audio file. You can then read the transcript, take notes and revise.</p>
              <button type="button" className="btn btn-primary mt-4" onClick={() => onNavigate('import')}>
                <Plus className="h-4 w-4" />
                Import a lecture
              </button>
            </div>
          )}
        </section>

        <section>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="sheet-title">Courses</h2>
            <a className="link text-sm" href={routeHash('courses')}>
              All courses
            </a>
          </div>
          {courses.length === 0 ? (
            <p className="hint">Courses appear here once you import a playlist or a lecture.</p>
          ) : (
            <ul className="ledger">
              {courses.slice(0, 6).map((c) => (
                <li key={`${c.subject}-${c.course}`} className="dash-course">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{c.course}</span>
                    <span className="hint">{c.subject}</span>
                  </span>
                  <span className="bar" aria-hidden="true">
                    <span style={{ width: `${(c.completed / Math.max(1, c.total)) * 100}%` }} />
                  </span>
                  <span className="text-end text-sm text-ink-2 tabular-nums">
                    {c.completed} of {c.total}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {progress?.heatmap && progress.heatmap.length > 0 && (
          <section>
            <h2 className="sheet-title mb-3">The last 24 weeks</h2>
            <div className="overflow-x-auto pb-1" role="img" aria-label={`Current streak ${days(progress.streaks?.current ?? 0)}, longest ${days(progress.streaks?.longest ?? 0)}`}>
              <div className="heat">
                {progress.heatmap.map((cell) => (
                  <i key={cell.date} data-level={level(cell)} title={`${cell.date}: ${cell.minutes} minutes, ${cell.count} activities`} />
                ))}
              </div>
            </div>
            <p className="hint mt-2 flex items-center gap-1.5" aria-hidden="true">
              Less
              <span className="heat heat-key">
                {[0, 1, 2, 3, 4].map((n) => (
                  <i key={n} data-level={n} />
                ))}
              </span>
              More
            </p>
          </section>
        )}
      </div>

      <aside className="dash-margin" aria-label="Today">
        <section className="space-y-4">
          <h2 className="sheet-title">Today</h2>
          <Goal label="Minutes" done={targets?.today_minutes ?? 0} target={targets?.daily_minutes ?? 45} />
          <Goal label="Flashcards" done={targets?.today_cards ?? 0} target={targets?.daily_cards ?? 15} />
          <p>
            {due > 0 ? (
              <a className="link" href={routeHash('flashcards')}>
                {due} {due === 1 ? 'flashcard is' : 'flashcards are'} due
              </a>
            ) : (
              <span className="hint">No flashcards are due.</span>
            )}
          </p>
        </section>
        <section>
          <h2 className="sheet-title">Streak</h2>
          <p>{days(progress?.streaks?.current ?? 0)} now</p>
          <p className="hint">{days(progress?.streaks?.longest ?? 0)} at best</p>
        </section>
        <section>
          <h2 className="sheet-title mb-2">This week</h2>
          <ol className="week">
            {week.map((day) => (
              <li key={day.date} title={`${day.minutes} minutes, ${day.cards} cards`}>
                <span className="week-bar">
                  <span style={{ height: `${(day.minutes / most) * 100}%` }} />
                </span>
                <span>{day.day}</span>
                <span className="sr-only">
                  {day.minutes} minutes, {day.cards} cards
                </span>
              </li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  )
}
