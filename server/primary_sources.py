"""Direct Primary Islamic Source APIs Blueprint (inspired by Athar Al 'Ilm C-SRC).

Zero-key primary sources:
- QuranEnc (https://quranenc.com/api/v1) — curated translations
- HadeethEnc (https://hadeethenc.com/api/v1) — authentic hadith encyclopedia (ar/en/ur)
- Al-Sa'di Tafsir (https://api.quran.com/api/v4/tafsirs/91/by_ayah/{s}:{a})
- UmmahAPI Hadith Kutub Shelf (allowlisted classical collections only)

Optional user-keyed source:
- IslamHouse PDF Catalog (requires ISLAMHOUSE_API_KEY in .env)
"""

import html as html_lib
import os
import re
import time
from typing import Any, Dict

import requests
from flask import Blueprint, jsonify, request

bp = Blueprint("primary_sources", __name__)

TIMEOUT = 15
HEADERS = {"User-Agent": "MyLearningHub/1.0"}

# Allowlisted UmmahAPI hadith collections (matches Athar-Al-Ilm C-SRC contract)
UMMAH_COLLECTIONS = [
    {"id": "bukhari", "label": "Sahih al-Bukhari"},
    {"id": "muslim", "label": "Sahih Muslim"},
    {"id": "abudawud", "label": "Sunan Abi Dawud"},
    {"id": "tirmidhi", "label": "Jami' at-Tirmidhi"},
    {"id": "ibnmajah", "label": "Sunan Ibn Majah"},
    {"id": "nasai", "label": "Sunan an-Nasa'i"},
    {"id": "malik", "label": "Muwatta Malik"},
    {"id": "nawawi", "label": "An-Nawawi's 40 Hadith"},
    {"id": "qudsi", "label": "40 Hadith Qudsi"},
]
UMMAH_ALLOWED_IDS = {c["id"] for c in UMMAH_COLLECTIONS}

# Tiny in-memory cache for static lists (translations / categories)
_CACHE: Dict[str, tuple[float, Any]] = {}
_CACHE_TTL = 3600.0


def _cache_get(key: str):
    item = _CACHE.get(key)
    if not item:
        return None
    ts, val = item
    if time.time() - ts > _CACHE_TTL:
        _CACHE.pop(key, None)
        return None
    return val


def _cache_set(key: str, val: Any) -> None:
    if len(_CACHE) >= 256:
        oldest_key = min(_CACHE, key=lambda k: _CACHE[k][0])
        _CACHE.pop(oldest_key, None)
    _CACHE[key] = (time.time(), val)


def _strip_html(raw: str) -> str:
    if not raw:
        return ""
    s = re.sub(r"<br\s*/?>", "\n", raw, flags=re.I)
    s = re.sub(r"</p\s*>", "\n\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    return html_lib.unescape(s).strip()


# ---------------------------------------------------------------------------
# 1. QuranEnc (zero API key)
# ---------------------------------------------------------------------------
@bp.route("/api/sources/quranenc/translations", methods=["GET"])
def quranenc_translations():
    lang = (request.args.get("lang") or "").strip().lower()
    cache_key = f"quranenc_list_{lang}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return jsonify(cached)
    try:
        url = f"https://quranenc.com/api/v1/translations/list/{lang}" if lang else "https://quranenc.com/api/v1/translations/list"
        r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
        data = r.json()
        out = {"source": "quranenc.com", "translations": data.get("translations") or []}
        _cache_set(cache_key, out)
        return jsonify(out)
    except Exception as exc:
        return jsonify({"error": f"QuranEnc request failed: {exc}"}), 502


@bp.route("/api/sources/quranenc/ayah/<translation_key>/<int:surah>/<int:ayah>", methods=["GET"])
def quranenc_ayah(translation_key: str, surah: int, ayah: int):
    if not re.match(r"^[a-z0-9_]+$", translation_key):
        return jsonify({"error": "Invalid translation key."}), 400
    if not (1 <= surah <= 114 and 1 <= ayah <= 286):
        return jsonify({"error": "Invalid surah or ayah number."}), 400
    try:
        url = f"https://quranenc.com/api/v1/translation/aya/{translation_key}/{surah}/{ayah}"
        r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
        data = r.json()
        return jsonify({"source": "quranenc.com", "result": data.get("result") or data})
    except Exception as exc:
        return jsonify({"error": f"QuranEnc ayah lookup failed: {exc}"}), 502


# ---------------------------------------------------------------------------
# 2. Al-Sa'di Arabic Tafsir (Quran.com API v4 tafsir 91, zero key)
# ---------------------------------------------------------------------------
@bp.route("/api/sources/tafsir/sadi/<int:surah>/<int:ayah>", methods=["GET"])
def tafsir_sadi(surah: int, ayah: int):
    if not (1 <= surah <= 114 and 1 <= ayah <= 286):
        return jsonify({"error": "Invalid surah or ayah number."}), 400
    try:
        url = f"https://api.quran.com/api/v4/tafsirs/91/by_ayah/{surah}:{ayah}"
        r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
        data = r.json()
        taf = data.get("tafsir") or {}
        return jsonify(
            {
                "source": "quran.com (Tafsir al-Sa'di #91)",
                "surah": surah,
                "ayah": ayah,
                "resource_name": taf.get("resource_name") or "التفسير السعدي",
                "text": _strip_html(taf.get("text") or ""),
                "source_note": "Tafsir al-Sa'di Arabic text — verify critical rulings with primary books/scholars.",
            }
        )
    except Exception as exc:
        return jsonify({"error": f"Al-Sa'di tafsir lookup failed: {exc}"}), 502


# ---------------------------------------------------------------------------
# 3. HadeethEnc Encyclopedia (zero API key, ar/en/ur)
# ---------------------------------------------------------------------------
@bp.route("/api/sources/hadeethenc/categories", methods=["GET"])
def hadeethenc_categories():
    lang = (request.args.get("lang") or "en").strip().lower()
    if lang not in ("ar", "en", "ur"):
        lang = "en"
    cache_key = f"hadeethenc_cats_{lang}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return jsonify(cached)
    try:
        r = requests.get(
            "https://hadeethenc.com/api/v1/categories/list/",
            params={"language": lang},
            headers=HEADERS,
            timeout=TIMEOUT,
        )
        cats = r.json() if r.status_code == 200 else []
        out = {"source": "hadeethenc.com", "lang": lang, "categories": cats if isinstance(cats, list) else []}
        _cache_set(cache_key, out)
        return jsonify(out)
    except Exception as exc:
        return jsonify({"error": f"HadeethEnc categories failed: {exc}"}), 502


@bp.route("/api/sources/hadeethenc/list", methods=["GET"])
def hadeethenc_list():
    lang = (request.args.get("lang") or "en").strip().lower()
    cat_id = (request.args.get("category_id") or "").strip()
    page = max(1, int(request.args.get("page") or 1))
    if lang not in ("ar", "en", "ur"):
        lang = "en"
    if not cat_id:
        return jsonify({"error": "category_id is required."}), 400
    try:
        r = requests.get(
            "https://hadeethenc.com/api/v1/hadeeths/list/",
            params={"language": lang, "category_id": cat_id, "page": page, "per_page": 20},
            headers=HEADERS,
            timeout=TIMEOUT,
        )
        data = r.json()
        return jsonify(
            {
                "source": "hadeethenc.com",
                "lang": lang,
                "data": data.get("data") or [],
                "meta": data.get("meta") or {},
            }
        )
    except Exception as exc:
        return jsonify({"error": f"HadeethEnc list failed: {exc}"}), 502


@bp.route("/api/sources/hadeethenc/one/<hadith_id>", methods=["GET"])
def hadeethenc_one(hadith_id: str):
    lang = (request.args.get("lang") or "en").strip().lower()
    if lang not in ("ar", "en", "ur"):
        lang = "en"
    if not re.match(r"^[0-9]+$", hadith_id):
        return jsonify({"error": "Invalid hadith_id."}), 400
    try:
        r = requests.get(
            "https://hadeethenc.com/api/v1/hadeeths/one/",
            params={"language": lang, "id": hadith_id},
            headers=HEADERS,
            timeout=TIMEOUT,
        )
        data = r.json()
        return jsonify({"source": "hadeethenc.com", "lang": lang, "hadith": data})
    except Exception as exc:
        return jsonify({"error": f"HadeethEnc item failed: {exc}"}), 502


# ---------------------------------------------------------------------------
# 4. UmmahAPI Hadith Kutub Shelf (allowlisted collections only — C-SRC)
# ---------------------------------------------------------------------------
@bp.route("/api/sources/ummah/hadith/collections", methods=["GET"])
def ummah_collections():
    return jsonify(
        {
            "source": "ummahapi.com",
            "collections": UMMAH_COLLECTIONS,
            "source_note": "Upstream collection label — NOT a Dorar grading hukm.",
        }
    )


@bp.route("/api/sources/ummah/hadith/<collection>", methods=["GET"])
def ummah_collection_browse(collection: str):
    col = collection.strip().lower()
    if col not in UMMAH_ALLOWED_IDS:
        return jsonify({"error": "Collection not allowed."}), 403
    page = max(1, int(request.args.get("page") or 1))
    limit = min(40, max(1, int(request.args.get("limit") or 15)))
    try:
        r = requests.get(
            f"https://ummahapi.com/api/hadith/{col}",
            params={"page": page, "limit": limit},
            headers=HEADERS,
            timeout=TIMEOUT,
        )
        data = r.json()
        return jsonify(
            {
                "source": "ummahapi.com",
                "collection": col,
                "data": data,
                "source_note": "Upstream collection label — NOT a Dorar grading hukm.",
            }
        )
    except Exception as exc:
        return jsonify({"error": f"UmmahAPI hadith browse failed: {exc}"}), 502


@bp.route("/api/sources/ummah/hadith/<collection>/<number>", methods=["GET"])
def ummah_collection_one(collection: str, number: str):
    col = collection.strip().lower()
    if col not in UMMAH_ALLOWED_IDS:
        return jsonify({"error": "Collection not allowed."}), 403
    if not re.match(r"^[0-9]+(\.[0-9]+)?$", number):
        return jsonify({"error": "Invalid hadith number."}), 400
    try:
        r = requests.get(
            f"https://ummahapi.com/api/hadith/{col}/{number}",
            headers=HEADERS,
            timeout=TIMEOUT,
        )
        data = r.json()
        return jsonify(
            {
                "source": "ummahapi.com",
                "collection": col,
                "number": number,
                "data": data,
                "source_note": "Upstream collection label — NOT a Dorar grading hukm.",
            }
        )
    except Exception as exc:
        return jsonify({"error": f"UmmahAPI hadith lookup failed: {exc}"}), 502


# ---------------------------------------------------------------------------
# 5. IslamHouse PDF Catalog (optional user ISLAMHOUSE_API_KEY in .env)
# ---------------------------------------------------------------------------
@bp.route("/api/sources/islamhouse/status", methods=["GET"])
def islamhouse_status():
    configured = bool((os.environ.get("ISLAMHOUSE_API_KEY") or "").strip())
    return jsonify(
        {
            "configured": configured,
            "message": (
                "IslamHouse API key configured."
                if configured
                else "Optional: set ISLAMHOUSE_API_KEY in .env to browse IslamHouse PDF books directly."
            ),
        }
    )


@bp.route("/api/sources/islamhouse/books", methods=["GET"])
def islamhouse_books():
    key = (os.environ.get("ISLAMHOUSE_API_KEY") or "").strip()
    if not key:
        return jsonify({"error": "islamhouse_key_required: Set ISLAMHOUSE_API_KEY in .env."}), 501
    lang = (request.args.get("lang") or "en").strip().lower()
    if lang not in ("ar", "en", "ur"):
        lang = "en"
    page = max(1, int(request.args.get("page") or 1))
    limit = min(40, max(1, int(request.args.get("limit") or 20)))
    try:
        url = f"https://api.islamhouse.com/v1/{key}/main/books/{lang}/{lang}/{page}/{limit}/json/"
        r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
        if not r.ok:
            return jsonify({"error": f"IslamHouse books request failed (HTTP {r.status_code})."}), 502
        data = r.json()
        return jsonify({"source": "islamhouse.com", "lang": lang, "data": data})
    except Exception as exc:
        safe_msg = str(exc).replace(key, "[REDACTED]") if key else str(exc)
        return jsonify({"error": f"IslamHouse books request failed: {safe_msg}"}), 502
