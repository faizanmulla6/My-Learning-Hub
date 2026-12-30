"""Routes for subjects, lesson-level links and the PDF to Mutoon converter."""

import json
import os
import uuid

from flask import Blueprint, jsonify, request

from db import UPLOADS_DIR, get_connection, utc_now
from matn_converter import DEFAULT_TEMPLATE, convert_pdf, to_passages

SUBJECTS = [
    "Quran", "Arabic", "Aqeedah", "Hadith", "Fiqh", "Usul al-Fiqh",
    "Tafsir", "Adab", "Seerah", "General Personal Development",
]


def append_lessons(conn, course: str, new_ids) -> None:
    """Number newly imported lessons after the ones already in the course."""
    new_ids = [i for i in new_ids if i]
    if not new_ids:
        return
    marks = ",".join("?" * len(new_ids))
    last = conn.execute(
        f"SELECT COALESCE(MAX(course_order), 0) AS mx, COUNT(*) AS n FROM lectures "
        f"WHERE course = ? AND id NOT IN ({marks})",
        (course, *new_ids),
    ).fetchone()
    start = max(last["mx"] or 0, last["n"])
    rows = conn.execute(
        f"SELECT id FROM lectures WHERE id IN ({marks}) ORDER BY course_order, id", new_ids
    ).fetchall()
    for offset, row in enumerate(rows, 1):
        conn.execute("UPDATE lectures SET course_order = ? WHERE id = ?", (start + offset, row["id"]))


def create_blueprint(get_settings):
    bp = Blueprint("academic", __name__)

    @bp.route("/api/subjects", methods=["GET", "POST"])
    def subjects():
        conn = get_connection()
        try:
            if request.method == "POST":
                name = ((request.get_json(silent=True) or {}).get("name") or "").strip()
                if not name:
                    return jsonify({"error": "Subject name is required."}), 400
                conn.execute("INSERT OR IGNORE INTO subjects (name) VALUES (?)", (name,))
                conn.commit()
            names = list(SUBJECTS)
            for sql in (
                "SELECT name FROM subjects ORDER BY name",
                "SELECT DISTINCT subject AS name FROM lectures ORDER BY subject",
            ):
                for row in conn.execute(sql).fetchall():
                    if row["name"] and row["name"] not in names:
                        names.append(row["name"])
            courses = conn.execute(
                "SELECT DISTINCT subject, course FROM lectures ORDER BY course"
            ).fetchall()
            return jsonify({"subjects": names, "courses": [dict(c) for c in courses]})
        finally:
            conn.close()

    @bp.route("/api/lecture-resources", methods=["GET", "POST"])
    def lecture_resources():
        data = request.get_json(silent=True) or {}
        conn = get_connection()
        try:
            if request.method == "POST":
                lecture_id, kind, ref_id = data.get("lecture_id"), data.get("kind"), data.get("ref_id")
                if kind not in ("book", "matn") or not isinstance(lecture_id, int) or not isinstance(ref_id, int):
                    return jsonify({"error": "lecture_id, kind and ref_id are required."}), 400
                conn.execute(
                    "INSERT OR REPLACE INTO lecture_resources (lecture_id, kind, ref_id, pages) VALUES (?, ?, ?, ?)",
                    (lecture_id, kind, ref_id, str(data.get("pages") or "").strip()),
                )
                conn.commit()
                return jsonify({"ok": True})
            rows = conn.execute(
                "SELECT * FROM lecture_resources WHERE lecture_id = ? ORDER BY id",
                (request.args.get("lecture_id", type=int),),
            ).fetchall()
            return jsonify({"resources": [dict(r) for r in rows]})
        finally:
            conn.close()

    @bp.route("/api/lecture-resources/<int:link_id>", methods=["DELETE"])
    def delete_lecture_resource(link_id):
        conn = get_connection()
        try:
            conn.execute("DELETE FROM lecture_resources WHERE id = ?", (link_id,))
            conn.commit()
            return jsonify({"ok": True})
        finally:
            conn.close()

    @bp.route("/api/converter/pdf", methods=["POST"])
    def convert():
        form = request.form
        temp = None
        conn = get_connection()
        try:
            upload = request.files.get("file")
            if upload and upload.filename:
                os.makedirs(UPLOADS_DIR, exist_ok=True)
                temp = path = os.path.join(UPLOADS_DIR, f"convert_{uuid.uuid4().hex}.pdf")
                upload.save(path)
            else:
                book = conn.execute(
                    "SELECT pdf_url, pdf_url_ar FROM books WHERE id = ?", (form.get("book_id", type=int),)
                ).fetchone()
                url = book and (book["pdf_url_ar"] or book["pdf_url"])
                path = os.path.join(UPLOADS_DIR, os.path.basename(url or ""))
                if not url or not os.path.isfile(path):
                    return jsonify({"error": "Choose a PDF file, or a library book that has one."}), 400

            template = DEFAULT_TEMPLATE
            sample = request.files.get("sample")
            if sample and sample.filename:
                template = json.loads(sample.read().decode("utf-8-sig"))
                if not isinstance(template, (dict, list)):
                    return jsonify({"error": "The sample must be a JSON object or array."}), 400
                if len(json.dumps(template, ensure_ascii=False)) > 8000:
                    # Keep the shape but only one example of each list.
                    template = _first_items(template)

            settings = get_settings(conn)
            key = settings.get("active_provider", "")
            result = convert_pdf(
                path,
                form.get("start", 1, type=int),
                form.get("end", 0, type=int),
                template,
                form.get("visual") == "true",
                key,
                settings["providers"].get(key, {}),
            )
            return jsonify(result)
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400
        finally:
            conn.close()
            if temp and os.path.exists(temp):
                os.remove(temp)

    @bp.route("/api/converter/save-matn", methods=["POST"])
    def save_matn():
        data = request.get_json(silent=True) or {}
        title = (data.get("title") or "").strip()
        passages = to_passages(data.get("json"))
        if not title or not passages:
            return jsonify({"error": "A title and at least one Arabic passage are required."}), 400
        conn = get_connection()
        try:
            title_ar = ""
            raw_json = data.get("json")
            if isinstance(raw_json, dict) and isinstance(raw_json.get("title"), dict):
                title_ar = str(raw_json["title"].get("ar") or "").strip()
            matn_id = conn.execute(
                "INSERT INTO hifz_matns (title_en, title_ar, category, created_at) VALUES (?, ?, ?, ?)",
                (title, title_ar, (data.get("subject") or "General").strip(), utc_now()),
            ).lastrowid
            for n, p in enumerate(passages, 1):
                conn.execute(
                    "INSERT INTO hifz_passages (matn_id, order_index, title, arabic_text, translation_en, translation_ur, dalil_json, stage) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?, 0)",
                    (
                        matn_id,
                        n,
                        p["title"] or f"Passage {n}",
                        p["arabic_text"],
                        p["translation_en"],
                        p.get("translation_ur", ""),
                        p.get("dalil_json", "[]"),
                    ),
                )
            course = (data.get("course") or "").strip()
            if course:
                conn.execute(
                    "INSERT OR IGNORE INTO course_resources (course, kind, ref_id, created_at) VALUES (?, 'matn', ?, ?)",
                    (course, matn_id, utc_now()),
                )
            conn.commit()
            return jsonify({"matn_id": matn_id, "passages": len(passages)}), 201
        finally:
            conn.close()

    return bp


def _first_items(node):
    if isinstance(node, dict):
        return {k: _first_items(v) for k, v in node.items()}
    if isinstance(node, list):
        return [_first_items(node[0])] if node else []
    return node
