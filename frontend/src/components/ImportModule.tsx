import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileAudio,
  FolderSearch,
  ListVideo,
  Loader2,
  PlaySquare,
  Video,
} from 'lucide-react';
import { api } from '../api';
import type { Lecture, OutputLanguage, PlaylistPreview } from '../types';

interface Props {
  defaultLanguage: OutputLanguage;
  onOpenLecture: (lectureId: number) => void;
  onImported: () => void;
}

import { SubjectSelect, useSubjects } from './SubjectPicker';

function readableStatus(status: string): string {
  const text = status.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function languageName(value: string): string {
  if (!/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(value)) return value;
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(value) ?? value;
  } catch {
    return value;
  }
}

export function ImportModule({ defaultLanguage, onOpenLecture, onImported }: Props) {
  const [mode, setMode] = useState<'video' | 'playlist' | 'local' | 'folder'>('video');
  const [url, setUrl] = useState('');
  const [localFiles, setLocalFiles] = useState<File[]>([]);
  const [folderPath, setFolderPath] = useState('');
  const [folderPreview, setFolderPreview] = useState<{
    folder: string;
    total_files: number;
    courses: Record<
      string,
      { name: string; title: string; path: string; size_mb: number; is_video: boolean }[]
    >;
  } | null>(null);
  const [folderResult, setFolderResult] = useState('');
  const [subject, setSubject] = useState('Aqeedah');
  const [course, setCourse] = useState('');
  const { courses } = useSubjects();
  const [topic, setTopic] = useState('');
  const [outputLang, setOutputLang] = useState<OutputLanguage>(defaultLanguage);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [duplicateNotice, setDuplicateNotice] = useState<Lecture | null>(null);
  const [importedLecture, setImportedLecture] = useState<Lecture | null>(null);

  const [playlistPreview, setPlaylistPreview] = useState<PlaylistPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sortMode, setSortMode] = useState<
    'youtube' | 'title_number' | 'old_to_new' | 'new_to_old' | 'title_az'
  >('youtube');
  const [playlistResult, setPlaylistResult] = useState<{
    playlist: string;
    imported_count: number;
    skipped_count: number;
    imported: Lecture[];
  } | null>(null);

  const handleImportVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError('');
    setDuplicateNotice(null);
    setImportedLecture(null);

    try {
      const res = await api.importVideo({
        url: url.trim(),
        subject: subject.trim() || 'General',
        course: course.trim() || 'Standalone Lectures',
        topic: topic.trim(),
        output_language: outputLang,
      });
      if (res.duplicate) {
        setDuplicateNotice(res.lecture);
      } else {
        setImportedLecture(res.lecture);
        onImported();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handlePreviewPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError('');
    setPlaylistPreview(null);
    setPlaylistResult(null);

    try {
      const preview = await api.previewPlaylist(url.trim());
      setPlaylistPreview(preview);
      if (!course.trim()) {
        setCourse(preview.title);
      }
      const newIds = new Set(
        preview.videos.filter((v) => !v.already_imported).map((v) => v.youtube_video_id)
      );
      setSelectedIds(newIds);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const sortedPlaylistVideos = useMemo(() => {
    if (!playlistPreview) return [];
    const list = [...playlistPreview.videos];
    const extractNum = (title: string): number => {
      const m = title.match(/(?:^|\D)(\d{1,4})(?:\D|$)/);
      return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
    };
    if (sortMode === 'title_number') {
      return list.sort((a, b) => {
        const na = extractNum(a.title);
        const nb = extractNum(b.title);
        if (na !== nb) return na - nb;
        return a.title.localeCompare(b.title);
      });
    }
    if (sortMode === 'old_to_new') {
      return list.sort((a, b) => {
        if (a.upload_date && b.upload_date) return a.upload_date.localeCompare(b.upload_date);
        return (a.playlist_index ?? 0) - (b.playlist_index ?? 0);
      });
    }
    if (sortMode === 'new_to_old') {
      return list.sort((a, b) => {
        if (a.upload_date && b.upload_date) return b.upload_date.localeCompare(a.upload_date);
        return (b.playlist_index ?? 0) - (a.playlist_index ?? 0);
      });
    }
    if (sortMode === 'title_az') {
      return list.sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [playlistPreview, sortMode]);

  const handleConfirmPlaylistImport = async () => {
    if (!playlistPreview) return;
    setLoading(true);
    setError('');
    try {
      const orderedSelected = sortedPlaylistVideos
        .filter((v) => selectedIds.has(v.youtube_video_id))
        .map((v) => v.youtube_video_id);
      const res = await api.importPlaylist({
        url: url.trim(),
        subject: subject.trim() || 'General',
        course: course.trim() || playlistPreview.title,
        output_language: outputLang,
        selected_video_ids: orderedSelected,
      });
      setPlaylistResult(res);
      setPlaylistPreview(null);
      onImported();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleImportLocalAudio = async (e: React.FormEvent) => {
    e.preventDefault();
    if (localFiles.length === 0) return;
    setLoading(true);
    setError('');
    setPlaylistResult(null);
    try {
      const res = await api.importLocalAudio({
        files: localFiles,
        subject: subject.trim() || 'General',
        course: course.trim() || 'Local Audio Course',
        topic: topic.trim(),
        output_language: outputLang,
      });
      setPlaylistResult({
        playlist: res.course,
        imported_count: res.imported_count,
        skipped_count: 0,
        imported: res.imported,
      });
      setLocalFiles([]);
      onImported();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const toggleVideoId = (vid: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(vid)) next.delete(vid);
      else next.add(vid);
      return next;
    });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Import lecture
        </h1>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
        <button
          onClick={() => {
            setMode('video');
            setError('');
            setPlaylistPreview(null);
          }}
          className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition ${
            mode === 'video'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <PlaySquare className="h-4 w-4" />
          Single video
        </button>
        <button
          onClick={() => {
            setMode('playlist');
            setError('');
            setDuplicateNotice(null);
            setImportedLecture(null);
          }}
          className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition ${
            mode === 'playlist'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <ListVideo className="h-4 w-4" />
          Playlist URL
        </button>
        <button
          onClick={() => {
            setMode('local');
            setError('');
            setDuplicateNotice(null);
            setImportedLecture(null);
            setPlaylistPreview(null);
          }}
          className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition ${
            mode === 'local'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <FileAudio className="h-4 w-4" />
          Local audio files
        </button>
        <button
          onClick={() => {
            setMode('folder');
            setError('');
            setDuplicateNotice(null);
            setImportedLecture(null);
            setPlaylistPreview(null);
            setFolderResult('');
          }}
          className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition ${
            mode === 'folder'
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          <FolderSearch className="h-4 w-4" />
          Scan local folder
        </button>
      </div>

      {/* Form */}
      <form
        onSubmit={
          mode === 'video'
            ? handleImportVideo
            : mode === 'playlist'
            ? handlePreviewPlaylist
            : mode === 'folder'
            ? async (e) => {
                e.preventDefault();
                if (!folderPath.trim()) return;
                setLoading(true);
                setError('');
                setFolderPreview(null);
                setFolderResult('');
                try {
                  const res = await api.previewLocalFolder(folderPath.trim());
                  setFolderPreview(res);
                } catch (err) {
                  setError((err as Error).message);
                } finally {
                  setLoading(false);
                }
              }
            : handleImportLocalAudio
        }
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        {mode === 'folder' ? (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-700">
              Course folder path (each subfolder becomes a course, files are not copied)
            </label>
            <input
              type="text"
              value={folderPath}
              onChange={(e) => setFolderPath(e.target.value)}
              placeholder="e.g. D:\Islamic Lectures\Tafseer"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-ts focus:border-blue-500 focus:outline-none"
            />
            <p className="text-[11px] text-slate-500">
              Supports `.mp3`, `.m4a`, `.wav`, `.ogg`, `.opus`, `.aac`, `.flac`, `.mp4`, `.webm`, `.mkv`.
            </p>
            {folderResult && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {folderResult}
              </div>
            )}
            {folderPreview && (
              <div className="rounded-xl bg-slate-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900">
                    Found {folderPreview.total_files} media file(s) across{' '}
                    {Object.keys(folderPreview.courses).length} course(s)
                  </div>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      setError('');
                      try {
                        const res = await api.importLocalFolder({
                          folder_path: folderPreview.folder,
                          subject,
                          output_language: outputLang,
                        });
                        setFolderResult(
                          `Imported ${res.imported_count} lecture(s) in-place (${res.skipped_count} already in library).`
                        );
                        setFolderPreview(null);
                        onImported();
                      } catch (err) {
                        setError((err as Error).message);
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                  >
                    Import all in place
                  </button>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-2">
                  {Object.entries(folderPreview.courses).map(([cName, items]) => (
                    <div key={cName} className="rounded-lg bg-white p-2.5">
                      <div className="text-xs font-bold text-blue-700">
                        {cName} ({items.length})
                      </div>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-slate-600">
                        {items.slice(0, 6).map((it) => (
                          <li key={it.path} className="flex justify-between">
                            <span className="truncate">{it.title}</span>
                            <span className="ml-2 flex shrink-0 flex-wrap gap-x-3 tabular-nums text-slate-400">
                              <span>{it.is_video ? 'Video' : 'Audio'}</span>
                              <span>{it.size_mb} MB</span>
                            </span>
                          </li>
                        ))}
                        {items.length > 6 && (
                          <li className="text-slate-400 italic">...and {items.length - 6} more</li>
                        )}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : mode === 'local' ? (
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Audio files (.mp3, .wav, .m4a, .ogg, .mp4, .flac)
            </label>
            <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-2">
              <FileAudio className="h-8 w-8 text-slate-400" />
              <p className="text-xs text-slate-600">
                Files are ordered by lesson number (Lesson 1, Lesson 2...) and imported as one course.
              </p>
              <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                Choose audio files
                <input
                  type="file"
                  multiple
                  accept=".mp3,.wav,.m4a,.ogg,.webm,.mp4,.flac,.aac"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []);
                    setLocalFiles(picked);
                  }}
                  className="hidden"
                />
              </label>
              {localFiles.length > 0 && (
                <div className="w-full pt-2 text-left">
                  <div className="text-xs font-semibold text-emerald-800 mb-1">
                    {localFiles.length} {localFiles.length === 1 ? 'file' : 'files'} selected:
                  </div>
                  <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100 text-xs">
                    {localFiles.map((f, i) => (
                      <div key={`${f.name}-${i}`} className="flex justify-between px-3 py-1.5">
                        <span className="truncate font-medium text-slate-800">{f.name}</span>
                        <span className="ml-2 shrink-0 text-slate-400">
                          {(f.size / (1024 * 1024)).toFixed(1)} MB
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              {mode === 'video' ? 'YouTube video URL or ID' : 'YouTube playlist URL'}
            </label>
            <div className="relative">
              <Video className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder={
                  mode === 'video'
                    ? 'https://www.youtube.com/watch?v=...'
                    : 'https://www.youtube.com/playlist?list=...'
                }
                className="w-full rounded-lg border border-slate-300 bg-slate-50/50 py-2.5 pl-10 pr-4 text-sm focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Subject</label>
            <SubjectSelect value={subject} onChange={setSubject} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Course</label>
            <datalist id="subject-courses">
              {courses.filter((c) => c.subject === subject).map((c) => (
                <option key={c.course} value={c.course} />
              ))}
            </datalist>
            <input
              type="text"
              list="subject-courses"
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder={mode === 'playlist' ? 'Auto from playlist title' : 'e.g. CS229'}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Topic</label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Optional topic tag"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes language</label>
            <select
              value={outputLang}
              onChange={(e) => setOutputLang(e.target.value as OutputLanguage)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            >
              <option value="English">English</option>
              <option value="Urdu">Urdu (اردو)</option>
              <option value="Roman Urdu">Roman Urdu</option>
              <option value="Arabic">Arabic (العربية)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-end">
          <button
            type="submit"
            disabled={
              loading ||
              (mode === 'local' && localFiles.length === 0) ||
              (mode === 'folder' && !folderPath.trim())
            }
            className={`inline-flex items-center gap-2 rounded-lg border px-5 py-2.5 text-sm font-semibold disabled:opacity-60 ${
              (mode === 'playlist' && playlistPreview) || (mode === 'folder' && folderPreview)
                ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === 'video'
              ? 'Import lecture'
              : mode === 'playlist'
              ? 'Fetch playlist videos'
              : mode === 'folder'
              ? 'Scan folder'
              : `Import ${localFiles.length || ''} audio file${localFiles.length === 1 ? '' : 's'} as course`}
          </button>
        </div>
      </form>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>{error}</div>
        </div>
      )}

      {/* Duplicate Detection Notice */}
      {duplicateNotice && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Lecture already imported
              </p>
              <p className="text-xs text-amber-800">
                “{duplicateNotice.title}” is already in your library.
              </p>
            </div>
          </div>
          <button
            onClick={() => onOpenLecture(duplicateNotice.id)}
            className="rounded-lg border border-amber-600 bg-white px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            Open existing lecture
          </button>
        </div>
      )}

      {/* Single Video Import Success */}
      {importedLecture && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="text-sm font-semibold text-emerald-950">
                {importedLecture.title}
              </p>
              <p className="text-xs text-emerald-800">
                Status:{' '}
                <span className="font-medium">
                  {importedLecture.status === 'transcript_ready'
                    ? `Transcript ready (${languageName(importedLecture.spoken_language)})`
                    : importedLecture.error_message || readableStatus(importedLecture.status)}
                </span>
              </p>
            </div>
          </div>
          <button
            onClick={() => onOpenLecture(importedLecture.id)}
            className="rounded-lg border border-emerald-600 bg-white px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
          >
            Open in Lecture Studio
          </button>
        </div>
      )}

      {/* Playlist Preview */}
      {playlistPreview && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-slate-50 px-6 py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">{playlistPreview.title}</h2>
              <p className="flex flex-wrap gap-x-3 text-xs text-slate-500">
                <span>{playlistPreview.channel}</span>
                <span>{playlistPreview.videos.length} videos found</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={sortMode}
                onChange={(e) =>
                  setSortMode(
                    e.target.value as
                      | 'youtube'
                      | 'title_number'
                      | 'old_to_new'
                      | 'new_to_old'
                      | 'title_az'
                  )
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
                title="Video sequence"
              >
                <option value="youtube">Sequence: YouTube order</option>
                <option value="title_number">Sequence: number in video title (1, 2, 3...)</option>
                <option value="old_to_new">Sequence: oldest first</option>
                <option value="new_to_old">Sequence: newest first</option>
                <option value="title_az">Sequence: title (A to Z)</option>
              </select>

              <button
                onClick={handleConfirmPlaylistImport}
                disabled={loading || selectedIds.size === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Import {selectedIds.size} selected lectures
              </button>
            </div>
          </div>

          <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {sortedPlaylistVideos.map((v, i) => (
              <label
                key={v.youtube_video_id}
                className="flex cursor-pointer items-center gap-3 px-6 py-3 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  disabled={v.already_imported}
                  checked={selectedIds.has(v.youtube_video_id)}
                  onChange={() => toggleVideoId(v.youtube_video_id)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="w-6 text-xs tabular-nums text-slate-400">{i + 1}</span>
                <img
                  src={v.thumbnail_url}
                  alt=""
                  className="h-10 w-16 rounded object-cover bg-slate-100"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-800">{v.title}</p>
                  <p className="text-xs text-slate-500">{v.channel}</p>
                </div>
                {v.already_imported && (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                    Already imported
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Playlist Import Result */}
      {playlistResult && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Imported {playlistResult.imported_count} lectures from “{playlistResult.playlist}”
            {playlistResult.skipped_count > 0 &&
              ` (${playlistResult.skipped_count} duplicates skipped)`}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {playlistResult.imported.slice(0, 6).map((lec) => (
              <button
                key={lec.id}
                onClick={() => onOpenLecture(lec.id)}
                className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-left text-xs hover:bg-emerald-100"
              >
                <span className="truncate font-medium text-slate-800">{lec.title}</span>
                <span className="ml-2 shrink-0 text-emerald-700 font-semibold">Open</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
