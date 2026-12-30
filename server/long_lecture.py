"""Long-lecture support: lossless splitting, retries and merging of note parts."""

import json
import re
import time
from typing import Any, Callable, Dict, List

import requests


class OutputTruncated(ValueError):
    """The model stopped because it reached its output limit."""


def _line_len(seg: Dict[str, Any]) -> int:
    return len(f"[{seg['timestamp_str']}] {seg['text']}") + 1


def _split_long_segment(seg: Dict[str, Any], max_chars: int) -> List[Dict[str, Any]]:
    limit = max(max_chars - 32, 1)
    text = str(seg["text"])
    pieces = []
    while len(text) > limit:
        cut = text.rfind(" ", 0, limit)
        cut = cut if cut > 0 else limit
        pieces.append(text[:cut])
        text = text[cut:].lstrip()
    pieces.append(text)
    return [{**seg, "text": p} for p in pieces]


def split_segments(segments: List[Dict[str, Any]], max_chars: int) -> List[List[Dict[str, Any]]]:
    """Split the transcript into chunks without dropping any of it."""
    chunks, current, size = [], [], 0
    for seg in segments:
        for piece in _split_long_segment(seg, max_chars):
            if current and size + _line_len(piece) > max_chars:
                chunks.append(current)
                current, size = [], 0
            current.append(piece)
            size += _line_len(piece)
    if current:
        chunks.append(current)
    return chunks


def with_retry(fn: Callable[[], str], attempts: int = 3, base_delay: float = 5.0) -> str:
    """Retry rate limits, server errors and network drops."""
    for attempt in range(attempts):
        try:
            return fn()
        except (requests.Timeout, requests.ConnectionError):
            if attempt == attempts - 1:
                raise
        except ValueError as exc:
            if attempt == attempts - 1 or not re.search(r"API error \((429|5\d\d)\)", str(exc)):
                raise
        time.sleep(base_delay * (attempt + 1))


def map_chunks(chunks, fn, max_depth: int = 2) -> List[Any]:
    """Run fn(chunk, final) per chunk; halve a chunk whose output was cut off."""
    results: List[Any] = []

    def run(chunk, depth):
        final = depth >= max_depth or len(chunk) < 2
        try:
            results.append(fn(chunk, final))
        except (OutputTruncated, json.JSONDecodeError):
            if final:
                raise
            mid = len(chunk) // 2
            run(chunk[:mid], depth + 1)
            run(chunk[mid:], depth + 1)

    for chunk in chunks:
        run(chunk, 0)
    return results


def _unique(items: List[Any], key: Callable[[Any], str]) -> List[Any]:
    seen, out = set(), []
    for item in items:
        k = " ".join(key(item).lower().split())
        if k and k in seen:
            continue
        seen.add(k)
        out.append(item)
    return out


def merge_structured(parts: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Combine per-part structured notes in lecture order."""
    if len(parts) == 1:
        return parts[0]

    def every(name):
        return [x for p in parts for x in p.get(name, [])]

    sections: List[Dict[str, Any]] = []
    for sec in every("sections"):
        heading = sec.get("heading", "").strip().lower()
        if sections and heading and sections[-1].get("heading", "").strip().lower() == heading:
            sections[-1]["blocks"] = sections[-1]["blocks"] + sec["blocks"]
        else:
            sections.append(dict(sec))

    # Merge revision_pack across all parts (keywords, mnemonics, quick points, etc.)
    merged_rev: Dict[str, Any] = {}
    rev_parts = [p.get("revision_pack") for p in parts if isinstance(p.get("revision_pack"), dict)]
    if rev_parts:
        for rk in ("keywords", "mnemonics", "quick_points", "active_recall"):
            vals = [x for rp in rev_parts for x in (rp.get(rk) or []) if x]
            if vals:
                merged_rev[rk] = _unique(vals, lambda x: x if isinstance(x, str) else json.dumps(x, sort_keys=True))
        for rk in ("flashcards", "fill_in_blanks"):
            vals = [x for rp in rev_parts for x in (rp.get(rk) or []) if isinstance(x, dict)]
            if vals:
                merged_rev[rk] = _unique(vals, lambda d: str(d.get("front") or d.get("prompt") or d.get("sentence") or ""))
        summaries = [str(rp.get("one_page_summary") or "").strip() for rp in rev_parts if rp.get("one_page_summary")]
        if summaries:
            merged_rev["one_page_summary"] = "\n\n".join(summaries)
        for rp in rev_parts:
            for k, v in rp.items():
                if k not in merged_rev and v:
                    merged_rev[k] = v

    merged = dict(parts[0])
    merged.update(
        overview=" ".join(p["overview"] for p in parts if p.get("overview")),
        sections=sections,
        definitions=_unique(every("definitions"), lambda d: d.get("term", "")),
        comparisons=every("comparisons"),
        verified_references=_unique(every("verified_references"), lambda v: v.get("reference", "")),
        key_takeaways=_unique(every("key_takeaways"), str),
        qa_list=_unique(every("qa_list"), lambda q: q.get("question", "")),
        unclear_points=_unique(every("unclear_points"), str),
    )
    if merged_rev:
        merged["revision_pack"] = merged_rev
    return merged
