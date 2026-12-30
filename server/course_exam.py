"""Comprehensive Course Exam Blueprint (matching madinah-studio's 7-format mastery exam).

Generates exams from the ENTIRE course content (notes, transcripts, personal notes, and
linked books/mutoon) while STRICTLY EXCLUDING all video links / URLs.
"""

import json
import re
import time
from typing import Any, Dict, List

from flask import Blueprint, jsonify, request

from ai_service import call_ai_provider, clean_latex_symbols, with_retry
from db import get_connection, utc_now

bp = Blueprint("course_exam", __name__)

ALLOWED_TYPES = ("mcq", "tf", "fib", "match", "translate", "order", "spot")
ALLOWED_DIFFS = ("foundational", "intermediate", "mastery")

EXAM_SYSTEM_PROMPT = """You are a senior academic examiner creating a Comprehensive Mastery Exam for a complete course.
Generate original, rigorous exam questions drawn strictly from the supplied course study material (notes, transcripts, personal notes, and linked books/mutoon).

CRITICAL RULES:
- Return ONLY raw valid JSON matching the exact schema below — NO markdown fences, NO commentary before or after.
- PLAIN TEXT ONLY inside every JSON string field: NEVER use Markdown syntax (**bold**, *italic*, __underline__, `code`, ### headings, > blockquotes) or LaTeX arrows ($\\rightarrow$). The application applies ALL fonts, colors, sizes, cards, and Arabic/Urdu RTL shaping automatically.
- Use ALL supplied course modules evenly so the entire course is tested.
- NEVER include video links, URLs, timestamps, or references to "the YouTube link" or "video URL".
- For any Arabic words/phrases/sentences in the course, preserve accurate native Arabic script with proper harakat (tashkeel).
- Every question MUST have ONE unambiguous correct answer and a concise, accurate explanation grounded in the course content.
- Never fabricate Quranic Ayat, Hadith numbers, or scholarly attributions not present in the supplied material.
- For "translate" / short-answer questions, provide a clear `modelAnswer` and `rubricGroups` (arrays of key accepted synonym words/terms so auto-grading works accurately).
- For "order" questions, provide 3–7 `tokens` in the CORRECT logical/sentence order (the app shuffles them for the student).
- For "spot" questions, provide `words` (a phrase/statement containing ONE deliberate factual or grammatical error) and `erroneousIndex` (0-based index of the wrong word/token).

EXACT JSON SCHEMA:
{
  "questions": [
    {
      "module": 1,
      "topic": "Short topic label",
      "difficulty": "foundational | intermediate | mastery",
      "type": "mcq",
      "prompt": "Clear question prompt",
      "arabicPrompt": "Optional Arabic text",
      "options": [
        { "text": "Option A", "isArabic": false },
        { "text": "Option B", "isArabic": false },
        { "text": "Option C", "isArabic": false },
        { "text": "Option D", "isArabic": false }
      ],
      "correctOptionIndex": 0,
      "explanation": "Concise accurate explanation"
    },
    {
      "module": 1,
      "topic": "Topic",
      "difficulty": "foundational",
      "type": "tf",
      "prompt": "True or False: ...",
      "arabicPrompt": "Optional Arabic text",
      "correctAnswer": false,
      "explanation": "Why true or false"
    },
    {
      "module": 1,
      "topic": "Topic",
      "difficulty": "intermediate",
      "type": "fib",
      "prompt": "Fill in the blank: ... ____ ...",
      "arabicPrompt": "Optional Arabic with ____",
      "wordBank": ["correct", "distractor1", "distractor2", "distractor3"],
      "correctText": "correct",
      "explanation": "Why this fills the blank"
    },
    {
      "module": 1,
      "topic": "Topic",
      "difficulty": "intermediate",
      "type": "match",
      "prompt": "Match each term/concept to its meaning:",
      "pairs": [
        { "left": "Term 1", "leftIsArabic": false, "right": "Meaning 1" },
        { "left": "Term 2", "leftIsArabic": false, "right": "Meaning 2" },
        { "left": "Term 3", "leftIsArabic": false, "right": "Meaning 3" },
        { "left": "Term 4", "leftIsArabic": false, "right": "Meaning 4" }
      ],
      "explanation": "Summary explanation"
    },
    {
      "module": 1,
      "topic": "Topic",
      "difficulty": "mastery",
      "type": "translate",
      "prompt": "Translate or explain briefly:",
      "arabicPrompt": "Optional Arabic text",
      "hint": "Optional helpful hint",
      "inputLabel": "Your answer",
      "modelAnswer": "Clear complete model answer",
      "rubricGroups": [["keyword1", "synonym1"], ["keyword2", "synonym2"]],
      "explanation": "Key points tested"
    },
    {
      "module": 1,
      "topic": "Topic",
      "difficulty": "intermediate",
      "type": "order",
      "prompt": "Arrange these words/steps in the correct order:",
      "tokens": ["First", "Second", "Third", "Fourth"],
      "explanation": "Why this order is correct"
    },
    {
      "module": 1,
      "topic": "Topic",
      "difficulty": "mastery",
      "type": "spot",
      "prompt": "Tap the ONE incorrect word/token in this statement:",
      "words": ["Word1", "Word2", "WrongWord", "Word4"],
      "erroneousIndex": 2,
      "explanation": "What the error is and the correct word"
    }
  ]
}"""


def _strip_urls(text: str) -> str:
    """Remove all http/https/www video links from course text before sending to AI."""
    if not text:
        return ""
    s = re.sub(r"https?://\S+", "", text)
    s = re.sub(r"\bwww\.\S+", "", s)
    s = re.sub(r"youtu\.be/\S+", "", s, flags=re.I)
    return s.strip()


def _clean_exam_text(val: Any) -> str:
    """Normalize AI text to clean plain text (no markdown wrappers or LaTeX arrows)."""
    s = str(val or "").strip()
    if not s:
        return ""
    s = clean_latex_symbols(s)
    # Strip markdown bold/italic/code wrappers while keeping inner text
    s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
    s = re.sub(r"__([^_]+)__", r"\1", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    s = re.sub(r"(?<!\w)\*([^*\n]+)\*(?!\w)", r"\1", s)
    return s.strip()


def _extract_json_object(raw: str) -> Dict[str, Any]:
    cleaned = (raw or "").strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.I)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("AI did not return valid JSON. Please try again.")
    return json.loads(cleaned[start : end + 1])


def _validate_questions(raw_list: Any, max_module_id: int) -> List[Dict[str, Any]]:
    if not isinstance(raw_list, list):
        return []
    valid: List[Dict[str, Any]] = []
    ts = int(time.time() * 1000)
    for idx, item in enumerate(raw_list):
        if not isinstance(item, dict):
            continue
        qtype = str(item.get("type") or "").strip().lower()
        if qtype not in ALLOWED_TYPES:
            continue
        prompt = _clean_exam_text(item.get("prompt"))
        explanation = _clean_exam_text(item.get("explanation"))
        if not prompt or not explanation:
            continue
        mod_raw = item.get("module")
        try:
            mod_num = int(mod_raw)
        except Exception:
            mod_num = 1
        safe_mod = mod_num if 1 <= mod_num <= max(1, max_module_id) else 1
        diff = str(item.get("difficulty") or "intermediate").strip().lower()
        if diff not in ALLOWED_DIFFS:
            diff = "intermediate"

        base: Dict[str, Any] = {
            "id": f"ex-{ts}-{idx + 1}",
            "module": safe_mod,
            "topic": _clean_exam_text(item.get("topic") or f"Module {safe_mod}"),
            "difficulty": diff,
            "type": qtype,
            "prompt": prompt,
            "explanation": explanation,
        }
        ar_prompt = _clean_exam_text(item.get("arabicPrompt"))
        if ar_prompt:
            base["arabicPrompt"] = ar_prompt

        if qtype == "mcq":
            raw_opts = item.get("options")
            if not isinstance(raw_opts, list) or len(raw_opts) < 2:
                continue
            opts = []
            for o in raw_opts:
                if isinstance(o, str) and o.strip():
                    t = _clean_exam_text(o)
                    is_ar = bool(re.search(r"[\u0600-\u06FF]", t)) and not bool(re.search(r"[a-zA-Z]{4,}", t))
                    opts.append({"text": t, "isArabic": is_ar})
                elif isinstance(o, dict) and str(o.get("text") or "").strip():
                    t = _clean_exam_text(o["text"])
                    opts.append({"text": t, "isArabic": bool(o.get("isArabic")) or (bool(re.search(r"[\u0600-\u06FF]", t)) and not bool(re.search(r"[a-zA-Z]{4,}", t)))})
            try:
                c_idx = int(item.get("correctOptionIndex"))
            except Exception:
                continue
            if len(opts) < 2 or not (0 <= c_idx < len(opts)):
                continue
            base["options"] = opts
            base["correctOptionIndex"] = c_idx
            valid.append(base)

        elif qtype == "tf":
            if not isinstance(item.get("correctAnswer"), bool):
                continue
            base["correctAnswer"] = item["correctAnswer"]
            valid.append(base)

        elif qtype == "fib":
            wb = [_clean_exam_text(x) for x in (item.get("wordBank") or []) if _clean_exam_text(x)]
            ct = _clean_exam_text(item.get("correctText"))
            if len(wb) < 2 or not ct:
                continue
            if ct not in wb:
                wb.insert(0, ct)
            base["wordBank"] = wb
            base["correctText"] = ct
            valid.append(base)

        elif qtype == "match":
            raw_pairs = item.get("pairs")
            if not isinstance(raw_pairs, list) or len(raw_pairs) < 2:
                continue
            pairs = []
            for p in raw_pairs:
                if isinstance(p, dict):
                    left = _clean_exam_text(p.get("left"))
                    right = _clean_exam_text(p.get("right"))
                    if left and right:
                        pairs.append({"left": left, "leftIsArabic": bool(p.get("leftIsArabic")), "right": right})
            if len(pairs) < 2:
                continue
            base["pairs"] = pairs
            valid.append(base)

        elif qtype == "translate":
            model = _clean_exam_text(item.get("modelAnswer"))
            if not model:
                continue
            raw_rg = item.get("rubricGroups")
            rg = []
            if isinstance(raw_rg, list):
                for grp in raw_rg:
                    if isinstance(grp, list):
                        clean_grp = [_clean_exam_text(w) for w in grp if _clean_exam_text(w)]
                        if clean_grp:
                            rg.append(clean_grp)
            if not rg:
                first_words = [w for w in re.split(r"\s+", model) if len(w) >= 3][:3]
                rg = [[w.lower().strip(".,;:'\"")] for w in first_words] or [[model.lower()]]
            base["modelAnswer"] = model
            base["rubricGroups"] = rg
            hint = _clean_exam_text(item.get("hint"))
            if hint:
                base["hint"] = hint
            lbl = _clean_exam_text(item.get("inputLabel"))
            if lbl:
                base["inputLabel"] = lbl
            valid.append(base)

        elif qtype == "order":
            tokens = [_clean_exam_text(x) for x in (item.get("tokens") or []) if _clean_exam_text(x)]
            if len(tokens) < 2:
                continue
            base["tokens"] = tokens
            valid.append(base)

        elif qtype == "spot":
            words = [_clean_exam_text(x) for x in (item.get("words") or []) if _clean_exam_text(x)]
            try:
                e_idx = int(item.get("erroneousIndex"))
            except Exception:
                continue
            if len(words) < 2 or not (0 <= e_idx < len(words)):
                continue
            base["words"] = words
            base["erroneousIndex"] = e_idx
            valid.append(base)

    return valid


def _resolve_active_provider(conn):
    import os as _os
    s_rows = conn.execute("SELECT key, value FROM settings WHERE key IN ('active_provider', 'providers')").fetchall()
    s_map = {r["key"]: r["value"] for r in s_rows}
    provider_key = s_map.get("active_provider") or "gemini"
    try:
        providers = json.loads(s_map.get("providers") or "{}")
    except Exception:
        providers = {}
    if not isinstance(providers, dict):
        providers = {}
    provider_cfg = dict(providers.get(provider_key) or {})
    if not (provider_cfg.get("api_key") or "").strip():
        env_map = {
            "groq": "GROQ_API_KEY",
            "ollama_cloud": "OLLAMA_API_KEY",
            "huggingface": "HUGGINGFACE_API_KEY",
            "gemini": "GEMINI_API_KEY",
            "openai": "OPENAI_API_KEY",
            "openrouter": "OPENROUTER_API_KEY",
        }
        env_name = env_map.get(provider_key)
        if env_name and _os.environ.get(env_name, "").strip():
            provider_cfg["api_key"] = _os.environ[env_name].strip()
    return provider_key, provider_cfg


def _row_to_exam(row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "course": row["course"],
        "title": row["title"],
        "subtitle": row["subtitle"] or "",
        "language": row["language"] or "English",
        "difficulty": row["difficulty"] or "all",
        "modules": json.loads(row["modules_json"] or "[]"),
        "questions": json.loads(row["questions_json"] or "[]"),
        "last_score": row["last_score"],
        "last_max": row["last_max"],
        "last_pct": row["last_pct"],
        "last_standing": row["last_standing"] or "",
        "attempts": row["attempts"] or 0,
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _build_modules_and_content(conn, course: str):
    """Gather ALL lessons' notes + transcripts + linked texts for `course` — EXCLUDING video links."""
    lectures = conn.execute(
        """
        SELECT id, title, topic, course_order, subject
        FROM lectures
        WHERE COALESCE(NULLIF(course, ''), 'Uncategorized') = ?
        ORDER BY CASE WHEN course_order > 0 THEN 0 ELSE 1 END, course_order ASC, id ASC
        """,
        (course,),
    ).fetchall()

    if not lectures:
        return [], "", ""

    subject = lectures[0]["subject"] or "General"
    # Group lessons into up to 8 balanced modules (M01..M08) matching madinah-studio style
    n = len(lectures)
    mod_count = min(8, max(1, n if n <= 6 else round(min(8, max(3, n / 3)))))
    chunk_size = (n + mod_count - 1) // mod_count

    modules: List[Dict[str, Any]] = []
    content_blocks: List[str] = []
    per_lecture_budget = max(900, min(4000, 32000 // max(1, n)))

    for m_idx in range(mod_count):
        slice_lecs = lectures[m_idx * chunk_size : (m_idx + 1) * chunk_size]
        if not slice_lecs:
            continue
        mod_id = len(modules) + 1
        start_num = m_idx * chunk_size + 1
        end_num = start_num + len(slice_lecs) - 1
        label_name = slice_lecs[0]["title"][:55] if len(slice_lecs) == 1 else f"Lessons {start_num}–{end_num}"
        modules.append(
            {
                "id": mod_id,
                "code": f"M{mod_id:02d}",
                "name": _strip_urls(label_name),
                "chapters": f"Lesson {start_num}" if start_num == end_num else f"Lessons {start_num}–{end_num}",
            }
        )

        for lec in slice_lecs:
            note = conn.execute(
                "SELECT ai_markdown, concise_markdown, personal_markdown, personal_explanations, personal_questions, personal_corrections, short_summary FROM notes WHERE lecture_id = ?",
                (lec["id"],),
            ).fetchone()
            pieces = [f"### [Module {mod_id}] {lec['title']}"]
            if lec["topic"]:
                pieces.append(f"Topic: {lec['topic']}")
            used_body = False
            if note:
                concise_txt = _strip_urls((note["concise_markdown"] or "").strip())
                ai_txt = _strip_urls((note["ai_markdown"] or "").strip())
                if concise_txt:
                    pieces.append(f"Revision Summary:\n{concise_txt[:per_lecture_budget // 2 if ai_txt else per_lecture_budget]}")
                    used_body = True
                if ai_txt:
                    pieces.append(f"Study Notes:\n{ai_txt[:per_lecture_budget]}")
                    used_body = True
                for pcol, plbl in (
                    ("personal_markdown", "Personal Notes"),
                    ("personal_explanations", "Personal Explanations"),
                    ("personal_questions", "Personal Questions"),
                    ("personal_corrections", "Personal Corrections"),
                ):
                    ptxt = _strip_urls((note[pcol] or "").strip())
                    if ptxt:
                        pieces.append(f"{plbl}:\n{ptxt[:min(1200, per_lecture_budget)]}")
                        used_body = True
            if not used_body:
                segs = conn.execute(
                    "SELECT text FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
                    (lec["id"],),
                ).fetchall()
                tx = _strip_urls(" ".join((s["text"] or "").strip() for s in segs if s["text"]))
                if tx:
                    pieces.append(f"Transcript:\n{tx[:per_lecture_budget]}")
            content_blocks.append("\n".join(pieces))

    linked_res = conn.execute(
        "SELECT kind, ref_id FROM course_resources WHERE course = ?", (course,)
    ).fetchall()
    linked_bits: List[str] = []
    for lr in linked_res:
        if lr["kind"] == "matn":
            ps = conn.execute(
                "SELECT title, arabic_text, translation_en FROM hifz_passages WHERE matn_id = ? ORDER BY order_index ASC LIMIT 12",
                (lr["ref_id"],),
            ).fetchall()
            if ps:
                linked_bits.append(
                    "Linked Matn:\n"
                    + "\n".join(f"- {p['title']}: {p['arabic_text']} | {p['translation_en']}" for p in ps)
                )
        elif lr["kind"] == "book":
            bk = conn.execute(
                "SELECT title_en, title_ar, description_en FROM books WHERE id = ?", (lr["ref_id"],)
            ).fetchone()
            if bk:
                linked_bits.append(f"Linked Book: {bk['title_en']} ({bk['title_ar']}) — {_strip_urls(bk['description_en'] or '')}")

    # Reserve up to 10,000 chars for linked texts so they are NEVER silently sliced off!
    linked_str = _strip_urls("\n\n".join(linked_bits))[:10000] if linked_bits else ""
    notes_budget = 38000 - (len(linked_str) + 40 if linked_str else 0)
    full_context = _strip_urls("\n\n".join(content_blocks))[:max(8000, notes_budget)]
    if linked_str:
        full_context += "\n\n---\nLINKED COURSE TEXTS:\n" + linked_str

    return modules, full_context, subject


@bp.route("/api/courses/exams", methods=["GET"])
def list_course_exams():
    course = (request.args.get("course") or "").strip()
    conn = get_connection()
    try:
        if course:
            rows = conn.execute(
                "SELECT * FROM course_exams WHERE course = ? ORDER BY updated_at DESC, id DESC",
                (course,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM course_exams ORDER BY updated_at DESC, id DESC"
            ).fetchall()
        return jsonify({"exams": [_row_to_exam(r) for r in rows]})
    finally:
        conn.close()


@bp.route("/api/courses/exams/generate", methods=["POST"])
def generate_course_exam():
    data = request.get_json(silent=True) or {}
    course = (data.get("course") or "").strip()
    if not course:
        return jsonify({"error": "Course name is required."}), 400

    count = max(5, min(40, int(data.get("count") or 15)))
    difficulty = str(data.get("difficulty") or "all").strip().lower()
    if difficulty not in ("all", "foundational", "intermediate", "mastery"):
        difficulty = "all"
    language = str(data.get("language") or "English").strip()
    focus_topic = str(data.get("focus_topic") or "").strip()
    raw_types = data.get("types")
    if isinstance(raw_types, list):
        types = [t for t in raw_types if t in ALLOWED_TYPES]
    else:
        types = list(ALLOWED_TYPES)
    if not types:
        types = list(ALLOWED_TYPES)

    conn = get_connection()
    try:
        # Resolve active AI provider from settings table
        provider_key, provider_cfg = _resolve_active_provider(conn)

        modules, full_context, subject = _build_modules_and_content(conn, course)
        if not modules or not full_context.strip():
            return jsonify({"error": "This course has no notes or transcripts yet. Generate notes or transcribe at least one lesson first."}), 400

        module_list_text = "\n".join(
            f"  - module {m['id']} ({m['code']}): {m['name']} [{m['chapters']}]" for m in modules
        )

        user_prompt = (
            f"Create a comprehensive {count}-question interactive mastery exam for the entire course:\n"
            f"Course: {course}\n"
            f"Subject: {subject}\n"
            f"Output Language: {language} (keep any Arabic terms/quotes in native Arabic script with harakat)\n\n"
            f"Course Modules (use exact module IDs 1..{len(modules)}):\n{module_list_text}\n\n"
            f"Target Difficulty: {'Balanced mix of foundational, intermediate, and mastery' if difficulty == 'all' else difficulty}\n"
            f"Allowed Question Types (use a balanced mix): {', '.join(types)}\n"
            f"{f'Focus Topic: {focus_topic}' if focus_topic else 'Coverage: Spread questions evenly across ALL modules above.'}\n\n"
            f"COURSE STUDY CONTENT (video links intentionally excluded):\n"
            f"{full_context}\n\n"
            f"Return ONLY valid JSON with a \"questions\" array containing {count} validated questions matching the exact schema."
        )

        raw_text = with_retry(
            lambda: call_ai_provider(
                provider_key=provider_key,
                provider_cfg=provider_cfg,
                system_prompt=EXAM_SYSTEM_PROMPT,
                user_prompt=user_prompt,
                temperature=0.25,
                max_tokens=8192,
            )
        )
        parsed = _extract_json_object(raw_text)
        questions = _validate_questions(parsed.get("questions"), len(modules))
        if not questions:
            return jsonify({"error": "AI did not return valid exam questions. Please try again or pick another model."}), 502

        now = utc_now()
        title = f"{course} — Comprehensive Mastery Exam"
        subtitle = f"{len(modules)} Module{'s' if len(modules) != 1 else ''} · {len(questions)} Questions · {len(set(q['type'] for q in questions))} Interactive Formats"
        cur = conn.execute(
            """
            INSERT INTO course_exams (course, title, subtitle, language, difficulty, modules_json, questions_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                course,
                title,
                subtitle,
                language,
                difficulty,
                json.dumps(modules, ensure_ascii=False),
                json.dumps(questions, ensure_ascii=False),
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM course_exams WHERE id = ?", (cur.lastrowid,)).fetchone()
        return jsonify({"exam": _row_to_exam(row)})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500
    finally:
        conn.close()


def _row_to_attempt(row) -> Dict[str, Any]:
    out = {
        "id": row["id"],
        "exam_id": row["exam_id"],
        "course": row["course"],
        "mode": row["mode"] or "auto",
        "provider": row["provider"] or "",
        "score": row["score"],
        "max_score": row["max_score"],
        "pct": row["pct"],
        "standing": row["standing"] or "",
        "answers": json.loads(row["answers_json"] or "{}"),
        "results": json.loads(row["results_json"] or "{}"),
        "summary": json.loads(row["summary_json"] or "{}"),
        "created_at": row["created_at"],
    }
    keys = row.keys()
    if "exam_title" in keys:
        out["exam_title"] = row["exam_title"]
    if "exam_language" in keys:
        out["exam_language"] = row["exam_language"]
    return out


def _sync_exam_stats(conn, exam_id: int) -> None:
    cnt_row = conn.execute(
        "SELECT COUNT(*) AS cnt FROM course_exam_attempts WHERE exam_id = ?",
        (exam_id,),
    ).fetchone()
    latest = conn.execute(
        "SELECT score, max_score, pct, standing FROM course_exam_attempts WHERE exam_id = ? ORDER BY id DESC LIMIT 1",
        (exam_id,),
    ).fetchone()
    if latest:
        conn.execute(
            """
            UPDATE course_exams
            SET last_score = ?, last_max = ?, last_pct = ?, last_standing = ?,
                attempts = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                latest["score"],
                latest["max_score"],
                latest["pct"],
                latest["standing"],
                cnt_row["cnt"],
                utc_now(),
                exam_id,
            ),
        )
    else:
        conn.execute(
            """
            UPDATE course_exams
            SET last_score = NULL, last_max = NULL, last_pct = NULL, last_standing = '',
                attempts = 0, updated_at = ?
            WHERE id = ?
            """,
            (utc_now(), exam_id),
        )


@bp.route("/api/courses/exams/<int:exam_id>/submit", methods=["POST"])
def submit_course_exam(exam_id: int):
    data = request.get_json(silent=True) or {}
    try:
        max_score = max(0, int(data.get("max") or 0))
        score = max(0.0, min(float(max_score) if max_score > 0 else 1000.0, round(float(data.get("score") or 0), 1)))
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid score values."}), 400
    pct = round((score / max_score) * 100) if max_score > 0 else 0
    standing = (
        "Mumtāz (Distinction)" if pct >= 90
        else "Jayyid Jiddan (Very Good)" if pct >= 75
        else "Jayyid (Pass)" if pct >= 60
        else "Needs Review"
    )
    answers_obj = data.get("answers") if isinstance(data.get("answers"), dict) else {}
    results_obj = data.get("results") if isinstance(data.get("results"), dict) else {}

    conn = get_connection()
    try:
        exam_row = conn.execute("SELECT * FROM course_exams WHERE id = ?", (exam_id,)).fetchone()
        if not exam_row:
            return jsonify({"error": "Exam not found."}), 404
        now = utc_now()
        cur = conn.execute(
            """
            INSERT INTO course_exam_attempts
                (exam_id, course, mode, provider, score, max_score, pct, standing, answers_json, results_json, summary_json, created_at)
            VALUES (?, ?, 'auto', '', ?, ?, ?, ?, ?, ?, '{}', ?)
            """,
            (
                exam_id,
                exam_row["course"],
                score,
                max_score,
                pct,
                standing,
                json.dumps(answers_obj, ensure_ascii=False),
                json.dumps(results_obj, ensure_ascii=False),
                now,
            ),
        )
        _sync_exam_stats(conn, exam_id)
        conn.commit()
        updated_exam = conn.execute("SELECT * FROM course_exams WHERE id = ?", (exam_id,)).fetchone()
        att_row = conn.execute("SELECT * FROM course_exam_attempts WHERE id = ?", (cur.lastrowid,)).fetchone()
        return jsonify({"exam": _row_to_exam(updated_exam), "attempt": _row_to_attempt(att_row)})
    finally:
        conn.close()


@bp.route("/api/courses/exams/history", methods=["GET"])
def list_exam_history():
    course = (request.args.get("course") or "").strip()
    exam_id = request.args.get("exam_id", type=int)
    conn = get_connection()
    try:
        sql = """
            SELECT a.*, e.title AS exam_title, e.language AS exam_language
            FROM course_exam_attempts a
            LEFT JOIN course_exams e ON e.id = a.exam_id
            WHERE 1=1
        """
        params: List[Any] = []
        if exam_id:
            sql += " AND a.exam_id = ?"
            params.append(exam_id)
        elif course:
            sql += " AND a.course = ?"
            params.append(course)
        sql += " ORDER BY a.id DESC LIMIT 200"
        rows = conn.execute(sql, params).fetchall()
        return jsonify({"attempts": [_row_to_attempt(r) for r in rows]})
    finally:
        conn.close()


@bp.route("/api/courses/exams/history/<int:attempt_id>", methods=["DELETE"])
def delete_exam_attempt(attempt_id: int):
    conn = get_connection()
    try:
        row = conn.execute("SELECT exam_id FROM course_exam_attempts WHERE id = ?", (attempt_id,)).fetchone()
        if not row:
            return jsonify({"error": "Attempt not found."}), 404
        exam_id = row["exam_id"]
        conn.execute("DELETE FROM course_exam_attempts WHERE id = ?", (attempt_id,))
        _sync_exam_stats(conn, exam_id)
        conn.commit()
        updated_exam = conn.execute("SELECT * FROM course_exams WHERE id = ?", (exam_id,)).fetchone()
        return jsonify({
            "deleted": True,
            "id": attempt_id,
            "exam": _row_to_exam(updated_exam) if updated_exam else None,
        })
    finally:
        conn.close()


@bp.route("/api/courses/exams/<int:exam_id>/verify-answers", methods=["POST"])
def verify_course_exam_answers(exam_id: int):
    """Use the active AI provider to verify submitted answers (especially open-ended) and give study feedback."""
    data = request.get_json(silent=True) or {}
    items = data.get("items") or []
    if not isinstance(items, list) or not items:
        return jsonify({"error": "No exam answers supplied to verify."}), 400

    conn = get_connection()
    try:
        row = conn.execute("SELECT * FROM course_exams WHERE id = ?", (exam_id,)).fetchone()
        if not row:
            return jsonify({"error": "Exam not found."}), 404
        exam_lang = row["language"] or "English"
        course = row["course"] or ""

        provider_key, provider_cfg = _resolve_active_provider(conn)

        sys_prompt = (
            "You are a fair, precise academic examiner verifying a student's exam answers.\n"
            "CRITICAL RULES:\n"
            "- Return ONLY raw valid JSON matching the exact schema below — NO markdown fences, NO extra text.\n"
            "- Plain text only inside strings (no **bold**, *italic*, or LaTeX).\n"
            "- For open-ended / translate questions, accept accurate paraphrases, synonyms, and valid Urdu/English equivalents.\n"
            "- Give a short, encouraging, specific explanation for why each answer is correct, partial, or incorrect.\n"
            "- Score each question fairly: 1.0 (correct), 0.5 (partial), or 0.0 (incorrect).\n"
            f"- Write feedback in {exam_lang} (keep Arabic terms in native Arabic script with harakat).\n\n"
            "EXACT JSON SCHEMA:\n"
            "{\n"
            '  "results": {\n'
            '    "question_id": { "status": "correct | partial | incorrect", "points": 1.0, "feedback": "Brief clear feedback" }\n'
            "  },\n"
            '  "summary": {\n'
            '    "strengths": ["Short strength 1"],\n'
            '    "weak_topics": ["Topic needing revision"],\n'
            '    "advice": "2-sentence study recommendation"\n'
            "  }\n"
            "}"
        )

        # Keep prompt concise and strictly free of URLs
        payload_lines = []
        for it in items:
            payload_lines.append(
                {
                    "id": str(it.get("id") or ""),
                    "type": str(it.get("type") or ""),
                    "topic": _strip_urls(str(it.get("topic") or "")),
                    "prompt": _strip_urls(str(it.get("prompt") or "")),
                    "arabicPrompt": str(it.get("arabicPrompt") or ""),
                    "studentAnswer": _strip_urls(str(it.get("userSummary") or "")),
                    "answerKey": _strip_urls(str(it.get("correctSummary") or "")),
                }
            )

        user_prompt = (
            f"Course: {course}\n"
            f"Verify these {len(payload_lines)} exam answers carefully:\n\n"
            f"{json.dumps(payload_lines, ensure_ascii=False, indent=2)}"
        )

        raw = with_retry(
            lambda: call_ai_provider(
                provider_key=provider_key,
                provider_cfg=provider_cfg,
                system_prompt=sys_prompt,
                user_prompt=user_prompt,
                temperature=0.15,
                max_tokens=4096,
            )
        )
        parsed = _extract_json_object(raw)
        raw_res = parsed.get("results") or {}
        clean_results: Dict[str, Dict[str, Any]] = {}
        earned = 0.0
        for it in payload_lines:
            qid = it["id"]
            entry = raw_res.get(qid)
            if not isinstance(entry, dict):
                continue
            status = str(entry.get("status") or "incorrect").strip().lower()
            if status not in ("correct", "partial", "incorrect"):
                status = "incorrect"
            try:
                pts = float(entry.get("points"))
            except Exception:
                pts = 1.0 if status == "correct" else (0.5 if status == "partial" else 0.0)
            pts = max(0.0, min(1.0, round(pts, 2)))
            earned += pts
            clean_results[qid] = {
                "status": status,
                "points": pts,
                "feedback": _clean_exam_text(entry.get("feedback")),
            }

        raw_sum = parsed.get("summary") or {}
        summary_out = {
            "strengths": [_clean_exam_text(x) for x in (raw_sum.get("strengths") or []) if _clean_exam_text(x)],
            "weak_topics": [_clean_exam_text(x) for x in (raw_sum.get("weak_topics") or []) if _clean_exam_text(x)],
            "advice": _clean_exam_text(raw_sum.get("advice")),
        }

        total_max = len(payload_lines)
        pct = round((earned / total_max) * 100) if total_max > 0 else 0
        standing = (
            "Mumtāz (Distinction)" if pct >= 90
            else "Jayyid Jiddan (Very Good)" if pct >= 75
            else "Jayyid (Pass)" if pct >= 60
            else "Needs Review"
        )
        saved_attempt = None
        if clean_results:
            answers_obj = data.get("answers") if isinstance(data.get("answers"), dict) else {}
            now = utc_now()
            att_cur = conn.execute(
                """
                INSERT INTO course_exam_attempts
                    (exam_id, course, mode, provider, score, max_score, pct, standing, answers_json, results_json, summary_json, created_at)
                VALUES (?, ?, 'ai', ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    exam_id,
                    course,
                    provider_key,
                    round(earned, 1),
                    total_max,
                    pct,
                    standing,
                    json.dumps(answers_obj, ensure_ascii=False),
                    json.dumps(clean_results, ensure_ascii=False),
                    json.dumps(summary_out, ensure_ascii=False),
                    now,
                ),
            )
            _sync_exam_stats(conn, exam_id)
            conn.commit()
            att_row = conn.execute("SELECT * FROM course_exam_attempts WHERE id = ?", (att_cur.lastrowid,)).fetchone()
            if att_row:
                saved_attempt = _row_to_attempt(att_row)

        return jsonify(
            {
                "results": clean_results,
                "summary": summary_out,
                "earned": round(earned, 1),
                "max": total_max,
                "pct": pct,
                "standing": standing,
                "provider": provider_key,
                "attempt": saved_attempt,
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500
    finally:
        conn.close()


@bp.route("/api/courses/exams/<int:exam_id>", methods=["DELETE"])
def delete_course_exam(exam_id: int):
    conn = get_connection()
    try:
        conn.execute("DELETE FROM course_exams WHERE id = ?", (exam_id,))
        conn.commit()
        return jsonify({"deleted": True, "id": exam_id})
    finally:
        conn.close()
