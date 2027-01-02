import csv
import hashlib
import hmac
import io
import json
import shutil
import os
import re
import time
import requests
import urllib.parse
import secrets
import uuid
from datetime import date
import zipfile
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Tuple

from flask import Flask, Response, jsonify, request, send_file, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename

import assemblyai_cli
from ai_service import (
    CONCISE_NOTES_SYSTEM_PROMPT,
    DEFAULT_LANG_RULES,
    EXPERT_NOTE_SYSTEM_PROMPT,
    LEGACY_CONCISE_NOTES_SYSTEM_PROMPT,
    LEGACY_EXPERT_NOTE_SYSTEM_PROMPT,
    LEGACY_DEFAULT_LANG_RULES,
    PREVIOUS_CONCISE_NOTES_SYSTEM_PROMPT,
    analyze_transcript_intelligence,
    answer_lecture_question,
    generate_concise_notes,
    generate_flashcards_from_notes,
    generate_mcq_quiz,
    generate_structured_study_notes,
    generate_study_notes,
    generate_study_plan,
    read_assemblyai_result,
    stream_lecture_answer,
    transcribe_with_assemblyai,
    transcribe_with_gemini,
    transcribe_with_whisper,
)
from academic import append_lessons, create_blueprint
from backup import bp as backup_bp
from library_access import connection_details
from providers import chatgpt_auth, store as provider_store
from providers.base import ChatResult, ProviderError
from providers.routes import bp as providers_bp
from matn_sync import bp as matn_sync_bp
from planner import build_plan, reschedule
from setup_routes import bp as setup_bp, clean_progress
from weak_areas import add_to_plan, weak_areas
from fatwa_search import bp as fatwa_bp
from primary_sources import bp as primary_sources_bp
from course_exam import bp as course_exam_bp
from linked_context import build_linked_context
from verify_service import cross_check_notes
from db import BASE_DIR, CREDENTIALS_DIR, DATA_DIR, UPLOADS_DIR, get_connection, init_db, utc_now
from youtube_service import (
    extract_playlist_id,
    extract_transcript,
    extract_video_id,
    fetch_playlist_details,
    fetch_video_metadata,
)

FRONTEND_DIST = os.path.join(BASE_DIR, "frontend", "dist")


def _load_dotenv_files() -> None:
    """Lightweight stdlib loader for .env and .env.local (never overwrites real env vars)."""
    # The library's folder first, so its values win when it is kept apart from the code.
    for fpath in [os.path.join(d, f) for d in dict.fromkeys((DATA_DIR, BASE_DIR)) for f in (".env", ".env.local")]:
        if not os.path.isfile(fpath):
            continue
        try:
            with open(fpath, encoding="utf-8") as f:
                for raw_ln in f:
                    ln = raw_ln.strip()
                    if not ln or ln.startswith("#") or "=" not in ln:
                        continue
                    k, v = ln.split("=", 1)
                    k = k.strip()
                    v = v.strip().strip('"').strip("'")
                    if k and k not in os.environ:
                        os.environ[k] = v
        except Exception:
            pass


_load_dotenv_files()

app = Flask(__name__, static_folder=FRONTEND_DIST, static_url_path="")
_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1"}
CORS(app, origins=[r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$"])


@app.before_request
def _block_other_websites():
    """Stop web pages from other sites reading or changing this app's data."""
    allowed = set(_LOCAL_HOSTS)
    env_host = urllib.parse.urlsplit(os.environ.get("APP_BASE_URL", "")).hostname
    if env_host:
        allowed.add(env_host.lower())
    origin = request.headers.get("Origin")
    host = (urllib.parse.urlsplit("//" + request.host).hostname or "").lower()
    if not host or host not in allowed:
        return jsonify({"error": "Request from another site was blocked."}), 403
    if origin is not None:
        if origin.strip().lower() == "null":
            return jsonify({"error": "Request from null origin was blocked."}), 403
        origin_host = (urllib.parse.urlsplit(origin).hostname or "").lower()
        if not origin_host or origin_host not in allowed:
            return jsonify({"error": "Request from another site was blocked."}), 403
init_db()
chatgpt_auth.configure(CREDENTIALS_DIR)


def row_to_dict(row) -> Dict[str, Any]:
    return dict(row) if row is not None else {}


from note_prefs import clean as clean_note_prefs


def get_settings_dict(conn) -> Dict[str, Any]:
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    out: Dict[str, Any] = {}
    for r in rows:
        k, v = r["key"], r["value"]
        if k in ("providers", "mcp_servers", "lang_rules", "mcp_features", "font_preferences", "note_prefs", "appearance", "setup_progress"):
            try:
                out[k] = json.loads(v)
            except Exception:
                out[k] = [] if k == "mcp_servers" else {}
        elif k in ("daily_target_minutes", "daily_target_cards"):
            try:
                out[k] = max(1, int(v))
            except (ValueError, TypeError):
                out[k] = 45 if k == "daily_target_minutes" else 15
        else:
            out[k] = v
    providers = out["providers"] = provider_store.with_defaults(out.get("providers") or {})
    # Show first-run setup only to a fresh install: no saved flag, no key, no lectures.
    out["setup_completed"] = (
        out.get("setup_completed") == "1"
        or any(
            (cfg.get("api_key") or "").strip()
            for name, cfg in providers.items()
            if name != "ollama" and isinstance(cfg, dict)
        )
        or conn.execute("SELECT COUNT(*) FROM lectures").fetchone()[0] > 0
    )
    out["note_prefs"] = clean_note_prefs(out.get("note_prefs"))
    out.setdefault("obsidian_vault_path", "")
    out.setdefault("image_reading", "1")
    out.setdefault("mcp_personal_notes", "0")
    out.setdefault("mcp_server_url", "https://api.qaf.ai/v1")
    out.setdefault("mcp_api_key", "")
    # A saved copy of an old default is not a customisation: use the new default.
    for key, new, *old in (
        ("detailed_prompt_template", EXPERT_NOTE_SYSTEM_PROMPT, LEGACY_EXPERT_NOTE_SYSTEM_PROMPT),
        ("concise_prompt_template", CONCISE_NOTES_SYSTEM_PROMPT, LEGACY_CONCISE_NOTES_SYSTEM_PROMPT,
         PREVIOUS_CONCISE_NOTES_SYSTEM_PROMPT),
    ):
        saved = (out.get(key) or "").replace("\r\n", "\n").strip()
        if not saved or saved in {o.strip() for o in old}:
            out[key] = new
    out["default_detailed_prompt"] = EXPERT_NOTE_SYSTEM_PROMPT
    out["default_concise_prompt"] = CONCISE_NOTES_SYSTEM_PROMPT
    merged_lang_rules = dict(DEFAULT_LANG_RULES)
    if isinstance(out.get("lang_rules"), dict):
        for lk, lv in out["lang_rules"].items():
            saved = (lv or "").replace("\r\n", "\n").strip()
            if saved and saved != LEGACY_DEFAULT_LANG_RULES.get(lk, "").strip():
                merged_lang_rules[lk] = lv
    out["lang_rules"] = merged_lang_rules
    out["default_lang_rules"] = DEFAULT_LANG_RULES
    if "mcp_servers" not in out:
        out["mcp_servers"] = []
    existing_ids = {s.get("id") for s in out["mcp_servers"]}
    preset_mcps = [
        {
            "id": "qaf-ai",
            "name": "Qaf.ai Library (v1 API)",
            "url": out.get("mcp_server_url") or "https://api.qaf.ai/v1",
            "api_key": out.get("mcp_api_key", ""),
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
    for p in preset_mcps:
        if p["id"] not in existing_ids:
            out["mcp_servers"].append(p)
    default_feats = {
        "include_asbab": True,
        "multi_tafsir": True,
        "hadith_grading": True,
        "classical_citations": True,
        "use_cached_evidence": True,
    }
    out["mcp_features"] = {**default_feats, **(out.get("mcp_features") or {})}
    default_fonts = {
        # English (LTR)
        "main_heading": "Plus Jakarta Sans",
        "sub_heading": "Plus Jakarta Sans",
        "body_text": "Plus Jakarta Sans",
        "reference_text": "Plus Jakarta Sans",
        "exam_en_heading": "Plus Jakarta Sans",
        "exam_en_prompt": "Plus Jakarta Sans",
        "exam_en_options": "Plus Jakarta Sans",
        "exam_en_explanation": "Plus Jakarta Sans",
        "exam_en_size": "1",
        # Urdu (RTL)
        "urdu_heading": "Noto Naskh Arabic",
        "urdu_body": "Noto Naskh Arabic",
        "urdu_translation": "Noto Naskh Arabic",
        "urdu_reference": "Noto Naskh Arabic",
        "exam_ur_heading": "Noto Naskh Arabic",
        "exam_ur_prompt": "Noto Naskh Arabic",
        "exam_ur_options": "Noto Naskh Arabic",
        "exam_ur_explanation": "Noto Naskh Arabic",
        "exam_ur_size": "1.12",
        # Roman Urdu (LTR)
        "roman_urdu_body": "Plus Jakarta Sans",
        "roman_urdu_reference": "Plus Jakarta Sans",
        "exam_ru_heading": "Plus Jakarta Sans",
        "exam_ru_prompt": "Plus Jakarta Sans",
        "exam_ru_options": "Plus Jakarta Sans",
        "exam_ru_explanation": "Plus Jakarta Sans",
        "exam_ru_size": "1",
        # Arabic (RTL)
        "quran_arabic": "Digital Khatt V1",
        "hadith_arabic": "Amiri",
        "arabic_body": "Amiri",
        "arabic_reference": "Amiri",
        "books_arabic": "Amiri",
        "matn_arabic": "Scheherazade New",
        "exam_ar_heading": "Amiri",
        "exam_ar_prompt": "Scheherazade New",
        "exam_ar_options": "Scheherazade New",
        "exam_ar_explanation": "Amiri",
        "exam_ar_size": "1.45",
    }
    out["font_preferences"] = {**default_fonts, **(out.get("font_preferences") or {})}
    return out


def get_active_provider_config(conn):
    return provider_store.resolve_active(conn)


def sanitize_filename_slug(name: str, fallback: str = "lecture-notes") -> str:
    # Keep Unicode letters/digits (Arabic, Urdu, etc.) so non-ASCII lectures don't collide!
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", str(name or ""))
    cleaned = re.sub(r"[\s]+", "-", cleaned).strip(".- ")
    return cleaned[:80] or fallback


def _safe_upload_name(orig_filename: str, prefix: str = "") -> str:
    base, ext = os.path.splitext(orig_filename or "")
    ext = re.sub(r"[^A-Za-z0-9.]", "", ext.lower())[:12]
    stem = secure_filename(base) or f"file_{uuid.uuid4().hex[:8]}"
    pfx = f"{prefix}_" if prefix else ""
    return f"{pfx}{uuid.uuid4().hex[:8]}_{stem}{ext}"


def _yaml_escape(val: Any) -> str:
    s = str(val or "").replace("\\", "\\\\").replace('"', '\\"').replace("\r", " ").replace("\n", " ")
    return s


_ALLOWED_UPLOAD_EXTS = {
    ".pdf", ".txt", ".md", ".csv", ".json",
    ".png", ".jpg", ".jpeg", ".webp", ".gif",
    ".mp3", ".wav", ".m4a", ".ogg", ".opus", ".aac", ".flac", ".mp4", ".webm", ".mkv",
}
_ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
_ALLOWED_AUDIO_VIDEO_EXTS = {".mp3", ".wav", ".m4a", ".ogg", ".opus", ".aac", ".flac", ".mp4", ".webm", ".mkv"}


def _is_safe_public_url(url: str) -> bool:
    import ipaddress
    import socket
    parsed = urllib.parse.urlparse(url or "")
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0"):
        return False
    try:
        addrs = {ai[4][0] for ai in socket.getaddrinfo(host, None)}
    except Exception:
        return False
    for a in addrs:
        try:
            ip = ipaddress.ip_address(a)
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                return False
        except ValueError:
            return False
    return True


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "time": utc_now()})


# ---------------------------------------------------------------------------
# MODULE 01: YOUTUBE IMPORT
# ---------------------------------------------------------------------------
@app.route("/api/import/video", methods=["POST"])
def import_video():
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    subject = (data.get("subject") or "General").strip() or "General"
    course = (data.get("course") or "Uncategorized").strip() or "Uncategorized"
    topic = (data.get("topic") or "").strip()
    output_language = (data.get("output_language") or "English").strip()
    playlist_id = data.get("playlist_id")

    video_id = extract_video_id(url)
    if not video_id:
        return jsonify({"error": "Invalid YouTube video URL or ID."}), 400

    conn = get_connection()
    try:
        existing = conn.execute(
            "SELECT * FROM lectures WHERE youtube_video_id = ?", (video_id,)
        ).fetchone()
        if existing:
            return jsonify(
                {
                    "duplicate": True,
                    "message": "This lecture is already in your library.",
                    "lecture": row_to_dict(existing),
                }
            )

        meta = fetch_video_metadata(video_id)
        now = utc_now()
        cur = conn.execute(
            """
            INSERT INTO lectures (
                youtube_video_id, playlist_id, url, title, channel,
                duration_seconds, thumbnail_url, subject, course, topic,
                status, output_language, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                video_id,
                playlist_id,
                meta["url"],
                meta["title"],
                meta["channel"],
                meta["duration_seconds"],
                meta["thumbnail_url"],
                subject,
                course,
                topic,
                "extracting_transcript",
                output_language,
                now,
                now,
            ),
        )
        lecture_id = cur.lastrowid
        conn.execute(
            "INSERT INTO notes (lecture_id, updated_at) VALUES (?, ?)",
            (lecture_id, now),
        )

        # Extract transcript immediately
        try:
            spoken_lang, segments = extract_transcript(video_id)
            for seg in segments:
                conn.execute(
                    """
                    INSERT INTO transcript_segments (
                        lecture_id, seq_index, start_seconds, duration_seconds,
                        timestamp_str, text
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        lecture_id,
                        seg["seq_index"],
                        seg["start_seconds"],
                        seg["duration_seconds"],
                        seg["timestamp_str"],
                        seg["text"],
                    ),
                )
            conn.execute(
                """
                UPDATE lectures
                SET status = ?, spoken_language = ?, error_message = '', updated_at = ?
                WHERE id = ?
                """,
                ("transcript_ready", spoken_lang, utc_now(), lecture_id),
            )
        except Exception as exc:
            conn.execute(
                """
                UPDATE lectures
                SET status = ?, error_message = ?, updated_at = ?
                WHERE id = ?
                """,
                ("transcript_error", str(exc), utc_now(), lecture_id),
            )

        append_lessons(conn, course, [lecture_id])
        conn.commit()
        lecture = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        return jsonify({"duplicate": False, "lecture": row_to_dict(lecture)}), 201
    finally:
        conn.close()


@app.route("/api/import/playlist/preview", methods=["POST"])
def preview_playlist():
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    playlist_yt_id = extract_playlist_id(url)
    if not playlist_yt_id:
        return jsonify({"error": "Invalid YouTube playlist URL."}), 400

    try:
        details = fetch_playlist_details(playlist_yt_id)
    except Exception as exc:
        return jsonify({"error": f"Failed to fetch playlist: {exc}"}), 400

    conn = get_connection()
    try:
        existing_rows = conn.execute(
            "SELECT youtube_video_id, id FROM lectures"
        ).fetchall()
        existing_map = {r["youtube_video_id"]: r["id"] for r in existing_rows}

        for v in details["videos"]:
            vid = v["youtube_video_id"]
            v["already_imported"] = vid in existing_map
            v["existing_lecture_id"] = existing_map.get(vid)

        return jsonify(details)
    finally:
        conn.close()


@app.route("/api/import/playlist", methods=["POST"])
def import_playlist():
    data = request.get_json(silent=True) or {}
    url = (data.get("url") or "").strip()
    subject = (data.get("subject") or "General").strip() or "General"
    course = (data.get("course") or "").strip()
    output_language = (data.get("output_language") or "English").strip()
    selected_video_ids = data.get("selected_video_ids")  # optional list of video IDs

    playlist_yt_id = extract_playlist_id(url)
    if not playlist_yt_id:
        return jsonify({"error": "Invalid YouTube playlist URL."}), 400

    try:
        details = fetch_playlist_details(playlist_yt_id)
    except Exception as exc:
        return jsonify({"error": f"Failed to fetch playlist: {exc}"}), 400

    if not course:
        course = details["title"]

    conn = get_connection()
    try:
        now = utc_now()
        existing_pl = conn.execute(
            "SELECT * FROM playlists WHERE youtube_playlist_id = ?", (playlist_yt_id,)
        ).fetchone()
        if existing_pl:
            playlist_db_id = existing_pl["id"]
        else:
            cur = conn.execute(
                """
                INSERT INTO playlists (
                    youtube_playlist_id, title, url, channel, video_count, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    playlist_yt_id,
                    details["title"],
                    details["url"],
                    details["channel"],
                    len(details["videos"]),
                    now,
                ),
            )
            playlist_db_id = cur.lastrowid

        imported = []
        skipped_duplicates = []
        queued_for_tx = []

        video_map = {v["youtube_video_id"]: v for v in details["videos"]}
        if selected_video_ids is not None:
            ordered_videos = [video_map[vid] for vid in selected_video_ids if vid in video_map]
        else:
            ordered_videos = details["videos"]

        for order_idx, v in enumerate(ordered_videos, start=1):
            vid = v["youtube_video_id"]

            existing = conn.execute(
                "SELECT id, title FROM lectures WHERE youtube_video_id = ?", (vid,)
            ).fetchone()
            if existing:
                skipped_duplicates.append(
                    {"youtube_video_id": vid, "id": existing["id"], "title": existing["title"]}
                )
                continue

            cur = conn.execute(
                """
                INSERT INTO lectures (
                    youtube_video_id, playlist_id, url, title, channel,
                    duration_seconds, thumbnail_url, subject, course, topic,
                    status, output_language, course_order, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    vid,
                    playlist_db_id,
                    v["url"],
                    v["title"],
                    v["channel"] or details["channel"],
                    v.get("duration_seconds", 0),
                    v["thumbnail_url"],
                    subject,
                    course,
                    "",
                    "extracting_transcript",
                    output_language,
                    order_idx,
                    now,
                    now,
                ),
            )
            lecture_id = cur.lastrowid
            conn.execute(
                "INSERT INTO notes (lecture_id, updated_at) VALUES (?, ?)",
                (lecture_id, now),
            )
            queued_for_tx.append((lecture_id, vid))
            lec_row = conn.execute(
                "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
            ).fetchone()
            imported.append(row_to_dict(lec_row))

        append_lessons(conn, course, [item["id"] for item in imported])
        conn.commit()

        # Extract transcripts in background so large playlists import as a Course immediately
        if queued_for_tx:
            import threading

            def _bg_extract(items):
                bg_conn = get_connection()
                try:
                    for lid, yid in items:
                        try:
                            spoken_lang, segments = extract_transcript(yid)
                            for seg in segments:
                                bg_conn.execute(
                                    """
                                    INSERT INTO transcript_segments (
                                        lecture_id, seq_index, start_seconds, duration_seconds,
                                        timestamp_str, text
                                    ) VALUES (?, ?, ?, ?, ?, ?)
                                    """,
                                    (
                                        lid,
                                        seg["seq_index"],
                                        seg["start_seconds"],
                                        seg["duration_seconds"],
                                        seg["timestamp_str"],
                                        seg["text"],
                                    ),
                                )
                            bg_conn.execute(
                                """
                                UPDATE lectures
                                SET status = ?, spoken_language = ?, error_message = '', updated_at = ?
                                WHERE id = ?
                                """,
                                ("transcript_ready", spoken_lang, utc_now(), lid),
                            )
                        except Exception as exc:
                            bg_conn.execute(
                                """
                                UPDATE lectures
                                SET status = ?, error_message = ?, updated_at = ?
                                WHERE id = ?
                                """,
                                ("transcript_error", str(exc), utc_now(), lid),
                            )
                        bg_conn.commit()
                finally:
                    bg_conn.close()

            threading.Thread(target=_bg_extract, args=(queued_for_tx,), daemon=True).start()

        return jsonify(
            {
                "playlist": details["title"],
                "playlist_id": playlist_db_id,
                "imported_count": len(imported),
                "skipped_count": len(skipped_duplicates),
                "imported": imported,
                "skipped": skipped_duplicates,
            }
        )
    finally:
        conn.close()


@app.route("/api/playlists", methods=["GET"])
def list_playlists():
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM playlists ORDER BY created_at DESC"
        ).fetchall()
        return jsonify([row_to_dict(r) for r in rows])
    finally:
        conn.close()


@app.route("/api/import/local-audio", methods=["POST"])
def import_local_audio():
    files = request.files.getlist("files")
    if not files:
        return jsonify({"error": "Please select at least one audio file."}), 400

    subject = (request.form.get("subject") or "General").strip() or "General"
    course = (request.form.get("course") or "Local Audio Course").strip() or "Local Audio Course"
    topic = (request.form.get("topic") or "").strip()
    output_language = (request.form.get("output_language") or "English").strip()

    def _nat_key(f):
        name = f.filename or ""
        return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", name)]

    sorted_files = sorted([f for f in files if f and f.filename], key=_nat_key)
    if not sorted_files:
        return jsonify({"error": "No valid audio files provided."}), 400

    conn = get_connection()
    try:
        now = utc_now()
        uid = _current_user_id(conn)
        imported = []
        for idx, file in enumerate(sorted_files, start=1):
            orig_name = file.filename
            ext = os.path.splitext(orig_name)[1].lower()
            if ext not in _ALLOWED_AUDIO_VIDEO_EXTS:
                return jsonify({"error": f"Unsupported media file type: {ext or 'unknown'}"}), 400
            title = os.path.splitext(orig_name)[0].replace("_", " ").replace("-", " ").strip() or orig_name
            safe_name = _safe_upload_name(orig_name, "local")
            save_path = os.path.join(UPLOADS_DIR, safe_name)
            file.save(save_path)
            local_url = f"/api/uploads/{safe_name}"
            local_vid = f"local_{uuid.uuid4().hex[:10]}"

            cur = conn.execute(
                """
                INSERT INTO lectures (
                    youtube_video_id, playlist_id, url, title, channel,
                    duration_seconds, thumbnail_url, subject, course, topic,
                    status, output_language, course_order, user_id, created_at, updated_at
                ) VALUES (?, NULL, ?, ?, 'Local Audio', 0, '', ?, ?, ?, 'transcript_pending', ?, ?, ?, ?, ?)
                """,
                (
                    local_vid,
                    local_url,
                    title,
                    subject,
                    course,
                    topic,
                    output_language,
                    idx,
                    uid,
                    now,
                    now,
                ),
            )
            lecture_id = cur.lastrowid
            conn.execute(
                "INSERT INTO notes (lecture_id, updated_at) VALUES (?, ?)",
                (lecture_id, now),
            )
            row = conn.execute(
                "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
            ).fetchone()
            imported.append(row_to_dict(row))

        append_lessons(conn, course, [item["id"] for item in imported])
        conn.commit()
        return jsonify(
            {
                "course": course,
                "imported_count": len(imported),
                "imported": imported,
            }
        ), 201
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# MODULE 02, 03, 04, 05: LECTURES, TRANSCRIPTS, NOTES, ATTACHMENTS, LIBRARY
# ---------------------------------------------------------------------------
@app.route("/api/lectures", methods=["GET"])
def list_lectures():
    q = (request.args.get("q") or "").strip().lower()
    subject = (request.args.get("subject") or "").strip()
    course = (request.args.get("course") or "").strip()
    bookmarked = request.args.get("bookmarked")

    conn = get_connection()
    try:
        query = """
            SELECT l.*,
                   n.short_summary,
                   (SELECT COUNT(*) FROM transcript_segments ts WHERE ts.lecture_id = l.id) AS segment_count,
                   (SELECT COUNT(*) FROM flashcards fc WHERE fc.lecture_id = l.id) AS flashcard_count,
                   (SELECT COUNT(*) FROM attachments at WHERE at.lecture_id = l.id) AS attachment_count
            FROM lectures l
            LEFT JOIN notes n ON n.lecture_id = l.id
            WHERE 1=1
        """
        params = [_current_user_id(conn)]
        query += " AND COALESCE(l.user_id, 1) = ?"
        if subject and subject != "All":
            query += " AND l.subject = ?"
            params.append(subject)
        if course and course != "All":
            query += " AND l.course = ?"
            params.append(course)
        if bookmarked == "1":
            query += " AND l.is_bookmarked = 1"

        query += " ORDER BY l.updated_at DESC"
        rows = [row_to_dict(r) for r in conn.execute(query, params).fetchall()]

        if q:
            filtered = []
            for r in rows:
                haystack = " ".join(
                    [
                        r.get("title", ""),
                        r.get("channel", ""),
                        r.get("subject", ""),
                        r.get("course", ""),
                        r.get("topic", ""),
                        r.get("short_summary", "") or "",
                    ]
                ).lower()
                if q in haystack:
                    filtered.append(r)
                    continue
                # Search in notes & transcripts
                note_match = conn.execute(
                    """
                    SELECT 1 FROM notes
                    WHERE lecture_id = ?
                      AND (LOWER(ai_markdown) LIKE ? OR LOWER(personal_markdown) LIKE ?)
                    LIMIT 1
                    """,
                    (r["id"], f"%{q}%", f"%{q}%"),
                ).fetchone()
                if note_match:
                    filtered.append(r)
                    continue
                seg_match = conn.execute(
                    """
                    SELECT 1 FROM transcript_segments
                    WHERE lecture_id = ? AND LOWER(text) LIKE ?
                    LIMIT 1
                    """,
                    (r["id"], f"%{q}%"),
                ).fetchone()
                if seg_match:
                    filtered.append(r)
            rows = filtered

        return jsonify(rows)
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>", methods=["GET"])
def get_lecture_detail(lecture_id: int):
    conn = get_connection()
    try:
        lecture = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lecture:
            return jsonify({"error": "Lecture not found."}), 404

        segments = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        note = conn.execute(
            "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        attachments = conn.execute(
            "SELECT * FROM attachments WHERE lecture_id = ? ORDER BY created_at DESC",
            (lecture_id,),
        ).fetchall()
        flashcards = conn.execute(
            "SELECT * FROM flashcards WHERE lecture_id = ? ORDER BY id ASC",
            (lecture_id,),
        ).fetchall()

        note_dict = row_to_dict(note) if note else {}
        if note_dict:
            try:
                note_dict["highlights"] = json.loads(note_dict.get("highlights_json") or "[]")
            except Exception:
                note_dict["highlights"] = []
            try:
                note_dict["linked_lecture_ids"] = json.loads(
                    note_dict.get("linked_lecture_ids_json") or "[]"
                )
            except Exception:
                note_dict["linked_lecture_ids"] = []

        lec_dict = row_to_dict(lecture)
        try:
            intelligence = json.loads(lec_dict.get("intelligence_json") or "{}")
            if not isinstance(intelligence, dict):
                intelligence = {}
        except Exception:
            intelligence = {}
        try:
            verified_evidence = json.loads(lec_dict.get("verified_refs_json") or "{}")
            if not isinstance(verified_evidence, dict):
                verified_evidence = {}
        except Exception:
            verified_evidence = {}

        return jsonify(
            {
                "lecture": lec_dict,
                "transcript": [row_to_dict(s) for s in segments],
                "notes": note_dict,
                "attachments": [row_to_dict(a) for a in attachments],
                "flashcards": [row_to_dict(f) for f in flashcards],
                "intelligence": intelligence,
                "verified_evidence": verified_evidence,
            }
        )
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>", methods=["PATCH"])
def update_lecture(lecture_id: int):
    data = request.get_json(silent=True) or {}
    allowed = {
        "title",
        "subject",
        "course",
        "topic",
        "is_bookmarked",
        "is_completed",
        "last_watched_seconds",
        "output_language",
    }
    updates = {k: v for k, v in data.items() if k in allowed}
    if not updates:
        return jsonify({"error": "No valid fields to update."}), 400

    updates["updated_at"] = utc_now()
    set_clause = ", ".join(f"{k} = ?" for k in updates)
    values = list(updates.values()) + [lecture_id]

    conn = get_connection()
    try:
        conn.execute(f"UPDATE lectures SET {set_clause} WHERE id = ?", values)
        conn.commit()
        row = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        return jsonify(row_to_dict(row))
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>", methods=["DELETE"])
def delete_lecture(lecture_id: int):
    conn = get_connection()
    try:
        for table in ("sync_points", "lecture_resources"):
            conn.execute(f"DELETE FROM {table} WHERE lecture_id = ?", (lecture_id,))
        conn.execute("DELETE FROM lectures WHERE id = ?", (lecture_id,))
        conn.commit()
        return jsonify({"deleted": True})
    finally:
        conn.close()


@app.route("/api/course-resources", methods=["GET"])
def list_course_resources():
    course = (request.args.get("course") or "").strip()
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT * FROM course_resources r WHERE r.course = ? AND (
                (r.kind = 'book' AND EXISTS (SELECT 1 FROM books b WHERE b.id = r.ref_id)) OR
                (r.kind = 'matn' AND EXISTS (SELECT 1 FROM hifz_matns m WHERE m.id = r.ref_id))
            ) ORDER BY r.id
            """,
            (course,),
        ).fetchall()
        return jsonify({"resources": [row_to_dict(r) for r in rows]})
    finally:
        conn.close()


@app.route("/api/course-resources", methods=["POST"])
def add_course_resource():
    data = request.get_json(silent=True) or {}
    course = (data.get("course") or "").strip()
    kind = data.get("kind")
    ref_id = data.get("ref_id")
    if not course or kind not in ("book", "matn") or not isinstance(ref_id, int):
        return jsonify({"error": "course, kind (book or matn) and ref_id are required."}), 400
    table = "books" if kind == "book" else "hifz_matns"
    conn = get_connection()
    try:
        if not conn.execute(f"SELECT 1 FROM {table} WHERE id = ?", (ref_id,)).fetchone():
            return jsonify({"error": "That book or matn no longer exists."}), 404
        conn.execute(
            "INSERT OR IGNORE INTO course_resources (course, kind, ref_id, created_at) VALUES (?, ?, ?, ?)",
            (course, kind, ref_id, utc_now()),
        )
        conn.commit()
        return jsonify({"ok": True})
    finally:
        conn.close()


@app.route("/api/course-resources/<int:resource_id>", methods=["DELETE"])
def delete_course_resource(resource_id: int):
    conn = get_connection()
    try:
        conn.execute("DELETE FROM course_resources WHERE id = ?", (resource_id,))
        conn.commit()
        return jsonify({"ok": True})
    finally:
        conn.close()


@app.route("/api/courses/rename", methods=["PATCH"])
def rename_course():
    data = request.get_json(silent=True) or {}
    old_course = (data.get("old_course") or "").strip()
    new_course = (data.get("new_course") or "").strip()
    subject = (data.get("subject") or "").strip()
    if not old_course or not new_course:
        return jsonify({"error": "Both old_course and new_course are required."}), 400
    conn = get_connection()
    try:
        if subject:
            cur = conn.execute(
                "UPDATE lectures SET course = ?, subject = ?, updated_at = ? WHERE course = ?",
                (new_course, subject, utc_now(), old_course),
            )
        else:
            cur = conn.execute(
                "UPDATE lectures SET course = ?, updated_at = ? WHERE course = ?",
                (new_course, utc_now(), old_course),
            )
        # Keep linked Mutoon and Books with the renamed course.
        conn.execute(
            "UPDATE OR IGNORE course_resources SET course = ? WHERE course = ?",
            (new_course, old_course),
        )
        if new_course != old_course:
            conn.execute("DELETE FROM course_resources WHERE course = ?", (old_course,))
        conn.commit()
        return jsonify({"updated": cur.rowcount, "course": new_course})
    finally:
        conn.close()


@app.route("/api/courses", methods=["DELETE"])
def delete_course():
    data = request.get_json(silent=True) or {}
    course = (data.get("course") or "").strip()
    if not course:
        return jsonify({"error": "Course name is required."}), 400
    conn = get_connection()
    try:
        conn.execute(
            "DELETE FROM lecture_resources WHERE lecture_id IN (SELECT id FROM lectures WHERE course = ?)",
            (course,),
        )
        cur = conn.execute("DELETE FROM lectures WHERE course = ?", (course,))
        conn.execute("DELETE FROM course_resources WHERE course = ?", (course,))
        conn.commit()
        return jsonify({"deleted": cur.rowcount, "course": course})
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/extract-transcript", methods=["POST"])
def reextract_transcript(lecture_id: int):
    conn = get_connection()
    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        try:
            spoken_lang, segments = extract_transcript(lec["youtube_video_id"])
            conn.execute(
                "DELETE FROM transcript_segments WHERE lecture_id = ?", (lecture_id,)
            )
            for seg in segments:
                conn.execute(
                    """
                    INSERT INTO transcript_segments (
                        lecture_id, seq_index, start_seconds, duration_seconds,
                        timestamp_str, text
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        lecture_id,
                        seg["seq_index"],
                        seg["start_seconds"],
                        seg["duration_seconds"],
                        seg["timestamp_str"],
                        seg["text"],
                    ),
                )
            conn.execute(
                """
                UPDATE lectures
                SET status = ?, spoken_language = ?, error_message = '', updated_at = ?
                WHERE id = ?
                """,
                ("transcript_ready", spoken_lang, utc_now(), lecture_id),
            )
            conn.commit()
            rows = conn.execute(
                "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
                (lecture_id,),
            ).fetchall()
            return jsonify(
                {
                    "spoken_language": spoken_lang,
                    "transcript": [row_to_dict(r) for r in rows],
                }
            )
        except Exception as exc:
            conn.execute(
                "UPDATE lectures SET status = ?, error_message = ?, updated_at = ? WHERE id = ?",
                ("transcript_error", str(exc), utc_now(), lecture_id),
            )
            conn.commit()
            return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/transcript", methods=["DELETE"])
def clear_transcript(lecture_id: int):
    conn = get_connection()
    try:
        lec = conn.execute("SELECT id FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404
        conn.execute("DELETE FROM transcript_segments WHERE lecture_id = ?", (lecture_id,))
        conn.execute(
            "UPDATE lectures SET status = 'transcript_pending', spoken_language = 'auto', error_message = '', updated_at = ? WHERE id = ?",
            (utc_now(), lecture_id),
        )
        conn.commit()
        return jsonify({"cleared": True, "transcript": []})
    finally:
        conn.close()


@app.route("/api/transcript-segments/<int:seg_id>", methods=["PUT"])
def update_transcript_segment(seg_id: int):
    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()
    if not text:
        return jsonify({"error": "Transcript text cannot be empty."}), 400

    conn = get_connection()
    try:
        conn.execute(
            "UPDATE transcript_segments SET text = ?, is_corrected = 1 WHERE id = ?",
            (text, seg_id),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM transcript_segments WHERE id = ?", (seg_id,)
        ).fetchone()
        return jsonify(row_to_dict(row))
    finally:
        conn.close()


def _parse_timestamp_to_seconds(ts: str) -> float:
    parts = [int(p) for p in ts.split(":")]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    return 0.0


@app.route("/api/lectures/<int:lecture_id>/manual-transcript", methods=["POST"])
def save_manual_transcript(lecture_id: int):
    data = request.get_json(silent=True) or {}
    raw_text = (data.get("text") or "").strip()
    spoken_language = (data.get("spoken_language") or "manual").strip()
    if not raw_text:
        return jsonify({"error": "Transcript text is required."}), 400

    segments = []
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    idx = 0
    for ln in lines:
        # Skip SRT sequence numbers or arrow lines
        if re.fullmatch(r"\d+", ln) or "-->" in ln:
            continue
        m = re.match(r"^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*(.+)$", ln)
        if m:
            ts_raw, body = m.group(1), m.group(2).strip()
            secs = _parse_timestamp_to_seconds(ts_raw)
            hrs = int(secs // 3600)
            mins = int((secs % 3600) // 60)
            rem = int(secs % 60)
            ts_str = f"{hrs:02d}:{mins:02d}:{rem:02d}"
        else:
            secs = idx * 10.0
            hrs = int(secs // 3600)
            mins = int((secs % 3600) // 60)
            rem = int(secs % 60)
            ts_str = f"{hrs:02d}:{mins:02d}:{rem:02d}"
            body = ln
        if body:
            segments.append(
                {
                    "seq_index": idx,
                    "start_seconds": secs,
                    "duration_seconds": 10.0,
                    "timestamp_str": ts_str,
                    "text": body,
                }
            )
            idx += 1

    if not segments:
        return jsonify({"error": "Could not parse any transcript lines."}), 400

    conn = get_connection()
    try:
        conn.execute(
            "DELETE FROM transcript_segments WHERE lecture_id = ?", (lecture_id,)
        )
        for seg in segments:
            conn.execute(
                """
                INSERT INTO transcript_segments (
                    lecture_id, seq_index, start_seconds, duration_seconds,
                    timestamp_str, text
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    lecture_id,
                    seg["seq_index"],
                    seg["start_seconds"],
                    seg["duration_seconds"],
                    seg["timestamp_str"],
                    seg["text"],
                ),
            )
        conn.execute(
            """
            UPDATE lectures
            SET status = 'transcript_ready', spoken_language = ?, error_message = '', updated_at = ?
            WHERE id = ?
            """,
            (spoken_language, utc_now(), lecture_id),
        )
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        return jsonify(
            {"spoken_language": spoken_language, "transcript": [row_to_dict(r) for r in rows]}
        )
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/transcribe-assemblyai", methods=["POST"])
def transcribe_assemblyai_route(lecture_id: int):
    conn = get_connection()
    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        settings = get_settings_dict(conn)
        aai_cfg = settings.get("providers", {}).get("assemblyai", {})

        file_bytes = None
        audio_url = None
        speaker_labels = False
        aai_language = "auto"
        ai_features: Dict[str, bool] = {}
        temp_yt_audio = ""
        if request.content_type and "multipart/form-data" in request.content_type:
            file = request.files.get("file")
            if not file or not file.filename:
                return jsonify({"error": "Please select an audio/video file."}), 400
            file_bytes = file.read()
            speaker_labels = str(request.form.get("speaker_labels", "")).lower() in ("1", "true", "yes")
            aai_language = (request.form.get("language") or "auto").strip()
            raw_feats = request.form.get("ai_features") or "{}"
            try:
                ai_features = json.loads(raw_feats)
            except Exception:
                ai_features = {}
        else:
            data = request.get_json(silent=True) or {}
            audio_url = (data.get("audio_url") or "").strip() or lec["url"]
            speaker_labels = bool(data.get("speaker_labels", False))
            aai_language = (data.get("language") or "auto").strip()
            ai_features = data.get("ai_features") if isinstance(data.get("ai_features"), dict) else {}
            if "local_file_path" in lec.keys() and lec["local_file_path"] and os.path.isfile(lec["local_file_path"]):
                with open(lec["local_file_path"], "rb") as f:
                    file_bytes = f.read()
                audio_url = None
            elif audio_url.startswith("/api/uploads/") or audio_url.startswith("/uploads/"):
                local_name = os.path.basename(audio_url.split("?")[0])
                local_path = os.path.join(UPLOADS_DIR, local_name)
                if not os.path.isfile(local_path):
                    raise ValueError(f"Local audio file not found on disk: {local_name}")
                with open(local_path, "rb") as f:
                    file_bytes = f.read()
                audio_url = None
            elif (urllib.parse.urlparse(audio_url).hostname or "").lower() in (
                "youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "music.youtube.com"
            ):
                import glob
                import yt_dlp

                temp_base = os.path.join(UPLOADS_DIR, f"aai_{uuid.uuid4().hex[:8]}")
                ydl_opts = {
                    "format": "bestaudio/best",
                    "outtmpl": f"{temp_base}.%(ext)s",
                    "quiet": True,
                    "no_warnings": True,
                }
                try:
                    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                        ydl.download([audio_url])
                    matches = glob.glob(f"{temp_base}.*")
                    if not matches:
                        raise ValueError("Could not download audio from YouTube.")
                    temp_yt_audio = matches[0]
                    with open(temp_yt_audio, "rb") as f:
                        file_bytes = f.read()
                    audio_url = None
                except Exception as dl_exc:
                    raise ValueError(
                        f"Could not fetch audio from YouTube ({str(dl_exc)[:180]}). "
                        "Upload a local audio/video file instead."
                    ) from dl_exc
            elif not audio_url.startswith(("http://", "https://")):
                att = conn.execute(
                    "SELECT file_path FROM attachments WHERE lecture_id = ? AND file_type = 'audio' ORDER BY id DESC LIMIT 1",
                    (lecture_id,),
                ).fetchone()
                if att and att["file_path"]:
                    local_path = os.path.join(UPLOADS_DIR, os.path.basename(att["file_path"]))
                    if os.path.isfile(local_path):
                        with open(local_path, "rb") as f:
                            file_bytes = f.read()
                        audio_url = None

        try:
            if not aai_cfg.get("api_key") and assemblyai_cli.find("assembly")[0]:
                # No key in this app, but the AssemblyAI tool is installed and holds its own sign-in.
                spoken_lang, segments, intelligence = read_assemblyai_result(
                    assemblyai_cli.transcribe_audio(
                        file_bytes, audio_url, language=aai_language,
                        speaker_labels=speaker_labels, features=ai_features,
                    ),
                    [],
                    speaker_labels,
                )
            else:
                spoken_lang, segments, intelligence = transcribe_with_assemblyai(
                    provider_cfg=aai_cfg,
                    file_bytes=file_bytes,
                    audio_url=audio_url,
                    speaker_labels=speaker_labels,
                    language=aai_language,
                    ai_features=ai_features,
                )
        finally:
            if temp_yt_audio and os.path.exists(temp_yt_audio):
                try:
                    os.remove(temp_yt_audio)
                except Exception:
                    pass

        conn.execute(
            "DELETE FROM transcript_segments WHERE lecture_id = ?", (lecture_id,)
        )
        for seg in segments:
            conn.execute(
                """
                INSERT INTO transcript_segments (
                    lecture_id, seq_index, start_seconds, duration_seconds,
                    timestamp_str, text, speaker
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    lecture_id,
                    seg["seq_index"],
                    seg["start_seconds"],
                    seg["duration_seconds"],
                    seg["timestamp_str"],
                    seg["text"],
                    seg.get("speaker", ""),
                ),
            )
        conn.execute(
            """
            UPDATE lectures
            SET status = 'transcript_ready', spoken_language = ?, intelligence_json = ?, error_message = '', updated_at = ?
            WHERE id = ?
            """,
            (spoken_lang, json.dumps(intelligence, ensure_ascii=False), utc_now(), lecture_id),
        )
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        return jsonify(
            {
                "spoken_language": spoken_lang,
                "transcript": [row_to_dict(r) for r in rows],
                "intelligence": intelligence,
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


WHISPER_JOBS: Dict[str, Dict[str, Any]] = {}


@app.route("/api/whisper-jobs/<job_id>", methods=["GET"])
def get_whisper_job(job_id: str):
    job = WHISPER_JOBS.get(job_id)
    if not job:
        return jsonify({"error": "Whisper job not found."}), 404
    return jsonify(job)


@app.route("/api/lectures/<int:lecture_id>/transcribe-whisper", methods=["POST"])
def transcribe_whisper_route(lecture_id: int):
    import threading

    conn = get_connection()
    is_temp_upload = False
    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        if request.content_type and "multipart/form-data" in request.content_type and request.files.get("file"):
            file = request.files.get("file")
            if not file or not file.filename:
                return jsonify({"error": "Please select an audio/video file."}), 400
            model_name = (request.form.get("model") or "base").strip()
            safe_name = _safe_upload_name(file.filename, "whisper")
            temp_path = os.path.join(UPLOADS_DIR, safe_name)
            file.save(temp_path)
            is_temp_upload = True
        else:
            data = request.get_json(silent=True) or {}
            model_name = (data.get("model") or "base").strip()
            lec_url = (lec["url"] or "").strip()
            temp_path = ""
            if "local_file_path" in lec.keys() and lec["local_file_path"] and os.path.isfile(lec["local_file_path"]):
                temp_path = lec["local_file_path"]
            elif lec_url.startswith("/api/uploads/") or lec_url.startswith("/uploads/"):
                cand = os.path.join(UPLOADS_DIR, os.path.basename(lec_url.split("?")[0]))
                if os.path.isfile(cand):
                    temp_path = cand
            if not temp_path:
                att = conn.execute(
                    "SELECT file_path FROM attachments WHERE lecture_id = ? AND file_type = 'audio' ORDER BY id DESC LIMIT 1",
                    (lecture_id,),
                ).fetchone()
                if att and att["file_path"]:
                    cand = os.path.join(UPLOADS_DIR, os.path.basename(att["file_path"]))
                    if os.path.isfile(cand):
                        temp_path = cand
            if not temp_path:
                return jsonify({"error": "Please select an audio/video file (no stored local audio found)."}), 400
    finally:
        conn.close()

    job_id = uuid.uuid4().hex[:12]
    WHISPER_JOBS[job_id] = {
        "job_id": job_id,
        "lecture_id": lecture_id,
        "status": "running",
        "percent": 1,
        "eta_seconds": None,
        "stage": "Starting Whisper...",
        "error": "",
    }

    def _run_whisper_job():
        job = WHISPER_JOBS[job_id]
        bg_conn = get_connection()
        try:
            def _on_progress(pct, eta, stage):
                job["percent"] = pct
                job["eta_seconds"] = eta
                job["stage"] = stage

            spoken_lang, segments = transcribe_with_whisper(
                temp_path, model_name=model_name, progress_cb=_on_progress
            )
            bg_conn.execute(
                "DELETE FROM transcript_segments WHERE lecture_id = ?", (lecture_id,)
            )
            for seg in segments:
                bg_conn.execute(
                    """
                    INSERT INTO transcript_segments (
                        lecture_id, seq_index, start_seconds, duration_seconds,
                        timestamp_str, text
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        lecture_id,
                        seg["seq_index"],
                        seg["start_seconds"],
                        seg["duration_seconds"],
                        seg["timestamp_str"],
                        seg["text"],
                    ),
                )
            bg_conn.execute(
                """
                UPDATE lectures
                SET status = 'transcript_ready', spoken_language = ?, error_message = '', updated_at = ?
                WHERE id = ?
                """,
                (spoken_lang, utc_now(), lecture_id),
            )
            bg_conn.commit()
            rows = bg_conn.execute(
                "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
                (lecture_id,),
            ).fetchall()
            job["status"] = "done"
            job["percent"] = 100
            job["eta_seconds"] = 0
            job["stage"] = "Completed"
            job["spoken_language"] = spoken_lang
            job["transcript"] = [row_to_dict(r) for r in rows]
        except Exception as exc:
            job["status"] = "error"
            job["error"] = str(exc)
        finally:
            if is_temp_upload and temp_path and os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except Exception:
                    pass
            bg_conn.close()

    threading.Thread(target=_run_whisper_job, daemon=True).start()
    return jsonify({"job_id": job_id}), 202


@app.route("/api/lectures/<int:lecture_id>/transcribe-gemini", methods=["POST"])
def transcribe_gemini_route(lecture_id: int):
    conn = get_connection()
    temp_path = ""
    is_temp_upload = False
    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        settings = get_settings_dict(conn)
        gemini_cfg = settings.get("providers", {}).get("gemini", {})

        if request.content_type and "multipart/form-data" in request.content_type:
            file = request.files.get("file")
            if not file or not file.filename:
                return jsonify({"error": "Please select an audio/video file."}), 400
            safe_name = f"gem_{uuid.uuid4().hex[:8]}_{secure_filename(file.filename)}"
            temp_path = os.path.join(UPLOADS_DIR, safe_name)
            file.save(temp_path)
            is_temp_upload = True
            mime_type = file.mimetype or "audio/mpeg"
        else:
            lec_url = (lec["url"] or "").strip()
            local_path = ""
            if "local_file_path" in lec.keys() and lec["local_file_path"] and os.path.isfile(lec["local_file_path"]):
                local_path = lec["local_file_path"]
            elif lec_url.startswith("/api/uploads/") or lec_url.startswith("/uploads/"):
                cand = os.path.join(UPLOADS_DIR, os.path.basename(lec_url.split("?")[0]))
                if os.path.isfile(cand):
                    local_path = cand
            if not local_path and not lec_url.startswith(("http://", "https://")):
                att = conn.execute(
                    "SELECT file_path FROM attachments WHERE lecture_id = ? AND file_type = 'audio' ORDER BY id DESC LIMIT 1",
                    (lecture_id,),
                ).fetchone()
                if att and att["file_path"]:
                    cand = os.path.join(UPLOADS_DIR, os.path.basename(att["file_path"]))
                    if os.path.isfile(cand):
                        local_path = cand

            if local_path:
                import mimetypes
                temp_path = local_path
                mime_type = mimetypes.guess_type(local_path)[0] or "audio/mpeg"
            else:
                import glob
                import yt_dlp

                temp_base = os.path.join(UPLOADS_DIR, f"gem_{uuid.uuid4().hex[:8]}")
                ydl_opts = {
                    "format": "bestaudio/best",
                    "outtmpl": f"{temp_base}.%(ext)s",
                    "quiet": True,
                    "no_warnings": True,
                }
                try:
                    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                        ydl.download([lec["url"]])
                    matches = glob.glob(f"{temp_base}.*")
                    if not matches:
                        raise ValueError("Could not download audio from YouTube.")
                    temp_path = matches[0]
                    is_temp_upload = True
                    mime_type = "audio/webm" if temp_path.endswith(".webm") else "audio/mp4"
                except Exception as dl_exc:
                    raise ValueError(
                        f"Could not fetch audio from YouTube ({str(dl_exc)[:180]}). "
                        "Upload a local audio/video file instead."
                    ) from dl_exc

        spoken_lang, segments = transcribe_with_gemini(
            gemini_cfg, temp_path, mime_type=mime_type
        )

        conn.execute(
            "DELETE FROM transcript_segments WHERE lecture_id = ?", (lecture_id,)
        )
        for seg in segments:
            conn.execute(
                """
                INSERT INTO transcript_segments (
                    lecture_id, seq_index, start_seconds, duration_seconds,
                    timestamp_str, text
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    lecture_id,
                    seg["seq_index"],
                    seg["start_seconds"],
                    seg["duration_seconds"],
                    seg["timestamp_str"],
                    seg["text"],
                ),
            )
        conn.execute(
            """
            UPDATE lectures
            SET status = 'transcript_ready', spoken_language = ?, error_message = '', updated_at = ?
            WHERE id = ?
            """,
            (spoken_lang, utc_now(), lecture_id),
        )
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        return jsonify(
            {
                "spoken_language": spoken_lang,
                "transcript": [row_to_dict(r) for r in rows],
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        if is_temp_upload and temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass
        conn.close()


def _extract_image_text_ocr(conn, image_path: str) -> str:
    """Extract text from uploaded Personal Notes image via OCR.Space API or Gemini Vision fallback."""
    import base64
    import mimetypes
    import requests as req

    if not os.path.isfile(image_path):
        return ""
    choice = conn.execute("SELECT value FROM settings WHERE key = 'image_reading'").fetchone()
    if choice and choice["value"] == "0":
        return ""  # The learner keeps photos of their notes on this computer.

    ocr_key = os.environ.get("OCR_SPACE_API_KEY", "").strip()
    if ocr_key:
        try:
            with open(image_path, "rb") as f:
                resp = req.post(
                    "https://api.ocr.space/parse/image",
                    files={"file": f},
                    data={"apikey": ocr_key, "OCREngine": "2", "language": "eng"},
                    timeout=30,
                )
            if resp.ok:
                parsed = resp.json().get("ParsedResults") or []
                text = "\n".join((p.get("ParsedText") or "").strip() for p in parsed).strip()
                if text:
                    return text[:10000]
        except Exception:
            pass

    # Fallback: Gemini Vision using configured Gemini API key (if available)
    try:
        settings = get_settings_dict(conn)
        gem = settings.get("providers", {}).get("gemini", {})
        gem_key = (gem.get("api_key") or os.environ.get("GEMINI_API_KEY") or "").strip()
        if gem_key:
            gem_model = (gem.get("model") or "gemini-2.5-flash").strip().removeprefix("models/")
            mime = mimetypes.guess_type(image_path)[0] or "image/jpeg"
            with open(image_path, "rb") as f:
                b64 = base64.b64encode(f.read()).decode("ascii")
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{gem_model}:generateContent"
            resp = req.post(
                url,
                headers={"x-goog-api-key": gem_key},
                json={
                    "contents": [
                        {
                            "parts": [
                                {"text": "Extract ALL handwritten or printed text from this study note image faithfully (preserve Arabic/Urdu/English script as written). Output only the extracted text."},
                                {"inline_data": {"mime_type": mime, "data": b64}},
                            ]
                        }
                    ]
                },
                timeout=45,
            )
            if resp.ok:
                cands = resp.json().get("candidates") or []
                if cands:
                    parts = (cands[0].get("content") or {}).get("parts") or []
                    txt = "\n".join(p.get("text", "") for p in parts if p.get("text")).strip()
                    if txt:
                        return txt[:10000]
    except Exception:
        pass
    return ""


def _build_personal_and_reference_context(conn, lecture_id: int):
    note = conn.execute(
        "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
    ).fetchone()
    personal_parts = []
    if note:
        if note["personal_markdown"]:
            personal_parts.append(f"Personal Notes:\n{note['personal_markdown']}")
        if note["personal_explanations"]:
            personal_parts.append(f"Personal Explanations:\n{note['personal_explanations']}")
        if note["personal_questions"]:
            personal_parts.append(f"Learner Questions:\n{note['personal_questions']}")
        if note["personal_corrections"]:
            personal_parts.append(f"Learner Corrections:\n{note['personal_corrections']}")
        try:
            hl = json.loads(note["highlights_json"] or "[]")
            if hl:
                hl_lines = [f"- {h.get('text', '')}" for h in hl if h.get("text")]
                if hl_lines:
                    personal_parts.append("Highlighted Concepts:\n" + "\n".join(hl_lines))
        except Exception:
            pass

    attachments = conn.execute(
        "SELECT * FROM attachments WHERE lecture_id = ? ORDER BY created_at DESC",
        (lecture_id,),
    ).fetchall()
    ref_parts = []
    total_pdf_chars = 0
    for att in attachments:
        if att["file_type"] == "pdf" and att["file_path"]:
            pdf_path = os.path.join(UPLOADS_DIR, att["file_path"])
            if os.path.exists(pdf_path) and total_pdf_chars < 20000:
                try:
                    from pypdf import PdfReader

                    reader = PdfReader(pdf_path)
                    extracted = []
                    for page in reader.pages[:15]:
                        txt = (page.extract_text() or "").strip()
                        if txt:
                            extracted.append(txt)
                        if sum(len(x) for x in extracted) > 10000:
                            break
                    joined = "\n".join(extracted)[:10000]
                    if joined:
                        total_pdf_chars += len(joined)
                        ref_parts.append(f"[PDF: {att['title']}]\n{joined}")
                    else:
                        ref_parts.append(f"[PDF Attached: {att['title']}] (no extractable text)")
                except Exception:
                    ref_parts.append(f"[PDF Attached: {att['title']}]")
        elif att["file_type"] in ("image", "reference") and att["file_path"] and att["file_path"].lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
            img_path = os.path.join(UPLOADS_DIR, os.path.basename(att["file_path"]))
            ocr_txt = _extract_image_text_ocr(conn, img_path)
            if ocr_txt:
                ref_parts.append(f"[Personal Note Image OCR: {att['title']}]\n{ocr_txt}")
            else:
                ref_parts.append(f"[Image Attached: {att['title']}] (configure OCR_SPACE_API_KEY or Gemini API key to extract text)")
        else:
            ref_parts.append(f"[{att['file_type'].upper()}: {att['title']}] -> {att['url']}")

    return "\n\n".join(personal_parts), "\n\n".join(ref_parts)


def _build_intelligence_context(lec) -> str:
    """Format saved Transcript Intelligence (chapters, summary, entities, key phrases, topics) for AI notes."""
    try:
        raw = lec["intelligence_json"] if "intelligence_json" in lec.keys() else "{}"
        intel = json.loads(raw or "{}")
        if not isinstance(intel, dict) or not intel:
            return ""
    except Exception:
        return ""

    parts = []
    if intel.get("summary"):
        parts.append(f"Summary:\n{str(intel['summary'])[:1200]}")
    chapters = intel.get("chapters") or []
    if chapters:
        ch_lines = []
        for ch in chapters[:15]:
            s = int(float(ch.get("start") or 0))
            ts = f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"
            ch_lines.append(f"- [{ts}] {ch.get('headline') or ch.get('gist') or ''}: {ch.get('summary') or ''}")
        parts.append("Chapters / Outline:\n" + "\n".join(ch_lines))
    entities = intel.get("entities") or []
    if entities:
        ent_str = ", ".join(f"{e.get('text')} ({e.get('entityType')})" for e in entities[:25] if e.get("text"))
        if ent_str:
            parts.append(f"Detected Entities (people/places/books/terms): {ent_str}")
    phrases = intel.get("keyPhrases") or []
    if phrases:
        kp_str = ", ".join(str(p.get("text")) for p in phrases[:20] if p.get("text"))
        if kp_str:
            parts.append(f"Key Phrases: {kp_str}")
    topics = (intel.get("topics") or {}).get("summary") or {}
    if isinstance(topics, dict) and topics:
        t_str = ", ".join(str(k) for k in list(topics.keys())[:10])
        parts.append(f"Topics: {t_str}")

    if not parts:
        return ""
    return "Transcript Intelligence (from Transcriptr Studio — use as structural guide alongside the transcript):\n" + "\n\n".join(parts)


@app.route("/api/lectures/<int:lecture_id>/generate-notes", methods=["POST"])
def generate_notes_route(lecture_id: int):
    data = request.get_json(silent=True) or {}
    include_personal = bool(data.get("include_personal_context", True))
    use_predefined_prompt = bool(data.get("use_predefined_prompt", True))
    verify_with_mcp = bool(data.get("verify_with_mcp", True))
    use_intelligence = bool(data.get("use_intelligence", True))
    use_structured_formatter = bool(data.get("use_structured_formatter", True))
    custom_instructions = (data.get("custom_instructions") or "").strip()
    conn = get_connection()
    linked_text = ""
    if data.get("use_linked_resources", True):
        link_conn = get_connection()
        try:
            row = link_conn.execute("SELECT course FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
            words = " ".join(
                r["text"] for r in link_conn.execute(
                    "SELECT text FROM transcript_segments WHERE lecture_id = ?", (lecture_id,)
                ).fetchall()
            )
            if row:
                linked_text = build_linked_context(link_conn, lecture_id, row["course"], words)
        finally:
            link_conn.close()

    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        output_language = (
            data.get("output_language") or lec["output_language"] or "English"
        ).strip()

        segments = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        if not segments:
            return jsonify(
                {"error": "No transcript segments found. Extract transcript first."}
            ), 400

        personal_ctx, ref_ctx = ("", "")
        if include_personal:
            personal_ctx, ref_ctx = _build_personal_and_reference_context(conn, lecture_id)
        if use_intelligence:
            intel_ctx = _build_intelligence_context(lec)
            if intel_ctx:
                ref_ctx = f"{ref_ctx}\n\n{intel_ctx}".strip() if ref_ctx else intel_ctx

        provider_key, provider_cfg = get_active_provider_config(conn)
        settings = get_settings_dict(conn)
        verified_islamic_ctx = ""
        if verify_with_mcp:
            try:
                mcp_feats = settings.get("mcp_features", {})
                # Two-Pass: reuse saved verified_refs_json if enabled & available; only call MCPs fresh otherwise
                rep = {}
                if mcp_feats.get("use_cached_evidence", True):
                    try:
                        cached_raw = lec["verified_refs_json"] if "verified_refs_json" in lec.keys() else "{}"
                        cached = json.loads(cached_raw or "{}")
                        if isinstance(cached, dict) and (cached.get("quran") or cached.get("hadith") or cached.get("salaf_tafsir")):
                            rep = cached
                    except Exception:
                        rep = {}

                if not rep:
                    tx_text = "\n".join(s["text"] for s in segments)
                    qaf_key = ""
                    for srv in settings.get("mcp_servers", []):
                        if _is_qaf_address(srv.get("url")) and srv.get("api_key"):
                            qaf_key = srv["api_key"]
                            break
                    rep = cross_check_notes(
                        notes_markdown=tx_text,
                        provider_key=provider_key,
                        provider_cfg=provider_cfg,
                        qaf_api_key=qaf_key,
                        mcp_servers=settings.get("mcp_servers", []),
                        mcp_rpc_fn=_mcp_rpc,
                        mcp_features=mcp_feats,
                    )
                    conn.execute(
                        "UPDATE lectures SET verified_refs_json = ?, updated_at = ? WHERE id = ?",
                        (json.dumps(rep, ensure_ascii=False), utc_now(), lecture_id),
                    )
                    conn.commit()

                v_lines = []
                for q in rep.get("quran", []):
                    if q.get("include") is False:
                        continue
                    tafsir_list = q.get("tafsirs") or []
                    tafsir_str = " || ".join(f"[{t.get('source')}] {t.get('text', '')[:320]}" for t in tafsir_list) or q.get("tafsir_summary", "")
                    asbab = (q.get("asbab_nuzul") or "").strip()
                    v_lines.append(
                        f"- Quran {q.get('reference')} [{q.get('status')}]: "
                        f"Arabic: {q.get('verified_arabic')} | Translation: {q.get('verified_translation')} | "
                        + (f"Asbab al-Nuzul: {asbab} | " if asbab else "")
                        + f"Tafsirs: {tafsir_str}"
                    )
                for h in rep.get("hadith", []):
                    if h.get("include") is False:
                        continue
                    grade = h.get("grading") or "Unverified"
                    scholar = h.get("grading_scholar") or ""
                    grade_str = f"{grade} ({scholar})" if scholar else grade
                    v_lines.append(
                        f"- Hadith ({h.get('reference')}) [{h.get('status')}] | Grading: {grade_str} | "
                        f"Source: {h.get('source_title')}: {h.get('verified_text', '')[:420]}"
                    )
                for s_item in rep.get("salaf_tafsir", []):
                    if s_item.get("include") is False:
                        continue
                    v_lines.append(
                        f"- Classical Book/Salaf ({s_item.get('reference')}) [{s_item.get('status')}] | "
                        f"Source: {s_item.get('source_title')}: {s_item.get('verified_text', '')[:420]}"
                    )
                verified_islamic_ctx = "\n".join(v_lines)
            except Exception:
                verified_islamic_ctx = ""

        conn.execute(
            "UPDATE lectures SET status = 'generating_notes', output_language = ?, updated_at = ? WHERE id = ?",
            (output_language, utc_now(), lecture_id),
        )
        conn.commit()

        try:
            structured_json_str = ""
            if use_structured_formatter:
                try:
                    structured_obj, notes_md, short_summary = generate_structured_study_notes(
                        linked_context=linked_text,
                        lecture_title=lec["title"],
                        segments=[row_to_dict(s) for s in segments],
                        output_language=output_language,
                        provider_key=provider_key,
                        provider_cfg=provider_cfg,
                        personal_context=personal_ctx,
                        reference_context=ref_ctx,
                        custom_instructions=custom_instructions,
                        verified_islamic_context=verified_islamic_ctx,
                        custom_system_prompt=(
                            settings["detailed_prompt_template"]
                            if use_predefined_prompt
                            and settings["detailed_prompt_template"].replace("\r\n", "\n").strip()
                            != EXPERT_NOTE_SYSTEM_PROMPT.strip()
                            else ""
                        ),
                        custom_lang_rules=settings.get("lang_rules", {}),
                        note_prefs=settings.get("note_prefs", {}),
                    )
                    structured_json_str = json.dumps(structured_obj, ensure_ascii=False)
                except Exception as structured_exc:
                    # Graceful fallback to standard Markdown generator if provider fails JSON mode
                    app.logger.warning("Structured notes failed: %s", structured_exc)
                    notes_md, short_summary = generate_study_notes(
                        linked_context=linked_text,
                        lecture_title=lec["title"],
                        segments=[row_to_dict(s) for s in segments],
                        output_language=output_language,
                        provider_key=provider_key,
                        provider_cfg=provider_cfg,
                        personal_context=personal_ctx,
                        reference_context=ref_ctx,
                        use_predefined_prompt=use_predefined_prompt,
                        custom_instructions=custom_instructions,
                        custom_system_prompt=settings.get("detailed_prompt_template", ""),
                        verified_islamic_context=verified_islamic_ctx,
                        custom_lang_rules=settings.get("lang_rules", {}),
                        note_prefs=settings.get("note_prefs", {}),
                    )
                    structured_json_str = ""
                    notes_md = (
                        "> **Note:** The structured format could not be generated, "
                        "so these notes are in plain Markdown.\n\n" + notes_md
                    )
            else:
                notes_md, short_summary = generate_study_notes(
                    linked_context=linked_text,
                    lecture_title=lec["title"],
                    segments=[row_to_dict(s) for s in segments],
                    output_language=output_language,
                    provider_key=provider_key,
                    provider_cfg=provider_cfg,
                    personal_context=personal_ctx,
                    reference_context=ref_ctx,
                    use_predefined_prompt=use_predefined_prompt,
                    custom_instructions=custom_instructions,
                    custom_system_prompt=settings.get("detailed_prompt_template", ""),
                    verified_islamic_context=verified_islamic_ctx,
                    custom_lang_rules=settings.get("lang_rules", {}),
                    note_prefs=settings.get("note_prefs", {}),
                )
            now = utc_now()
            conn.execute(
                """
                UPDATE notes
                SET ai_markdown = ?, structured_notes_json = ?, short_summary = ?, ai_provider = ?, ai_model = ?, updated_at = ?
                WHERE lecture_id = ?
                """,
                (
                    notes_md,
                    structured_json_str,
                    short_summary,
                    provider_key,
                    provider_cfg.get("model", ""),
                    now,
                    lecture_id,
                ),
            )
            conn.execute(
                "UPDATE lectures SET status = 'notes_ready', error_message = '', updated_at = ? WHERE id = ?",
                (now, lecture_id),
            )
            conn.execute(
                """
                INSERT INTO revision_history (lecture_id, activity_type, details, duration_minutes, created_at)
                VALUES (?, 'note_generated', ?, 5, ?)
                """,
                (lecture_id, f"Generated {output_language} study notes", now),
            )
            conn.commit()

            updated_note = conn.execute(
                "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
            ).fetchone()
            return jsonify({"notes": row_to_dict(updated_note), "status": "notes_ready"})
        except Exception as exc:
            conn.execute(
                "UPDATE lectures SET status = 'notes_error', error_message = ?, updated_at = ? WHERE id = ?",
                (str(exc), utc_now(), lecture_id),
            )
            conn.commit()
            return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/generate-concise-notes", methods=["POST"])
def generate_concise_notes_route(lecture_id: int):
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    linked_text = ""
    if data.get("use_linked_resources", True):
        link_conn = get_connection()
        try:
            row = link_conn.execute("SELECT course FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
            words = " ".join(
                r["text"] for r in link_conn.execute(
                    "SELECT text FROM transcript_segments WHERE lecture_id = ?", (lecture_id,)
                ).fetchall()
            )
            if row:
                linked_text = build_linked_context(link_conn, lecture_id, row["course"], words)
        finally:
            link_conn.close()

    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        output_language = (
            data.get("output_language") or lec["output_language"] or "English"
        ).strip()

        segments = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        if not segments:
            return jsonify(
                {"error": "No transcript segments found. Extract transcript first."}
            ), 400

        existing_note = conn.execute(
            "SELECT ai_markdown FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        detailed_md = existing_note["ai_markdown"] if existing_note else ""

        provider_key, provider_cfg = get_active_provider_config(conn)
        settings = get_settings_dict(conn)
        concise_md = generate_concise_notes(
            linked_context=linked_text,
            lecture_title=lec["title"],
            segments=[row_to_dict(s) for s in segments],
            output_language=output_language,
            provider_key=provider_key,
            provider_cfg=provider_cfg,
            detailed_notes=detailed_md,
            custom_system_prompt=settings.get("concise_prompt_template", ""),
            custom_lang_rules=settings.get("lang_rules", {}),
            note_prefs=settings.get("note_prefs", {}),
        )
        now = utc_now()
        conn.execute(
            "UPDATE notes SET concise_markdown = ?, updated_at = ? WHERE lecture_id = ?",
            (concise_md, now, lecture_id),
        )
        conn.execute(
            """
            INSERT INTO revision_history (lecture_id, activity_type, details, duration_minutes, created_at)
            VALUES (?, 'note_generated', ?, 3, ?)
            """,
            (lecture_id, f"Generated {output_language} concise revision notes", now),
        )
        conn.commit()
        updated_note = conn.execute(
            "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        return jsonify({"notes": row_to_dict(updated_note)})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()




@app.route("/api/lectures/<int:lecture_id>/notes", methods=["PUT"])
def save_personal_notes(lecture_id: int):
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        now = utc_now()
        existing = conn.execute(
            "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        if not existing:
            conn.execute(
                "INSERT INTO notes (lecture_id, updated_at) VALUES (?, ?)",
                (lecture_id, now),
            )

        fields = {}
        for k in (
            "ai_markdown",
            "concise_markdown",
            "short_summary",
            "personal_markdown",
            "personal_explanations",
            "personal_questions",
            "personal_corrections",
        ):
            if k in data:
                fields[k] = data[k]
        if "highlights" in data:
            fields["highlights_json"] = json.dumps(data["highlights"])
        if "linked_lecture_ids" in data:
            fields["linked_lecture_ids_json"] = json.dumps(data["linked_lecture_ids"])

        if fields:
            fields["updated_at"] = now
            set_clause = ", ".join(f"{k} = ?" for k in fields)
            conn.execute(
                f"UPDATE notes SET {set_clause} WHERE lecture_id = ?",
                list(fields.values()) + [lecture_id],
            )
            conn.execute(
                "UPDATE lectures SET updated_at = ? WHERE id = ?", (now, lecture_id)
            )
            conn.commit()

        row = conn.execute(
            "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        out = row_to_dict(row)
        out["highlights"] = json.loads(out.get("highlights_json") or "[]")
        out["linked_lecture_ids"] = json.loads(out.get("linked_lecture_ids_json") or "[]")
        return jsonify(out)
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/notes", methods=["DELETE"])
def clear_ai_notes(lecture_id: int):
    """Clear AI-generated notes (detailed, concise, or all) while preserving personal notes."""
    fmt = (request.args.get("format") or "detailed").strip().lower()
    if fmt not in ("detailed", "concise", "all"):
        return jsonify({"error": "Invalid format. Use detailed, concise, or all."}), 400
    conn = get_connection()
    try:
        lecture = conn.execute(
            "SELECT id, status FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        if not lecture:
            return jsonify({"error": "Lecture not found."}), 404
        existing = conn.execute(
            "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        now = utc_now()
        if not existing:
            return jsonify({"notes": None, "status": lecture["status"]})

        updates = {"updated_at": now}
        if fmt in ("detailed", "all"):
            updates["ai_markdown"] = ""
            updates["structured_notes_json"] = ""
            updates["short_summary"] = ""
        if fmt in ("concise", "all"):
            updates["concise_markdown"] = ""

        # Reset provider metadata only when both detailed & concise AI notes are now empty
        next_ai = updates.get("ai_markdown", existing["ai_markdown"] or "")
        next_concise = updates.get("concise_markdown", existing["concise_markdown"] or "")
        if not next_ai and not next_concise:
            updates["ai_provider"] = ""
            updates["ai_model"] = ""

        set_clause = ", ".join(f"{k} = ?" for k in updates)
        conn.execute(
            f"UPDATE notes SET {set_clause} WHERE lecture_id = ?",
            list(updates.values()) + [lecture_id],
        )

        new_status = lecture["status"]
        if not next_ai and not next_concise and lecture["status"] == "notes_ready":
            has_transcript = conn.execute(
                "SELECT 1 FROM transcript_segments WHERE lecture_id = ? LIMIT 1",
                (lecture_id,),
            ).fetchone()
            new_status = "transcribed" if has_transcript else "pending"

        conn.execute(
            "UPDATE lectures SET status = ?, updated_at = ? WHERE id = ?",
            (new_status, now, lecture_id),
        )
        conn.commit()

        row = conn.execute("SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)).fetchone()
        out = row_to_dict(row)
        out["highlights"] = json.loads(out.get("highlights_json") or "[]")
        out["linked_lecture_ids"] = json.loads(out.get("linked_lecture_ids_json") or "[]")
        return jsonify({"notes": out, "status": new_status})
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/attachments", methods=["POST"])
def add_attachment(lecture_id: int):
    conn = get_connection()
    try:
        if not conn.execute("SELECT id FROM lectures WHERE id = ?", (lecture_id,)).fetchone():
            return jsonify({"error": "Lecture not found."}), 404
        now = utc_now()
        if request.content_type and "multipart/form-data" in request.content_type:
            file = request.files.get("file")
            if not file or not file.filename:
                return jsonify({"error": "No file uploaded."}), 400
            ext = os.path.splitext(file.filename)[1].lower()
            if ext not in _ALLOWED_UPLOAD_EXTS:
                return jsonify({"error": f"File type '{ext or 'unknown'}' is not allowed."}), 400
            safe_name = _safe_upload_name(file.filename)
            save_path = os.path.join(UPLOADS_DIR, safe_name)
            file.save(save_path)
            if ext in _ALLOWED_AUDIO_VIDEO_EXTS:
                ftype = "audio"
            elif ext in _ALLOWED_IMAGE_EXTS:
                ftype = "image"
            else:
                ftype = "pdf"
            title = request.form.get("title") or file.filename
            cur = conn.execute(
                """
                INSERT INTO attachments (lecture_id, title, file_type, file_path, url, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (lecture_id, title, ftype, safe_name, f"/api/uploads/{safe_name}", now),
            )
        else:
            data = request.get_json(silent=True) or {}
            title = (data.get("title") or "").strip()
            url = (data.get("url") or "").strip()
            ftype = (data.get("file_type") or "reference").strip()
            if not title or not url:
                return jsonify({"error": "Title and URL are required."}), 400
            if urllib.parse.urlparse(url).scheme.lower() not in ("http", "https", ""):
                return jsonify({"error": "Only http/https URLs are allowed."}), 400
            cur = conn.execute(
                """
                INSERT INTO attachments (lecture_id, title, file_type, file_path, url, created_at)
                VALUES (?, ?, ?, '', ?, ?)
                """,
                (lecture_id, title, ftype, url, now),
            )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM attachments WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
        return jsonify(row_to_dict(row)), 201
    finally:
        conn.close()


@app.route("/api/attachments/<int:att_id>", methods=["DELETE"])
def delete_attachment(att_id: int):
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM attachments WHERE id = ?", (att_id,)
        ).fetchone()
        if row and row["file_path"]:
            full_path = os.path.join(UPLOADS_DIR, row["file_path"])
            if os.path.exists(full_path):
                try:
                    os.remove(full_path)
                except Exception:
                    pass
        conn.execute("DELETE FROM attachments WHERE id = ?", (att_id,))
        conn.commit()
        return jsonify({"deleted": True})
    finally:
        conn.close()


@app.route("/api/uploads/<path:filename>", methods=["GET"])
def serve_upload(filename: str):
    norm = filename.replace("\\", "/").lstrip("/")
    if norm.startswith("shamela4/") or "/../" in f"/{norm}/":
        return jsonify({"error": "Access denied."}), 403
    ext = os.path.splitext(norm)[1].lower()
    inline_safe = ext in (".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp3", ".wav", ".m4a", ".ogg", ".opus", ".aac", ".flac", ".mp4", ".webm", ".mkv")
    resp = send_from_directory(UPLOADS_DIR, filename, as_attachment=not inline_safe)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


def _format_sub_time(seconds: float, sep: str = ",") -> str:
    total_ms = max(0, int(round(seconds * 1000)))
    ms = total_ms % 1000
    total_secs = total_ms // 1000
    hrs = total_secs // 3600
    mins = (total_secs % 3600) // 60
    secs = total_secs % 60
    return f"{hrs:02d}:{mins:02d}:{secs:02d}{sep}{ms:03d}"


def _build_srt(segments) -> str:
    if not segments:
        return ""
    blocks = []
    for idx, s in enumerate(segments, 1):
        start = float(s["start_seconds"] or 0)
        dur = max(1.0, float(s["duration_seconds"] or 3.0))
        spk = (s["speaker"] or "").strip() if "speaker" in s.keys() else ""
        prefix = f"[Speaker {spk}] " if spk else ""
        blocks.append(
            f"{idx}\n{_format_sub_time(start, ',')} --> {_format_sub_time(start + dur, ',')}\n{prefix}{(s['text'] or '').strip()}\n"
        )
    return "\n".join(blocks)


def _build_vtt(segments) -> str:
    if not segments:
        return "WEBVTT\n"
    blocks = ["WEBVTT\n"]
    for s in segments:
        start = float(s["start_seconds"] or 0)
        dur = max(1.0, float(s["duration_seconds"] or 3.0))
        spk = (s["speaker"] or "").strip() if "speaker" in s.keys() else ""
        prefix = f"[Speaker {spk}] " if spk else ""
        blocks.append(
            f"{_format_sub_time(start, '.')} --> {_format_sub_time(start + dur, '.')}\n{prefix}{(s['text'] or '').strip()}\n"
        )
    return "\n".join(blocks)


def _build_txt_transcript(lec, segments) -> str:
    lines = [
        f"Title: {lec['title']}",
        f"Subject: {lec['subject']} | Course: {lec['course']}",
        f"Source: {lec['url']}",
        "=" * 60,
        "",
    ]
    for s in segments:
        spk = (s["speaker"] or "").strip() if "speaker" in s.keys() else ""
        spk_tag = f"[Speaker {spk}] " if spk else ""
        lines.append(f"[{s['timestamp_str']}] {spk_tag}{(s['text'] or '').strip()}")
    return "\n".join(lines)


def _build_md_transcript(segments) -> str:
    if not segments:
        return ""
    lines = ["## Full Transcript", ""]
    for s in segments:
        spk = (s["speaker"] or "").strip() if "speaker" in s.keys() else ""
        spk_tag = f"**Speaker {spk}:** " if spk else ""
        text = (s["text"] or "").strip()
        ts = (s["timestamp_str"] or "").strip()
        if ts:
            lines.append(f"- **[{ts}]** {spk_tag}{text}")
        else:
            lines.append(f"- {spk_tag}{text}")
    return "\n".join(lines)


def _build_csv_transcript(segments) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["index", "timestamp", "start_seconds", "duration_seconds", "speaker", "text"])
    for idx, s in enumerate(segments, 1):
        txt = (s["text"] or "").strip()
        if txt and txt[0] in ("=", "+", "-", "@"):
            txt = "'" + txt
        spk = (s["speaker"] or "").strip() if "speaker" in s.keys() else ""
        writer.writerow([idx, s["timestamp_str"], round(float(s["start_seconds"] or 0), 2), round(float(s["duration_seconds"] or 0), 2), spk, txt])
    return buf.getvalue()


@app.route("/api/lectures/<int:lecture_id>/export", methods=["GET"])
def export_lecture(lecture_id: int):
    fmt = (request.args.get("format") or "md").strip().lower()
    conn = get_connection()
    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        note = conn.execute(
            "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        segments = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        flashcards = conn.execute(
            "SELECT front, back, topic FROM flashcards WHERE lecture_id = ? ORDER BY id ASC",
            (lecture_id,),
        ).fetchall()

        slug = sanitize_filename_slug(lec["title"])

        md_parts = [
            f"<!-- Subject: {lec['subject']} | Course: {lec['course']} | Source: {lec['url']} -->\n"
        ]
        if note and note["ai_markdown"]:
            md_parts.append(note["ai_markdown"])
        else:
            md_parts.append(f"# {lec['title']}\n\nNo AI notes generated yet.")

        if note and note["concise_markdown"]:
            md_parts.append("\n\n---\n\n" + note["concise_markdown"])

        if note and note["personal_markdown"]:
            md_parts.append("\n\n---\n\n## Personal Notes\n\n" + note["personal_markdown"])
        if note and note["personal_explanations"]:
            md_parts.append("\n\n### Personal Explanations\n\n" + note["personal_explanations"])
        if note and note["personal_questions"]:
            md_parts.append("\n\n### Personal Questions\n\n" + note["personal_questions"])
        if note and note["personal_corrections"]:
            md_parts.append("\n\n### Corrections & Errata\n\n" + note["personal_corrections"])
        if segments:
            md_parts.append("\n\n---\n\n" + _build_md_transcript(segments))

        md_content = "\n".join(md_parts)

        if fmt == "txt":
            content = _build_txt_transcript(lec, segments)
            return Response(
                content,
                mimetype="text/plain; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{slug}_transcript.txt"'},
            )
        if fmt == "srt":
            return Response(
                _build_srt(segments),
                mimetype="application/x-subrip; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{slug}.srt"'},
            )
        if fmt == "vtt":
            return Response(
                _build_vtt(segments),
                mimetype="text/vtt; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{slug}.vtt"'},
            )
        if fmt == "csv":
            return Response(
                _build_csv_transcript(segments),
                mimetype="text/csv; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{slug}_transcript.csv"'},
            )
        if fmt == "json":
            lec_dict = row_to_dict(lec)
            try:
                intel = json.loads(lec_dict.get("intelligence_json") or "{}")
            except Exception:
                intel = {}
            bundle = {
                "exported_at": utc_now(),
                "lecture": lec_dict,
                "notes": row_to_dict(note) if note else {},
                "transcript": [row_to_dict(s) for s in segments],
                "intelligence": intel,
                "flashcards": [row_to_dict(f) for f in flashcards],
            }
            return Response(
                json.dumps(bundle, ensure_ascii=False, indent=2),
                mimetype="application/json; charset=utf-8",
                headers={"Content-Disposition": f'attachment; filename="{slug}.json"'},
            )
        if fmt == "zip":
            lec_dict = row_to_dict(lec)
            try:
                intel = json.loads(lec_dict.get("intelligence_json") or "{}")
            except Exception:
                intel = {}
            mem = io.BytesIO()
            with zipfile.ZipFile(mem, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
                zf.writestr(f"{slug}_notes.md", md_content)
                if note and note["concise_markdown"]:
                    zf.writestr(f"{slug}_concise_revision.md", note["concise_markdown"])
                if segments:
                    zf.writestr(f"{slug}_transcript.txt", _build_txt_transcript(lec, segments))
                    zf.writestr(f"{slug}.srt", _build_srt(segments))
                    zf.writestr(f"{slug}.vtt", _build_vtt(segments))
                    zf.writestr(f"{slug}_transcript.csv", _build_csv_transcript(segments))
                if intel:
                    zf.writestr(f"{slug}_intelligence.json", json.dumps(intel, ensure_ascii=False, indent=2))
                zf.writestr(
                    f"{slug}.json",
                    json.dumps(
                        {
                            "exported_at": utc_now(),
                            "lecture": lec_dict,
                            "notes": row_to_dict(note) if note else {},
                            "transcript": [row_to_dict(s) for s in segments],
                            "intelligence": intel,
                            "flashcards": [row_to_dict(f) for f in flashcards],
                        },
                        ensure_ascii=False,
                        indent=2,
                    ),
                )
            mem.seek(0)
            return Response(
                mem.getvalue(),
                mimetype="application/zip",
                headers={"Content-Disposition": f'attachment; filename="{slug}_bundle.zip"'},
            )

        filename = f"{slug}.md"
        return Response(
            md_content,
            mimetype="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/analyze-intelligence", methods=["POST"])
def analyze_intelligence_route(lecture_id: int):
    conn = get_connection()
    try:
        lec = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404
        segments = [
            row_to_dict(r)
            for r in conn.execute(
                "SELECT timestamp_str, text FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
                (lecture_id,),
            ).fetchall()
        ]
        if not segments:
            return jsonify({"error": "Extract or add a transcript before running intelligence analysis."}), 400
        provider_key, provider_cfg = get_active_provider_config(conn)
        intel = analyze_transcript_intelligence(
            lecture_title=lec["title"],
            transcript_segments=segments,
            output_language=lec["output_language"] or "English",
            provider_key=provider_key,
            provider_cfg=provider_cfg,
        )
        conn.execute(
            "UPDATE lectures SET intelligence_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(intel, ensure_ascii=False), utc_now(), lecture_id),
        )
        conn.commit()
        return jsonify({"intelligence": intel})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/quiz/generate", methods=["POST"])
def generate_quiz_route(lecture_id: int):
    data = request.get_json(silent=True) or {}
    count = int(data.get("count") or 8)
    conn = get_connection()
    try:
        lec = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404
        note = conn.execute("SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)).fetchone()
        segments = conn.execute(
            "SELECT timestamp_str, text FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()

        context_parts = []
        if note and note["ai_markdown"]:
            context_parts.append(note["ai_markdown"])
        if segments:
            context_parts.append(
                "\n".join(f"[{s['timestamp_str']}] {s['text']}" for s in segments)
            )
        context_text = "\n\n---\n\n".join(context_parts).strip()
        if not context_text:
            return jsonify({"error": "Generate notes or extract a transcript before starting a quiz."}), 400

        provider_key, provider_cfg = get_active_provider_config(conn)
        questions = generate_mcq_quiz(
            lecture_title=lec["title"],
            context_text=context_text,
            output_language=lec["output_language"] or "English",
            provider_key=provider_key,
            provider_cfg=provider_cfg,
            count=count,
        )
        return jsonify({"questions": questions, "lecture_id": lecture_id})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


def _chat_context(conn, lecture_id: int, data: Dict[str, Any]) -> Dict[str, Any]:
    """Everything the tutor needs to answer, or a ValueError the learner can act on."""
    question = str(data.get("question") or "").strip()
    if not question:
        raise ValueError("Please enter a question.")
    lec = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
    if not lec:
        raise LookupError("Lecture not found.")
    note = conn.execute("SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)).fetchone()
    segments = [
        row_to_dict(r)
        for r in conn.execute(
            "SELECT timestamp_str, text FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
    ]
    if not segments and not (note and note["ai_markdown"]):
        raise ValueError("Add a transcript or generate notes before asking questions.")

    personal_parts = []
    if note:
        for col in ("personal_markdown", "personal_explanations", "personal_questions", "personal_corrections"):
            val = (note[col] or "").strip()
            if val:
                personal_parts.append(val)

    provider_key, provider_cfg = get_active_provider_config(conn)
    return {
        "lecture_title": lec["title"],
        "transcript_segments": segments,
        "notes_markdown": (note["ai_markdown"] if note else "") or "",
        "personal_context": "\n\n".join(personal_parts),
        "question": question,
        "history": data.get("history") or [],
        "output_language": lec["output_language"] or "English",
        "provider_key": provider_key,
        "provider_cfg": provider_cfg,
    }


@app.route("/api/lectures/<int:lecture_id>/chat", methods=["POST"])
def lecture_chat_route(lecture_id: int):
    conn = get_connection()
    try:
        context = _chat_context(conn, lecture_id, request.get_json(silent=True) or {})
        return jsonify({"answer": answer_lecture_question(**context)})
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ProviderError as exc:
        return jsonify(exc.to_dict()), 400
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/chat/stream", methods=["POST"])
def lecture_chat_stream_route(lecture_id: int):
    """The same answer, sent piece by piece. Closing the connection stops the request."""
    conn = get_connection()
    try:
        context = _chat_context(conn, lecture_id, request.get_json(silent=True) or {})
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()

    def events():
        def event(payload):
            return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"

        result = ChatResult()
        try:
            for text in stream_lecture_answer(result, **context):
                yield event({"text": text})
            yield event({"done": True, "model": result.model, "truncated": result.truncated})
        except ProviderError as exc:
            yield event(exc.to_dict())
        except Exception:
            app.logger.exception("lecture chat stream failed")
            yield event({"error": "The answer could not be finished.", "hint": "Try again."})

    return Response(events(), mimetype="text/event-stream", headers={"Cache-Control": "no-store"})


@app.route("/api/notes-library", methods=["GET"])
def notes_library():
    """Return ONLY lectures with generated AI/concise notes, plus deep full-text search snippets."""
    q = (request.args.get("q") or "").strip()
    q_low = q.lower()
    subject = (request.args.get("subject") or "").strip()
    course = (request.args.get("course") or "").strip()
    bookmarked = request.args.get("bookmarked") == "1"

    conn = get_connection()
    try:
        uid = _current_user_id(conn)
        sql = """
            SELECT l.id, l.title, l.subject, l.course, l.channel, l.is_bookmarked,
                   l.is_completed, l.output_language, l.updated_at,
                   n.ai_markdown, n.concise_markdown, n.personal_markdown, n.short_summary,
                   n.ai_provider, n.ai_model,
                   (SELECT COUNT(*) FROM flashcards fc WHERE fc.lecture_id = l.id) AS flashcard_count
            FROM lectures l
            JOIN notes n ON n.lecture_id = l.id
            WHERE COALESCE(l.user_id, 1) = ?
              AND (LENGTH(TRIM(COALESCE(n.ai_markdown, ''))) > 10
                   OR LENGTH(TRIM(COALESCE(n.concise_markdown, ''))) > 10)
        """
        params = [uid]
        if subject and subject != "All":
            sql += " AND l.subject = ?"
            params.append(subject)
        if course and course != "All":
            sql += " AND l.course = ?"
            params.append(course)
        if bookmarked:
            sql += " AND l.is_bookmarked = 1"
        sql += " ORDER BY l.updated_at DESC"

        rows = conn.execute(sql, params).fetchall()

        def _make_snippet(text: str, needle: str, radius: int = 85) -> str:
            low = text.lower()
            pos = low.find(needle)
            if pos < 0:
                return ""
            start = max(0, pos - radius)
            end = min(len(text), pos + len(needle) + radius)
            prefix = "..." if start > 0 else ""
            suffix = "..." if end < len(text) else ""
            return prefix + text[start:end].replace("\n", " ").strip() + suffix

        items = []
        subjects_set = set()
        courses_set = set()
        for r in rows:
            subjects_set.add(r["subject"] or "General")
            courses_set.add(r["course"] or "Uncategorized")
            ai_md = r["ai_markdown"] or ""
            conc_md = r["concise_markdown"] or ""
            pers_md = r["personal_markdown"] or ""
            snippets = []

            if q_low:
                title_hit = q_low in (r["title"] or "").lower()
                if q_low in ai_md.lower():
                    snippets.append({"source": "Detailed Note", "text": _make_snippet(ai_md, q_low)})
                if q_low in conc_md.lower():
                    snippets.append({"source": "Concise Note", "text": _make_snippet(conc_md, q_low)})
                if q_low in pers_md.lower():
                    snippets.append({"source": "Personal Note", "text": _make_snippet(pers_md, q_low)})
                tx_hits = conn.execute(
                    "SELECT timestamp_str, text FROM transcript_segments WHERE lecture_id = ? AND LOWER(text) LIKE ? LIMIT 3",
                    (r["id"], f"%{q_low}%"),
                ).fetchall()
                for t in tx_hits:
                    snippets.append(
                        {"source": f"Transcript [{t['timestamp_str']}]", "text": (t["text"] or "").strip()}
                    )
                if not title_hit and not snippets:
                    continue

            items.append(
                {
                    "id": r["id"],
                    "title": r["title"],
                    "subject": r["subject"] or "General",
                    "course": r["course"] or "Uncategorized",
                    "channel": r["channel"] or "",
                    "is_bookmarked": r["is_bookmarked"],
                    "is_completed": r["is_completed"],
                    "output_language": r["output_language"] or "English",
                    "has_detailed": len(ai_md.strip()) > 10,
                    "has_concise": len(conc_md.strip()) > 10,
                    "word_count": len(ai_md.split()),
                    "short_summary": (r["short_summary"] or ai_md[:220]).replace("\n", " ").strip(),
                    "ai_provider": r["ai_provider"] or "",
                    "ai_model": r["ai_model"] or "",
                    "flashcard_count": r["flashcard_count"],
                    "updated_at": r["updated_at"],
                    "snippets": snippets,
                }
            )

        # Also return transcript-only matches when searching deeply
        transcript_only = []
        if q_low:
            note_ids = {it["id"] for it in items}
            extra_hits = conn.execute(
                """
                SELECT l.id, l.title, l.subject, l.course, ts.timestamp_str, ts.text
                FROM transcript_segments ts
                JOIN lectures l ON l.id = ts.lecture_id
                WHERE COALESCE(l.user_id, 1) = ?
                  AND LOWER(ts.text) LIKE ?
                LIMIT 20
                """,
                (uid, f"%{q_low}%"),
            ).fetchall()
            seen_extra = set()
            for eh in extra_hits:
                if eh["id"] in note_ids:
                    continue
                key = (eh["id"], eh["timestamp_str"])
                if key in seen_extra:
                    continue
                seen_extra.add(key)
                transcript_only.append(
                    {
                        "lecture_id": eh["id"],
                        "title": eh["title"],
                        "subject": eh["subject"] or "General",
                        "course": eh["course"] or "Uncategorized",
                        "timestamp_str": eh["timestamp_str"],
                        "text": eh["text"],
                    }
                )

        return jsonify(
            {
                "notes": items,
                "subjects": sorted(subjects_set),
                "courses": sorted(courses_set),
                "transcript_only_matches": transcript_only,
            }
        )
    finally:
        conn.close()


@app.route("/api/library/taxonomy", methods=["GET"])
def library_taxonomy():
    conn = get_connection()
    try:
        subjects = conn.execute(
            "SELECT subject, COUNT(*) as count FROM lectures GROUP BY subject ORDER BY subject"
        ).fetchall()
        courses = conn.execute(
            "SELECT course, subject, COUNT(*) as count, SUM(is_completed) as completed FROM lectures GROUP BY course, subject ORDER BY course"
        ).fetchall()
        links = conn.execute(
            """
            SELECT l.id, l.title, l.subject, l.course, n.linked_lecture_ids_json, n.highlights_json
            FROM lectures l
            LEFT JOIN notes n ON n.lecture_id = l.id
            """
        ).fetchall()
        return jsonify(
            {
                "subjects": [row_to_dict(s) for s in subjects],
                "courses": [row_to_dict(c) for c in courses],
                "connections": [
                    {
                        "id": r["id"],
                        "title": r["title"],
                        "subject": r["subject"],
                        "course": r["course"],
                        "linked_lecture_ids": json.loads(
                            r["linked_lecture_ids_json"] or "[]"
                        ),
                        "highlights": json.loads(r["highlights_json"] or "[]"),
                    }
                    for r in links
                ],
            }
        )
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# MODULE 06: FLASHCARDS, SPACED REPETITION & PROGRESS
# ---------------------------------------------------------------------------
@app.route("/api/lectures/<int:lecture_id>/flashcards/generate", methods=["POST"])
def generate_flashcards_route(lecture_id: int):
    conn = get_connection()
    try:
        lec = conn.execute(
            "SELECT * FROM lectures WHERE id = ?", (lecture_id,)
        ).fetchone()
        note = conn.execute(
            "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
        ).fetchone()
        if not lec or not note or not note["ai_markdown"]:
            return jsonify(
                {"error": "Please generate lecture notes before generating flashcards."}
            ), 400

        provider_key, provider_cfg = get_active_provider_config(conn)
        try:
            cards = generate_flashcards_from_notes(
                lecture_title=lec["title"],
                notes_markdown=note["ai_markdown"],
                output_language=lec["output_language"] or "English",
                provider_key=provider_key,
                provider_cfg=provider_cfg,
            )
            now = utc_now()
            created = []
            for c in cards:
                cur = conn.execute(
                    """
                    INSERT INTO flashcards (
                        lecture_id, front, back, topic, next_review_date, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (lecture_id, c["front"], c["back"], c["topic"], now, now),
                )
                row = conn.execute(
                    "SELECT * FROM flashcards WHERE id = ?", (cur.lastrowid,)
                ).fetchone()
                created.append(row_to_dict(row))
            conn.commit()
            return jsonify(created), 201
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/flashcards", methods=["POST"])
def create_flashcard(lecture_id: int):
    data = request.get_json(silent=True) or {}
    front = (data.get("front") or "").strip()
    back = (data.get("back") or "").strip()
    topic = (data.get("topic") or "General").strip()
    if not front or not back:
        return jsonify({"error": "Front and back are required."}), 400

    conn = get_connection()
    try:
        now = utc_now()
        cur = conn.execute(
            """
            INSERT INTO flashcards (lecture_id, front, back, topic, next_review_date, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (lecture_id, front, back, topic, now, now),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM flashcards WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
        return jsonify(row_to_dict(row)), 201
    finally:
        conn.close()


@app.route("/api/flashcards", methods=["GET"])
def list_flashcards():
    due_only = request.args.get("due") == "1"
    course = (request.args.get("course") or "").strip()
    subject = (request.args.get("subject") or "").strip()
    conn = get_connection()
    try:
        now = utc_now()
        query = """
            SELECT f.*, l.title AS lecture_title, l.subject, l.course
            FROM flashcards f
            JOIN lectures l ON l.id = f.lecture_id
            WHERE 1=1
        """
        params = []
        if due_only:
            query += " AND f.next_review_date <= ?"
            params.append(now)
        if course and course != "All":
            query += " AND l.course = ?"
            params.append(course)
        if subject and subject != "All":
            query += " AND l.subject = ?"
            params.append(subject)
        query += " ORDER BY f.next_review_date ASC, f.id ASC"
        rows = conn.execute(query, params).fetchall()
        return jsonify([row_to_dict(r) for r in rows])
    finally:
        conn.close()


@app.route("/api/flashcards/<int:card_id>/review", methods=["POST"])
def review_flashcard(card_id: int):
    data = request.get_json(silent=True) or {}
    try:
        quality = max(0, min(5, int(data.get("quality", 3))))  # 1=Again, 3=Hard, 4=Good, 5=Easy
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid quality score."}), 400
    conn = get_connection()
    try:
        card = conn.execute(
            "SELECT * FROM flashcards WHERE id = ?", (card_id,)
        ).fetchone()
        if not card:
            return jsonify({"error": "Flashcard not found."}), 404

        ef = float(card["ease_factor"])
        reps = int(card["repetitions"])
        interval = int(card["interval_days"])

        if quality < 3:
            reps = 0
            interval = 1
        else:
            if reps == 0:
                interval = 1
            elif reps == 1:
                interval = 6
            else:
                interval = max(1, round(interval * ef))
            reps += 1

        ef = max(
            1.3, ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
        )
        now_dt = datetime.now(timezone.utc)
        next_review = (now_dt + timedelta(days=interval)).isoformat()
        now_iso = now_dt.isoformat()

        conn.execute(
            """
            UPDATE flashcards
            SET ease_factor = ?, interval_days = ?, repetitions = ?,
                next_review_date = ?, last_reviewed_at = ?
            WHERE id = ?
            """,
            (ef, interval, reps, next_review, now_iso, card_id),
        )
        conn.execute(
            """
            INSERT INTO revision_history (lecture_id, activity_type, details, duration_minutes, created_at)
            VALUES (?, 'flashcard_review', ?, 2, ?)
            """,
            (card["lecture_id"], f"Reviewed card: {card['front'][:60]}", now_iso),
        )
        conn.commit()
        updated = conn.execute(
            "SELECT * FROM flashcards WHERE id = ?", (card_id,)
        ).fetchone()
        return jsonify(row_to_dict(updated))
    finally:
        conn.close()


@app.route("/api/flashcards/<int:card_id>", methods=["DELETE"])
def delete_flashcard(card_id: int):
    conn = get_connection()
    try:
        conn.execute("DELETE FROM flashcards WHERE id = ?", (card_id,))
        conn.commit()
        return jsonify({"deleted": True})
    finally:
        conn.close()


@app.route("/api/progress/log", methods=["POST"])
def log_study_activity():
    data = request.get_json(silent=True) or {}
    lecture_id = data.get("lecture_id")
    activity_type = data.get("activity_type", "lecture_study")
    details = data.get("details", "Studied lecture")
    try:
        duration_minutes = max(0, min(1440, int(data.get("duration_minutes", 10))))
    except (ValueError, TypeError):
        duration_minutes = 10
    conn = get_connection()
    try:
        conn.execute(
            """
            INSERT INTO revision_history (lecture_id, activity_type, details, duration_minutes, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (lecture_id, activity_type, details, duration_minutes, utc_now()),
        )
        conn.commit()
        return jsonify({"logged": True})
    finally:
        conn.close()


@app.route("/api/progress/dashboard", methods=["GET"])
def progress_dashboard():
    conn = get_connection()
    try:
        settings = get_settings_dict(conn)
        now_dt = datetime.now(timezone.utc)
        today_prefix = now_dt.strftime("%Y-%m-%d")

        total_lectures = conn.execute("SELECT COUNT(*) FROM lectures").fetchone()[0]
        completed_lectures = conn.execute(
            "SELECT COUNT(*) FROM lectures WHERE is_completed = 1"
        ).fetchone()[0]
        total_flashcards = conn.execute("SELECT COUNT(*) FROM flashcards").fetchone()[0]
        due_flashcards = conn.execute(
            "SELECT COUNT(*) FROM flashcards WHERE next_review_date <= ?",
            (now_dt.isoformat(),),
        ).fetchone()[0]

        today_minutes = conn.execute(
            "SELECT COALESCE(SUM(duration_minutes), 0) FROM revision_history WHERE created_at LIKE ?",
            (f"{today_prefix}%",),
        ).fetchone()[0]
        today_cards = conn.execute(
            "SELECT COUNT(*) FROM revision_history WHERE activity_type = 'flashcard_review' AND created_at LIKE ?",
            (f"{today_prefix}%",),
        ).fetchone()[0]

        # 7-day weekly report
        weekly = []
        for i in range(6, -1, -1):
            day = now_dt - timedelta(days=i)
            day_str = day.strftime("%Y-%m-%d")
            label = day.strftime("%a")
            mins = conn.execute(
                "SELECT COALESCE(SUM(duration_minutes), 0) FROM revision_history WHERE created_at LIKE ?",
                (f"{day_str}%",),
            ).fetchone()[0]
            cards = conn.execute(
                "SELECT COUNT(*) FROM revision_history WHERE activity_type = 'flashcard_review' AND created_at LIKE ?",
                (f"{day_str}%",),
            ).fetchone()[0]
            weekly.append(
                {"date": day_str, "day": label, "minutes": mins, "cards": cards}
            )

        courses = conn.execute(
            """
            SELECT course, subject,
                   COUNT(*) AS total,
                   SUM(is_completed) AS completed
            FROM lectures
            GROUP BY course, subject
            ORDER BY total DESC
            """
        ).fetchall()

        resume_lecture = conn.execute(
            """
            SELECT * FROM lectures
            WHERE last_watched_seconds > 0 OR is_completed = 0
            ORDER BY updated_at DESC
            LIMIT 1
            """
        ).fetchone()

        history = conn.execute(
            """
            SELECT rh.*, l.title AS lecture_title
            FROM revision_history rh
            LEFT JOIN lectures l ON l.id = rh.lecture_id
            ORDER BY rh.created_at DESC
            LIMIT 25
            """
        ).fetchall()

        # 168-day (24-week) activity heatmap + current & longest streaks
        heatmap = []
        active_rows = conn.execute(
            """
            SELECT substr(created_at, 1, 10) AS d,
                   COALESCE(SUM(duration_minutes), 0) AS mins,
                   COUNT(*) AS cnt
            FROM revision_history
            GROUP BY d
            """
        ).fetchall()
        day_map = {r["d"]: (int(r["mins"] or 0), int(r["cnt"] or 0)) for r in active_rows}
        for i in range(167, -1, -1):
            day = now_dt - timedelta(days=i)
            ds = day.strftime("%Y-%m-%d")
            mins, cnt = day_map.get(ds, (0, 0))
            heatmap.append({"date": ds, "minutes": mins, "count": cnt})

        current_streak = 0
        for item in reversed(heatmap):
            if item["minutes"] > 0 or item["count"] > 0:
                current_streak += 1
            elif item["date"] == today_prefix:
                continue
            else:
                break

        longest_streak = 0
        run = 0
        for item in heatmap:
            if item["minutes"] > 0 or item["count"] > 0:
                run += 1
                if run > longest_streak:
                    longest_streak = run
            else:
                run = 0

        return jsonify(
            {
                "targets": {
                    "daily_minutes": settings.get("daily_target_minutes", 45),
                    "daily_cards": settings.get("daily_target_cards", 15),
                    "today_minutes": today_minutes,
                    "today_cards": today_cards,
                },
                "summary": {
                    "total_lectures": total_lectures,
                    "completed_lectures": completed_lectures,
                    "total_flashcards": total_flashcards,
                    "due_flashcards": due_flashcards,
                },
                "streaks": {
                    "current": current_streak,
                    "longest": longest_streak,
                },
                "heatmap": heatmap,
                "weekly_report": weekly,
                "course_completion": [row_to_dict(c) for c in courses],
                "resume_lecture": row_to_dict(resume_lecture) if resume_lecture else None,
                "revision_history": [row_to_dict(h) for h in history],
            }
        )
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# SETTINGS (AI PROVIDERS & TARGETS)
# ---------------------------------------------------------------------------
def _public_settings(conn) -> Dict[str, Any]:
    """Settings for the page, with every key replaced by whether it is set."""
    return provider_store.without_secrets(get_settings_dict(conn), provider_store.saved_providers(conn))


def _merge_mcp_servers(conn, incoming) -> list:
    """Keep saved keys that the page was never shown. A key does not follow a changed address."""
    saved = {s.get("id"): s for s in get_settings_dict(conn)["mcp_servers"] if isinstance(s, dict)}
    out = []
    for item in incoming:
        if not isinstance(item, dict):
            continue
        clean = {k: item.get(k) for k in ("id", "name", "url", "enabled") if k in item}
        old = saved.get(item.get("id")) or {}
        key = str(item.get("api_key") or "").strip()
        if not key and not item.get("clear_key") and old.get("url") == clean.get("url"):
            key = old.get("api_key") or ""
        out.append({**clean, "api_key": key})
    return out


def _is_qaf_address(url) -> bool:
    """Whether a library is Qaf.ai itself. A look-alike address must not share its key."""
    try:
        return urllib.parse.urlsplit(str(url or "").strip()).hostname == "api.qaf.ai"
    except ValueError:
        return False


def _save_mcp_servers(conn, incoming) -> None:
    """Save the libraries. The Qaf.ai key is also kept on its own, so both copies change together.

    That copy is only ever sent to Qaf.ai, so it goes when the library points anywhere else.
    """
    def find(servers):
        return next((s for s in servers if isinstance(s, dict) and s.get("id") == "qaf-ai"), None)

    old = find(get_settings_dict(conn)["mcp_servers"]) or {}
    servers = _merge_mcp_servers(conn, incoming)
    provider_store.write_setting(conn, "mcp_servers", servers)
    asked, saved = find(incoming), find(servers)
    at_qaf = bool(saved) and _is_qaf_address(saved.get("url"))
    if at_qaf and saved["api_key"]:
        own_key = saved["api_key"]
    elif not at_qaf or old.get("api_key") or old.get("url") != saved.get("url") or asked.get("clear_key"):
        own_key = ""
    else:
        return
    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('mcp_api_key', ?)", (own_key,))


def _clean_appearance(raw) -> Dict[str, str]:
    """Theme and navigation choices: short names only."""
    names = ("theme", "light", "dark", "dock", "size", "pinned")
    return {k: raw[k] for k in names if isinstance(raw.get(k), str) and re.fullmatch(r"[a-z0-9_,-]{0,120}", raw[k])}


@app.route("/api/settings", methods=["GET"])
def get_settings():
    conn = get_connection()
    try:
        return jsonify(_public_settings(conn))
    finally:
        conn.close()


@app.route("/api/settings", methods=["PUT"])
def update_settings():
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        for key in (
            "default_output_language",
            "obsidian_vault_path",
            "image_reading",
            "mcp_personal_notes",
            "mcp_server_url",
            "detailed_prompt_template",
            "concise_prompt_template",
        ):
            if key in data and data[key] is not None:
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                    (key, str(data[key])),
                )
        for num_key, default_val in (("daily_target_minutes", 45), ("daily_target_cards", 15)):
            if num_key in data:
                try:
                    n = max(1, min(1000, int(data[num_key])))
                except (ValueError, TypeError):
                    n = default_val
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                    (num_key, str(n)),
                )
        if "setup_completed" in data:
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('setup_completed', ?)",
                ("1" if data["setup_completed"] else "0",),
            )
        # An empty key means "unchanged", because the page is never sent the saved one.
        if data.get("mcp_api_key"):
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('mcp_api_key', ?)",
                (str(data["mcp_api_key"]).strip(),),
            )
        for provider_id, changes in (data.get("providers") or {}).items():
            if isinstance(changes, dict):
                provider_store.save_changes(conn, provider_id, changes)
        for name, clean in (("appearance", _clean_appearance), ("setup_progress", clean_progress)):
            if isinstance(data.get(name), dict):
                old = provider_store.read_setting(conn, name, {})
                provider_store.write_setting(conn, name, clean({**old, **data[name]}))
        if "mcp_servers" in data and isinstance(data["mcp_servers"], list):
            _save_mcp_servers(conn, data["mcp_servers"])
        for merge_key in ("lang_rules", "mcp_features", "font_preferences"):
            if merge_key in data and isinstance(data[merge_key], dict):
                existing_row = conn.execute(
                    "SELECT value FROM settings WHERE key = ?", (merge_key,)
                ).fetchone()
                try:
                    existing_val = json.loads(existing_row["value"]) if existing_row else {}
                except Exception:
                    existing_val = {}
                if not isinstance(existing_val, dict):
                    existing_val = {}
                merged_val = {**existing_val, **data[merge_key]}
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                    (merge_key, json.dumps(merged_val)),
                )
        if "note_prefs" in data and isinstance(data["note_prefs"], dict):
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('note_prefs', ?)",
                (json.dumps(clean_note_prefs(data["note_prefs"])),),
            )
        conn.commit()
        return jsonify(_public_settings(conn))
    except ProviderError as exc:
        return jsonify(exc.to_dict()), 400
    finally:
        conn.close()


@app.route("/api/library-access", methods=["GET"])
def library_access():
    """How to connect Claude to this library. It only shows commands and never runs them."""
    conn = get_connection()
    try:
        return jsonify(connection_details(_current_user_id(conn)))
    finally:
        conn.close()


@app.route("/api/settings/reset-data", methods=["POST"])
def reset_study_data():
    conn = get_connection()
    try:
        conn.executescript(
            """
            DELETE FROM flashcards;
            DELETE FROM attachments;
            DELETE FROM transcript_segments;
            DELETE FROM notes;
            DELETE FROM revision_history;
            DELETE FROM sync_points;
            DELETE FROM lecture_resources;
            DELETE FROM course_resources;
            DELETE FROM pdf_ink_strokes;
            DELETE FROM course_exam_attempts;
            DELETE FROM course_exams;
            DELETE FROM study_plans;
            DELETE FROM hifz_passages;
            DELETE FROM hifz_matns;
            DELETE FROM books;
            DELETE FROM subjects;
            DELETE FROM lectures;
            DELETE FROM playlists;
            """
        )
        conn.commit()
        if os.path.exists(UPLOADS_DIR):
            for entry in os.listdir(UPLOADS_DIR):
                epath = os.path.join(UPLOADS_DIR, entry)
                try:
                    if os.path.isfile(epath):
                        os.remove(epath)
                    elif os.path.isdir(epath):
                        shutil.rmtree(epath, ignore_errors=True)
                except Exception:
                    pass
        return jsonify({"reset": True})
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/export-obsidian", methods=["POST"])
def export_to_obsidian(lecture_id: int):
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        settings = get_settings_dict(conn)
        vault_path = (data.get("vault_path") or settings.get("obsidian_vault_path") or "").strip()
        if not vault_path:
            return jsonify({"error": "Obsidian Vault path is not configured. Set it in Settings."}), 400

        lec = conn.execute("SELECT * FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        note = conn.execute("SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404

        safe_subj = sanitize_filename_slug(lec["subject"] or "General")
        safe_course = sanitize_filename_slug(lec["course"] or "Uncategorized")
        safe_title = sanitize_filename_slug(lec["title"])
        target_dir = os.path.join(vault_path, safe_subj, safe_course)
        os.makedirs(target_dir, exist_ok=True)
        target_file = os.path.join(target_dir, f"{safe_title}.md")

        linked_titles = []
        if note and note["linked_lecture_ids_json"]:
            try:
                lids = json.loads(note["linked_lecture_ids_json"])
                for lid in lids:
                    row = conn.execute("SELECT title FROM lectures WHERE id = ?", (lid,)).fetchone()
                    if row:
                        linked_titles.append(f"[[{sanitize_filename_slug(row['title'])}|{row['title']}]]")
            except Exception:
                pass

        frontmatter = (
            "---\n"
            f'title: "{_yaml_escape(lec["title"])}"\n'
            f'subject: "{_yaml_escape(lec["subject"])}"\n'
            f'course: "{_yaml_escape(lec["course"])}"\n'
            f'source: "{_yaml_escape(lec["url"])}"\n'
            f'language: "{_yaml_escape(lec["output_language"])}"\n'
            f'tags: [learning-hub, "{_yaml_escape(safe_subj.lower())}"]\n'
            "---\n\n"
        )

        body_parts = [frontmatter]
        if linked_titles:
            body_parts.append("> [!info] Related Lectures\n> " + " • ".join(linked_titles) + "\n\n")
        if note and note["concise_markdown"]:
            body_parts.append(note["concise_markdown"] + "\n\n---\n\n")
        if note and note["ai_markdown"]:
            body_parts.append(note["ai_markdown"] + "\n\n")
        if note and note["personal_markdown"]:
            body_parts.append("## Personal Notes\n\n" + note["personal_markdown"] + "\n\n")
        if note and note["personal_questions"]:
            body_parts.append("## Questions\n\n" + note["personal_questions"] + "\n\n")

        segments = conn.execute(
            "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
            (lecture_id,),
        ).fetchall()
        if segments:
            body_parts.append("---\n\n" + _build_md_transcript(segments) + "\n\n")

        with open(target_file, "w", encoding="utf-8") as f:
            f.write("".join(body_parts))

        return jsonify({"saved": True, "path": target_file})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/obsidian/sync-all", methods=["POST"])
def sync_all_to_obsidian():
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        settings = get_settings_dict(conn)
        vault_path = (data.get("vault_path") or settings.get("obsidian_vault_path") or "").strip()
        if not vault_path:
            return jsonify({"error": "Obsidian Vault path is not configured."}), 400

        rows = conn.execute(
            """
            SELECT l.*, n.ai_markdown, n.concise_markdown, n.personal_markdown, n.personal_questions, n.linked_lecture_ids_json
            FROM lectures l
            JOIN notes n ON n.lecture_id = l.id
            WHERE COALESCE(n.ai_markdown, '') != '' OR COALESCE(n.concise_markdown, '') != '' OR COALESCE(n.personal_markdown, '') != ''
            """
        ).fetchall()

        exported_count = 0
        for r in rows:
            safe_subj = sanitize_filename_slug(r["subject"] or "General")
            safe_course = sanitize_filename_slug(r["course"] or "Uncategorized")
            safe_title = sanitize_filename_slug(r["title"])
            target_dir = os.path.join(vault_path, safe_subj, safe_course)
            os.makedirs(target_dir, exist_ok=True)
            target_file = os.path.join(target_dir, f"{safe_title}.md")

            frontmatter = (
                "---\n"
                f'title: "{_yaml_escape(r["title"])}"\n'
                f'subject: "{_yaml_escape(r["subject"])}"\n'
                f'course: "{_yaml_escape(r["course"])}"\n'
                f'source: "{_yaml_escape(r["url"])}"\n'
                f'language: "{_yaml_escape(r["output_language"])}"\n'
                f'tags: [learning-hub, "{_yaml_escape(safe_subj.lower())}"]\n'
                "---\n\n"
            )
            parts = [frontmatter]
            if r["concise_markdown"]:
                parts.append(r["concise_markdown"] + "\n\n---\n\n")
            if r["ai_markdown"]:
                parts.append(r["ai_markdown"] + "\n\n")
            if r["personal_markdown"]:
                parts.append("## Personal Notes\n\n" + r["personal_markdown"] + "\n\n")
            if r["personal_questions"]:
                parts.append("## Questions\n\n" + r["personal_questions"] + "\n\n")

            segments = conn.execute(
                "SELECT * FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
                (r["id"],),
            ).fetchall()
            if segments:
                parts.append("---\n\n" + _build_md_transcript(segments) + "\n\n")

            with open(target_file, "w", encoding="utf-8") as f:
                f.write("".join(parts))
            exported_count += 1

        return jsonify({"synced": exported_count, "vault_path": vault_path})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()




def _parse_mcp_response(resp):
    resp.encoding = "utf-8"
    ctype = resp.headers.get("content-type", "")
    if "text/event-stream" in ctype:
        events = re.split(r"\r?\n\r?\n", resp.text)
        for ev in events:
            data_lines = [
                ln[5:].lstrip() for ln in ev.splitlines() if ln.startswith("data:")
            ]
            if not data_lines:
                continue
            raw = "\n".join(data_lines).strip()
            if not raw:
                continue
            try:
                data = json.loads(raw)
            except Exception:
                continue
            if "error" in data:
                raise ValueError(data["error"].get("message", str(data["error"])))
            return data.get("result", data)
        raise ValueError("Empty or invalid SSE response from MCP server.")

    data = resp.json()
    if "error" in data:
        raise ValueError(data["error"].get("message", str(data["error"])))
    return data.get("result", data)


def _qaf_v1_rpc(api_key: str, method: str, params: Dict[str, Any] = None):
    import requests as req

    params = params or {}
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    if method == "tools/list":
        # Verify key with a lightweight HEAD/GET or return tools
        return {
            "tools": [
                {
                    "name": "qaf_search_passages",
                    "description": "Search classical Arabic Islamic-heritage books on Qaf.ai (passages). Args: {\"query\": \"...\"}",
                },
                {
                    "name": "qaf_get_passage",
                    "description": "Read a Qaf.ai passage and its neighbours by passage ID. Args: {\"id\": \"...\"}",
                },
            ]
        }
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        if name == "qaf_search_passages":
            query_str = (args.get("query") or "").strip()
            if not query_str:
                raise ValueError(
                    'Please enter a search query (at least 1 character), e.g. {"query": "التوبة"}.'
                )
            resp = req.post(
                "https://api.qaf.ai/v1/search",
                headers=headers,
                json={"query": query_str},
                timeout=20,
            )
            if not resp.ok:
                raise ValueError(f"Qaf API error ({resp.status_code}): {resp.text[:300]}")
            return resp.json()
        if name == "qaf_get_passage":
            pid = args.get("id", "")
            resp = req.get(
                f"https://api.qaf.ai/v1/passages/{pid}",
                headers=headers,
                timeout=20,
            )
            if not resp.ok:
                raise ValueError(f"Qaf API error ({resp.status_code}): {resp.text[:300]}")
            return resp.json()
        raise ValueError(f"Unknown Qaf tool: {name}")
    return {}


_MCP_SESSION_CACHE: Dict[str, Tuple[float, str]] = {}
_MCP_SESSION_LOCK = __import__("threading").Lock()
_MCP_SESSION_TTL = 300.0


def _mcp_init_session(req, url: str, headers: Dict[str, str]) -> str:
    init_payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": {"name": "MyLearningHub", "version": "1.0.0"},
        },
    }
    init_resp = req.post(url, headers=headers, json=init_payload, timeout=8)
    if init_resp.status_code == 401:
        www_auth = init_resp.headers.get("www-authenticate", "")
        if "oauth-protected-resource" in www_auth:
            raise ValueError(
                "This MCP server requires OAuth browser sign-in (it does not accept static API keys like qaf_sk_...)."
            )
        raise ValueError(f"MCP unauthorized (401): {init_resp.text[:250]}")
    sid = init_resp.headers.get("mcp-session-id") or init_resp.headers.get("Mcp-Session-Id") or ""
    if sid:
        with _MCP_SESSION_LOCK:
            _MCP_SESSION_CACHE[url] = (time.time(), sid)
    return sid


def _mcp_rpc(url: str, api_key: str, method: str, params: Dict[str, Any] = None):
    import requests as req

    if _is_qaf_address(url) and (api_key.startswith("qaf_sk_") or "/v1" in url):
        return _qaf_v1_rpc(api_key, method, params)

    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    # Reuse cached Mcp-Session-Id for 5 min to halve HTTP round-trips during Cross-Check
    sid = ""
    with _MCP_SESSION_LOCK:
        cached = _MCP_SESSION_CACHE.get(url)
        if cached and time.time() - cached[0] < _MCP_SESSION_TTL:
            sid = cached[1]
    if not sid:
        sid = _mcp_init_session(req, url, headers)
    if sid:
        headers["Mcp-Session-Id"] = sid

    payload = {"jsonrpc": "2.0", "id": 2, "method": method, "params": params or {}}
    resp = req.post(url, headers=headers, json=payload, timeout=12)
    # If cached session expired, re-initialize once and retry
    if resp.status_code in (400, 404) and sid:
        with _MCP_SESSION_LOCK:
            _MCP_SESSION_CACHE.pop(url, None)
        sid = _mcp_init_session(req, url, headers)
        if sid:
            headers["Mcp-Session-Id"] = sid
        else:
            headers.pop("Mcp-Session-Id", None)
        resp = req.post(url, headers=headers, json=payload, timeout=12)

    if not resp.ok:
        raise ValueError(f"MCP error ({resp.status_code}): {resp.text[:300]}")

    return _parse_mcp_response(resp)


@app.route("/api/mcp/tools", methods=["POST"])
def mcp_list_tools():
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        settings = get_settings_dict(conn)
        server_id = data.get("server_id")
        url = (data.get("url") or "").strip()
        api_key = (data.get("api_key") or "").strip()

        if url:
            result = _mcp_rpc(url, api_key, "tools/list", {})
            return jsonify({"ok": True, "tools": result.get("tools", [])})

        servers = settings.get("mcp_servers", [])
        if server_id:
            servers = [s for s in servers if s.get("id") == server_id]
        else:
            servers = [s for s in servers if s.get("enabled", True)]

        all_tools = []
        errors = []
        for srv in servers:
            try:
                res = _mcp_rpc(srv["url"], srv.get("api_key", ""), "tools/list", {})
                for t in res.get("tools", []):
                    t["server_id"] = srv["id"]
                    t["server_name"] = srv["name"]
                    all_tools.append(t)
            except Exception as exc:
                errors.append(f"{srv['name']}: {exc}")

        return jsonify({"ok": len(errors) == 0 or len(all_tools) > 0, "tools": all_tools, "errors": errors})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/mcp/call", methods=["POST"])
def mcp_call_tool():
    data = request.get_json(silent=True) or {}
    tool_name = (data.get("name") or "").strip()
    server_id = data.get("server_id")
    arguments = data.get("arguments") or {}
    conn = get_connection()
    try:
        settings = get_settings_dict(conn)
        url = (data.get("url") or "").strip()
        api_key = (data.get("api_key") or "").strip()
        if not url:
            servers = settings.get("mcp_servers", [])
            target = next((s for s in servers if s.get("id") == server_id), None)
            if not target and servers:
                target = next((s for s in servers if s.get("enabled", True)), servers[0])
            if target:
                url = target.get("url", "")
                api_key = target.get("api_key", "")
        if not url or not tool_name:
            return jsonify({"error": "MCP server and tool name are required."}), 400
        result = _mcp_rpc(url, api_key, "tools/call", {"name": tool_name, "arguments": arguments})
        return jsonify({"ok": True, "result": result})
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/verify-references", methods=["POST"])
def verify_lecture_references(lecture_id: int):
    data = request.get_json(silent=True) or {}
    source_type = data.get("source", "detailed")  # 'detailed' | 'concise' | 'transcript'
    conn = get_connection()
    try:
        if source_type == "transcript":
            segments = conn.execute(
                "SELECT timestamp_str, text FROM transcript_segments WHERE lecture_id = ? ORDER BY seq_index ASC",
                (lecture_id,),
            ).fetchall()
            if not segments:
                return jsonify({"error": "No transcript segments found to cross-check."}), 400
            md = "\n".join(f"[{s['timestamp_str']}] {s['text']}" for s in segments)
        else:
            note = conn.execute(
                "SELECT * FROM notes WHERE lecture_id = ?", (lecture_id,)
            ).fetchone()
            if not note:
                return jsonify({"error": "No notes found for this lecture."}), 404

            md = (
                note["concise_markdown"]
                if source_type == "concise" and note["concise_markdown"]
                else note["ai_markdown"]
            )
            if not md:
                return jsonify({"error": "Generate AI notes before cross-checking references."}), 400

        provider_key, provider_cfg = get_active_provider_config(conn)
        settings = get_settings_dict(conn)
        qaf_key = ""
        for srv in settings.get("mcp_servers", []):
            if _is_qaf_address(srv.get("url")) and srv.get("api_key"):
                qaf_key = srv["api_key"]
                break
        if not qaf_key:
            qaf_key = settings.get("mcp_api_key", "")

        report = cross_check_notes(
            notes_markdown=md,
            provider_key=provider_key,
            provider_cfg=provider_cfg,
            qaf_api_key=qaf_key,
            mcp_servers=settings.get("mcp_servers", []),
            mcp_rpc_fn=_mcp_rpc,
            mcp_features=settings.get("mcp_features", {}),
        )
        conn.execute(
            "UPDATE lectures SET verified_refs_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(report, ensure_ascii=False), utc_now(), lecture_id),
        )
        conn.commit()
        return jsonify(report)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/lectures/<int:lecture_id>/verified-evidence", methods=["PUT"])
def save_verified_evidence(lecture_id: int):
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid evidence payload."}), 400
    conn = get_connection()
    try:
        lec = conn.execute("SELECT id FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        if not lec:
            return jsonify({"error": "Lecture not found."}), 404
        conn.execute(
            "UPDATE lectures SET verified_refs_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(data, ensure_ascii=False), utc_now(), lecture_id),
        )
        conn.commit()
        return jsonify({"saved": True, "verified_evidence": data})
    finally:
        conn.close()




# ---------------------------------------------------------------------------
# AUTHENTICATION (Optional multi-user Login / Sign Up for Vercel / hosting)
# ---------------------------------------------------------------------------
def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return f"{salt}${dk.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        salt, digest_hex = stored.split("$", 1)
        dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
        return hmac.compare_digest(dk.hex(), digest_hex)
    except Exception:
        return False


def _get_session_token() -> str:
    auth = (request.headers.get("Authorization") or "").strip()
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return (request.cookies.get("mlh_session") or "").strip()


def _current_user(conn):
    token = _get_session_token()
    if not token:
        return None
    return conn.execute(
        """
        SELECT u.id, u.email, u.name, u.created_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ?
        """,
        (token,),
    ).fetchone()


def _current_user_id(conn) -> int:
    u = _current_user(conn)
    return int(u["id"]) if u else 1


@app.route("/api/auth/register", methods=["POST"])
def auth_register():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    name = (data.get("name") or "").strip() or email.split("@")[0]
    password = data.get("password") or ""
    if not email or "@" not in email:
        return jsonify({"error": "Enter a valid email address."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters."}), 400
    conn = get_connection()
    try:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            return jsonify({"error": "An account with this email already exists."}), 400
        now = utc_now()
        cur = conn.execute(
            "INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)",
            (email, name, _hash_password(password), now),
        )
        uid = cur.lastrowid
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, uid, now),
        )
        conn.commit()
        resp = jsonify({"token": token, "user": {"id": uid, "email": email, "name": name}})
        resp.set_cookie("mlh_session", token, httponly=True, samesite="Lax", max_age=86400 * 30)
        return resp, 201
    finally:
        conn.close()


@app.route("/api/auth/login", methods=["POST"])
def auth_login():
    data = request.get_json(silent=True) or {}
    email = (data.get("email") or "").strip().lower()
    password = data.get("password") or ""
    conn = get_connection()
    try:
        u = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not u or not _verify_password(password, u["password_hash"]):
            return jsonify({"error": "Invalid email or password."}), 401
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, u["id"], utc_now()),
        )
        conn.commit()
        resp = jsonify(
            {"token": token, "user": {"id": u["id"], "email": u["email"], "name": u["name"]}}
        )
        resp.set_cookie("mlh_session", token, httponly=True, samesite="Lax", max_age=86400 * 30)
        return resp
    finally:
        conn.close()


@app.route("/api/auth/logout", methods=["POST"])
def auth_logout():
    token = _get_session_token()
    conn = get_connection()
    try:
        if token:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
            conn.commit()
        resp = jsonify({"logged_out": True})
        resp.delete_cookie("mlh_session")
        return resp
    finally:
        conn.close()


@app.route("/api/auth/me", methods=["GET"])
def auth_me():
    conn = get_connection()
    try:
        u = _current_user(conn)
        if not u:
            return jsonify({"authenticated": False, "user": None, "google_enabled": bool(os.environ.get("GOOGLE_CLIENT_ID") and os.environ.get("GOOGLE_CLIENT_SECRET"))})
        return jsonify({"authenticated": True, "user": row_to_dict(u), "google_enabled": bool(os.environ.get("GOOGLE_CLIENT_ID") and os.environ.get("GOOGLE_CLIENT_SECRET"))})
    finally:
        conn.close()


@app.route("/api/auth/google", methods=["GET"])
def auth_google_start():
    from urllib.parse import urlencode
    from flask import redirect

    client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    client_secret = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
    base_url = os.environ.get("APP_BASE_URL", "http://127.0.0.1:5001").rstrip("/")
    if not client_id or not client_secret:
        return jsonify(
            {
                "error": "Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local (see .env.example)."
            }
        ), 400
    state = secrets.token_urlsafe(24)
    params = {
        "client_id": client_id,
        "redirect_uri": f"{base_url}/api/auth/google/callback",
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "online",
        "prompt": "select_account",
        "state": state,
    }
    resp = redirect("https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params))
    resp.set_cookie("mlh_oauth_state", state, httponly=True, samesite="Lax", max_age=600)
    return resp


@app.route("/api/auth/google/callback", methods=["GET"])
def auth_google_callback():
    import requests as req
    from flask import redirect

    code = (request.args.get("code") or "").strip()
    state = (request.args.get("state") or "").strip()
    expected_state = (request.cookies.get("mlh_oauth_state") or "").strip()
    if not code or not state or not expected_state or not hmac.compare_digest(state, expected_state):
        return redirect("/?auth_error=invalid_state")
    client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    client_secret = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
    base_url = os.environ.get("APP_BASE_URL", "http://127.0.0.1:5001").rstrip("/")
    try:
        tok_resp = req.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": f"{base_url}/api/auth/google/callback",
                "grant_type": "authorization_code",
            },
            timeout=20,
        )
        if not tok_resp.ok:
            return redirect("/?auth_error=token_exchange_failed")
        access_token = tok_resp.json().get("access_token", "")
        info_resp = req.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=15,
        )
        if not info_resp.ok:
            return redirect("/?auth_error=userinfo_failed")
        info = info_resp.json()
    except Exception:
        return redirect("/?auth_error=oauth_network_error")
    email = (info.get("email") or "").strip().lower()
    name = (info.get("name") or email.split("@")[0]).strip()
    if not email:
        return redirect("/?auth_error=no_email")

    conn = get_connection()
    try:
        now = utc_now()
        u = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if u:
            uid = u["id"]
        else:
            cur = conn.execute(
                "INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (email, name, _hash_password(secrets.token_urlsafe(24)), now),
            )
            uid = cur.lastrowid
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
            (token, uid, now),
        )
        conn.commit()
        resp = redirect("/")
        resp.delete_cookie("mlh_oauth_state")
        resp.set_cookie(
            "mlh_session",
            token,
            httponly=True,
            samesite="Lax",
            secure=base_url.startswith("https://"),
            max_age=86400 * 30,
        )
        return resp
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# PERSONALIZED AI STUDY PLAN GENERATOR (#3)
# ---------------------------------------------------------------------------
@app.route("/api/study-plans", methods=["GET"])
def list_study_plans():
    conn = get_connection()
    try:
        uid = _current_user_id(conn)
        rows = conn.execute(
            "SELECT * FROM study_plans WHERE COALESCE(user_id, 1) = ? ORDER BY updated_at DESC",
            (uid,),
        ).fetchall()
        finished = {r["id"] for r in conn.execute("SELECT id FROM lectures WHERE is_completed = 1")}
        plans = []
        for r in rows:
            d = row_to_dict(r)
            try:
                d["days"] = json.loads(d.get("plan_json") or "[]")
            except Exception:
                d["days"] = []
            changed = False
            for day in d["days"]:
                for task in day.get("tasks", []):
                    if task.get("type") != "quiz" and task.get("lecture_id") in finished and not task.get("done"):
                        task["done"] = changed = True
            if changed:
                conn.execute(
                    "UPDATE study_plans SET plan_json = ? WHERE id = ?",
                    (json.dumps(d["days"], ensure_ascii=False), d["id"]),
                )
                conn.commit()
            plans.append(d)
        return jsonify(plans)
    finally:
        conn.close()


@app.route("/api/study-plans/generate", methods=["POST"])
def generate_study_plan_route():
    data = request.get_json(silent=True) or {}
    course = (data.get("course") or "All Courses").strip()
    daily_minutes = int(data.get("daily_minutes") or 45)
    deadline = (data.get("deadline") or "").strip()
    title = (data.get("title") or f"{course} Study Plan").strip()
    conn = get_connection()
    try:
        uid = _current_user_id(conn)
        if course and course != "All Courses":
            rows = conn.execute(
                "SELECT id, title, duration_seconds, is_completed, status FROM lectures WHERE course = ? AND COALESCE(user_id, 1) = ? ORDER BY course_order ASC, id ASC",
                (course, uid),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, title, duration_seconds, is_completed, status FROM lectures WHERE COALESCE(user_id, 1) = ? ORDER BY course ASC, course_order ASC, id ASC LIMIT 60",
                (uid,),
            ).fetchall()
        if not rows:
            return jsonify({"error": "No lectures found for this course."}), 400
        warning = ""
        plan_mode = data.get("mode", "smart")
        if plan_mode != "ai":
            if course == "All Courses":
                rows = conn.execute(
                    "SELECT id, title, duration_seconds, is_completed FROM lectures "
                    "WHERE COALESCE(user_id, 1) = ? ORDER BY course ASC, course_order ASC, id ASC",
                    (uid,),
                ).fetchall()
            try:
                start = date.fromisoformat(data.get("start_date") or date.today().isoformat())
                if deadline:
                    date.fromisoformat(deadline)
            except (ValueError, TypeError):
                return jsonify({"error": "Invalid start date or deadline format (use YYYY-MM-DD)."}), 400
            try:
                rev_every = max(0, min(14, int(data.get("revision_every", 4))))
            except (ValueError, TypeError):
                rev_every = 4
            days, daily_minutes, warning = build_plan(
                [row_to_dict(r) for r in rows],
                daily_minutes,
                start,
                data.get("study_days") or range(7),
                rev_every,
                deadline,
            )
            if not days:
                return jsonify({"error": "Every lecture here is already completed."}), 400
        else:
            provider_key, provider_cfg = get_active_provider_config(conn)
            days = generate_study_plan(
                title=title,
                course=course,
                lectures_info=[row_to_dict(r) for r in rows],
                daily_minutes=daily_minutes,
                deadline=deadline,
                provider_key=provider_key,
                provider_cfg=provider_cfg,
            )
        now = utc_now()
        cur = conn.execute(
            """
            INSERT INTO study_plans (user_id, title, course, deadline, daily_minutes, plan_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (uid, title, course, deadline, daily_minutes, json.dumps(days, ensure_ascii=False), now, now),
        )
        conn.commit()
        return jsonify(
            {
                "id": cur.lastrowid,
                "user_id": uid,
                "title": title,
                "course": course,
                "deadline": deadline,
                "daily_minutes": daily_minutes,
                "days": days,
                "warning": warning,
                "created_at": now,
                "updated_at": now,
            }
        ), 201
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
    finally:
        conn.close()


@app.route("/api/study-plans/<int:plan_id>/toggle-task", methods=["PATCH"])
def toggle_study_plan_task(plan_id: int):
    data = request.get_json(silent=True) or {}
    day_idx = int(data.get("day_index", -1))
    task_idx = int(data.get("task_index", -1))
    conn = get_connection()
    try:
        uid = _current_user_id(conn)
        row = conn.execute(
            "SELECT * FROM study_plans WHERE id = ? AND COALESCE(user_id, 1) = ?",
            (plan_id, uid),
        ).fetchone()
        if not row:
            return jsonify({"error": "Study plan not found."}), 404
        days = json.loads(row["plan_json"] or "[]")
        if 0 <= day_idx < len(days):
            tasks = days[day_idx].get("tasks") or []
            if 0 <= task_idx < len(tasks):
                tasks[task_idx]["done"] = not bool(tasks[task_idx].get("done"))
        conn.execute(
            "UPDATE study_plans SET plan_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(days, ensure_ascii=False), utc_now(), plan_id),
        )
        conn.commit()
        return jsonify({"id": plan_id, "days": days})
    finally:
        conn.close()


@app.route("/api/weak-areas", methods=["GET"])
def list_weak_areas():
    conn = get_connection()
    try:
        return jsonify({"areas": weak_areas(conn, _current_user_id(conn))})
    finally:
        conn.close()


@app.route("/api/study-plans/<int:plan_id>/weak-areas", methods=["POST"])
def add_weak_areas(plan_id: int):
    conn = get_connection()
    try:
        uid = _current_user_id(conn)
        row = conn.execute(
            "SELECT * FROM study_plans WHERE id = ? AND COALESCE(user_id, 1) = ?",
            (plan_id, uid),
        ).fetchone()
        if not row:
            return jsonify({"error": "Study plan not found."}), 404
        days = json.loads(row["plan_json"] or "[]")
        if not any(d.get("date") for d in days):
            return jsonify({"error": "This older plan has no dates. Create a new plan first."}), 400
        areas = weak_areas(conn, uid, row["course"])
        added = add_to_plan(days, areas, date.today())
        conn.execute(
            "UPDATE study_plans SET plan_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(days, ensure_ascii=False), utc_now(), plan_id),
        )
        conn.commit()
        return jsonify({"days": days, "added": added, "found": len(areas)})
    finally:
        conn.close()


@app.route("/api/study-plans/<int:plan_id>/reschedule", methods=["POST"])
def reschedule_study_plan(plan_id: int):
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        row = conn.execute(
            "SELECT * FROM study_plans WHERE id = ? AND COALESCE(user_id, 1) = ?",
            (plan_id, _current_user_id(conn)),
        ).fetchone()
        if not row:
            return jsonify({"error": "Study plan not found."}), 404
        try:
            rev_every = max(0, min(14, int(data.get("revision_every", 4))))
        except (ValueError, TypeError):
            rev_every = 4
        days = reschedule(
            json.loads(row["plan_json"] or "[]"),
            row["daily_minutes"],
            date.today(),
            data.get("study_days") or range(7),
            rev_every,
        )
        conn.execute(
            "UPDATE study_plans SET plan_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(days, ensure_ascii=False), utc_now(), plan_id),
        )
        conn.commit()
        return jsonify({"id": plan_id, "days": days})
    finally:
        conn.close()


@app.route("/api/study-plans/<int:plan_id>", methods=["DELETE"])
def delete_study_plan(plan_id: int):
    conn = get_connection()
    try:
        uid = _current_user_id(conn)
        conn.execute(
            "DELETE FROM study_plans WHERE id = ? AND COALESCE(user_id, 1) = ?",
            (plan_id, uid),
        )
        conn.commit()
        return jsonify({"deleted": True})
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# SCAN LOCAL FOLDER AS COURSE LIBRARY (#7 — zero-copy in-place streaming)
# ---------------------------------------------------------------------------
LOCAL_MEDIA_EXTS = (".mp3", ".m4a", ".wav", ".ogg", ".opus", ".aac", ".flac", ".mp4", ".webm", ".mkv")


def _natural_sort_key(text: str):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", text)]


@app.route("/api/import/scan-folder/preview", methods=["POST"])
def scan_folder_preview():
    data = request.get_json(silent=True) or {}
    folder = (data.get("folder_path") or "").strip().strip('"')
    if not folder or not os.path.isdir(folder):
        return jsonify({"error": f"Folder not found: {folder}"}), 400
    root_name = os.path.basename(os.path.normpath(folder)) or "Local Course"
    groups: Dict[str, list] = {}
    for cur_root, dirs, files in os.walk(folder):
        dirs.sort(key=_natural_sort_key)
        media = sorted([f for f in files if f.lower().endswith(LOCAL_MEDIA_EXTS)], key=_natural_sort_key)
        if not media:
            continue
        rel = os.path.relpath(cur_root, folder)
        course_name = root_name if rel == "." else rel.replace("\\", " / ")
        groups[course_name] = [
            {
                "name": f,
                "title": os.path.splitext(f)[0].replace("_", " ").replace("-", " ").strip(),
                "path": os.path.join(cur_root, f),
                "size_mb": round(os.path.getsize(os.path.join(cur_root, f)) / (1024 * 1024), 2),
                "is_video": f.lower().endswith((".mp4", ".webm", ".mkv")),
            }
            for f in media
        ]
    if not groups:
        return jsonify({"error": "No audio or video files found inside this folder."}), 400
    return jsonify({"folder": folder, "total_files": sum(len(v) for v in groups.values()), "courses": groups})


@app.route("/api/import/scan-folder", methods=["POST"])
def scan_folder_import():
    data = request.get_json(silent=True) or {}
    folder = (data.get("folder_path") or "").strip().strip('"')
    subject = (data.get("subject") or "General").strip()
    output_language = (data.get("output_language") or "English").strip()
    if not folder or not os.path.isdir(folder):
        return jsonify({"error": f"Folder not found: {folder}"}), 400

    root_name = os.path.basename(os.path.normpath(folder)) or "Local Course"
    conn = get_connection()
    try:
        uid = _current_user_id(conn)
        now = utc_now()
        imported = []
        skipped = 0
        for cur_root, dirs, files in os.walk(folder):
            dirs.sort(key=_natural_sort_key)
            media = sorted([f for f in files if f.lower().endswith(LOCAL_MEDIA_EXTS)], key=_natural_sort_key)
            if not media:
                continue
            rel = os.path.relpath(cur_root, folder)
            course_name = root_name if rel == "." else rel.replace("\\", " / ")
            for idx, fname in enumerate(media, 1):
                fpath = os.path.join(cur_root, fname)
                exists = conn.execute(
                    "SELECT id FROM lectures WHERE local_file_path = ? AND COALESCE(user_id, 1) = ?",
                    (fpath, uid),
                ).fetchone()
                if exists:
                    skipped += 1
                    continue
                title = os.path.splitext(fname)[0].replace("_", " ").replace("-", " ").strip() or fname
                vid_id = f"local_{uuid.uuid4().hex[:10]}"
                cur = conn.execute(
                    """
                    INSERT INTO lectures (
                        youtube_video_id, playlist_id, url, title, channel,
                        duration_seconds, thumbnail_url, subject, course, topic,
                        status, output_language, course_order, user_id, local_file_path,
                        created_at, updated_at
                    ) VALUES (?, NULL, '', ?, 'Local Folder', 0, '', ?, ?, '', 'transcript_pending', ?, ?, ?, ?, ?, ?)
                    """,
                    (vid_id, title, subject, course_name, output_language, idx, uid, fpath, now, now),
                )
                lid = cur.lastrowid
                stream_url = f"/api/stream-local/{lid}"
                conn.execute("UPDATE lectures SET url = ? WHERE id = ?", (stream_url, lid))
                conn.execute("INSERT INTO notes (lecture_id, updated_at) VALUES (?, ?)", (lid, now))
                imported.append({"id": lid, "title": title, "course": course_name, "url": stream_url})
        for name in {item["course"] for item in imported}:
            append_lessons(conn, name, [x["id"] for x in imported if x["course"] == name])
        conn.commit()
        return jsonify({"imported_count": len(imported), "skipped_count": skipped, "imported": imported}), 201
    finally:
        conn.close()


@app.route("/api/stream-local/<int:lecture_id>", methods=["GET"])
def stream_local_media(lecture_id: int):
    conn = get_connection()
    try:
        lec = conn.execute("SELECT local_file_path FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
        fpath = lec["local_file_path"] if lec else ""
        if not fpath or not os.path.isfile(fpath):
            return jsonify({"error": "Local media file not found."}), 404
        if os.path.splitext(fpath)[1].lower() not in _ALLOWED_AUDIO_VIDEO_EXTS:
            return jsonify({"error": "Unsupported media file type."}), 403
        return send_file(fpath, conditional=True)
    finally:
        conn.close()


# =====================================================================
# Learnfaham Integration: Classical Books Library, PDF Ink & Hifz/Mutoon
# =====================================================================

@app.route("/api/books", methods=["GET"])
def list_books_route():
    category = (request.args.get("category") or "All").strip()
    q = (request.args.get("q") or "").strip().lower()
    conn = get_connection()
    try:
        sql = "SELECT * FROM books WHERE 1=1"
        params: list = []
        if category and category != "All":
            sql += " AND category = ?"
            params.append(category)
        if q:
            sql += " AND (LOWER(title_en) LIKE ? OR LOWER(title_ar) LIKE ? OR LOWER(author_en) LIKE ? OR LOWER(author_ar) LIKE ?)"
            like = f"%{q}%"
            params.extend([like, like, like, like])
        sql += " ORDER BY id ASC"
        rows = [row_to_dict(r) for r in conn.execute(sql, params).fetchall()]
        return jsonify({"books": rows})
    finally:
        conn.close()


@app.route("/api/books", methods=["POST"])
def create_book_route():
    data = request.get_json(silent=True) or {}
    title_en = (data.get("title_en") or "").strip()
    if not title_en:
        return jsonify({"error": "Book title is required."}), 400
    conn = get_connection()
    try:
        now = utc_now()
        cur = conn.execute(
            """
            INSERT INTO books (title_en, title_ar, author_en, author_ar, description_en, category, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                title_en,
                (data.get("title_ar") or "").strip(),
                (data.get("author_en") or "").strip(),
                (data.get("author_ar") or "").strip(),
                (data.get("description_en") or "").strip(),
                (data.get("category") or "General").strip(),
                now,
            ),
        )
        conn.commit()
        book = conn.execute("SELECT * FROM books WHERE id = ?", (cur.lastrowid,)).fetchone()
        return jsonify({"book": row_to_dict(book)}), 201
    finally:
        conn.close()


@app.route("/api/books/<int:book_id>", methods=["DELETE"])
def delete_book_route(book_id: int):
    conn = get_connection()
    try:
        conn.execute("DELETE FROM books WHERE id = ?", (book_id,))
        conn.commit()
        return jsonify({"ok": True})
    finally:
        conn.close()


@app.route("/api/books/<int:book_id>/upload-pdf", methods=["POST"])
def upload_book_pdf_route(book_id: int):
    edition = (request.form.get("edition") or "en").strip().lower()
    if edition not in ("en", "ar"):
        edition = "en"
    f = request.files.get("file")
    if not f or not f.filename:
        return jsonify({"error": "PDF file is required."}), 400
    safe_name = f"book_{book_id}_{edition}_{uuid.uuid4().hex[:8]}.pdf"
    os.makedirs(UPLOADS_DIR, exist_ok=True)
    dest = os.path.join(UPLOADS_DIR, safe_name)
    f.save(dest)
    url = f"/api/uploads/{safe_name}"
    col = "pdf_url_ar" if edition == "ar" else "pdf_url"
    conn = get_connection()
    try:
        conn.execute(f"UPDATE books SET {col} = ? WHERE id = ?", (url, book_id))
        conn.commit()
        book = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
        return jsonify({"book": row_to_dict(book), "url": url})
    finally:
        conn.close()


@app.route("/api/books/<int:book_id>/ink", methods=["GET"])
def list_book_ink_route(book_id: int):
    edition = (request.args.get("edition") or "en").strip()
    page = int(request.args.get("page") or 1)
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM pdf_ink_strokes WHERE book_id = ? AND edition = ? AND page_number = ? ORDER BY id ASC",
            (book_id, edition, page),
        ).fetchall()
        strokes = []
        for r in rows:
            d = row_to_dict(r)
            try:
                d["points"] = json.loads(d.get("points_json") or "[]")
            except Exception:
                d["points"] = []
            strokes.append(d)
        return jsonify({"strokes": strokes})
    finally:
        conn.close()


@app.route("/api/books/<int:book_id>/ink", methods=["POST"])
def save_book_ink_route(book_id: int):
    data = request.get_json(silent=True) or {}
    edition = (data.get("edition") or "en").strip()
    page = int(data.get("page_number") or 1)
    color = (data.get("color") or "#2563eb").strip()
    width = float(data.get("width") or 2.5)
    points = data.get("points") or []
    if not isinstance(points, list) or len(points) < 2:
        return jsonify({"error": "Invalid stroke points."}), 400
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO pdf_ink_strokes (book_id, edition, page_number, color, width, points_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (book_id, edition, page, color, width, json.dumps(points), utc_now()),
        )
        conn.commit()
        return jsonify({"id": cur.lastrowid, "ok": True}), 201
    finally:
        conn.close()


@app.route("/api/books/<int:book_id>/ink", methods=["DELETE"])
def clear_book_ink_route(book_id: int):
    edition = (request.args.get("edition") or "en").strip()
    page = int(request.args.get("page") or 1)
    conn = get_connection()
    try:
        conn.execute(
            "DELETE FROM pdf_ink_strokes WHERE book_id = ? AND edition = ? AND page_number = ?",
            (book_id, edition, page),
        )
        conn.commit()
        return jsonify({"ok": True})
    finally:
        conn.close()


@app.route("/api/hifz", methods=["GET"])
def list_hifz_route():
    conn = get_connection()
    try:
        matns = [row_to_dict(m) for m in conn.execute("SELECT * FROM hifz_matns ORDER BY id ASC").fetchall()]
        passages = [row_to_dict(p) for p in conn.execute("SELECT * FROM hifz_passages ORDER BY matn_id ASC, order_index ASC, id ASC").fetchall()]
        by_matn: dict = {}
        for p in passages:
            by_matn.setdefault(p["matn_id"], []).append(p)
        for m in matns:
            m["passages"] = by_matn.get(m["id"], [])
        return jsonify({"matns": matns})
    finally:
        conn.close()


@app.route("/api/hifz/matns", methods=["POST"])
def create_hifz_matn_route():
    data = request.get_json(silent=True) or {}
    title_en = (data.get("title_en") or "").strip()
    if not title_en:
        return jsonify({"error": "Title is required."}), 400
    conn = get_connection()
    try:
        cur = conn.execute(
            "INSERT INTO hifz_matns (title_en, title_ar, category, created_at) VALUES (?, ?, ?, ?)",
            (title_en, (data.get("title_ar") or "").strip(), (data.get("category") or "Aqeedah").strip(), utc_now()),
        )
        conn.commit()
        m = row_to_dict(conn.execute("SELECT * FROM hifz_matns WHERE id = ?", (cur.lastrowid,)).fetchone())
        m["passages"] = []
        return jsonify({"matn": m}), 201
    finally:
        conn.close()


@app.route("/api/hifz/matns/<int:matn_id>", methods=["DELETE"])
def delete_hifz_matn_route(matn_id: int):
    conn = get_connection()
    try:
        conn.execute("DELETE FROM hifz_matns WHERE id = ?", (matn_id,))
        conn.commit()
        return jsonify({"ok": True})
    finally:
        conn.close()


@app.route("/api/hifz/matns/<int:matn_id>/passages", methods=["POST"])
def add_hifz_passage_route(matn_id: int):
    data = request.get_json(silent=True) or {}
    arabic = (data.get("arabic_text") or "").strip()
    if not arabic:
        return jsonify({"error": "Arabic text is required."}), 400
    conn = get_connection()
    try:
        order_idx = int(data.get("order_index") or 1)
        cur = conn.execute(
            """
            INSERT INTO hifz_passages (matn_id, order_index, title, arabic_text, translation_en, stage)
            VALUES (?, ?, ?, ?, ?, 0)
            """,
            (
                matn_id,
                order_idx,
                (data.get("title") or f"Passage {order_idx}").strip(),
                arabic,
                (data.get("translation_en") or "").strip(),
            ),
        )
        conn.commit()
        p = conn.execute("SELECT * FROM hifz_passages WHERE id = ?", (cur.lastrowid,)).fetchone()
        return jsonify({"passage": row_to_dict(p)}), 201
    finally:
        conn.close()


@app.route("/api/hifz/passages/<int:passage_id>/review", methods=["POST"])
def review_hifz_passage_route(passage_id: int):
    from datetime import datetime, timedelta, timezone
    data = request.get_json(silent=True) or {}
    stage = max(0, min(3, int(data.get("stage") or 0)))
    days_map = {0: 0, 1: 1, 2: 3, 3: 7}
    next_rev = (datetime.now(timezone.utc) + timedelta(days=days_map[stage])).isoformat()
    conn = get_connection()
    try:
        conn.execute(
            "UPDATE hifz_passages SET stage = ?, last_reviewed_at = ?, next_review_at = ? WHERE id = ?",
            (stage, utc_now(), next_rev, passage_id),
        )
        conn.commit()
        p = conn.execute("SELECT * FROM hifz_passages WHERE id = ?", (passage_id,)).fetchone()
        return jsonify({"passage": row_to_dict(p)})
    finally:
        conn.close()


@app.route("/api/hifz/import-matn", methods=["POST"])
def import_structured_matn_route():
    """Import a trilingual Matn JSON ({ matn_id, title: {ar,en,ur}, sections: [{ heading, text: {ar,en,ur}, dalil }] })."""
    data = request.get_json(silent=True) or {}
    title_obj = data.get("title")
    sections = data.get("sections") or []
    if not isinstance(title_obj, dict) or not isinstance(sections, list) or not sections:
        return jsonify({"error": "Invalid Matn JSON: requires title object and sections array."}), 400
    title_en = str(title_obj.get("en") or title_obj.get("ar") or data.get("matn_id") or "Matn").strip()
    title_ar = str(title_obj.get("ar") or "").strip()
    category = str(data.get("category") or "Aqeedah").strip().capitalize()
    conn = get_connection()
    try:
        existing = conn.execute(
            "SELECT id FROM hifz_matns WHERE LOWER(title_en) = LOWER(?) OR (title_ar != '' AND title_ar = ?)",
            (title_en, title_ar),
        ).fetchone()
        if existing:
            matn_id = int(existing["id"])
        else:
            matn_id = int(
                conn.execute(
                    "INSERT INTO hifz_matns (title_en, title_ar, category, created_at) VALUES (?, ?, ?, ?)",
                    (title_en, title_ar, category, utc_now()),
                ).lastrowid
            )
        added = 0
        for i, sec in enumerate(sections, 1):
            if not isinstance(sec, dict):
                continue
            head = sec.get("heading") if isinstance(sec.get("heading"), dict) else (sec.get("chapter_title") if isinstance(sec.get("chapter_title"), dict) else {})
            txt = sec.get("text") if isinstance(sec.get("text"), dict) else {}
            ar_txt = str(txt.get("ar") or "").strip()
            if not ar_txt:
                continue
            p_title = str(head.get("en") or head.get("ar") or f"Section {i}").strip()
            en_txt = str(txt.get("en") or "").strip()
            ur_txt = str(txt.get("ur") or "").strip()
            dalil_str = json.dumps(sec.get("dalil") or sec.get("references") or [], ensure_ascii=False)
            order_idx = int(sec.get("order") or i)
            dup = conn.execute(
                "SELECT id FROM hifz_passages WHERE matn_id = ? AND title = ?",
                (matn_id, p_title),
            ).fetchone()
            if dup:
                conn.execute(
                    """
                    UPDATE hifz_passages
                    SET order_index=?, arabic_text=?, translation_en=?, translation_ur=?, dalil_json=?
                    WHERE id=?
                    """,
                    (order_idx, ar_txt, en_txt, ur_txt, dalil_str, dup["id"]),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO hifz_passages (matn_id, order_index, title, arabic_text, translation_en, translation_ur, dalil_json, stage)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 0)
                    """,
                    (matn_id, order_idx, p_title, ar_txt, en_txt, ur_txt, dalil_str),
                )
                added += 1
        conn.commit()
        return jsonify({"ok": True, "matn_id": matn_id, "added_count": added}), 201
    finally:
        conn.close()




@app.route("/api/hifz/matns/<int:matn_id>/bulk-passages", methods=["POST"])
def bulk_add_hifz_passages_route(matn_id: int):
    data = request.get_json(silent=True) or {}
    items = data.get("passages") or []
    if not isinstance(items, list) or not items:
        return jsonify({"error": "passages array is required."}), 400
    conn = get_connection()
    try:
        max_row = conn.execute(
            "SELECT COALESCE(MAX(order_index), 0) AS mx FROM hifz_passages WHERE matn_id = ?",
            (matn_id,),
        ).fetchone()
        next_idx = int((max_row["mx"] if max_row else 0) or 0) + 1
        added = 0
        for item in items:
            if not isinstance(item, dict):
                continue
            arabic = str(item.get("arabic_text") or "").strip()
            if not arabic:
                continue
            title = str(item.get("title") or f"Passage {next_idx}").strip()
            trans = str(item.get("translation_en") or "").strip()
            conn.execute(
                """
                INSERT INTO hifz_passages (matn_id, order_index, title, arabic_text, translation_en, stage)
                VALUES (?, ?, ?, ?, ?, 0)
                """,
                (matn_id, next_idx, title, arabic, trans),
            )
            next_idx += 1
            added += 1
        conn.commit()
        return jsonify({"added_count": added}), 201
    finally:
        conn.close()


# =====================================================================
# Open Sources Hub (from D:\Learnfaham): Shamela MCP + Archive.org PDFs
# =====================================================================

def _call_shamela_mcp(tool_name: str, arguments: dict) -> dict:
    payload = {
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": {"name": tool_name, "arguments": arguments},
    }
    resp = requests.post(
        "https://mcp.shamela.ws",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
        },
        json=payload,
        timeout=30,
    )
    if not resp.ok:
        raise RuntimeError(f"Shamela MCP returned HTTP {resp.status_code}")
    raw_text = resp.text.strip()
    if raw_text.startswith("event:") or "\ndata:" in raw_text:
        for ln in raw_text.splitlines():
            if ln.startswith("data:"):
                raw_text = ln[5:].strip()
                break
    data = json.loads(raw_text)
    if data.get("error"):
        raise RuntimeError(data["error"].get("message", "Shamela MCP error"))
    result = data.get("result") or {}
    if isinstance(result.get("structuredContent"), dict):
        return result["structuredContent"]
    for item in result.get("content") or []:
        if isinstance(item, dict) and item.get("type") == "text":
            try:
                return json.loads(item["text"])
            except Exception:
                return {"text": item["text"]}
    return result


@app.route("/api/sources/shamela/search", methods=["POST"])
def shamela_search_route():
    data = request.get_json(silent=True) or {}
    q = str(data.get("query") or "").strip()
    if not q:
        return jsonify({"error": "Arabic search phrase is required."}), 400
    args: dict = {"keywords": [q], "difficulty": "medium"}
    if str(data.get("book_query") or "").strip():
        args["book_queries"] = [str(data["book_query"]).strip()]
    if str(data.get("author_query") or "").strip():
        args["author_queries"] = [str(data["author_query"]).strip()]
    if data.get("category_id"):
        args["category_ids"] = [int(data["category_id"])]
    try:
        res = _call_shamela_mcp("shamela_find", args)
        layers = res.get("layers") if isinstance(res, dict) else []
        results = []
        if isinstance(layers, list):
            for layer in layers:
                if not isinstance(layer, dict):
                    continue
                for item in layer.get("results") or []:
                    results.append(
                        {
                            "book_id": item.get("book_id"),
                            "page_id": item.get("page_id"),
                            "title": item.get("title") or "",
                            "author": item.get("author") or "",
                            "page_label": item.get("page_label") or item.get("page") or "",
                            "preview": item.get("preview") or item.get("snippet") or item.get("text") or "",
                            "citation": item.get("citation"),
                            "layer": layer.get("key") or "main",
                        }
                    )
        return jsonify({"results": results, "total": len(results)})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/sources/shamela/open", methods=["POST"])
def shamela_open_route():
    data = request.get_json(silent=True) or {}
    book_id = data.get("book_id")
    page_id = data.get("page_id")
    if not book_id or not page_id:
        return jsonify({"error": "book_id and page_id are required."}), 400
    try:
        res = _call_shamela_mcp(
            "shamela_open",
            {"book_id": int(book_id), "page_id": int(page_id), "max_chars": 12000},
        )
        return jsonify(res)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/sources/archive/search", methods=["GET"])
def archive_search_route():
    q = (request.args.get("q") or "").strip()
    if not q:
        return jsonify({"error": "Search query is required."}), 400
    try:
        r = requests.get(
            "https://archive.org/advancedsearch.php",
            params={
                "q": f"({q}) AND mediatype:texts",
                "fl[]": ["identifier", "title", "creator", "year", "downloads"],
                "rows": 18,
                "output": "json",
            },
            timeout=20,
        )
        r.raise_for_status()
        docs = ((r.json().get("response") or {}).get("docs")) or []
        results = []
        for d in docs:
            title = d.get("title")
            creator = d.get("creator")
            results.append(
                {
                    "identifier": d.get("identifier"),
                    "title": title[0] if isinstance(title, list) and title else (title or d.get("identifier")),
                    "creator": ", ".join(creator) if isinstance(creator, list) else (creator or ""),
                    "year": str(d.get("year") or ""),
                    "downloads": int(d.get("downloads") or 0),
                }
            )
        return jsonify({"results": results})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/sources/archive/files/<identifier>", methods=["GET"])
def archive_files_route(identifier: str):
    try:
        r = requests.get(
            f"https://archive.org/metadata/{urllib.parse.quote(identifier.strip())}",
            timeout=20,
        )
        r.raise_for_status()
        data = r.json()
        meta = data.get("metadata") or {}
        pdfs = []
        for f in data.get("files") or []:
            name = str(f.get("name") or "")
            if name.lower().endswith(".pdf"):
                encoded = "/".join(urllib.parse.quote(p) for p in name.split("/"))
                pdfs.append(
                    {
                        "name": name,
                        "size": int(f.get("size") or 0),
                        "url": f"https://archive.org/download/{urllib.parse.quote(identifier.strip())}/{encoded}",
                    }
                )
        title = meta.get("title")
        creator = meta.get("creator")
        return jsonify(
            {
                "identifier": identifier,
                "title": title[0] if isinstance(title, list) and title else (title or identifier),
                "creator": ", ".join(creator) if isinstance(creator, list) else (creator or ""),
                "pdfs": pdfs,
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/sources/archive/import-pdf", methods=["POST"])
def archive_import_pdf_route():
    data = request.get_json(silent=True) or {}
    title_en = str(data.get("title_en") or "").strip()
    pdf_url = str(data.get("pdf_url") or "").strip()
    author_en = str(data.get("author_en") or "").strip()
    category = str(data.get("category") or "General").strip()
    edition = str(data.get("edition") or "en").strip().lower()
    if not title_en or not pdf_url:
        return jsonify({"error": "title_en and pdf_url are required."}), 400
    if not _is_safe_public_url(pdf_url):
        return jsonify({"error": "Only public http/https PDF URLs are allowed."}), 400
    try:
        r = requests.get(pdf_url, timeout=60, stream=True)
        r.raise_for_status()
        os.makedirs(UPLOADS_DIR, exist_ok=True)
        safe_name = f"archive_{uuid.uuid4().hex[:10]}.pdf"
        dest = os.path.join(UPLOADS_DIR, safe_name)
        max_bytes = 100 * 1024 * 1024  # 100 MB safety limit
        written = 0
        first_chunk = b""
        with open(dest, "wb") as out:
            for chunk in r.iter_content(chunk_size=65536):
                if chunk:
                    if not first_chunk:
                        first_chunk = chunk[:8]
                        if not first_chunk.startswith(b"%PDF-"):
                            out.close()
                            os.remove(dest)
                            return jsonify({"error": "URL did not return a valid PDF file."}), 400
                    written += len(chunk)
                    if written > max_bytes:
                        out.close()
                        os.remove(dest)
                        return jsonify({"error": "PDF exceeds 100 MB limit."}), 400
                    out.write(chunk)
        local_url = f"/api/uploads/{safe_name}"
        conn = get_connection()
        try:
            col_en = local_url if edition != "ar" else ""
            col_ar = local_url if edition == "ar" else ""
            cur = conn.execute(
                """
                INSERT INTO books (title_en, title_ar, author_en, author_ar, description_en, category, pdf_url, pdf_url_ar, created_at)
                VALUES (?, '', ?, '', 'Imported from Archive.org', ?, ?, ?, ?)
                """,
                (title_en, author_en, category, col_en, col_ar, utc_now()),
            )
            conn.commit()
            book = conn.execute("SELECT * FROM books WHERE id = ?", (cur.lastrowid,)).fetchone()
            return jsonify({"book": row_to_dict(book)}), 201
        finally:
            conn.close()
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500


# =====================================================================
# On-Demand Offline Shamela4 Book Importer (AuthenticIlm/Shamela4_Full_DB)
# =====================================================================
_SHAMELA4_REPO = "AuthenticIlm/Shamela4_Full_DB"
_SHAMELA4_DIR = os.path.join(UPLOADS_DIR, "shamela4")
_SHAMELA4_CATS_CACHE: list = []
_SHAMELA4_BOOKS_CACHE: dict = {}


def _strip_shamela_html(text: str) -> str:
    txt = re.sub(r"<[^>]+>", "", str(text or ""))
    return txt.replace("\r\n", "\n").replace("\r", "\n").strip()


@app.route("/api/sources/shamela4/categories", methods=["GET"])
def shamela4_categories_route():
    global _SHAMELA4_CATS_CACHE
    if _SHAMELA4_CATS_CACHE:
        return jsonify({"categories": _SHAMELA4_CATS_CACHE})
    try:
        r = requests.get(
            f"https://huggingface.co/api/datasets/{_SHAMELA4_REPO}/tree/main",
            timeout=20,
        )
        r.raise_for_status()
        cats = []
        for it in r.json():
            if it.get("type") == "directory":
                path = str(it.get("path") or "")
                if re.match(r"^\d+__", path):
                    label = path.split("__", 1)[1].replace("-", " ")
                    cats.append({"folder": path, "label": label})
        _SHAMELA4_CATS_CACHE = cats
        return jsonify({"categories": cats})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/sources/shamela4/books", methods=["GET"])
def shamela4_books_route():
    folder = (request.args.get("category") or "").strip()
    q = (request.args.get("q") or "").strip().lower()
    if not folder:
        return jsonify({"error": "category folder is required."}), 400
    try:
        if folder not in _SHAMELA4_BOOKS_CACHE:
            enc = urllib.parse.quote(folder)
            r = requests.get(
                f"https://huggingface.co/api/datasets/{_SHAMELA4_REPO}/tree/main/{enc}",
                timeout=25,
            )
            r.raise_for_status()
            books = []
            for it in r.json():
                if it.get("type") != "directory":
                    continue
                path = str(it.get("path") or "")
                name = path.split("/", 1)[-1]
                bid_str, _, slug = name.partition("__")
                title = slug.replace("-", " ").strip() or name
                books.append(
                    {
                        "book_id": int(bid_str) if bid_str.isdigit() else bid_str,
                        "path": path,
                        "title": title,
                        "category": folder.split("__", 1)[-1].replace("-", " "),
                    }
                )
            _SHAMELA4_BOOKS_CACHE[folder] = books
        all_books = _SHAMELA4_BOOKS_CACHE[folder]
        filtered = [b for b in all_books if not q or q in b["title"].lower() or q in str(b["book_id"])]
        return jsonify({"books": filtered[:80], "total": len(filtered)})
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/sources/shamela4/download", methods=["POST"])
def shamela4_download_route():
    data = request.get_json(silent=True) or {}
    path = str(data.get("path") or "").strip()
    if not path or ".." in path:
        return jsonify({"error": "Valid book path is required."}), 400
    try:
        enc = "/".join(urllib.parse.quote(p) for p in path.split("/"))
        base = f"https://huggingface.co/datasets/{_SHAMELA4_REPO}/resolve/main/{enc}"
        meta_res = requests.get(f"{base}/book_metadata.json", timeout=20)
        meta_res.raise_for_status()
        meta = meta_res.json()
        raw_bid = str(meta.get("book_id") or path.split("/")[-1].split("__")[0])
        book_id = re.sub(r"[^a-zA-Z0-9_-]", "", raw_bid)
        if not book_id:
            return jsonify({"error": "Invalid book ID in metadata."}), 400

        toc_items = []
        toc_res = requests.get(f"{base}/toc.jsonl", timeout=30)
        if toc_res.ok:
            for ln in toc_res.text.splitlines():
                ln = ln.strip()
                if not ln:
                    continue
                try:
                    obj = json.loads(ln)
                    toc_items.append({"page_id": obj.get("page_id"), "title": obj.get("title_text") or ""})
                except Exception:
                    continue

        pages = []
        pages_res = requests.get(f"{base}/pages.jsonl", timeout=60)
        pages_res.raise_for_status()
        for ln in pages_res.text.splitlines():
            ln = ln.strip()
            if not ln:
                continue
            try:
                obj = json.loads(ln)
                pages.append(
                    {
                        "page_id": obj.get("page_id"),
                        "page_num": obj.get("page_num") or len(pages) + 1,
                        "part": obj.get("part"),
                        "body": _strip_shamela_html(obj.get("body") or ""),
                    }
                )
            except Exception:
                continue

        os.makedirs(_SHAMELA4_DIR, exist_ok=True)
        record = {
            "book_id": book_id,
            "title_ar": meta.get("title_ar") or path.split("/")[-1],
            "author_ar": meta.get("main_author_name_ar") or "",
            "category_ar": meta.get("category_name_ar") or "",
            "page_count": len(pages),
            "downloaded_at": utc_now(),
            "toc": toc_items[:400],
            "pages": pages,
        }
        dest = os.path.join(_SHAMELA4_DIR, f"{book_id}.json")
        tmp_dest = dest + ".tmp"
        with open(tmp_dest, "w", encoding="utf-8") as f:
            json.dump(record, f, ensure_ascii=False)
        os.replace(tmp_dest, dest)
        size_kb = round(os.path.getsize(dest) / 1024, 1)
        return jsonify(
            {
                "ok": True,
                "book": {
                    "book_id": book_id,
                    "title_ar": record["title_ar"],
                    "author_ar": record["author_ar"],
                    "category_ar": record["category_ar"],
                    "page_count": len(pages),
                    "size_kb": size_kb,
                },
            }
        ), 201
    except Exception as exc:
        return jsonify({"error": str(exc)}), 502


@app.route("/api/sources/shamela4/offline", methods=["GET"])
def shamela4_list_offline_route():
    os.makedirs(_SHAMELA4_DIR, exist_ok=True)
    items = []
    for fn in sorted(os.listdir(_SHAMELA4_DIR)):
        if not fn.endswith(".json"):
            continue
        full = os.path.join(_SHAMELA4_DIR, fn)
        try:
            with open(full, encoding="utf-8") as f:
                data = json.load(f)
            items.append(
                {
                    "book_id": str(data.get("book_id") or fn[:-5]),
                    "title_ar": data.get("title_ar") or fn[:-5],
                    "author_ar": data.get("author_ar") or "",
                    "category_ar": data.get("category_ar") or "",
                    "page_count": int(data.get("page_count") or len(data.get("pages") or [])),
                    "size_kb": round(os.path.getsize(full) / 1024, 1),
                }
            )
        except Exception:
            continue
    return jsonify({"books": items})


@app.route("/api/sources/shamela4/offline/<book_id>", methods=["GET"])
def shamela4_read_offline_route(book_id: str):
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", book_id)
    full = os.path.join(_SHAMELA4_DIR, f"{safe_id}.json")
    if not os.path.isfile(full):
        return jsonify({"error": "Offline book not found."}), 404
    with open(full, encoding="utf-8") as f:
        data = json.load(f)
    pages = data.get("pages") or []
    q = (request.args.get("q") or "").strip()
    page_id_param = request.args.get("page_id")
    idx = int(request.args.get("page") or 0)
    if page_id_param:
        for i, p in enumerate(pages):
            if str(p.get("page_id")) == str(page_id_param):
                idx = i
                break
    idx = max(0, min(len(pages) - 1, idx)) if pages else 0
    hits = []
    if q:
        for i, p in enumerate(pages):
            body = p.get("body") or ""
            pos = body.find(q)
            if pos >= 0:
                start = max(0, pos - 40)
                end = min(len(body), pos + len(q) + 80)
                hits.append({"index": i, "page_num": p.get("page_num"), "snippet": body[start:end]})
                if len(hits) >= 25:
                    break
    return jsonify(
        {
            "book_id": data.get("book_id"),
            "title_ar": data.get("title_ar"),
            "author_ar": data.get("author_ar"),
            "category_ar": data.get("category_ar"),
            "total_pages": len(pages),
            "page_index": idx,
            "page": pages[idx] if pages else None,
            "toc": data.get("toc") or [],
            "hits": hits,
        }
    )


@app.route("/api/sources/shamela4/offline/<book_id>", methods=["DELETE"])
def shamela4_delete_offline_route(book_id: str):
    safe_id = re.sub(r"[^a-zA-Z0-9_-]", "", book_id)
    full = os.path.join(_SHAMELA4_DIR, f"{safe_id}.json")
    if os.path.isfile(full):
        os.remove(full)
    return jsonify({"ok": True})




@app.route("/api/export", methods=["GET"])
def export_library_backup_route():
    conn = get_connection()
    try:
        dump = {
            "exported_at": utc_now(),
            "books": [row_to_dict(r) for r in conn.execute("SELECT * FROM books").fetchall()],
            "hifz_matns": [row_to_dict(r) for r in conn.execute("SELECT * FROM hifz_matns").fetchall()],
            "hifz_passages": [row_to_dict(r) for r in conn.execute("SELECT * FROM hifz_passages").fetchall()],
            "lectures": [row_to_dict(r) for r in conn.execute("SELECT id, title, url, subject, course, output_language, is_completed FROM lectures").fetchall()],
            "flashcards": [row_to_dict(r) for r in conn.execute("SELECT * FROM flashcards").fetchall()],
        }
        return jsonify(dump)
    finally:
        conn.close()


# Serve React SPA in production
@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_spa(path: str):
    if path and os.path.exists(os.path.join(FRONTEND_DIST, path)):
        return send_from_directory(FRONTEND_DIST, path)
    index_path = os.path.join(FRONTEND_DIST, "index.html")
    if os.path.exists(index_path):
        resp = send_from_directory(FRONTEND_DIST, "index.html")
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
        return resp
    return jsonify({"message": "My Learning Hub API is running on port 5001."})


def app_port() -> int:
    """APP_PORT, or a number saved in port.txt in the project folder, else 5001."""
    value = os.environ.get("APP_PORT", "")
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "port.txt")
    if not value and os.path.isfile(path):
        with open(path, encoding="utf-8-sig") as handle:
            value = handle.read()
    raw = value.strip()
    if raw.isdigit():
        p = int(raw)
        if 1 <= p <= 65535:
            return p
    return 5001


app.register_blueprint(create_blueprint(get_settings_dict))
app.register_blueprint(backup_bp)
app.register_blueprint(providers_bp)
app.register_blueprint(setup_bp)
app.register_blueprint(matn_sync_bp)
app.register_blueprint(fatwa_bp)
app.register_blueprint(primary_sources_bp)
app.register_blueprint(course_exam_bp)


if __name__ == "__main__":
    _debug = os.environ.get("FLASK_DEBUG", "").strip().lower() in ("1", "true", "yes")
    app.run(host="127.0.0.1", port=app_port(), debug=_debug)
