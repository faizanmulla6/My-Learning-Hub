"""Read-only access to the study part of the library, for library_mcp.py.

The same database holds API keys, sessions and password hashes. Every query here is fixed, the file is
opened read-only, and SQLite itself refuses any table or column that is not listed in _READABLE.
"""

import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from library_text import find_in_note, fold, has_all, pages_of, parse_time, shorten, words_of

PERSONAL_SETTING = "mcp_personal_notes"
PAGE_CHARS = 12_000
PASSAGE_WORDS = 60

_READABLE = {
    "lectures": {"id", "title", "subject", "course", "channel", "url", "duration_seconds", "is_completed",
                 "course_order", "user_id"},
    "notes": {"lecture_id", "ai_markdown", "concise_markdown", "personal_markdown", "personal_explanations",
              "personal_questions", "personal_corrections"},
    "transcript_segments": {"id", "lecture_id", "seq_index", "start_seconds", "timestamp_str", "text", "speaker"},
    "flashcards": {"id", "lecture_id", "front", "back", "topic", "next_review_date"},
}
_PERSONAL_PARTS = (
    ("personal_markdown", "Notes"), ("personal_explanations", "Explanations"),
    ("personal_questions", "Questions"), ("personal_corrections", "Corrections"),
)
_PERSONAL_COLUMNS = {column for column, _ in _PERSONAL_PARTS}


class LibraryError(ValueError):
    """A problem the reader can act on. The text is shown as it is."""


def _guard(allow_personal: bool):
    def check(action, first, second, _database, _trigger):
        if action in (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_FUNCTION):
            return sqlite3.SQLITE_OK
        if action == sqlite3.SQLITE_READ and first in _READABLE:
            if second in _PERSONAL_COLUMNS and not allow_personal:
                return sqlite3.SQLITE_DENY
            # An empty column name means the table is only being counted.
            if not second or second in _READABLE[first]:
                return sqlite3.SQLITE_OK
        return sqlite3.SQLITE_DENY

    return check


def _link(url: str, seconds: Optional[float] = None) -> str:
    """A web link, at a moment if given. A path on this computer is not shown."""
    parts = urlsplit(url or "")
    if parts.scheme not in ("http", "https"):
        return ""
    if seconds is None or not (parts.hostname or "").endswith(("youtube.com", "youtu.be")):
        return url
    query = [(k, v) for k, v in parse_qsl(parts.query) if k != "t"] + [("t", f"{int(seconds)}s")]
    return urlunsplit(parts._replace(query=urlencode(query)))


def _paged(items: List[Any], total: int, offset: int) -> Dict[str, Any]:
    end = offset + len(items)
    return {"total": total, "offset": offset, "next_offset": end if end < total else None}


class Library:
    def __init__(self, folder: str, account: int = 1):
        self.path = Path(folder).resolve() / "learning_hub.db"
        self.account = account

    def _open(self, allow_personal: bool = False) -> sqlite3.Connection:
        if not self.path.is_file():
            raise LibraryError(f"There is no library in {self.path.parent}. Open My Learning Hub once, then try again.")
        try:
            conn = sqlite3.connect(f"{self.path.as_uri()}?mode=ro", uri=True, timeout=10)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA query_only = ON")
            conn.set_authorizer(_guard(allow_personal))
            return conn
        except sqlite3.Error as exc:
            raise LibraryError("The library could not be opened. Open My Learning Hub, then try again.") from exc

    def personal_allowed(self) -> bool:
        """The one setting this program reads. The query is fixed, so no other setting can be asked for."""
        if not self.path.is_file():
            return False
        with closing(sqlite3.connect(f"{self.path.as_uri()}?mode=ro", uri=True, timeout=10)) as conn:
            row = conn.execute("SELECT value = '1' FROM settings WHERE key = ?", (PERSONAL_SETTING,)).fetchone()
        return bool(row and row[0])

    def _lecture(self, conn: sqlite3.Connection, lecture_id: int) -> sqlite3.Row:
        row = conn.execute(
            "SELECT id, title, subject, course, url FROM lectures WHERE id = ? AND COALESCE(user_id, 1) = ?",
            (lecture_id, self.account),
        ).fetchone()
        if not row:
            raise LibraryError(f"There is no lecture {lecture_id}. Use library_list_lectures to find the right id.")
        return row

    @staticmethod
    def _about(row: sqlite3.Row) -> Dict[str, Any]:
        return {"lecture_id": row["id"], "lecture_title": row["title"], "course": row["course"] or "Uncategorized",
                "subject": row["subject"] or "General"}

    def courses(self) -> Dict[str, Any]:
        with closing(self._open()) as conn:
            rows = conn.execute(
                """
                SELECT COALESCE(l.subject, 'General') AS subject, COALESCE(l.course, 'Uncategorized') AS course,
                       COUNT(*) AS lectures, COALESCE(SUM(l.is_completed), 0) AS completed,
                       SUM(EXISTS (SELECT 1 FROM notes n WHERE n.lecture_id = l.id
                                   AND (n.ai_markdown <> '' OR n.concise_markdown <> ''))) AS with_notes
                FROM lectures l WHERE COALESCE(l.user_id, 1) = ?
                GROUP BY 1, 2 ORDER BY 1, 2
                """,
                (self.account,),
            ).fetchall()
        return {"courses": [dict(r) for r in rows]}

    def lectures(self, course: str = "", subject: str = "", limit: int = 50, offset: int = 0) -> Dict[str, Any]:
        with closing(self._open()) as conn:
            rows = conn.execute(
                """
                SELECT l.id, l.title, l.subject, l.course, l.channel, l.url, l.duration_seconds, l.is_completed,
                       COALESCE(n.ai_markdown, '') <> '' AS detailed, COALESCE(n.concise_markdown, '') <> '' AS concise,
                       EXISTS (SELECT 1 FROM transcript_segments t WHERE t.lecture_id = l.id) AS transcript
                FROM lectures l LEFT JOIN notes n ON n.lecture_id = l.id
                WHERE COALESCE(l.user_id, 1) = ? ORDER BY l.course, l.course_order, l.id
                """,
                (self.account,),
            ).fetchall()
        wanted = [(fold(course.strip()), "course"), (fold(subject.strip()), "subject")]
        rows = [r for r in rows if all(not value or value in fold(r[column] or "") for value, column in wanted)]
        items = [{
            **self._about(r), "channel": r["channel"] or "", "link": _link(r["url"]),
            "minutes": round((r["duration_seconds"] or 0) / 60), "completed": bool(r["is_completed"]),
            "has_detailed_notes": bool(r["detailed"]), "has_concise_notes": bool(r["concise"]),
            "has_transcript": bool(r["transcript"]),
        } for r in rows[offset:offset + limit]]
        return {"lectures": items, **_paged(items, len(rows), offset)}

    def search(self, query: str, course: str = "", where: str = "all", limit: int = 10, offset: int = 0) -> Dict[str, Any]:
        words = words_of(query)
        if not words:
            raise LibraryError("Type at least one word to search for.")
        personal = self.personal_allowed()
        hits: List[Dict[str, Any]] = []
        with closing(self._open(personal)) as conn:
            lectures = conn.execute(
                "SELECT id, title, subject, course, url FROM lectures WHERE COALESCE(user_id, 1) = ? ORDER BY course, course_order, id",
                (self.account,),
            ).fetchall()
            for lecture in lectures:
                if course.strip() and fold(course.strip()) not in fold(lecture["course"] or ""):
                    continue
                if where == "all" and has_all(words, fold(lecture["title"])):
                    hits.append({**self._about(lecture), "source": "lecture title", "heading": "", "timestamp": "",
                                 "link": _link(lecture["url"]), "quoted_text": lecture["title"], "shortened": False})
                if where in ("all", "notes"):
                    hits += self._search_notes(conn, lecture, words, personal)
                if where in ("all", "transcripts"):
                    hits += self._search_transcript(conn, lecture, words)
        if len(words) > 1:
            # Exact phrases first. Otherwise keep course order, which is the order of study.
            phrase = " ".join(words)
            hits.sort(key=lambda h: phrase not in " ".join(words_of(h["quoted_text"])))
        page = hits[offset:offset + limit]
        return {"matches": page, **_paged(page, len(hits), offset)}

    def _search_notes(self, conn, lecture, words, personal) -> List[Dict[str, Any]]:
        columns = [("ai_markdown", "detailed notes"), ("concise_markdown", "concise notes")]
        if personal:
            columns += [(column, "personal notes") for column, _ in _PERSONAL_PARTS]
        row = conn.execute(
            f"SELECT {', '.join(c for c, _ in columns)} FROM notes WHERE lecture_id = ?", (lecture["id"],)
        ).fetchone()
        found = []
        for column, source in columns if row else []:
            for heading, line in find_in_note(row[column] or "", words):
                text, cut = shorten(line, words)
                found.append({**self._about(lecture), "source": source, "heading": heading, "timestamp": "",
                              "link": _link(lecture["url"]), "quoted_text": text, "shortened": cut})
        return found

    def _search_transcript(self, conn, lecture, words) -> List[Dict[str, Any]]:
        segments = conn.execute(
            "SELECT start_seconds, timestamp_str, text FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index, id",
            (lecture["id"],),
        ).fetchall()
        # Most lectures do not match, so rule them out before splitting them up.
        if not has_all(words, fold(" ".join(r["text"] or "" for r in segments))):
            return []
        passages: List[List[sqlite3.Row]] = [[]]
        count = 0
        for row in segments:
            if count >= PASSAGE_WORDS:
                passages.append([])
                count = 0
            passages[-1].append(row)
            count += len((row["text"] or "").split())
        folded = [fold(" ".join(r["text"] or "" for r in p)) for p in passages] + [""]
        found = []
        for i, passage in enumerate(passages):
            alone = has_all(words, folded[i])
            # Words may fall either side of a join. Count that once, and not if the next passage has them all.
            joined = not alone and not has_all(words, folded[i + 1]) and has_all(words, f"{folded[i]} {folded[i + 1]}")
            if passage and (alone or joined):
                rows = passage + passages[i + 1] if joined else passage
                found.append({**self._about(lecture), "source": "transcript", "heading": "",
                              "timestamp": rows[0]["timestamp_str"], "link": _link(lecture["url"], rows[0]["start_seconds"]),
                              "quoted_text": " ".join((r["text"] or "").strip() for r in rows), "shortened": False})
        return found

    def notes(self, lecture_id: int, kind: str = "detailed", page: int = 1) -> Dict[str, Any]:
        personal = kind == "personal"
        if personal and not self.personal_allowed():
            raise LibraryError("Personal notes are private. The learner can share them in My Learning Hub, under "
                               "Settings > Files and backup > Read this library from Claude.")
        with closing(self._open(personal)) as conn:
            lecture = self._lecture(conn, lecture_id)
            columns = [c for c, _ in _PERSONAL_PARTS] if personal else [
                "ai_markdown" if kind == "detailed" else "concise_markdown"]
            row = conn.execute(f"SELECT {', '.join(columns)} FROM notes WHERE lecture_id = ?", (lecture_id,)).fetchone()
        if personal:
            parts = [(label, (row[c] or "").strip()) for c, label in _PERSONAL_PARTS] if row else []
            text = "\n\n".join(f"## {label}\n\n{body}" for label, body in parts if body)
        else:
            text = (row[0] or "").strip() if row else ""
        if not text:
            raise LibraryError(f"Lecture {lecture_id} has no {kind} notes. library_list_lectures shows what each lecture has.")
        pages = pages_of(text, PAGE_CHARS)
        if page > len(pages):
            raise LibraryError(f"These notes have {len(pages)} page{'s' if len(pages) != 1 else ''}.")
        return {**self._about(lecture), "link": _link(lecture["url"]), "kind": kind, "page": page,
                "pages": len(pages), "quoted_text": pages[page - 1]}

    def transcript(self, lecture_id: int, start: Optional[str] = None, end: Optional[str] = None) -> Dict[str, Any]:
        try:
            first, last = parse_time(start) or 0.0, parse_time(end)
        except ValueError as exc:
            raise LibraryError(str(exc)) from exc
        if last is not None and last < first:
            raise LibraryError("The end is before the start.")
        with closing(self._open()) as conn:
            lecture = self._lecture(conn, lecture_id)
            rows = conn.execute(
                "SELECT start_seconds, timestamp_str, text, speaker FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index, id",
                (lecture_id,),
            ).fetchall()
        if not rows:
            raise LibraryError(f"Lecture {lecture_id} has no transcript.")
        # Include the line already being spoken at the start time.
        begin = max((i for i, r in enumerate(rows) if r["start_seconds"] <= first), default=0)
        lines, size, more = [], 0, None
        for row in rows[begin:]:
            if last is not None and row["start_seconds"] > last:
                break
            speaker = f" Speaker {row['speaker']}:" if row["speaker"] else ""
            line = f"[{row['timestamp_str']}]{speaker} {(row['text'] or '').strip()}"
            if lines and size + len(line) > PAGE_CHARS and row["start_seconds"] > rows[begin]["start_seconds"]:
                more = f"{row['start_seconds']:g}"
                break
            lines.append(line)
            size += len(line) + 1
        return {**self._about(lecture), "link": _link(lecture["url"], rows[begin]["start_seconds"]),
                "ends_at": rows[-1]["timestamp_str"], "next_start": more, "quoted_text": "\n".join(lines)}

    def due_flashcards(self, course: str = "", limit: int = 20, offset: int = 0) -> Dict[str, Any]:
        with closing(self._open()) as conn:
            rows = conn.execute(
                """
                SELECT l.id, l.title, l.subject, l.course, f.front, f.back, f.topic
                FROM flashcards f JOIN lectures l ON l.id = f.lecture_id
                WHERE COALESCE(l.user_id, 1) = ? AND f.next_review_date <= ? ORDER BY f.next_review_date, f.id
                """,
                (self.account, datetime.now(timezone.utc).isoformat()),
            ).fetchall()
        rows = [r for r in rows if fold(course.strip()) in fold(r["course"] or "")]
        cards = [{**self._about(r), "front": r["front"], "back": r["back"], "topic": r["topic"] or ""}
                 for r in rows[offset:offset + limit]]
        return {"cards": cards, **_paged(cards, len(rows), offset)}


def default_folder() -> str:
    return os.path.abspath(os.environ.get("LEARNING_HUB_DATA_DIR") or os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
