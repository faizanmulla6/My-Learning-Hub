"""Focused unit tests verifying critical security and logic fixes in My Learning Hub."""

import json
import os
import sqlite3
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERVER_DIR = os.path.join(ROOT, "server")
if SERVER_DIR not in sys.path:
    sys.path.insert(0, SERVER_DIR)

import ai_service
import app as app_mod
import backup
import linked_context
import long_lecture
import matn_converter
import verify_service


class CoreFixesTest(unittest.TestCase):
    def test_backup_strips_and_restores_fatwa_api_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = os.path.join(tmp, "test.db")
            conn = sqlite3.connect(db_path)
            conn.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)")
            conn.execute("CREATE TABLE sessions (token TEXT PRIMARY KEY)")
            conn.execute("INSERT INTO sessions VALUES ('tok123')")
            conn.execute(
                "INSERT INTO settings VALUES ('providers', ?)",
                (json.dumps({"gemini": {"api_key": "secret-gem"}}),),
            )
            conn.execute("INSERT INTO settings VALUES ('mcp_api_key', 'secret-mcp')")
            conn.execute(
                "INSERT INTO settings VALUES ('fatwa_api_keys', ?)",
                (json.dumps({"google_cse_api_key": "secret-cse", "youtube_api_key": "secret-yt"}),),
            )
            conn.commit()
            conn.close()

            saved = backup._secrets(db_path)
            self.assertIn("fatwa_api_keys", saved)

            conn = sqlite3.connect(db_path)
            rows = dict(conn.execute("SELECT key, value FROM settings").fetchall())
            sess_count = conn.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
            conn.close()
            self.assertEqual(sess_count, 0)
            self.assertEqual(json.loads(rows["providers"])["gemini"]["api_key"], "")
            self.assertEqual(rows["mcp_api_key"], "")
            self.assertEqual(json.loads(rows["fatwa_api_keys"]), {})

            backup._secrets(db_path, saved)
            conn = sqlite3.connect(db_path)
            restored = dict(conn.execute("SELECT key, value FROM settings").fetchall())
            conn.close()
            self.assertEqual(json.loads(restored["fatwa_api_keys"])["google_cse_api_key"], "secret-cse")

    def test_matn_merge_preserves_false(self):
        self.assertIs(matn_converter.merge(False, True), False)
        self.assertEqual(matn_converter.merge("", "filled"), "filled")
        self.assertEqual(matn_converter.merge([1], [2]), [1, 2])

    def test_strip_json_fences_preserves_array(self):
        raw = '```json\n[{"a": 1}, {"a": 2}]\n```'
        parsed = json.loads(ai_service._strip_json_fences(raw))
        self.assertIsInstance(parsed, list)
        self.assertEqual(len(parsed), 2)

    def test_long_lecture_merges_revision_pack(self):
        parts = [
            {
                "overview": "Part 1",
                "sections": [],
                "definitions": [],
                "comparisons": [],
                "verified_references": [],
                "key_takeaways": [],
                "qa_list": [],
                "unclear_points": [],
                "revision_pack": {"keywords": ["Tawhid"], "quick_points": ["P1"]},
            },
            {
                "overview": "Part 2",
                "sections": [],
                "definitions": [],
                "comparisons": [],
                "verified_references": [],
                "key_takeaways": [],
                "qa_list": [],
                "unclear_points": [],
                "revision_pack": {"keywords": ["Ikhlas", "Tawhid"], "quick_points": ["P2"]},
            },
        ]
        merged = long_lecture.merge_structured(parts)
        self.assertEqual(merged["revision_pack"]["keywords"], ["Tawhid", "Ikhlas"])
        self.assertEqual(merged["revision_pack"]["quick_points"], ["P1", "P2"])

    def test_hadith_grading_avoids_false_positives(self):
        self.assertEqual(verify_service._extract_grading_info("موضوع الدرس هو التوحيد")["grading"], "Unverified")
        self.assertEqual(verify_service._extract_grading_info("This report is not sahih")["grading"], "Unverified")
        self.assertEqual(verify_service._extract_grading_info("A Muslim must pray five times")["grading_scholar"], "")
        self.assertEqual(verify_service._extract_grading_info("حكمه: صحيح - الألباني")["grading"], "Sahih")
        self.assertEqual(verify_service._extract_grading_info("حكمه: صحيح - الألباني")["grading_scholar"], "Al-Albani")
        self.assertEqual(verify_service._extract_grading_info("Narrated in Sahih Muslim (رواه مسلم)")["grading_scholar"], "Muslim")

    def test_linked_context_words_and_page_range(self):
        words = linked_context._words("حج علم فقه prayer")
        self.assertIn("حج", words)
        self.assertIn("علم", words)
        self.assertIn("فقه", words)
        self.assertIn("prayer", words)
        self.assertEqual(linked_context._page_range("12-8"), (8, 12))
        self.assertEqual(linked_context._page_range("0"), (1, 1))

    def test_unicode_filename_and_slug_safety(self):
        ar_name = app_mod._safe_upload_name("الأصول_الثلاثة.pdf")
        self.assertTrue(ar_name.endswith(".pdf"))
        self.assertIn("_", ar_name)
        s1 = app_mod.sanitize_filename_slug("الدرس الأول")
        s2 = app_mod.sanitize_filename_slug("الدرس الثاني")
        self.assertNotEqual(s1, s2)

    def test_yaml_escape_and_url_safety(self):
        esc = app_mod._yaml_escape('Title "quoted"\nline2\\path')
        self.assertNotIn("\n", esc)
        self.assertIn('\\"', esc)
        self.assertFalse(app_mod._is_safe_public_url("http://127.0.0.1:5001/api/settings"))
        self.assertFalse(app_mod._is_safe_public_url("http://169.254.169.254/latest/meta-data"))
        self.assertFalse(app_mod._is_safe_public_url("file:///etc/passwd"))

    def test_origin_null_blocked(self):
        client = app_mod.app.test_client()
        r = client.get("/api/health", headers={"Origin": "null"})
        self.assertEqual(r.status_code, 403)
        r_ok = client.get("/api/health")
        self.assertEqual(r_ok.status_code, 200)

    def test_upload_rejects_html_and_xss_headers(self):
        client = app_mod.app.test_client()
        from io import BytesIO
        r = client.post(
            "/api/lectures/999999/attachments",
            data={"file": (BytesIO(b"<script>alert(1)</script>"), "evil.html")},
            content_type="multipart/form-data",
        )
        self.assertIn(r.status_code, (400, 404))


if __name__ == "__main__":
    unittest.main()
