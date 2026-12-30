"""Study schedule built without AI: exact lectures, real dates, no invented tasks."""

import math
from datetime import date, timedelta


def lecture_tasks(lectures, budget):
    """One task per unfinished lecture (x1.25 for notes), split if longer than a day."""
    tasks = []
    for lec in lectures:
        if lec["is_completed"]:
            continue
        minutes = math.ceil((lec["duration_seconds"] or 1800) / 60 * 1.25)
        parts = math.ceil(minutes / budget)
        for n in range(1, parts + 1):
            title = lec["title"] + (f" (part {n} of {parts})" if parts > 1 else "")
            tasks.append({"title": title, "lecture_id": lec["id"], "minutes": math.ceil(minutes / parts),
                          "type": "lecture", "done": False})
    return tasks


def pack(tasks, budget, start, weekdays, revision_every):
    days, bucket, used, since, when = [], [], 0, 0, start
    weekdays = set(weekdays) & set(range(7)) or set(range(7))

    def add(items):
        nonlocal when
        while when.weekday() not in weekdays:
            when += timedelta(days=1)
        number = len(days) + 1
        revision = all(t["type"] == "revision" for t in items)
        days.append({"day": number, "date": when.isoformat(), "label": f"Day {number} — {when:%a %d %b}",
                     "focus": "Revision" if revision else "", "tasks": items})
        when += timedelta(days=1)

    def flush():
        nonlocal bucket, used, since
        if not bucket:
            return
        add(bucket)
        bucket, used, since = [], 0, since + 1
        if revision_every and since >= revision_every:
            add([{"title": "Revise notes, flashcards and Matn", "lecture_id": None,
                  "minutes": min(budget, 30), "type": "revision", "done": False}])
            since = 0

    for task in tasks:
        if bucket and used + task["minutes"] > budget:
            flush()
        bucket.append(task)
        used += task["minutes"]
    flush()
    return days


def build_plan(lectures, budget, start, weekdays, revision_every, deadline=""):
    """Return (days, minutes_per_day, warning). Raises the daily time to meet a deadline."""
    budget = max(15, min(360, budget))
    end = date.fromisoformat(deadline) if deadline else None
    minutes = budget
    while True:
        days = pack(lecture_tasks(lectures, minutes), minutes, start, weekdays, revision_every)
        late = bool(end and days and days[-1]["date"] > end.isoformat())
        if not late or minutes >= 360:
            break
        minutes = min(360, minutes + 5)
    warning = ""
    if late:
        warning = f"Even at 360 minutes a day the plan ends after {deadline}."
    elif minutes > budget:
        warning = f"Daily time raised from {budget} to {minutes} minutes to finish by {deadline}."
    return days, minutes, warning


def reschedule(days, budget, today, weekdays, revision_every):
    """Keep finished work as history and move everything unfinished to today onwards."""
    history, pending = [], []
    for day in days:
        done = [t for t in day.get("tasks", []) if t.get("done")]
        if done:
            history.append({**day, "tasks": done})
        pending += [t for t in day.get("tasks", []) if not t.get("done") and t.get("type") != "revision"]
    fresh = pack(pending, budget, today, weekdays, revision_every)
    for number, day in enumerate(history + fresh, 1):
        day["day"] = number
        day["label"] = f"Day {number} — {date.fromisoformat(day['date']):%a %d %b}" if day.get("date") else f"Day {number}"
    return history + fresh
