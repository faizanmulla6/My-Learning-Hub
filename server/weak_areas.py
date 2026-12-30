"""Find weak topics from exam attempts and flashcard reviews, and plan their revision."""

import json
from datetime import date, timedelta

CREDIT = {"correct": 1.0, "partial": 0.5}


def weak_areas(conn, user_id, course="All Courses"):
    areas = []
    courses = {r[0] for r in conn.execute("SELECT course FROM lectures WHERE COALESCE(user_id, 1) = ?", (user_id,))}
    wanted = courses if course == "All Courses" else courses & {course}
    for exam in conn.execute("SELECT id, course, questions_json FROM course_exams").fetchall():
        if exam["course"] not in wanted:
            continue
        # Only the newest attempt counts, so a topic clears once you pass a retake.
        attempt = conn.execute(
            "SELECT results_json FROM course_exam_attempts WHERE exam_id = ? ORDER BY created_at DESC, id DESC LIMIT 1",
            (exam["id"],),
        ).fetchone()
        if not attempt:
            continue
        results = json.loads(attempt["results_json"] or "{}")
        topics = {}
        for q in json.loads(exam["questions_json"] or "[]"):
            result = results.get(str(q.get("id")))
            if result:
                topics.setdefault(q.get("topic") or "General", []).append(CREDIT.get(result.get("status"), 0))
        for topic, marks in topics.items():
            pct = round(100 * sum(marks) / len(marks))
            if pct < 70:
                areas.append({"course": exam["course"], "topic": topic, "lecture_id": None, "pct": pct,
                              "reason": f"Exam: {pct}% on {len(marks)} question(s)"})
    rows = conn.execute(
        """
        SELECT l.id, l.course, l.title, COUNT(*) AS n FROM flashcards f JOIN lectures l ON l.id = f.lecture_id
        WHERE COALESCE(l.user_id, 1) = ? AND COALESCE(f.last_reviewed_at, '') != ''
              AND (f.repetitions = 0 OR f.ease_factor < 2.2)
        GROUP BY l.id
        """,
        (user_id,),
    ).fetchall()
    for r in rows:
        if r["course"] in wanted:
            areas.append({"course": r["course"], "topic": r["title"], "lecture_id": r["id"], "pct": None,
                          "reason": f"{r['n']} difficult flashcard(s)"})
    # Lowest exam scores first, then flashcard trouble.
    return sorted(areas, key=lambda a: 101 if a["pct"] is None else a["pct"])


def add_to_plan(days, areas, today):
    """Put one 15-minute weak-area task on each coming study day. Returns how many were added."""
    pending = {t["title"] for d in days for t in d["tasks"] if not t.get("done")}
    tasks = [
        {"title": f"Weak area: {a['topic']} ({a['course']})", "lecture_id": a["lecture_id"],
         "minutes": 15, "type": "quiz", "done": False}
        for a in areas
    ]
    tasks = [t for t in tasks if t["title"] not in pending]
    dated = [d for d in days if d.get("date")]
    free = iter([
        d for d in dated
        if d["date"] >= today.isoformat() and not any(t.get("type") == "quiz" and not t.get("done") for t in d["tasks"])
    ])
    weekdays = {date.fromisoformat(d["date"]).weekday() for d in dated} or set(range(7))
    for task in tasks:
        day = next(free, None)
        if day is None:
            last_date = (days[-1].get("date") if days else None) or today.isoformat()
            when = max(today, date.fromisoformat(last_date) + timedelta(days=1))
            while when.weekday() not in weekdays:
                when += timedelta(days=1)
            day = {"day": len(days) + 1, "date": when.isoformat(), "focus": "Weak-area revision",
                   "label": f"Day {len(days) + 1} — {when:%a %d %b}", "tasks": []}
            days.append(day)
        day["tasks"].append(task)
    return len(tasks)
