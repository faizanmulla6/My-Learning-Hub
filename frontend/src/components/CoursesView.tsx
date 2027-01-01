import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileAudio,
  FolderOpen,
  GitBranch,
  LayoutGrid,
  List,
  ListVideo,
  Pencil,
  Play,
  PlusCircle,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api';
import { CourseRoadmapView } from './CourseRoadmapView';
import { CourseResourcesPanel } from './CourseResources';
import { CourseExamView } from './CourseExamView';
import { SubjectSelect } from './SubjectPicker';
import type { Lecture } from '../types';

interface Props {
  lectures: Lecture[];
  onOpenLecture: (id: number) => void;
  onGoImport: () => void;
  onUpdated: () => void;
  initialSubject?: string;
}

interface CourseGroup {
  course: string;
  subject: string;
  lectures: Lecture[];
  completedCount: number;
  notesReadyCount: number;
  thumbnail: string;
}

export function CoursesView({ lectures, onOpenLecture, onGoImport, onUpdated, initialSubject = 'All' }: Props) {
  const [selectedCourse, setSelectedCourse] = useState<string | null>(null);
  const [examCourse, setExamCourse] = useState<string | null>(null);
  const [subjectFilter, setSubjectFilter] = useState<string>(initialSubject);
  const [courseSearch, setCourseSearch] = useState<string>('');
  const [lessonLayout, setLessonLayout] = useState<'grid' | 'list' | 'roadmap'>('grid');
  const [courseActionMsg, setCourseActionMsg] = useState<string>('');

  const handleRenameCourse = async (courseName: string) => {
    const next = window.prompt('Rename course to:', courseName)?.trim();
    if (!next || next === courseName) return;
    try {
      await api.renameCourse(courseName, next);
      if (selectedCourse === courseName) setSelectedCourse(next);
      setCourseActionMsg(`Renamed "${courseName}" to "${next}".`);
      setTimeout(() => setCourseActionMsg(''), 3500);
      await onUpdated();
    } catch (err) {
      window.alert((err as Error).message);
    }
  };

  const handleDeleteCourse = async (courseName: string, count: number) => {
    if (
      !window.confirm(
        `Delete the entire course "${courseName}" (${count} lecture${
          count === 1 ? '' : 's'
        }) along with its transcripts, notes, and flashcards? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await api.deleteCourse(courseName);
      if (selectedCourse === courseName) setSelectedCourse(null);
      setCourseActionMsg(`Deleted course "${courseName}".`);
      setTimeout(() => setCourseActionMsg(''), 3500);
      await onUpdated();
    } catch (err) {
      window.alert((err as Error).message);
    }
  };

  const courses = useMemo<CourseGroup[]>(() => {
    const map = new Map<string, CourseGroup>();
    for (const lec of lectures) {
      const cName = lec.course || 'Uncategorized';
      const existing = map.get(cName);
      if (existing) {
        existing.lectures.push(lec);
        if (lec.is_completed === 1) existing.completedCount += 1;
        if (lec.status === 'notes_ready') existing.notesReadyCount += 1;
      } else {
        map.set(cName, {
          course: cName,
          subject: lec.subject || 'General',
          lectures: [lec],
          completedCount: lec.is_completed === 1 ? 1 : 0,
          notesReadyCount: lec.status === 'notes_ready' ? 1 : 0,
          thumbnail: lec.thumbnail_url,
        });
      }
    }
    const list = Array.from(map.values());
    for (const g of list) {
      g.lectures.sort((a, b) => {
        const oa = a.course_order || 0;
        const ob = b.course_order || 0;
        if (oa > 0 && ob > 0) return oa - ob;
        if (oa > 0) return -1;
        if (ob > 0) return 1;
        return a.id - b.id;
      });
    }
    return list.sort((a, b) => b.lectures.length - a.lectures.length);
  }, [lectures]);

  const subjects = useMemo(
    () => Array.from(new Set(courses.map((c) => c.subject))).sort(),
    [courses]
  );

  const visibleCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    return courses.filter((c) => {
      if (subjectFilter !== 'All' && c.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        c.course.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.lectures.some((l) => l.title.toLowerCase().includes(q))
      );
    });
  }, [courses, subjectFilter, courseSearch]);

  const activeGroup = useMemo(
    () => (selectedCourse ? courses.find((c) => c.course === selectedCourse) ?? null : null),
    [courses, selectedCourse]
  );

  if (examCourse) {
    const grp = courses.find((c) => c.course === examCourse);
    return (
      <CourseExamView
        course={examCourse}
        subject={grp?.subject || 'General'}
        onBack={() => setExamCourse(null)}
      />
    );
  }

  if (activeGroup) {
    const pct = Math.round(
      (activeGroup.completedCount / Math.max(1, activeGroup.lectures.length)) * 100
    );

    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-3">
            <button aria-label="Back to courses"
              onClick={() => setSelectedCourse(null)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <div className="w-56">
                <SubjectSelect
                  value={activeGroup.subject}
                  onChange={async (next) => {
                    try {
                      await api.renameCourse(activeGroup.course, activeGroup.course, next);
                      setSubjectFilter(next);
                      await onUpdated();
                    } catch (err) {
                      window.alert((err as Error).message);
                    }
                  }}
                />
              </div>
              <h1 className="text-xl font-bold text-slate-900">{activeGroup.course}</h1>
              <p className="text-xs text-slate-500">
                {activeGroup.lectures.length} lectures • {activeGroup.notesReadyCount} AI notes ready •{' '}
                {activeGroup.completedCount}/{activeGroup.lectures.length} completed ({pct}%)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setExamCourse(activeGroup.course)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              title="Open comprehensive mastery exam for this course"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              Exam
            </button>
            <button
              onClick={() => handleRenameCourse(activeGroup.course)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              title="Rename course"
            >
              <Pencil className="h-3.5 w-3.5" />
              Rename
            </button>
            <button
              onClick={() => handleDeleteCourse(activeGroup.course, activeGroup.lectures.length)}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
              title="Delete entire course"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                onClick={() => setLessonLayout('grid')}
                className={`rounded-md p-1.5 ${
                  lessonLayout === 'grid' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-500'
                }`}
                title="Grid view"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                onClick={() => setLessonLayout('list')}
                className={`rounded-md p-1.5 ${
                  lessonLayout === 'list' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-500'
                }`}
                title="List view"
              >
                <List className="h-4 w-4" />
              </button>
              <button
                onClick={() => setLessonLayout('roadmap')}
                className={`rounded-md p-1.5 ${
                  lessonLayout === 'roadmap' ? 'bg-white text-blue-600 shadow-xs' : 'text-slate-500'
                }`}
                title="Interactive visual roadmap"
              >
                <GitBranch className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <CourseResourcesPanel key={activeGroup.course} course={activeGroup.course} />

        {lessonLayout === 'roadmap' ? (
          <CourseRoadmapView lectures={activeGroup.lectures} onOpenLecture={onOpenLecture} />
        ) : lessonLayout === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {activeGroup.lectures.map((lec, idx) => (
              <div
                key={lec.id}
                onClick={() => onOpenLecture(lec.id)}
                className="group cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-blue-400 hover:shadow-sm"
              >
                <div className="relative aspect-video bg-slate-100">
                  {lec.thumbnail_url ? (
                    <img
                      src={lec.thumbnail_url}
                      alt={lec.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100">
                      <FileAudio className="h-10 w-10 text-emerald-600/80" />
                    </div>
                  )}
                  <span className="absolute top-2 left-2 rounded bg-slate-900/80 px-2 py-0.5 font-mono-ts text-[10px] font-semibold text-white">
                    #{idx + 1}
                  </span>
                  {lec.is_completed === 1 && (
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                      <CheckCircle2 className="h-3 w-3" /> Done
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-1.5">
                  <h3 className="line-clamp-2 text-sm font-bold text-slate-900 group-hover:text-blue-600">
                    {lec.title}
                  </h3>
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>{lec.channel}</span>
                    <span
                      className={`font-semibold ${
                        lec.status === 'notes_ready' ? 'text-emerald-700' : 'text-blue-600'
                      }`}
                    >
                      {lec.status === 'notes_ready' ? 'Notes Ready' : 'Open Studio'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
            {activeGroup.lectures.map((lec, idx) => (
              <div
                key={lec.id}
                onClick={() => onOpenLecture(lec.id)}
                className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 text-center font-mono-ts text-xs text-slate-400">
                    {idx + 1}
                  </span>
                  <img
                    src={lec.thumbnail_url}
                    alt=""
                    className="h-11 w-20 rounded object-cover bg-slate-100 shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900">
                      {lec.title}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">{lec.channel}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {lec.status === 'notes_ready' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <Sparkles className="h-3 w-3" /> Notes Ready
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
                    <Play className="h-3 w-3" /> Study
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Academic</h1>
          <p className="mt-1 text-sm text-slate-600">
            All imported playlists and lectures organized as Courses. Click any course to view its lectures.
          </p>
        </div>

        <button
          onClick={onGoImport}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <PlusCircle className="h-4 w-4" />
          Add Course / Playlist
        </button>
      </div>

      {/* Search + Subject Filter Pills */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={courseSearch}
            onChange={(e) => setCourseSearch(e.target.value)}
            placeholder="Search courses or lectures..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>
        {subjects.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setSubjectFilter('All')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                subjectFilter === 'All'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              All Subjects ({courses.length})
            </button>
            {subjects.map((subj) => (
              <button
                key={subj}
                onClick={() => setSubjectFilter(subj)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  subjectFilter === subj
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {subj}
              </button>
            ))}
          </div>
        )}
      </div>

      {courseActionMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
          {courseActionMsg}
        </div>
      )}

      {/* Courses Grid */}
      {visibleCourses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center space-y-3">
          <FolderOpen className="mx-auto h-10 w-10 text-slate-400" />
          <h3 className="text-sm font-bold text-slate-800">No courses yet</h3>
          <p className="text-xs text-slate-500">
            Import a YouTube playlist or lecture to create your first Course.
          </p>
          <button
            onClick={onGoImport}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Import YouTube Playlist
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCourses.map((c) => {
            const pct = Math.round(
              (c.completedCount / Math.max(1, c.lectures.length)) * 100
            );
            return (
              <div
                key={c.course}
                onClick={() => setSelectedCourse(c.course)}
                className="group cursor-pointer flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-blue-400 hover:shadow-md"
              >
                <div>
                  <div className="relative aspect-video bg-slate-100">
                    {c.thumbnail ? (
                      <img
                        src={c.thumbnail}
                        alt={c.course}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-50 to-slate-100">
                        <FileAudio className="h-12 w-12 text-emerald-600/80" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/60 via-transparent to-transparent" />
                    <span className="absolute top-3 left-3 rounded-md bg-white/95 px-2.5 py-0.5 text-[11px] font-semibold text-slate-800">
                      {c.subject}
                    </span>
                    <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-slate-900/85 px-2.5 py-1 text-[11px] font-semibold text-white">
                      <ListVideo className="h-3.5 w-3.5" />
                      {c.lectures.length} {c.lectures.length === 1 ? 'Lecture' : 'Lectures'}
                    </span>
                  </div>

                  <div className="p-4 space-y-2">
                    <h3 className="line-clamp-2 text-base font-bold text-slate-900 group-hover:text-blue-700">
                      {c.course}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {c.notesReadyCount} AI notes generated • {c.completedCount} completed
                    </p>
                  </div>
                </div>

                <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="text-slate-600">Course Progress</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono-ts text-emerald-700">{pct}%</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setExamCourse(c.course);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100"
                        title="Comprehensive Exam"
                      >
                        <ClipboardCheck className="h-3 w-3" /> Exam
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRenameCourse(c.course);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        title="Rename course"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCourse(c.course, c.lectures.length);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-700"
                        title="Delete entire course"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
