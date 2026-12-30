"""The program that lets Claude read the library, on a small made-up library."""

import asyncio
import importlib.util
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

import support

import app as app_mod
import db
from library_queries import Library, LibraryError
from library_text import fold, parse_time

SECRET = "planted-secret-value"
AYAH = "وَمَآ أُمِرُوٓا۟ إِلَّا لِيَعْبُدُوا۟ ٱللَّهَ مُخْلِصِينَ لَهُ ٱلدِّينَ"
HAS_MCP = importlib.util.find_spec("mcp") is not None


class LibraryCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = folder.name
        self.path = os.path.join(self.folder, "learning_hub.db")
        conn = sqlite3.connect(self.path)
        self.addCleanup(conn.close)
        conn.row_factory = sqlite3.Row
        self.conn = conn
        conn.execute("PRAGMA synchronous = OFF")
        db._init_db_schema(conn)
        now = datetime.now(timezone.utc)
        stamp = now.isoformat()
        for i, (title, course, user, url) in enumerate([
            ("Lesson 1: intention", "Forty Hadith", 1, "https://www.youtube.com/watch?v=abc&t=5"),
            ("Lesson 2: purity", "Umdat al-Fiqh", 1, "/Users/someone/private/lesson.mp4"),
            ("Another account", "Forty Hadith", 2, "https://example.com/x"),
        ], 1):
            conn.execute(
                "INSERT INTO lectures (id, youtube_video_id, url, title, subject, course, user_id, local_file_path, created_at, updated_at)"
                " VALUES (?,?,?,?,?,?,?,?,?,?)", (i, f"v{i}", url, title, "Hadith", course, user, f"/x/{SECRET}", stamp, stamp))
        conn.execute(
            "INSERT INTO notes (lecture_id, ai_markdown, concise_markdown, personal_markdown, personal_questions, updated_at) VALUES (?,?,?,?,?,?)",
            (1, f"## Proof\n\n> {AYAH}\n\n- Niyyah means intention.", "Short", "my own zebra thought", "why?", stamp))
        conn.execute("INSERT INTO notes (lecture_id, ai_markdown, updated_at) VALUES (3, 'intention, other account', ?)", (stamp,))
        for i, text in enumerate(["Actions are judged", "by their intentions,", "said the Prophet."] + ["filler words here"] * 40):
            conn.execute(
                "INSERT INTO transcript_segments (lecture_id, seq_index, start_seconds, timestamp_str, text) VALUES (1,?,?,?,?)",
                (i, i * 10, f"{i * 10 // 60:02d}:{i * 10 % 60:02d}", text))
        for front, days in (("due", -1), ("later", 5)):
            conn.execute("INSERT INTO flashcards (lecture_id, front, back, next_review_date, created_at) VALUES (1,?,?,?,?)",
                         (front, "back", (now + timedelta(days=days)).isoformat(), stamp))
        conn.execute("INSERT OR REPLACE INTO settings VALUES ('providers', ?)", (json.dumps({"openai": {"api_key": SECRET}}),))
        conn.execute("INSERT OR REPLACE INTO settings VALUES ('mcp_api_key', ?)", (SECRET,))
        conn.execute("INSERT INTO users (email, password_hash, created_at) VALUES (?,?,?)", (f"{SECRET}@x.com", SECRET, stamp))
        conn.execute("INSERT INTO sessions VALUES (?, 1, ?)", (SECRET, stamp))
        conn.commit()
        self.library = Library(self.folder)

    def share_personal(self, value="1"):
        self.conn.execute("INSERT OR REPLACE INTO settings VALUES ('mcp_personal_notes', ?)", (value,))
        self.conn.commit()


class QueryTests(LibraryCase):
    def test_lists_only_this_account(self):
        self.assertEqual([r["lecture_id"] for r in self.library.lectures()["lectures"]], [1, 2])
        self.assertEqual(sum(c["lectures"] for c in self.library.courses()["courses"]), 2)
        self.assertEqual([r["lecture_id"] for r in Library(self.folder, 2).lectures()["lectures"]], [3])
        with self.assertRaises(LibraryError):
            self.library.notes(3)

    def test_paging_reaches_everything_once(self):
        first = self.library.lectures(limit=1)
        second = self.library.lectures(limit=1, offset=first["next_offset"])
        self.assertEqual((first["lectures"][0]["lecture_id"], second["lectures"][0]["lecture_id"]), (1, 2))
        self.assertIsNone(second["next_offset"])

    def test_arabic_is_found_without_marks_and_returned_as_stored(self):
        match = self.library.search("ليعبدوا الله")["matches"][0]
        self.assertIn(AYAH, match["quoted_text"])
        self.assertIn(AYAH, self.library.notes(1)["quoted_text"])

    def test_spelling_variants_match(self):
        self.assertEqual(fold("ʿAqīdah"), "'aqidah")
        self.assertEqual(fold("کتاب"), fold("كتاب"))
        self.assertEqual(fold("الْفَاتِحَةِ"), fold("الفاتحه"))

    def test_transcript_match_links_to_its_moment(self):
        matches = self.library.search("judged intentions", where="transcripts")["matches"]
        self.assertEqual(len(matches), 1)
        self.assertEqual(matches[0]["timestamp"], "00:00")
        self.assertEqual(matches[0]["link"], "https://www.youtube.com/watch?v=abc&t=0s")

    def test_words_across_a_passage_join_are_found_once(self):
        self.conn.execute("DELETE FROM transcript_segments")
        for i, text in enumerate(["word " * 59 + "alpha", "omega " + "word " * 59]):
            self.conn.execute("INSERT INTO transcript_segments (lecture_id, seq_index, start_seconds, timestamp_str, text) VALUES (1,?,?,?,?)", (i, i, str(i), text))
        self.conn.commit()
        for words in ("alpha omega", "alpha", "omega"):
            self.assertEqual(self.library.search(words, where="transcripts")["total"], 1, words)

    def test_transcript_range_and_long_transcripts(self):
        part = self.library.transcript(1, "0:05", "0:15")["quoted_text"]
        self.assertEqual(part, "[00:00] Actions are judged\n[00:10] by their intentions,")
        self.conn.execute("UPDATE transcript_segments SET text = text || ' ' || ?", ("long " * 200,))
        self.conn.commit()
        lines, start = [], None
        while True:
            page = self.library.transcript(1, start)
            lines += page["quoted_text"].splitlines()
            start = page["next_start"]
            if not start:
                break
        self.assertEqual((len(lines), len(set(line[:7] for line in lines))), (43, 43))

    def test_long_notes_come_in_whole_lines(self):
        line = f"> {AYAH}"
        self.conn.execute("UPDATE notes SET ai_markdown = ? WHERE lecture_id = 1", ("\n".join([line] * 500),))
        self.conn.commit()
        pages = self.library.notes(1)["pages"]
        text = [self.library.notes(1, page=p)["quoted_text"] for p in range(1, pages + 1)]
        self.assertGreater(pages, 1)
        self.assertEqual("\n".join(text).splitlines(), [line] * 500)
        with self.assertRaises(LibraryError):
            self.library.notes(1, page=pages + 1)

    def test_only_due_cards(self):
        self.assertEqual([c["front"] for c in self.library.due_flashcards()["cards"]], ["due"])

    def test_paths_on_this_computer_are_not_shown(self):
        self.assertEqual(self.library.lectures(course="umdat")["lectures"][0]["link"], "")

    def test_personal_notes_need_the_switch(self):
        for value in (None, "0"):
            if value is not None:
                self.share_personal(value)
            self.assertEqual(self.library.search("zebra")["total"], 0)
            with self.assertRaises(LibraryError):
                self.library.notes(1, "personal")
        self.share_personal()
        self.assertEqual(self.library.search("zebra")["matches"][0]["source"], "personal notes")
        self.assertIn("## Questions\n\nwhy?", self.library.notes(1, "personal")["quoted_text"])

    def test_database_refuses_writes_and_private_tables(self):
        conn = self.library._open()
        self.addCleanup(conn.close)
        for sql in ("DELETE FROM notes", "UPDATE lectures SET title = 'x'", "SELECT * FROM settings", "SELECT token FROM sessions",
                    "SELECT count(*) FROM users", "SELECT local_file_path FROM lectures", "SELECT personal_markdown FROM notes",
                    "SELECT * FROM sqlite_master", "ATTACH 'other.db' AS other", "PRAGMA query_only = OFF"):
            with self.subTest(sql), self.assertRaises(sqlite3.DatabaseError):
                conn.execute(sql).fetchall()

    def test_missing_library_is_explained(self):
        with self.assertRaisesRegex(LibraryError, "Open My Learning Hub once"):
            Library(os.path.join(self.folder, "nowhere")).courses()

    def test_times(self):
        self.assertEqual([parse_time(t) for t in ("90", "1:30", "1:02:30", "", None)], [90, 90, 3750, None, None])
        for bad in ("soon", "1:2:3:4", "-5"):
            with self.assertRaises(ValueError):
                parse_time(bad)


class SettingsTests(unittest.TestCase):
    def test_page_shows_how_to_connect(self):
        body = app_mod.app.test_client().get("/api/library-access").get_json()
        server = json.loads(body["claude_desktop"])["mcpServers"]["learning-hub"]
        self.assertTrue(os.path.isfile(server["args"][0]))
        self.assertEqual(server["args"][1:], ["--library", db.DATA_DIR])
        self.assertIn("learning-hub -- ", body["claude_code"])

    def test_personal_switch_is_saved_and_off_at_first(self):
        client = app_mod.app.test_client()
        self.assertEqual(client.get("/api/settings").get_json()["mcp_personal_notes"], "0")
        self.assertEqual(client.put("/api/settings", json={"mcp_personal_notes": "1"}).get_json()["mcp_personal_notes"], "1")
        self.assertTrue(Library(db.DATA_DIR).personal_allowed())
        client.put("/api/settings", json={"mcp_personal_notes": "0"})


@unittest.skipUnless(HAS_MCP, "needs requirements-mcp.txt")
class ServerTests(LibraryCase):
    """Starts the real program and talks to it as Claude does."""

    def ask(self, calls):
        from mcp import ClientSession, StdioServerParameters
        from mcp.client.stdio import stdio_client

        async def talk():
            program = StdioServerParameters(
                command=sys.executable, args=["-B", os.path.join(support.SERVER_DIR, "library_mcp.py"), "--library", self.folder])
            async with stdio_client(program) as (reader, writer), ClientSession(reader, writer) as session:
                await session.initialize()
                tools = (await session.list_tools()).tools
                return tools, [await session.call_tool(name, args) for name, args in calls]

        return asyncio.run(asyncio.wait_for(talk(), 30))

    def test_every_tool_answers_and_none_leaks_a_secret(self):
        self.share_personal()
        calls = [
            ("library_list_courses", {}), ("library_list_lectures", {}), ("library_search", {"query": "intention"}),
            ("library_get_notes", {"lecture_id": 1}), ("library_get_notes", {"lecture_id": 1, "kind": "personal"}),
            ("library_get_transcript", {"lecture_id": 1}), ("library_get_due_flashcards", {}),
            ("library_search", {"query": SECRET}), ("library_get_notes", {"lecture_id": 99}),
        ]
        tools, answers = self.ask(calls)
        self.assertEqual({t.name for t in tools}, {name for name, _ in calls})
        self.assertTrue(all(t.annotations.read_only_hint for t in tools))
        self.assertEqual([a.is_error for a in answers], [False] * 8 + [True])
        self.assertEqual(answers[7].structured_content["total"], 0)
        self.assertIn("library_list_lectures", answers[8].content[0].text)
        said = "".join(a.model_dump_json() for a in answers)
        self.assertNotIn(SECRET, said)
        self.assertIn(AYAH, said)


if __name__ == "__main__":
    unittest.main()
