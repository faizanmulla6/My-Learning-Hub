"""User-adjustable Notes Settings. Defaults add nothing to the prompts."""
from typing import Any, Dict

DEFAULTS: Dict[str, Any] = {
    "depth": "standard", "level": "intermediate", "style": "balanced",
    "takeaways": 0, "questions": 0,
    "definitions": True, "comparisons": True,
    "practical_lessons": False, "memorise": False,
    "mindmap": True, "timestamps": True,
    "completeness_check": False, "extra": "",
}

_TEXT = {
    "depth": {
        "brief": "Depth: brief. Keep every main point, ruling and piece of evidence, but shorten explanations and examples.",
        "exhaustive": "Depth: exhaustive. Keep every argument, example, objection, reply, condition and exception the lecturer gives. Do not compress.",
    },
    "level": {
        "beginner": "Reader: a beginner. Use simple words and explain each Islamic or technical term on first use.",
        "advanced": "Reader: an advanced student. Keep technical terminology and fine distinctions; do not explain basic terms.",
    },
    "style": {
        "bullets": "Style: mostly short bullet points.",
        "paragraphs": "Style: mostly connected paragraphs that show how one point leads to the next.",
    },
}


def clean(prefs: Any) -> Dict[str, Any]:
    out = dict(DEFAULTS)
    if isinstance(prefs, dict):
        for key, default in DEFAULTS.items():
            value = prefs.get(key, default)
            if isinstance(value, type(default)):
                out[key] = value
    return out


def guidance(prefs: Any, concise: bool = False) -> str:
    p = clean(prefs)
    lines = []
    for key in ("depth", "level", "style"):
        # Depth and style do not apply to revision notes, which are always short bullets.
        if not (concise and key != "level") and p[key] in _TEXT[key]:
            lines.append(_TEXT[key][p[key]])
    if p["takeaways"] > 0:
        lines.append(f"{'Must Remember' if concise else 'Key takeaways'}: at most {p['takeaways']}.")
    if p["questions"] > 0:
        lines.append(f"Revision questions: {p['questions']} with answers, mixing recall, understanding and application.")
    if not p["definitions"]:
        lines.append("Leave out the definitions or terms section.")
    if not p["comparisons"]:
        lines.append("Leave out comparison tables, but keep differences of opinion in the main text.")
    if p["practical_lessons"]:
        lines.append("Add a 'Practical Lessons' part using only actions or advice the lecturer actually gives.")
    if p["memorise"]:
        lines.append("Add a 'To Memorise' part listing the Ayat, Ahadith, Duas, definitions and classifications quoted in the lecture.")
    if concise and not p["mindmap"]:
        lines.append("Do not include a Mermaid mindmap or any diagram.")
    if concise and not p["timestamps"]:
        lines.append("Do not include timestamps.")
    if p["extra"].strip():
        lines.append(p["extra"].strip()[:2000])
    if not lines:
        return ""
    return ("\n\nNOTES SETTINGS (these override the structure above where they differ; "
            "they never override the accuracy and source rules):\n- " + "\n- ".join(lines))


def _spread(items: list, limit: int) -> list:
    """Keep `limit` items spread across the lecture, so later parts are not cut off."""
    if limit <= 0 or len(items) <= limit:
        return items
    return [items[i * len(items) // limit] for i in range(limit)]


def apply_to_structured(notes: Dict[str, Any], prefs: Any) -> Dict[str, Any]:
    p = clean(prefs)
    for key in ("definitions", "comparisons"):
        if not p[key]:
            notes[key] = []
    notes["key_takeaways"] = _spread(notes.get("key_takeaways", []), p["takeaways"])
    notes["qa_list"] = _spread(notes.get("qa_list", []), p["questions"])
    return notes


REVIEW_REQUEST = (
    "\n\nBelow is a draft made from this transcript. Compare it with the transcript line by line. "
    "Add every missed point, example, condition, exception and quotation, correct anything that differs "
    "from what the lecturer said, and remove anything unsupported. Return the COMPLETE revised notes "
    "in the same format as the draft, not a list of changes.\n\nDRAFT:\n"
)
