import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Layers,
  Play,
  RotateCcw,
} from 'lucide-react';
import { api } from '../../api';
import type { Flashcard, ProgressDashboard } from '../../types';

interface Props {
  initialMode?: 'flashcards' | 'progress';
  onOpenLecture: (id: number) => void;
}

export function RevisionProgress({ initialMode = 'progress', onOpenLecture }: Props) {
  const [tab, setTab] = useState<'flashcards' | 'progress'>(initialMode);
  const [dashboard, setDashboard] = useState<ProgressDashboard | null>(null);
  const [dueCards, setDueCards] = useState<Flashcard[]>([]);
  const [allCards, setAllCards] = useState<Flashcard[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [showAllCards, setShowAllCards] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const loadAll = async () => {
    const [dash, due, all] = await Promise.all([
      api.getProgressDashboard(),
      api.listFlashcards(true),
      api.listFlashcards(false),
    ]);
    setDashboard(dash);
    setDueCards(due);
    setAllCards(all);
    setCardIndex(0);
    setFlipped(false);
  };

  useEffect(() => {
    setTab(initialMode);
  }, [initialMode]);

  useEffect(() => {
    loadAll();
  }, []);

  const courseStats = Array.from(
    allCards.reduce((acc, card) => {
      const cName = card.course || 'Uncategorized';
      const existing = acc.get(cName) || {
        course: cName,
        subject: card.subject || 'General',
        total: 0,
        due: 0,
      };
      existing.total += 1;
      if (dueCards.some((d) => d.id === card.id)) {
        existing.due += 1;
      }
      acc.set(cName, existing);
      return acc;
    }, new Map<string, { course: string; subject: string; total: number; due: number }>())
  ).map(([, v]) => v);

  const filteredDue =
    !selectedCourse || selectedCourse === 'All'
      ? dueCards
      : dueCards.filter((c) => (c.course || 'Uncategorized') === selectedCourse);
  const filteredAll =
    !selectedCourse || selectedCourse === 'All'
      ? allCards
      : allCards.filter((c) => (c.course || 'Uncategorized') === selectedCourse);

  const deck = showAllCards ? filteredAll : filteredDue;
  const activeCard = deck[cardIndex];

  const handleReview = async (quality: number) => {
    if (!activeCard) return;
    await api.reviewFlashcard(activeCard.id, quality);
    setFlipped(false);
    if (cardIndex + 1 < deck.length) {
      setCardIndex((i) => i + 1);
    } else {
      await loadAll();
    }
  };

  const maxWeeklyMinutes = Math.max(
    10,
    ...(dashboard?.weekly_report.map((w) => w.minutes) || [10])
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Flashcards
        </h1>

        <div className="inline-flex rounded-lg border border-line bg-surface p-1">
          <button
            onClick={() => setTab('flashcards')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              tab === 'flashcards'
                ? 'bg-accent-soft text-accent-ink'
                : 'text-ink-2 hover:bg-sunken'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Spaced repetition ({dueCards.length} due)
          </button>
          <button
            onClick={() => setTab('progress')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              tab === 'progress'
                ? 'bg-accent-soft text-accent-ink'
                : 'text-ink-2 hover:bg-sunken'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Progress & reports
          </button>
        </div>
      </div>

      {tab === 'flashcards' ? (
        !selectedCourse ? (
          <div className="space-y-5">
            {courseStats.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line-strong bg-surface py-16 text-center space-y-2">
                <Layers className="mx-auto h-10 w-10 text-ink-3" />
                <h3 className="text-sm font-bold text-ink">No flashcard decks yet</h3>
                <p className="text-xs text-ink-3">
                  Open a lecture and make flashcards from its notes. They gather here by course.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {/* All Courses Deck Card */}
                <button
                  onClick={() => {
                    setSelectedCourse('All');
                    setCardIndex(0);
                    setFlipped(false);
                  }}
                  className="group flex flex-col justify-between rounded-2xl border border-accent-line bg-accent-soft p-5 text-left transition hover:border-accent hover:shadow-sm"
                >
                  <div className="space-y-2">
                    <h3 className="text-base font-bold text-ink">All courses</h3>
                    <p className="flex flex-wrap gap-x-3 text-xs text-ink-2">
                      <span>{dueCards.length} due today</span>
                      <span>{allCards.length} total cards</span>
                    </p>
                  </div>
                  <div className="mt-4 text-xs font-semibold text-accent-ink group-hover:underline">
                    Start studying
                  </div>
                </button>

                {courseStats.map((cs) => {
                  const mastered = Math.max(0, cs.total - cs.due);
                  const pct = Math.round((mastered / Math.max(1, cs.total)) * 100);
                  return (
                    <button
                      key={cs.course}
                      onClick={() => {
                        setSelectedCourse(cs.course);
                        setCardIndex(0);
                        setFlipped(false);
                      }}
                      className="group flex flex-col justify-between rounded-2xl border border-line bg-surface p-5 text-left transition hover:border-accent-line hover:shadow-sm"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-2xs font-semibold text-ink-2">
                            {cs.subject}
                          </span>
                          <span
                            className={`text-2xs font-semibold ${
                              cs.due > 0
                                ? 'rounded-sm bg-warn-soft px-2 py-0.5 text-warn-ink'
                                : 'text-ink-3'
                            }`}
                          >
                            {cs.due > 0 ? `${cs.due} due` : 'Caught up'}
                          </span>
                        </div>
                        <h3 className="line-clamp-2 text-base font-bold text-ink group-hover:text-accent-ink">
                          {cs.course}
                        </h3>
                        <p className="text-xs text-ink-3">
                          {cs.total} {cs.total === 1 ? 'card' : 'cards'} total
                        </p>
                      </div>

                      <div className="mt-4 space-y-1.5 border-t border-line pt-3">
                        <div className="flex items-center justify-between text-2xs font-semibold">
                          <span className="text-ink-3">Up to date</span>
                          <span className="tabular-nums text-ok-ink">{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden bg-subtle">
                          <div
                            className="h-full bg-ok"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              onClick={() => {
                setSelectedCourse(null);
                setCardIndex(0);
                setFlipped(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-sunken"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to course decks
            </button>
            <div className="flex items-center gap-3">
              <div className="flex flex-wrap gap-x-3 text-xs font-medium text-ink-3">
                <span>{selectedCourse === 'All' ? 'All courses' : selectedCourse}</span>
                <span>
                  {showAllCards
                    ? `All cards (${filteredAll.length})`
                    : `Due for review (${filteredDue.length})`}
                </span>
              </div>
              <button
                onClick={() => {
                  setShowAllCards((v) => !v);
                  setCardIndex(0);
                  setFlipped(false);
                }}
                className="text-xs font-semibold text-accent-ink hover:underline"
              >
                {showAllCards ? 'Show due only' : `Practice all (${filteredAll.length})`}
              </button>
            </div>
          </div>

          {!activeCard ? (
            <div className="rounded-xl border border-line bg-surface py-14 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-10 w-10 text-ok-ink" />
              <h3 className="text-base font-bold text-ink">
                All due flashcards reviewed!
              </h3>
              <p className="text-xs text-ink-3">
                Make flashcards from a lecture, or practise all cards.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                onClick={() => setFlipped((f) => !f)}
                className="cursor-pointer rounded-2xl border border-line bg-surface p-8 min-h-[240px] flex flex-col justify-between transition hover:border-accent-line"
              >
                <div className="flex items-center justify-between text-xs text-ink-3">
                  <div className="flex flex-wrap gap-x-3">
                    <span>{activeCard.course || 'Uncategorized'}</span>
                    <span>{activeCard.lecture_title}</span>
                    <span>{activeCard.topic}</span>
                  </div>
                  <span className="tabular-nums">
                    {cardIndex + 1} / {deck.length}
                  </span>
                </div>

                <div className="my-6 text-center space-y-3">
                  <span className="inline-block text-2xs font-semibold text-ink-3">
                    {flipped ? 'Answer' : 'Question'}
                  </span>
                  <p className="text-lg font-semibold text-ink leading-relaxed">
                    {flipped ? activeCard.back : activeCard.front}
                  </p>
                </div>

                <div className="text-center text-xs text-ink-3 flex items-center justify-center gap-1">
                  <RotateCcw className="h-3 w-3" />
                  Click card to {flipped ? 'see question' : 'reveal answer'}
                </div>
              </div>

              {flipped && (
                <div className="grid grid-cols-4 gap-2.5">
                  {[
                    { label: 'Again', sub: '1 day', q: 1, cls: 'border-bad-line bg-bad-soft text-bad-ink hover:bg-bad-line' },
                    { label: 'Hard', sub: 'Short', q: 3, cls: 'border-warn-line bg-warn-soft text-warn-ink hover:bg-warn-line' },
                    { label: 'Good', sub: 'Normal', q: 4, cls: 'border-accent-line bg-accent-soft text-accent-ink hover:bg-accent-line' },
                    { label: 'Easy', sub: 'Longer', q: 5, cls: 'border-ok-line bg-ok-soft text-ok-ink hover:bg-ok-line' },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      title={`Review interval: ${btn.sub.toLowerCase()}`}
                      onClick={() => handleReview(btn.q)}
                      className={`rounded-xl border py-2.5 text-center transition ${btn.cls}`}
                    >
                      <div className="text-xs font-bold">{btn.label}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        )
      ) : (
        dashboard && (
          <div className="space-y-6">
            {/* Top KPI & Daily Targets */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-3">
                  <span>Daily study target</span>
                </div>
                <div className="text-xl font-bold text-ink">
                  {dashboard.targets.today_minutes} / {dashboard.targets.daily_minutes} min
                </div>
                <div className="h-1.5 w-full bg-subtle overflow-hidden">
                  <div
                    className="h-full bg-accent"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (dashboard.targets.today_minutes /
                            Math.max(1, dashboard.targets.daily_minutes)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-ink-3">
                  <span>Daily flashcards</span>
                </div>
                <div className="text-xl font-bold text-ink">
                  {dashboard.targets.today_cards} / {dashboard.targets.daily_cards} cards
                </div>
                <div className="h-1.5 w-full bg-subtle overflow-hidden">
                  <div
                    className="h-full bg-warn"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(
                          (dashboard.targets.today_cards /
                            Math.max(1, dashboard.targets.daily_cards)) *
                            100
                        )
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-ink-3">
                  <span>Lectures completed</span>
                </div>
                <div className="text-xl font-bold text-ink">
                  {dashboard.summary.completed_lectures} / {dashboard.summary.total_lectures}
                </div>
              </div>

              <div className="rounded-xl border border-line bg-surface p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-ink-3">
                  <span>Due flashcards</span>
                </div>
                <div className="text-xl font-bold text-ink">
                  {dashboard.summary.due_flashcards}
                </div>
                <p className="text-xs text-ink-3">
                  Out of {dashboard.summary.total_flashcards} total cards
                </p>
              </div>
            </div>

            {/* Resume Last Watched Lecture */}
            {dashboard.resume_lecture && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-accent-line bg-accent-soft p-4">
                <div className="flex items-center gap-3">
                  <img
                    src={dashboard.resume_lecture.thumbnail_url}
                    alt=""
                    className="h-12 w-20 rounded-md object-cover bg-line"
                  />
                  <h3 className="text-sm font-bold text-ink">
                    {dashboard.resume_lecture.title}
                  </h3>
                </div>
                <button
                  onClick={() => onOpenLecture(dashboard.resume_lecture!.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-on-accent hover:bg-accent-strong"
                >
                  <Play className="h-3.5 w-3.5" />
                  Resume lecture
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Weekly Learning Report */}
              <div className="rounded-xl border border-line bg-surface p-5 space-y-4">
                <h3 className="text-sm font-bold text-ink">Weekly learning report</h3>
                <div className="flex items-end justify-between gap-2 h-40 pt-4">
                  {dashboard.weekly_report.map((day) => {
                    const heightPct = Math.max(
                      6,
                      Math.round((day.minutes / maxWeeklyMinutes) * 100)
                    );
                    return (
                      <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                        <span className="text-2xs tabular-nums text-ink-3">
                          {day.minutes}m
                        </span>
                        <div className="flex h-24 w-full items-end justify-center">
                          <div
                            className="w-7 rounded-t-md bg-accent transition-all"
                            style={{ height: `${heightPct}%` }}
                            title={`${day.minutes} min, ${day.cards} cards`}
                          />
                        </div>
                        <span className="text-2xs font-medium text-ink-2">{day.day}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Course Completion Tracking */}
              <div className="rounded-xl border border-line bg-surface p-5 space-y-4">
                <h3 className="text-sm font-bold text-ink">Course completion</h3>
                {dashboard.course_completion.length === 0 ? (
                  <p className="text-xs text-ink-3">No courses tracked yet.</p>
                ) : (
                  <div className="space-y-3">
                    {dashboard.course_completion.map((c) => {
                      const pct = Math.round((c.completed / Math.max(1, c.total)) * 100);
                      return (
                        <div key={`${c.subject}-${c.course}`} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-ink">
                              {c.course}{' '}
                              <span className="text-ink-3">({c.subject})</span>
                            </span>
                            <span className="tabular-nums text-ink-2">
                              {c.completed}/{c.total} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full bg-subtle overflow-hidden">
                            <div
                              className="h-full bg-ok"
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
          </div>
        )
      )}
    </div>
  );
}
