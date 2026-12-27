import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Download,
  FileText,
  FolderOpen,
  Layers,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { api } from '../api';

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
            className="rounded bg-amber-200 px-0.5 font-semibold text-slate-900"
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Notes Library &amp; Deep Search
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Shows <strong>only generated notes</strong> grouped by course or subject, with deep full-text search across notes &amp; transcripts.
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
          <button
            onClick={() => setGroupBy('course')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              groupBy === 'course' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Course-wise
          </button>
          <button
            onClick={() => setGroupBy('subject')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              groupBy === 'subject' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Tag className="h-3.5 w-3.5" />
            Subject-wise
          </button>
        </div>
      </div>

      {/* Dedicated Deep Search & Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setActiveQuery(search);
        }}
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
      >
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Deep search inside all Detailed Notes, Concise Notes, Personal Notes & Transcripts..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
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
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700"
          >
            <option value="All">All Subjects</option>
            {subjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700"
          >
            <option value="All">All Courses</option>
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
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Bookmarked Only
          </button>
          <span className="ml-auto text-[11px] font-medium text-slate-500">
            {notes.length} note{notes.length === 1 ? '' : 's'} ready
          </span>
        </div>
      </form>

      {/* Generated Notes Grouped List */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          Searching notes &amp; transcripts...
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center space-y-2">
          <BookOpen className="mx-auto h-9 w-9 text-slate-400" />
          <p className="text-sm font-bold text-slate-800">
            {activeQuery ? `No generated notes match "${activeQuery}"` : 'No generated notes yet'}
          </p>
          <p className="text-xs text-slate-500">
            Open any lecture in <strong>Courses</strong> and generate Detailed or Concise notes to see them here.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map(([groupName, items]) => (
            <section key={groupName} className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                <h2 className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                  {groupBy === 'course' ? (
                    <FolderOpen className="h-4 w-4 text-blue-600" />
                  ) : (
                    <Tag className="h-4 w-4 text-indigo-600" />
                  )}
                  {groupName}
                </h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  {items.length} note{items.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => onOpenLecture(item.id)}
                    className="group cursor-pointer rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 transition hover:border-blue-400 hover:shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-slate-900 group-hover:text-blue-700">
                          <HighlightedText text={item.title} query={activeQuery} />
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {groupBy === 'course' ? item.subject : item.course} •{' '}
                          {item.output_language} • {item.word_count.toLocaleString()} words
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          onClick={(e) => handleToggleBookmark(item, e)}
                          className={`rounded p-1 ${
                            item.is_bookmarked
                              ? 'text-amber-500'
                              : 'text-slate-300 hover:text-amber-500'
                          }`}
                          title="Bookmark note"
                        >
                          <Bookmark className="h-3.5 w-3.5" />
                        </button>
                        <a
                          href={`/api/lectures/${item.id}/export?format=md`}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-600"
                          title="Export Markdown"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                      {item.has_detailed && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-blue-700 border border-blue-200">
                          <Sparkles className="h-2.5 w-2.5" />
                          Detailed Notes
                        </span>
                      )}
                      {item.has_concise && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700 border border-emerald-200">
                          <FileText className="h-2.5 w-2.5" />
                          Concise Revision
                        </span>
                      )}
                      {item.flashcard_count > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700 border border-indigo-200">
                          <Layers className="h-2.5 w-2.5" />
                          {item.flashcard_count} cards
                        </span>
                      )}
                    </div>

                    {/* Matching Deep Search Snippets OR Short Summary */}
                    {item.snippets && item.snippets.length > 0 ? (
                      <div className="space-y-1.5 pt-1">
                        {item.snippets.slice(0, 3).map((sn, si) => (
                          <div
                            key={si}
                            className="rounded-lg border border-amber-100 bg-amber-50/40 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-700"
                          >
                            <span className="mr-1.5 rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                              {sn.source}
                            </span>
                            <HighlightedText text={sn.text} query={activeQuery} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      item.short_summary && (
                        <p className="line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {item.short_summary}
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
          <div className="border-b border-slate-200 pb-1.5">
            <h2 className="text-sm font-bold text-slate-800">
              Also Found in Transcripts (notes not generated yet) — {txOnly.length} match
              {txOnly.length === 1 ? '' : 'es'}
            </h2>
          </div>
          <div className="space-y-2">
            {txOnly.map((m, i) => (
              <button
                key={`${m.lecture_id}-${m.timestamp_str}-${i}`}
                onClick={() => onOpenLecture(m.lecture_id)}
                className="flex w-full items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-left text-xs hover:border-blue-400"
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900">
                    {m.title}{' '}
                    <span className="font-normal text-slate-400">({m.course})</span>
                  </div>
                  <p className="text-slate-600">
                    <HighlightedText text={m.text} query={activeQuery} />
                  </p>
                </div>
                <span className="shrink-0 rounded bg-blue-50 px-2 py-0.5 font-mono-ts text-[11px] font-semibold text-blue-700">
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
