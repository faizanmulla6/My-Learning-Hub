import { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Flame,
  Layers,
  Play,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api';
import type { Flashcard, ProgressDashboard } from '../types';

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
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Revision & Progress
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Spaced-repetition flashcards, daily learning targets, course completion, and weekly study reports.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            onClick={() => setTab('flashcards')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              tab === 'flashcards'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Spaced Repetition ({dueCards.length} due)
          </button>
          <button
            onClick={() => setTab('progress')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold ${
              tab === 'progress'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Progress & Reports
          </button>
        </div>
      </div>

      {tab === 'flashcards' ? (
        !selectedCourse ? (
          <div className="mx-auto max-w-5xl space-y-5">
            {courseStats.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center space-y-2">
                <Layers className="mx-auto h-10 w-10 text-slate-400" />
                <h3 className="text-sm font-bold text-slate-800">No flashcard decks yet</h3>
                <p className="text-xs text-slate-500">
                  Open any lecture in Lecture Studio and generate AI flashcards to build course decks.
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
                  className="group flex flex-col justify-between rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-white p-5 text-left transition hover:border-blue-500 hover:shadow-sm"
                >
                  <div className="space-y-2">
                    <span className="inline-block rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
                      Combined Deck
                    </span>
                    <h3 className="text-base font-bold text-slate-900">All Courses</h3>
                    <p className="text-xs text-slate-600">
                      {dueCards.length} due today • {allCards.length} total cards
                    </p>
                  </div>
                  <div className="mt-4 text-xs font-semibold text-blue-700 group-hover:underline">
                    Start Studying →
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
                      className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-blue-400 hover:shadow-sm"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                            {cs.subject}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              cs.due > 0
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {cs.due > 0 ? `${cs.due} due` : 'Caught up'}
                          </span>
                        </div>
                        <h3 className="line-clamp-2 text-base font-bold text-slate-900 group-hover:text-blue-700">
                          {cs.course}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {cs.total} {cs.total === 1 ? 'card' : 'cards'} total
                        </p>
                      </div>

                      <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-slate-500">Reviewed / Up to date</span>
                          <span className="font-mono-ts text-emerald-700">{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-emerald-600"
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
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              ← Back to Course Decks
            </button>
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-slate-500">
                {selectedCourse === 'All' ? 'All Courses' : selectedCourse} •{' '}
                {showAllCards
                  ? `All Cards (${filteredAll.length})`
                  : `Due for Review (${filteredDue.length})`}
              </span>
              <button
                onClick={() => {
                  setShowAllCards((v) => !v);
                  setCardIndex(0);
                  setFlipped(false);
                }}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                {showAllCards ? 'Show Due Only' : `Practice All (${filteredAll.length})`}
              </button>
            </div>
          </div>

          {!activeCard ? (
            <div className="rounded-xl border border-slate-200 bg-white py-14 text-center space-y-3">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
              <h3 className="text-base font-bold text-slate-900">
                All due flashcards reviewed!
              </h3>
              <p className="text-xs text-slate-500">
                Generate flashcards from any lecture in Lecture Studio, or practice all cards.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                onClick={() => setFlipped((f) => !f)}
                className="cursor-pointer rounded-2xl border border-slate-200 bg-white p-8 min-h-[240px] flex flex-col justify-between transition hover:border-blue-400"
              >
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    {activeCard.course || 'Uncategorized'} • {activeCard.lecture_title} •{' '}
                    {activeCard.topic}
                  </span>
                  <span className="font-mono-ts">
                    {cardIndex + 1} / {deck.length}
                  </span>
                </div>

                <div className="my-6 text-center space-y-3">
                  <span className="inline-block rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {flipped ? 'Answer' : 'Question'}
                  </span>
                  <p className="text-lg font-semibold text-slate-900 leading-relaxed">
                    {flipped ? activeCard.back : activeCard.front}
                  </p>
                </div>

                <div className="text-center text-xs text-slate-400 flex items-center justify-center gap-1">
                  <RotateCcw className="h-3 w-3" />
                  Click card to {flipped ? 'see question' : 'reveal answer'}
                </div>
              </div>

              {flipped && (
                <div className="grid grid-cols-4 gap-2.5">
                  {[
                    { label: 'Again', sub: '1 day', q: 1, cls: 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100' },
                    { label: 'Hard', sub: 'Short', q: 3, cls: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100' },
                    { label: 'Good', sub: 'Normal', q: 4, cls: 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100' },
                    { label: 'Easy', sub: 'Longer', q: 5, cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      onClick={() => handleReview(btn.q)}
                      className={`rounded-xl border py-2.5 text-center transition ${btn.cls}`}
                    >
                      <div className="text-xs font-bold">{btn.label}</div>
                      <div className="text-[10px] opacity-75">{btn.sub}</div>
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
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Daily Study Target</span>
                  <Clock className="h-4 w-4 text-blue-600" />
                </div>
                <div className="text-xl font-bold text-slate-900">
                  {dashboard.targets.today_minutes} / {dashboard.targets.daily_minutes} min
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 rounded-full"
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

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Daily Flashcards</span>
                  <Flame className="h-4 w-4 text-amber-500" />
                </div>
                <div className="text-xl font-bold text-slate-900">
                  {dashboard.targets.today_cards} / {dashboard.targets.daily_cards} cards
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-amber-500 rounded-full"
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

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Lectures Completed</span>
                  <Award className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="text-xl font-bold text-slate-900">
                  {dashboard.summary.completed_lectures} / {dashboard.summary.total_lectures}
                </div>
                <p className="text-xs text-slate-500">Total imported lectures</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Due Flashcards</span>
                  <Layers className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="text-xl font-bold text-slate-900">
                  {dashboard.summary.due_flashcards}
                </div>
                <p className="text-xs text-slate-500">
                  Out of {dashboard.summary.total_flashcards} total cards
                </p>
              </div>
            </div>

            {/* Resume Last Watched Lecture */}
            {dashboard.resume_lecture && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                <div className="flex items-center gap-3">
                  <img
                    src={dashboard.resume_lecture.thumbnail_url}
                    alt=""
                    className="h-12 w-20 rounded-md object-cover bg-slate-200"
                  />
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-blue-700">
                      Resume Last Watched Lecture
                    </span>
                    <h3 className="text-sm font-bold text-slate-900">
                      {dashboard.resume_lecture.title}
                    </h3>
                  </div>
                </div>
                <button
                  onClick={() => onOpenLecture(dashboard.resume_lecture!.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  Resume Study
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Weekly Learning Report */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Weekly Learning Report</h3>
                <div className="flex items-end justify-between gap-2 h-40 pt-4">
                  {dashboard.weekly_report.map((day) => {
                    const heightPct = Math.max(
                      6,
                      Math.round((day.minutes / maxWeeklyMinutes) * 100)
                    );
                    return (
                      <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                        <span className="text-[10px] font-mono-ts text-slate-500">
                          {day.minutes}m
                        </span>
                        <div className="flex h-24 w-full items-end justify-center">
                          <div
                            className="w-7 rounded-t-md bg-blue-600/85 transition-all"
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

              {/* Course Completion Tracking */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <h3 className="text-sm font-bold text-slate-900">Course Completion</h3>
                {dashboard.course_completion.length === 0 ? (
                  <p className="text-xs text-slate-500">No courses tracked yet.</p>
                ) : (
                  <div className="space-y-3">
                    {dashboard.course_completion.map((c) => {
                      const pct = Math.round((c.completed / Math.max(1, c.total)) * 100);
                      return (
                        <div key={`${c.subject}-${c.course}`} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-800">
                              {c.course}{' '}
                              <span className="text-slate-400">({c.subject})</span>
                            </span>
                            <span className="font-mono-ts text-slate-600">
                              {c.completed}/{c.total} ({pct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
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
          </div>
        )
      )}
    </div>
  );
}
