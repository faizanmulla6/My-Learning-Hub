import json
import os
import sqlite3
from datetime import datetime, timezone

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Set LEARNING_HUB_DATA_DIR to keep a separate library, for example for tests or a demo.
DATA_DIR = os.path.abspath(os.environ.get("LEARNING_HUB_DATA_DIR") or BASE_DIR)
DB_PATH = os.path.join(DATA_DIR, "learning_hub.db")
UPLOADS_DIR = os.path.join(DATA_DIR, "uploads")
CREDENTIALS_DIR = os.path.join(DATA_DIR, ".credentials")


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=30.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 30000;")
    return conn


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def init_db() -> None:
    os.makedirs(UPLOADS_DIR, exist_ok=True)
    conn = get_connection()
    try:
        os.chmod(DB_PATH, 0o600)  # It holds API keys, so only this user may read it.
    except OSError:
        pass
    try:
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute("PRAGMA synchronous = NORMAL;")
    except Exception:
        pass
    try:
        _init_db_schema(conn)
    finally:
        conn.close()


def _init_db_schema(conn: sqlite3.Connection) -> None:
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS playlists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            youtube_playlist_id TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL,
            url TEXT NOT NULL,
            channel TEXT DEFAULT '',
            video_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lectures (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            youtube_video_id TEXT UNIQUE NOT NULL,
            playlist_id INTEGER REFERENCES playlists(id) ON DELETE SET NULL,
            url TEXT NOT NULL,
            title TEXT NOT NULL,
            channel TEXT DEFAULT '',
            duration_seconds INTEGER DEFAULT 0,
            thumbnail_url TEXT DEFAULT '',
            subject TEXT DEFAULT 'General',
            course TEXT DEFAULT 'Uncategorized',
            topic TEXT DEFAULT '',
            status TEXT DEFAULT 'pending',
            error_message TEXT DEFAULT '',
            spoken_language TEXT DEFAULT 'auto',
            output_language TEXT DEFAULT 'English',
            is_bookmarked INTEGER DEFAULT 0,
            is_completed INTEGER DEFAULT 0,
            last_watched_seconds REAL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS transcript_segments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
            seq_index INTEGER NOT NULL,
            start_seconds REAL NOT NULL,
            duration_seconds REAL DEFAULT 0,
            timestamp_str TEXT NOT NULL,
            text TEXT NOT NULL,
            is_corrected INTEGER DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_transcript_lecture ON transcript_segments(lecture_id, seq_index);

        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lecture_id INTEGER UNIQUE NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
            ai_markdown TEXT DEFAULT '',
            concise_markdown TEXT DEFAULT '',
            structured_notes_json TEXT DEFAULT '',
            short_summary TEXT DEFAULT '',
            personal_markdown TEXT DEFAULT '',
            personal_explanations TEXT DEFAULT '',
            personal_questions TEXT DEFAULT '',
            personal_corrections TEXT DEFAULT '',
            highlights_json TEXT DEFAULT '[]',
            linked_lecture_ids_json TEXT DEFAULT '[]',
            ai_provider TEXT DEFAULT '',
            ai_model TEXT DEFAULT '',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS attachments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            file_type TEXT NOT NULL,
            file_path TEXT DEFAULT '',
            url TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS flashcards (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lecture_id INTEGER NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
            front TEXT NOT NULL,
            back TEXT NOT NULL,
            topic TEXT DEFAULT '',
            ease_factor REAL DEFAULT 2.5,
            interval_days INTEGER DEFAULT 0,
            repetitions INTEGER DEFAULT 0,
            next_review_date TEXT NOT NULL,
            last_reviewed_at TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS revision_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lecture_id INTEGER REFERENCES lectures(id) ON DELETE SET NULL,
            activity_type TEXT NOT NULL,
            details TEXT DEFAULT '',
            duration_minutes INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT UNIQUE NOT NULL,
            name TEXT DEFAULT '',
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS user_settings (
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            key TEXT NOT NULL,
            value TEXT NOT NULL,
            PRIMARY KEY (user_id, key)
        );

        CREATE TABLE IF NOT EXISTS study_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER DEFAULT 1,
            title TEXT NOT NULL,
            course TEXT DEFAULT 'All Courses',
            deadline TEXT DEFAULT '',
            daily_minutes INTEGER DEFAULT 45,
            plan_json TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """
    )

    default_settings = {
        "active_provider": "gemini",
        "providers": json.dumps(
            {
                "gemini": {
                    "label": "Google Gemini",
                    "api_key": "",
                    "model": "gemini-2.5-flash",
                    "base_url": "https://generativelanguage.googleapis.com/v1beta",
                },
                "openai": {
                    "label": "OpenAI",
                    "api_key": "",
                    "model": "gpt-4o-mini",
                    "base_url": "https://api.openai.com/v1",
                },
                "groq": {
                    "label": "Groq (Free Tier)",
                    "api_key": "",
                    "model": "llama-3.3-70b-versatile",
                    "base_url": "https://api.groq.com/openai/v1",
                },
                "huggingface": {
                    "label": "HuggingFace Inference",
                    "api_key": "",
                    "model": "meta-llama/Llama-3.3-70B-Instruct",
                    "base_url": "https://router.huggingface.co/v1",
                },
                "openrouter": {
                    "label": "OpenRouter (Free Models)",
                    "api_key": "",
                    "model": "openrouter/free",
                    "base_url": "https://openrouter.ai/api/v1",
                },
                "ollama": {
                    "label": "Ollama (Local Free)",
                    "api_key": "ollama",
                    "model": "llama3.1",
                    "base_url": "http://localhost:11434/v1",
                },
                "ollama_cloud": {
                    "label": "Ollama Cloud",
                    "api_key": "",
                    "model": "glm-5.3-flash",
                    "base_url": "https://ollama.com/v1",
                },
                "custom": {
                    "label": "Custom OpenAI-Compatible",
                    "api_key": "",
                    "model": "",
                    "base_url": "",
                },
                "assemblyai": {
                    "label": "AssemblyAI (Transcription)",
                    "api_key": "",
                    "model": "universal-2",
                    "base_url": "https://api.assemblyai.com/v2",
                },
            }
        ),
        "daily_target_minutes": "45",
        "daily_target_cards": "15",
        "default_output_language": "English",
        "obsidian_vault_path": "",
        "mcp_server_url": "https://api.qaf.ai/v1",
        "mcp_api_key": os.environ.get("QAF_API_KEY", ""),
        "mcp_servers": json.dumps(
            [
                {
                    "id": "qaf-ai",
                    "name": "Qaf.ai Library (v1 API)",
                    "url": "https://api.qaf.ai/v1",
                    "api_key": os.environ.get("QAF_API_KEY", ""),
                    "enabled": True,
                },
                {
                    "id": "dalail-tafsir",
                    "name": "Dalail.ai Tafsir MCP",
                    "url": "https://tafsir.dalail.ai/mcp",
                    "api_key": "",
                    "enabled": True,
                },
                {
                    "id": "tafsir-net",
                    "name": "Tafsir.net MCP",
                    "url": "https://mcp.tafsir.net/mcp",
                    "api_key": "",
                    "enabled": True,
                },
                {
                    "id": "khizanat-almaarif",
                    "name": "Khizanat Al-Maarif MCP",
                    "url": "https://mcp.khizanat-almaarif.com/mcp",
                    "api_key": "",
                    "enabled": True,
                },
                {
                    "id": "shamela-mcp",
                    "name": "Shamela Classical Library MCP",
                    "url": "https://mcp.shamela.ws",
                    "api_key": "",
                    "enabled": True,
                },
                {
                    "id": "hdith-mcp",
                    "name": "Hdith.com Hadith MCP",
                    "url": "https://hdith.com/mcp",
                    "api_key": "",
                    "enabled": True,
                },
                {
                    "id": "hadathna-mcp",
                    "name": "Hadathna Hadith MCP",
                    "url": "https://mcp.hadathana.app/mcp",
                    "api_key": "",
                    "enabled": True,
                },
                {
                    "id": "context7-mcp",
                    "name": "Context7 Tech Docs MCP",
                    "url": "https://mcp.context7.com/mcp",
                    "api_key": "",
                    "enabled": True,
                },
                {
                    "id": "deepwiki-mcp",
                    "name": "DeepWiki Repo Docs MCP",
                    "url": "https://mcp.deepwiki.com/mcp",
                    "api_key": "",
                    "enabled": True,
                },
            ]
        ),
    }

    for k, v in default_settings.items():
        cur.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (k, v)
        )

    # Lightweight schema migration for existing databases
    note_cols = {
        row["name"] for row in cur.execute("PRAGMA table_info(notes)").fetchall()
    }
    if "concise_markdown" not in note_cols:
        cur.execute("ALTER TABLE notes ADD COLUMN concise_markdown TEXT DEFAULT ''")
    if "structured_notes_json" not in note_cols:
        cur.execute("ALTER TABLE notes ADD COLUMN structured_notes_json TEXT DEFAULT ''")

    lec_cols = {
        row["name"] for row in cur.execute("PRAGMA table_info(lectures)").fetchall()
    }
    if "course_order" not in lec_cols:
        cur.execute("ALTER TABLE lectures ADD COLUMN course_order INTEGER DEFAULT 0")
    if "intelligence_json" not in lec_cols:
        cur.execute("ALTER TABLE lectures ADD COLUMN intelligence_json TEXT DEFAULT '{}'")
    if "verified_refs_json" not in lec_cols:
        cur.execute("ALTER TABLE lectures ADD COLUMN verified_refs_json TEXT DEFAULT '{}'")
    if "user_id" not in lec_cols:
        cur.execute("ALTER TABLE lectures ADD COLUMN user_id INTEGER DEFAULT 1")
    if "local_file_path" not in lec_cols:
        cur.execute("ALTER TABLE lectures ADD COLUMN local_file_path TEXT DEFAULT ''")

    pl_cols = {
        row["name"] for row in cur.execute("PRAGMA table_info(playlists)").fetchall()
    }
    if "user_id" not in pl_cols:
        cur.execute("ALTER TABLE playlists ADD COLUMN user_id INTEGER DEFAULT 1")

    rh_cols = {
        row["name"] for row in cur.execute("PRAGMA table_info(revision_history)").fetchall()
    }
    if "user_id" not in rh_cols:
        cur.execute("ALTER TABLE revision_history ADD COLUMN user_id INTEGER DEFAULT 1")

    seg_cols = {
        row["name"] for row in cur.execute("PRAGMA table_info(transcript_segments)").fetchall()
    }
    if "speaker" not in seg_cols:
        cur.execute("ALTER TABLE transcript_segments ADD COLUMN speaker TEXT DEFAULT ''")

    # Learnfaham integration: Hifz & Mutoon memorization + Classical Books Library + PDF Ink Reader
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS books (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title_en TEXT NOT NULL,
            title_ar TEXT DEFAULT '',
            author_en TEXT DEFAULT '',
            author_ar TEXT DEFAULT '',
            description_en TEXT DEFAULT '',
            category TEXT DEFAULT 'General',
            pdf_url TEXT DEFAULT '',
            pdf_url_ar TEXT DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS pdf_ink_strokes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
            edition TEXT DEFAULT 'en',
            page_number INTEGER NOT NULL,
            color TEXT DEFAULT '#2563eb',
            width REAL DEFAULT 2.5,
            points_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_ink_book_page ON pdf_ink_strokes(book_id, edition, page_number);

        CREATE TABLE IF NOT EXISTS sync_points (
            lecture_id INTEGER NOT NULL,
            passage_id INTEGER NOT NULL,
            start_seconds INTEGER NOT NULL,
            end_seconds INTEGER,
            PRIMARY KEY (lecture_id, passage_id)
        );

        CREATE TABLE IF NOT EXISTS subjects (
            name TEXT PRIMARY KEY
        );

        CREATE TABLE IF NOT EXISTS lecture_resources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lecture_id INTEGER NOT NULL,
            kind TEXT NOT NULL,
            ref_id INTEGER NOT NULL,
            pages TEXT DEFAULT '',
            UNIQUE(lecture_id, kind, ref_id)
        );

        CREATE TABLE IF NOT EXISTS course_resources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            course TEXT NOT NULL,
            kind TEXT NOT NULL,
            ref_id INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE(course, kind, ref_id)
        );

        CREATE TABLE IF NOT EXISTS hifz_matns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title_en TEXT NOT NULL,
            title_ar TEXT DEFAULT '',
            category TEXT DEFAULT 'Aqeedah',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS hifz_passages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            matn_id INTEGER NOT NULL REFERENCES hifz_matns(id) ON DELETE CASCADE,
            order_index INTEGER DEFAULT 1,
            title TEXT NOT NULL,
            arabic_text TEXT NOT NULL,
            translation_en TEXT DEFAULT '',
            translation_ur TEXT DEFAULT '',
            dalil_json TEXT DEFAULT '[]',
            stage INTEGER DEFAULT 0,
            next_review_at TEXT DEFAULT '',
            last_reviewed_at TEXT DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS course_exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            course TEXT NOT NULL,
            title TEXT NOT NULL,
            subtitle TEXT DEFAULT '',
            language TEXT DEFAULT 'English',
            difficulty TEXT DEFAULT 'all',
            modules_json TEXT NOT NULL DEFAULT '[]',
            questions_json TEXT NOT NULL DEFAULT '[]',
            last_score REAL DEFAULT NULL,
            last_max INTEGER DEFAULT NULL,
            last_pct INTEGER DEFAULT NULL,
            last_standing TEXT DEFAULT '',
            attempts INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS course_exam_attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL REFERENCES course_exams(id) ON DELETE CASCADE,
            course TEXT NOT NULL,
            mode TEXT NOT NULL DEFAULT 'auto',
            provider TEXT DEFAULT '',
            score REAL NOT NULL DEFAULT 0,
            max_score INTEGER NOT NULL DEFAULT 0,
            pct INTEGER NOT NULL DEFAULT 0,
            standing TEXT DEFAULT '',
            answers_json TEXT NOT NULL DEFAULT '{}',
            results_json TEXT NOT NULL DEFAULT '{}',
            summary_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam ON course_exam_attempts(exam_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_exam_attempts_course ON course_exam_attempts(course, created_at DESC);
        """
    )

    hp_cols = {
        row["name"] for row in cur.execute("PRAGMA table_info(hifz_passages)").fetchall()
    }
    if "translation_ur" not in hp_cols:
        cur.execute("ALTER TABLE hifz_passages ADD COLUMN translation_ur TEXT DEFAULT ''")
    if "dalil_json" not in hp_cols:
        cur.execute("ALTER TABLE hifz_passages ADD COLUMN dalil_json TEXT DEFAULT '[]'")

    now = utc_now()
    if cur.execute("SELECT COUNT(*) FROM books").fetchone()[0] == 0:
        cur.executemany(
            """
            INSERT INTO books (title_en, title_ar, author_en, author_ar, description_en, category, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            [
                ("The Three Fundamentals", "الأصول الثلاثة وأدلتها", "Imam Muhammad ibn Abd al-Wahhab", "الإمام محمد بن عبد الوهاب", "The essential primer on the three questions of the grave: knowing your Lord, your religion, and your Prophet ﷺ.", "Aqeedah", now),
                ("Al-Nawawi's Forty Hadith", "الأربعون النووية", "Imam Yahya ibn Sharaf al-Nawawi", "الإمام يحيى بن شرف النووي", "Forty-two comprehensive Prophetic narrations upon which the principles of Islam revolve.", "Hadith", now),
                ("Conditions, Pillars & Obligations of Prayer", "شروط الصلاة وأركانها وواجباتها", "Imam Muhammad ibn Abd al-Wahhab", "الإمام محمد بن عبد الوهاب", "A concise and practical guide mastering the essential rulings of Salah.", "Fiqh", now),
                ("Al-Waraqat", "الورقات في أصول الفقه", "Imam al-Juwayni", "إمام الحرمين الجويني", "The celebrated introductory treatise on the core principles and terminology of Usul al-Fiqh.", "Usul al-Fiqh", now),
                ("Etiquette of the Seeker of Knowledge", "حلية طالب العلم", "Shaykh Bakr Abu Zayd", "الشيخ بكر أبو زيد", "Timeless guidance on humility, discipline, companionship, and sincerity while seeking knowledge.", "Adab", now),
            ],
        )

    if cur.execute("SELECT COUNT(*) FROM hifz_matns").fetchone()[0] == 0:
        m1 = cur.execute(
            "INSERT INTO hifz_matns (title_en, title_ar, category, created_at) VALUES (?, ?, ?, ?)",
            ("The Three Fundamentals", "الأصول الثلاثة", "Aqeedah", now),
        ).lastrowid
        m2 = cur.execute(
            "INSERT INTO hifz_matns (title_en, title_ar, category, created_at) VALUES (?, ?, ?, ?)",
            ("Al-Nawawi's Forty Hadith", "الأربعون النووية", "Hadith", now),
        ).lastrowid
        cur.executemany(
            """
            INSERT INTO hifz_passages (matn_id, order_index, title, arabic_text, translation_en, stage)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            [
                (m1, 1, "The Four Matters", "اعْلَمْ رَحِمَكَ اللهُ أَنَّهُ يَجِبُ عَلَيْنَا تَعَلُّمُ أَرْبَعِ مَسَائِلَ: الأُولَى: العِلْمُ، وَهُوَ مَعْرِفَةُ اللهِ وَمَعْرِفَةُ نَبِيِّهِ وَمَعْرِفَةُ دِينِ الإِسْلاَمِ بِالأَدِلَّةِ. الثَّانِيَةُ: العَمَلُ بِهِ. الثَّالِثَةُ: الدَّعْوَةُ إِلَيْهِ. الرَّابِعَةُ: الصَّبْرُ عَلَى الأَذَى فِيهِ.", "Know, may Allah have mercy on you, that it is obligatory upon us to learn four matters: First, knowledge — knowing Allah, His Prophet, and the religion of Islam with proofs. Second, acting upon it. Third, calling to it. Fourth, patience with the harm faced in it.", 0),
                (m1, 2, "Surah al-Asr", "وَالْعَصْرِ ۝ إِنَّ الْإِنسَانَ لَفِي خُسْرٍ ۝ إِلَّا الَّذِينَ آمَنُوا وَعَمِلُوا الصَّالِحَاتِ وَتَوَاصَوْا بِالْحَقِّ وَتَوَاصَوْا بِالصَّبْرِ", "By time, indeed mankind is in loss, except for those who have believed and done righteous deeds and advised each other to truth and advised each other to patience.", 0),
                (m2, 1, "Hadith 1 — Intentions", "إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ، وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى، فَمَنْ كَانَتْ هِجْرَتُهُ إِلَى اللهِ وَرَسُولِهِ فَهِجْرَتُهُ إِلَى اللهِ وَرَسُولِهِ.", "Indeed, actions are judged by intentions, and every person shall have what they intended. So whoever emigrated for Allah and His Messenger, his emigration is for Allah and His Messenger.", 0),
            ],
        )

    # Helpful indexes for fast filtering & dashboards
    cur.executescript(
        """
        CREATE INDEX IF NOT EXISTS idx_lectures_course ON lectures(course);
        CREATE INDEX IF NOT EXISTS idx_lectures_subject ON lectures(subject);
        CREATE INDEX IF NOT EXISTS idx_lectures_playlist ON lectures(playlist_id);
        CREATE INDEX IF NOT EXISTS idx_lectures_updated ON lectures(updated_at DESC);
        CREATE INDEX IF NOT EXISTS idx_flashcards_lecture ON flashcards(lecture_id);
        CREATE INDEX IF NOT EXISTS idx_flashcards_due ON flashcards(next_review_date);
        CREATE INDEX IF NOT EXISTS idx_attachments_lecture ON attachments(lecture_id);
        CREATE INDEX IF NOT EXISTS idx_rev_hist_created ON revision_history(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_rev_hist_type ON revision_history(activity_type);
        CREATE INDEX IF NOT EXISTS idx_hifz_passages_matn ON hifz_passages(matn_id, order_index);
        CREATE INDEX IF NOT EXISTS idx_study_plans_user ON study_plans(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_lecture_res_lec ON lecture_resources(lecture_id);
        CREATE INDEX IF NOT EXISTS idx_course_res_course ON course_resources(course);
        CREATE INDEX IF NOT EXISTS idx_sync_points_passage ON sync_points(passage_id);
        """
    )

    conn.commit()
