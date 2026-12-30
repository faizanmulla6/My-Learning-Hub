"""Matching and paging library text without changing a letter of it. Arabic is always returned as stored."""

import re
import unicodedata
from typing import Iterator, List, Optional, Tuple

# Letters people type interchangeably, in Arabic and Urdu keyboards and in Uthmani script.
_SAME = {
    "ٱ": "ا", "ى": "ي", "ی": "ي", "ې": "ي", "ة": "ه", "ہ": "ه", "ھ": "ه", "ۃ": "ه", "ک": "ك", "ـ": None,
    "’": "'", "‘": "'", "ʿ": "'", "ʾ": "'", "\u200c": None, "\u200d": None, "\u200f": None, "\u200e": None,
}
# One table for everything, because searching folds every transcript.
_FOLD = {i: None for i in range(0x20000) if unicodedata.category(chr(i)) in ("Mn", "Me")}
_FOLD.update(str.maketrans(_SAME))
_ARABIC = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")
LONGEST_PASSAGE = 1500


def fold(text: str) -> str:
    """A form for comparing only: no vowel marks, accents or case."""
    if text.isascii():
        return text.lower()
    return unicodedata.normalize("NFKD", text).translate(_FOLD).casefold()


def words_of(query: str) -> List[str]:
    return [w for w in re.split(r"[\s,.;:!?\"()\[\]،؛؟]+", fold(query)) if w]


def has_all(words: List[str], folded: str) -> bool:
    return all(w in folded for w in words)


def shorten(text: str, words: List[str]) -> Tuple[str, bool]:
    """Cut a very long passage at sentence ends, around the match. Never cuts text that contains Arabic."""
    if len(text) <= LONGEST_PASSAGE or _ARABIC.search(text):
        return text, False
    sentences = re.split(r"(?<=[.!?])\s+", text)
    first = next((i for i, s in enumerate(sentences) if any(w in fold(s) for w in words)), 0)
    kept, size = [], 0
    for sentence in sentences[max(0, first - 1):]:
        if kept and size + len(sentence) > LONGEST_PASSAGE:
            break
        kept.append(sentence)
        size += len(sentence)
    return " ".join(kept), True


def find_in_note(note: str, words: List[str]) -> Iterator[Tuple[str, str]]:
    """Yield (heading, line) for each line of a Markdown note that has every word."""
    heading = ""
    for line in note.splitlines():
        stripped = line.strip()
        if stripped.startswith("#"):
            heading = stripped.lstrip("#").strip()
        if stripped and has_all(words, fold(stripped)):
            yield heading, stripped


def pages_of(text: str, size: int) -> List[str]:
    """Split on line ends, so no line, and so no quotation, is cut."""
    pages: List[str] = []
    current: List[str] = []
    length = 0
    for line in text.splitlines():
        if current and length + len(line) > size:
            pages.append("\n".join(current))
            current, length = [], 0
        current.append(line)
        length += len(line) + 1
    pages.append("\n".join(current))
    return pages


def parse_time(value: Optional[str]) -> Optional[float]:
    """Read 90, 1:30 or 1:02:30 as seconds."""
    if value is None or not str(value).strip():
        return None
    parts = str(value).strip().split(":")
    if len(parts) > 3 or not all(re.fullmatch(r"\d{1,6}(\.\d+)?", p) for p in parts):
        raise ValueError(f"{value!r} is not a time. Use 1:30, 1:02:30 or a number of seconds.")
    total = 0.0
    for part in parts:
        total = total * 60 + float(part)
    return total
