import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Download,
  FolderOpen,
  Search,
  Tag,
} from 'lucide-react';
import { api } from '../../api';

interface Props {
  onOpenLecture: (id: number) => void;
  onGoImport: () => void;
}

interface NoteLibraryItem {
  id: number;
  title: string;
  subject: string;
  course: string;
  channel: string;
  is_bookmarked: number;
  is_completed: number;
  output_language: string;
  has_detailed: boolean;
  has_concise: boolean;
  word_count: number;
  short_summary: string;
  ai_provider: string;
  ai_model: string;
  flashcard_count: number;
  updated_at: string;
  snippets: { source: string; text: string }[];
}

interface TxMatch {
  lecture_id: number;
  title: string;
  subject: string;
  course: string;
  timestamp_str: string;
  text: string;
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={i}
            className="rounded bg-warn-line px-0.5 font-semibold text-ink"
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

/** Drops Markdown marks from a one-line summary. */
function plainText(markdown: string): string {
  return markdown.replace(/^\s*(#{1,6}|[-*>])\s+/gm, '').replace(/\s#{1,6}\s/g, ' ').replace(/\*\*|__|`/g, '');
}

export function KnowledgeLibrary({ onOpenLecture }: Props) {
  const [notes, setNotes] = useState<NoteLibraryItem[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [courses, setCourses] = useState<string[]>([]);
  const [txOnly, setTxOnly] = useState<TxMatch[]>([]);

  const [search, setSearch] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [groupBy, setGroupBy] = useState<'course' | 'subject'>('course');
  const [subject, setSubject] = useState('All');
  const [course, setCourse] = useState('All');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadNotes = async (qOverride?: string) => {
    const q = qOverride !== undefined ? qOverride : activeQuery;
    setLoading(true);
    try {
      const res = await api.getNotesLibrary({
        q: q.trim() || undefined,
        subject,
        course,
        bookmarked: bookmarkedOnly,
      });
      setNotes(res.notes);
      setSubjects(res.subjects);
      setCourses(res.courses);
      setTxOnly(res.transcript_only_matches);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, course, bookmarkedOnly, activeQuery]);

  const grouped = useMemo(() => {
    const map = new Map<string, NoteLibraryItem[]>();
    for (const item of notes) {
      const key = groupBy === 'course' ? item.course : item.subject;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [notes, groupBy]);

  const handleToggleBookmark = async (item: NoteLibraryItem, e: React.MouseEvent) => {
    e.stopPropagation();
    await api.updateLecture(item.id, { is_bookmarked: item.is_bookmarked ? 0 : 1 });
    loadNotes();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Knowledge library
          </h1>
        </div>
        <div className="inline-flex rounded-xl border border-line bg-surface p-1 text-xs font-semibold">
          <button
            onClick={() => setGroupBy('course')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              groupBy === 'course' ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-sunken'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            By course
          </button>
          <button
            onClick={() => setGroupBy('subject')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              groupBy === 'subject' ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-sunken'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            By subject
          </button>
        </div>
      </div>

      {/* Dedicated Deep Search & Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setActiveQuery(search);
        }}
        className="rounded-2xl border border-line bg-surface p-4 space-y-3"
      >
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search detailed, concise and personal notes, and transcripts..."
              className="w-full rounded-xl border border-line-strong bg-sunken py-2 pl-9 pr-3 text-xs focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-on-accent hover:bg-accent-strong"
          >
            Search
          </button>
          {activeQuery && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setActiveQuery('');
              }}
              className="rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-2 hover:bg-sunken"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="rounded-lg border border-line bg-sunken px-2.5 py-1.5 font-medium text-ink-2"
          >
            <option value="All">All subjects</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            className="rounded-lg border border-line bg-sunken px-2.5 py-1.5 font-medium text-ink-2"
          >
            <option value="All">All courses</option>
            {courses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setBookmarkedOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-semibold transition ${
              bookmarkedOnly
                ? 'border-warn-line bg-warn-soft text-warn-ink'
                : 'border-line bg-surface text-ink-2 hover:bg-sunken'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Bookmarked only
          </button>
          <span className="ml-auto text-2xs font-medium text-ink-3">
            {notes.length} note{notes.length === 1 ? '' : 's'}
          </span>
        </div>
      </form>

      {/* Generated Notes Grouped List */}
      {loading ? (
        <div className="rounded-2xl border border-line bg-surface p-10 text-center text-xs text-ink-3">
          Searching notes and transcripts...
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface py-14 text-center space-y-2">
          <BookOpen className="mx-auto h-9 w-9 text-ink-3" />
          <p className="text-sm font-bold text-ink">
            {activeQuery ? `No generated notes match "${activeQuery}"` : 'No generated notes yet'}
          </p>
          <p className="text-xs text-ink-3">
            Open a lecture and write its notes. They gather here.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(([groupName, items]) => (
            <section key={groupName} className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-line pb-1.5">
                <h2 className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                  {groupName}
                </h2>
                <span className="text-2xs font-semibold text-ink-2">
                  {items.length} note{items.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => onOpenLecture(item.id)}
                    className="group cursor-pointer rounded-xl border border-line bg-surface p-4 space-y-2.5 transition hover:border-accent-line hover:shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-ink group-hover:text-accent-ink">
                          <HighlightedText text={item.title} query={activeQuery} />
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 text-2xs text-ink-3">
                          <span>{groupBy === 'course' ? item.subject : item.course}</span>
                          <span>{item.output_language}</span>
                          <span className="tabular-nums">{item.word_count.toLocaleString()} words</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={(e) => handleToggleBookmark(item, e)}
                          className={`rounded p-1 ${
                            item.is_bookmarked
                              ? 'text-warn-ink'
                              : 'text-ink-3 hover:text-warn-ink'
                          }`}
                          title="Bookmark note"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                        </button>
                        <a
                          href={`/api/lectures/${item.id}/export?format=md`}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded p-1 text-ink-3 hover:bg-subtle hover:text-accent-ink"
                          title="Export Markdown"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-3 text-2xs text-ink-2">
                      {item.has_detailed && <span>Detailed notes</span>}
                      {item.has_concise && <span>Concise revision</span>}
                      {item.flashcard_count > 0 && (
                        <span>
                          {item.flashcard_count} {item.flashcard_count === 1 ? 'card' : 'cards'}
                        </span>
                      )}
                    </div>

                    {/* Matching Deep Search Snippets OR Short Summary */}
                    {item.snippets && item.snippets.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {item.snippets.slice(0, 3).map((sn, si) => (
                          <div
                            key={si}
                            className="rounded-lg bg-warn-soft px-2.5 py-1.5 text-2xs leading-relaxed text-ink-2"
                          >
                            <span className="mr-1.5 font-semibold text-ink-2">
                              {sn.source}
                            </span>
                            <HighlightedText text={sn.text} query={activeQuery} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      item.short_summary && (
                        <p className="line-clamp-2 text-xs leading-relaxed text-ink-2">
                          {plainText(item.short_summary)}
                        </p>
                      )
                    )}
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Extra Transcript-Only Matches (when searching deeply) */}
      {activeQuery && txOnly.length > 0 && (
        <section className="space-y-2.5 pt-2">
          <div className="border-b border-line pb-1.5">
            <h2 className="flex flex-wrap items-baseline gap-x-3 text-sm font-bold text-ink">
              <span>Found in transcripts without notes</span>
              <span className="text-xs font-normal text-ink-3">
                {txOnly.length} match{txOnly.length === 1 ? '' : 'es'}
              </span>
            </h2>
          </div>
          <div className="space-y-2">
            {txOnly.map((m, i) => (
              <button
                key={`${m.lecture_id}-${m.timestamp_str}-${i}`}
                onClick={() => onOpenLecture(m.lecture_id)}
                className="flex w-full items-start justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-left text-xs hover:border-accent-line"
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-ink">
                    {m.title}{' '}
                    <span className="font-normal text-ink-3">({m.course})</span>
                  </div>
                  <p className="text-ink-2">
                    <HighlightedText text={m.text} query={activeQuery} />
                  </p>
                </div>
                <span className="shrink-0 tabular-nums text-2xs font-semibold text-accent-ink">
                  {m.timestamp_str}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
