"""Which minute of which lesson explains each Matn passage."""

from flask import Blueprint, jsonify, request

from db import get_connection

bp = Blueprint("matn_sync", __name__)


@bp.route("/api/sync-points", methods=["GET"])
def list_points():
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT s.*, l.title AS lecture_title FROM sync_points s
            JOIN hifz_passages p ON p.id = s.passage_id
            JOIN lectures l ON l.id = s.lecture_id
            WHERE p.matn_id = ? ORDER BY l.course_order, l.id, s.start_seconds
            """,
            (request.args.get("matn_id", type=int),),
        ).fetchall()
        return jsonify({"points": [dict(r) for r in rows]})
    finally:
        conn.close()


@bp.route("/api/sync-points", methods=["PUT", "DELETE"])
def save_point():
    data = request.get_json(silent=True) or {}
    lecture_id, passage_id = data.get("lecture_id"), data.get("passage_id")
    if not isinstance(lecture_id, int) or not isinstance(passage_id, int):
        return jsonify({"error": "lecture_id and passage_id are required."}), 400
    conn = get_connection()
    try:
        if request.method == "DELETE":
            conn.execute(
                "DELETE FROM sync_points WHERE lecture_id = ? AND passage_id = ?", (lecture_id, passage_id)
            )
        else:
            start, end = data.get("start_seconds"), data.get("end_seconds")
            if not isinstance(start, int) or start < 0 or (end is not None and (not isinstance(end, int) or end <= start)):
                return jsonify({"error": "The end time must be after the start time."}), 400
            conn.execute(
                "INSERT OR REPLACE INTO sync_points (lecture_id, passage_id, start_seconds, end_seconds) "
                "VALUES (?, ?, ?, ?)",
                (lecture_id, passage_id, start, end),
            )
        conn.commit()
        return jsonify({"ok": True})
    finally:
        conn.close()
