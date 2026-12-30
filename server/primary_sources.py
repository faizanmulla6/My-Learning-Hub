"""Direct Primary Islamic Source APIs Blueprint (inspired by Athar Al 'Ilm C-SRC).

Zero-key primary sources:
- QuranEnc (https://quranenc.com/api/v1) — curated translations
- HadeethEnc (https://hadeethenc.com/api/v1) — authentic hadith encyclopedia (ar/en/ur)
- Al-Sa'di Tafsir (https://api.quran.com/api/v4/tafsirs/91/by_ayah/{s}:{a})
- UmmahAPI Hadith Kutub Shelf (allowlisted classical collections only)
- IslamHouse API v3 (https://api3.islamhouse.com/v3) — official free public key built in
  (135+ languages: books, videos, audios, articles, fatwas, khutbahs, categories, authors, Quran)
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
# ---------------------------------------------------------------------------
# Strict Language Scope (Arabic, English, Urdu + Roman Urdu notice)
# ---------------------------------------------------------------------------
ALLOWED_PRIMARY_LANGS = ("ar", "en", "ur")
CURATED_QURANENC_KEYS = (
    "english_hilali_khan",
    "english_saheeh",
    "english_rwwad",
    "urdu_junagarhi",
)

# 1. QuranEnc (strictly EN/UR + Arabic text)
# ---------------------------------------------------------------------------
@bp.route("/api/sources/quranenc/translations", methods=["GET"])
def quranenc_translations():
    lang = (request.args.get("lang") or "").strip().lower()
    if lang and lang not in ALLOWED_PRIMARY_LANGS:
        lang = ""
    cache_key = f"quranenc_list_curated_{lang}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return jsonify(cached)
    try:
        url = f"https://quranenc.com/api/v1/translations/list/{lang}" if lang else "https://quranenc.com/api/v1/translations/list"
        r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
        data = r.json()
        raw_list = data.get("translations") or []
        filtered = [
            t for t in raw_list
            if (t.get("language_iso_code") or "").lower() in ALLOWED_PRIMARY_LANGS
            and (not CURATED_QURANENC_KEYS or t.get("key") in CURATED_QURANENC_KEYS or (t.get("language_iso_code") or "").lower() == "ar")
        ]
        # Order: Hilali & Khan, Saheeh, Rowwad, Junagarhi
        order_map = {k: i for i, k in enumerate(CURATED_QURANENC_KEYS)}
        filtered.sort(key=lambda t: order_map.get(t.get("key") or "", 99))
        out = {
            "source": "quranenc.com",
            "translations": filtered,
            "roman_urdu_note": "QuranEnc publishes Arabic, English & Urdu editions only (no native Roman Urdu edition).",
        }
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
# 5. IslamHouse API v3 (official free public key built in; optional env override)
# Docs: https://documenter.getpostman.com/view/7929737/TzkyMfPc
# ---------------------------------------------------------------------------
ISLAMHOUSE_V3_BASE = "https://api3.islamhouse.com/v3"
ISLAMHOUSE_PUBLIC_KEY = "paV29H2gm56kvLPy"
ISLAMHOUSE_ALLOWED_TYPES = {
    "showall",
    "books",
    "videos",
    "audios",
    "articles",
    "fatwa",
    "favorites",
    "programsv",
    "poster",
    "apps",
    "khotab",
}
ISLAMHOUSE_PERIODS = {"day", "week", "month", "year"}

# Verified Salafi / classical Ahlus Sunnah scholar IDs on IslamHouse API v3
SALAFI_SCHOLARS = [
    {"id": 6865, "en": "Shaykh Abdul Aziz ibn Baz", "ar": "عبد العزيز بن باز", "ur": "شیخ عبد العزیز بن باز", "items_count": 2345},
    {"id": 6842, "en": "Shaykh Muhammad ibn Salih al-Uthaymeen", "ar": "محمد بن صالح العثيمين", "ur": "شیخ محمد بن صالح العثیمین", "items_count": 2077},
    {"id": 6829, "en": "Shaykh Salih al-Fawzan", "ar": "صالح بن فوزان الفوزان", "ur": "شیخ صالح الفوزان", "items_count": 577},
    {"id": 7585, "en": "Imam Muhammad Nasir al-Din al-Albani", "ar": "محمد ناصر الدين الألباني", "ur": "امام محمد ناصر الدین البانی", "items_count": 158},
    {"id": 7737, "en": "Shaykh Abdur-Razzaq al-Badr", "ar": "عبد الرزاق بن عبد المحسن البدر", "ur": "شیخ عبد الرزاق البدر", "items_count": 485},
    {"id": 6785, "en": "Imam Muhammad ibn Abd al-Wahhab", "ar": "محمد بن عبد الوهاب", "ur": "امام محمد بن عبد الوہاب", "items_count": 374},
    {"id": 7180, "en": "Imam Abdur-Rahman al-Sa'di", "ar": "عبد الرحمن بن ناصر السعدي", "ur": "امام عبد الرحمن السعدی", "items_count": 368},
    {"id": 6948, "en": "Shaykh al-Islam Ibn Taymiyyah", "ar": "ابن تيمية", "ur": "شیخ الاسلام ابن تیمیہ", "items_count": 163},
    {"id": 6926, "en": "Imam Ibn al-Qayyim", "ar": "ابن القيم", "ur": "امام ابن القیم", "items_count": 182},
    {"id": 7799, "en": "Shaykh Salih Al al-Shaykh", "ar": "صالح بن عبد العزيز آل الشيخ", "ur": "شیخ صالح آل الشيخ", "items_count": 163},
    {"id": 8293, "en": "Shaykh Muhammad ibn Ibrahim al-Tuwaijri", "ar": "محمد بن إبراهيم التويجري", "ur": "شیخ محمد بن ابراہیم التویجری", "items_count": 1250},
    {"id": 316762, "en": "Official Site of Shaykh Abdur-Razzaq al-Badr", "ar": "موقع الشيخ عبد الرزاق البدر", "ur": "موقع الشیخ عبد الرزاق البدر", "items_count": 258},
]
SALAFI_SCHOLAR_IDS = {s["id"] for s in SALAFI_SCHOLARS}

# Yemen Salafi scholars (not indexed in IslamHouse API v3 authors catalog; linked to official sites)
YEMEN_SALAFI_SCHOLARS = [
    {
        "id": "yemen-muqbil",
        "en": "Al-Imām Muqbil ibn Hādī al-Wādiʿī",
        "ar": "الإمام مقبل بن هادي الوادعي",
        "ur": "امام مقبل بن ہادی الوادعی",
        "site_url": "https://muqbel.net/",
        "domain": "muqbel.net",
        "extra_url": "https://al3ilm.net/",
        "extra_label": "al3ilm.net",
    },
    {
        "id": "yemen-yahya-hajuri",
        "en": "Al-ʿAllāmah Yaḥyā al-Ḥajūrī",
        "ar": "العلامة يحيى بن علي الحجوري",
        "ur": "علامہ یحییٰ بن علی الحجوری",
        "site_url": "https://sh-yahia.net/",
        "domain": "sh-yahia.net",
    },
    {
        "id": "yemen-abu-bilal",
        "en": "Shaykh Abū Bilāl al-Ḥaḍramī",
        "ar": "الشيخ أبو بلال خالد الحضرمي",
        "ur": "شیخ ابو بلال خالد الحضرمی",
        "site_url": "https://abubilal.net/",
        "domain": "abubilal.net",
    },
    {
        "id": "yemen-zukari",
        "en": "Shaykh ʿAbdul-Ḥamīd az-Zuʿkarī",
        "ar": "الشيخ عبد الحميد الزعكري",
        "ur": "شیخ عبد الحمید الزعکری",
        "site_url": "https://alzoukory.com/",
        "domain": "alzoukory.com",
    },
    {
        "id": "yemen-yasir-adani",
        "en": "Shaykh Yāsir al-ʿAdanī",
        "ar": "الشيخ ياسر العدني (أبو عمار)",
        "ur": "شیخ یاسر العدنی",
        "site_url": "https://alilmia.net/",
        "domain": "alilmia.net",
        "note": "Archive on al-Shabakah al-ʿIlmiyyah",
    },
    {
        "id": "yemen-abu-amr",
        "en": "Shaykh Abū ʿĀmr al-Ḥajūrī",
        "ar": "الشيخ أبو عمرو عبد الكريم الحجوري",
        "ur": "شیخ ابو عمرو عبد الکریم الحجوری",
        "site_url": "https://abuamro.com/",
        "domain": "abuamro.com",
    },
    {
        "id": "yemen-hasan-bashuayb",
        "en": "Shaykh Haṣan Bā Shuʿayb",
        "ar": "الشيخ حسن با شعيب (أبو حمزة)",
        "ur": "شیخ حسن با شعیب",
        "site_url": "https://alilmia.net/",
        "domain": "alilmia.net",
        "note": "Archive on al-Shabakah al-ʿIlmiyyah",
    },
    {
        "id": "yemen-adnan-masqari",
        "en": "Shaykh ʿAdnān al-Maṣqarī",
        "ar": "الشيخ عدنان المصقري (أبو اليمان)",
        "ur": "شیخ عدنان المصقری",
        "site_url": "https://alilmia.net/",
        "domain": "alilmia.net",
        "note": "Archive on al-Shabakah al-ʿIlmiyyah",
    },
]

# Verified top-level Islamic Creed / Sunnah / Fiqh / Mutoon category IDs on IslamHouse v3
SALAFI_CORE_CATEGORIES = [
    {"id": 192525, "en": "Islamic Creed (Aqeedah)", "ar": "العقيدة", "ur": "عقیدہ"},
    {"id": 132381, "en": "Sunnah & Hadith", "ar": "السنة", "ur": "سنّت"},
    {"id": 86219, "en": "The Noble Quran", "ar": "القرآن الكريم", "ur": "قرآن کریم"},
    {"id": 199946, "en": "Islamic Jurisprudence (Fiqh)", "ar": "فقه", "ur": "فقہ"},
    {"id": 764, "en": "Academic Lessons & Mutoon", "ar": "الدروس والمتون العلمية", "ur": "علمی دروس و متون"},
    {"id": 464847, "en": "Pulpit Sermons (Khutbahs)", "ar": "الخطب المنبرية", "ur": "منبری خطبے"},
    {"id": 795, "en": "Prophetic Biography (Seerah)", "ar": "السيرة النبوية", "ur": "سیرت النبوی"},
    {"id": 276187, "en": "Virtues, Manners & Adab", "ar": "فضائل الأقوال والأفعال والأخلاق", "ur": "فضائل اعمال و اخلاق"},
    {"id": 786, "en": "Major Sins & Prohibitions", "ar": "الكبائر والمحرمات", "ur": "کبائر اور محرمات"},
    {"id": 276190, "en": "Arabic Language", "ar": "اللغة العربية", "ur": "عربی زبان"},
]
SALAFI_CORE_CAT_IDS = {c["id"] for c in SALAFI_CORE_CATEGORIES}


def _ih_key() -> str:
    return (os.environ.get("ISLAMHOUSE_API_KEY") or "").strip() or ISLAMHOUSE_PUBLIC_KEY


def _ih_lang(raw: str, default: str = "en", allow_showall: bool = False) -> str:
    s = (raw or "").strip().lower()
    if allow_showall and s == "showall":
        return "showall"
    # Restrict strictly to Arabic, English, Urdu (map Roman Urdu requests to English cleanly)
    if s in ("roman", "ru", "roman_urdu", "ur-roman"):
        return "en"
    if s in ALLOWED_PRIMARY_LANGS:
        return s
    return default


def _ih_type(raw: str) -> str:
    s = (raw or "showall").strip().lower()
    return s if s in ISLAMHOUSE_ALLOWED_TYPES else "showall"


def _ih_get(path: str, cache_ttl: float = 0.0):
    cache_key = f"ihv3:{path}"
    if cache_ttl > 0:
        cached = _cache_get(cache_key)
        if cached is not None:
            return cached
    key = _ih_key()
    url = f"{ISLAMHOUSE_V3_BASE}/{key}{path}"
    r = requests.get(url, headers=HEADERS, timeout=TIMEOUT)
    if not r.ok:
        raise RuntimeError(f"IslamHouse HTTP {r.status_code}")
    data = r.json()
    if cache_ttl > 0:
        _cache_set(cache_key, data)
    return data


def _ih_safe_err(exc: Exception) -> str:
    key = _ih_key()
    msg = str(exc)
    if key and key != ISLAMHOUSE_PUBLIC_KEY:
        msg = msg.replace(key, "[REDACTED]")
    return msg


@bp.route("/api/sources/islamhouse/status", methods=["GET"])
def islamhouse_status():
    using_custom = bool((os.environ.get("ISLAMHOUSE_API_KEY") or "").strip())
    return jsonify(
        {
            "configured": True,
            "public_key": not using_custom,
            "api_version": "v3",
            "languages": ["en", "ar", "ur", "roman"],
            "salafi_scholars_count": len(SALAFI_SCHOLARS),
            "message": "IslamHouse API v3 ready — scoped to Arabic, English, Urdu (+ Roman Urdu note) and curated Salafi scholars/topics.",
        }
    )


@bp.route("/api/sources/islamhouse/salafi-scholars", methods=["GET"])
def islamhouse_salafi_scholars():
    lang = _ih_lang(request.args.get("lang") or "en")
    out = [
        {
            "id": s["id"],
            "title": s.get(lang) or s["en"],
            "title_en": s["en"],
            "title_ar": s["ar"],
            "title_ur": s["ur"],
            "items_count": s["items_count"],
        }
        for s in SALAFI_SCHOLARS
    ]
    yemen = [
        {
            **s,
            "title": s.get(lang) or s["en"],
        }
        for s in YEMEN_SALAFI_SCHOLARS
    ]
    return jsonify(
        {
            "source": "islamhouse.com",
            "lang": lang,
            "scholars": out,
            "yemen_scholars": yemen,
            "categories": SALAFI_CORE_CATEGORIES,
        }
    )


@bp.route("/api/sources/islamhouse/languages", methods=["GET"])
def islamhouse_languages():
    return jsonify(
        {
            "source": "islamhouse.com",
            "languages": [
                {"code": "en", "native": "English", "dir": "ltr", "native_api": True},
                {"code": "ar", "native": "العربية", "dir": "rtl", "native_api": True},
                {"code": "ur", "native": "اردو", "dir": "rtl", "native_api": True},
                {"code": "roman", "native": "Roman Urdu", "dir": "ltr", "native_api": False},
            ],
            "roman_urdu_note": "IslamHouse, QuranEnc, and HadeethEnc publish native Arabic, English, and Urdu editions only (no native Roman Urdu edition).",
        }
    )


@bp.route("/api/sources/islamhouse/types", methods=["GET"])
def islamhouse_types():
    lang = _ih_lang(request.args.get("lang") or "en")
    slang = _ih_lang(request.args.get("slang") or lang, default=lang, allow_showall=True)
    try:
        data = _ih_get(f"/main/sitecontent/{lang}/{slang}/json", cache_ttl=1800)
        return jsonify({"source": "islamhouse.com", "lang": lang, "types": data if isinstance(data, list) else []})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse types failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/categories", methods=["GET"])
def islamhouse_categories():
    lang = _ih_lang(request.args.get("lang") or "en")
    salafi_only = (request.args.get("salafi_only") or "1").strip() != "0"
    try:
        data = _ih_get(f"/main/get-object-category-tree/{lang}/json", cache_ttl=1800)
        tree = data if isinstance(data, dict) else {}
        if salafi_only and isinstance(tree.get("sub_categories"), list):
            filtered = [c for c in tree["sub_categories"] if c.get("id") in SALAFI_CORE_CAT_IDS]
            if filtered:
                tree = {**tree, "sub_categories": filtered}
        return jsonify({"source": "islamhouse.com", "lang": lang, "salafi_only": salafi_only, "tree": tree})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse categories failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/highlights", methods=["GET"])
def islamhouse_highlights():
    lang = _ih_lang(request.args.get("lang") or "en")
    slang = _ih_lang(request.args.get("slang") or lang, default=lang, allow_showall=True)
    try:
        data = _ih_get(f"/main/get-highlights/{lang}/{slang}/json", cache_ttl=600)
        return jsonify({"source": "islamhouse.com", "lang": lang, "data": data if isinstance(data, list) else []})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse highlights failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/items", methods=["GET"])
def islamhouse_items():
    mode = (request.args.get("mode") or "browse").strip().lower()
    lang = _ih_lang(request.args.get("lang") or "en")
    slang = _ih_lang(request.args.get("slang") or lang, default=lang, allow_showall=True)
    item_type = _ih_type(request.args.get("type") or "showall")
    try:
        page = max(1, int(request.args.get("page") or 1))
    except (ValueError, TypeError):
        page = 1
    try:
        limit = min(40, max(1, int(request.args.get("limit") or 20)))
    except (ValueError, TypeError):
        limit = 20

    try:
        if mode == "latest":
            period = (request.args.get("period") or "month").strip().lower()
            if period not in ISLAMHOUSE_PERIODS:
                period = "month"
            path = f"/main/get-latest/{period}/{item_type}/{lang}/{slang}/{page}/{limit}/json"
        elif mode == "category":
            cat_id = (request.args.get("category_id") or "").strip()
            if not re.match(r"^[0-9]+$", cat_id):
                return jsonify({"error": "Valid numeric category_id is required."}), 400
            path = f"/main/get-category-items/{cat_id}/{item_type}/{lang}/{slang}/{page}/{limit}/json"
        elif mode == "author":
            author_id = (request.args.get("author_id") or "").strip()
            if not re.match(r"^[0-9]+$", author_id):
                return jsonify({"error": "Valid numeric author_id is required."}), 400
            path = f"/main/get-author-items/{author_id}/{item_type}/{lang}/{slang}/{page}/{limit}/json"
        else:
            path = f"/main/{item_type}/{lang}/{slang}/{page}/{limit}/json"

        data = _ih_get(path)
        return jsonify({"source": "islamhouse.com", "mode": mode, "lang": lang, "type": item_type, "data": data})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse items request failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/item/<int:item_id>", methods=["GET"])
def islamhouse_item_detail(item_id: int):
    lang = _ih_lang(request.args.get("lang") or "en")
    try:
        data = _ih_get(f"/main/get-item/{item_id}/{lang}/json")
        return jsonify({"source": "islamhouse.com", "lang": lang, "item": data if isinstance(data, dict) else {}})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse item failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/authors", methods=["GET"])
def islamhouse_authors():
    lang = _ih_lang(request.args.get("lang") or "en")
    salafi_only = (request.args.get("salafi_only") or "1").strip() != "0"
    if salafi_only:
        scholars = [
            {
                "id": s["id"],
                "title": s.get(lang) or s["en"],
                "items_count": s["items_count"],
                "description": s["en"] if lang != "en" else s["ar"],
            }
            for s in SALAFI_SCHOLARS
        ]
        return jsonify(
            {
                "source": "islamhouse.com",
                "lang": lang,
                "salafi_only": True,
                "data": {"data": scholars, "links": {"pages_number": 1, "total_items": len(scholars)}},
            }
        )
    sort_type = (request.args.get("sort") or "countdesc").strip().lower()
    if sort_type not in ("countdesc", "countasc"):
        sort_type = "countdesc"
    try:
        page = max(1, int(request.args.get("page") or 1))
    except (ValueError, TypeError):
        page = 1
    try:
        limit = min(40, max(1, int(request.args.get("limit") or 24)))
    except (ValueError, TypeError):
        limit = 24
    try:
        data = _ih_get(f"/main/get-authors-data/showall/showall/{sort_type}/{lang}/{page}/{limit}/json")
        return jsonify({"source": "islamhouse.com", "lang": lang, "salafi_only": False, "data": data})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse authors failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/quran/categories", methods=["GET"])
def islamhouse_quran_categories():
    lang = _ih_lang(request.args.get("lang") or "en")
    try:
        data = _ih_get(f"/quran/get-categories/{lang}/json", cache_ttl=1800)
        return jsonify({"source": "islamhouse.com", "lang": lang, "categories": data if isinstance(data, list) else []})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse Quran categories failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/quran/category/<int:cat_id>", methods=["GET"])
def islamhouse_quran_category(cat_id: int):
    lang = _ih_lang(request.args.get("lang") or "en")
    try:
        data = _ih_get(f"/quran/get-category/{cat_id}/{lang}/json", cache_ttl=900)
        return jsonify({"source": "islamhouse.com", "lang": lang, "data": data if isinstance(data, dict) else {}})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse Quran category failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/quran/author/<int:author_id>", methods=["GET"])
def islamhouse_quran_author(author_id: int):
    lang = _ih_lang(request.args.get("lang") or "en")
    try:
        data = _ih_get(f"/quran/get-author-recitations/{author_id}/{lang}/json", cache_ttl=900)
        return jsonify({"source": "islamhouse.com", "lang": lang, "recitations": data if isinstance(data, list) else []})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse recitations failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/quran/recitation/<int:rec_id>", methods=["GET"])
def islamhouse_quran_recitation(rec_id: int):
    lang = _ih_lang(request.args.get("lang") or "en")
    try:
        data = _ih_get(f"/quran/get-recitation/{rec_id}/{lang}/json", cache_ttl=900)
        return jsonify({"source": "islamhouse.com", "lang": lang, "recitation": data if isinstance(data, dict) else {}})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse recitation detail failed: {_ih_safe_err(exc)}"}), 502


@bp.route("/api/sources/islamhouse/books", methods=["GET"])
def islamhouse_books():
    lang = _ih_lang(request.args.get("lang") or "en")
    try:
        page = max(1, int(request.args.get("page") or 1))
    except (ValueError, TypeError):
        page = 1
    try:
        limit = min(40, max(1, int(request.args.get("limit") or 20)))
    except (ValueError, TypeError):
        limit = 20
    try:
        data = _ih_get(f"/main/books/{lang}/{lang}/{page}/{limit}/json")
        return jsonify({"source": "islamhouse.com", "lang": lang, "data": data})
    except Exception as exc:
        return jsonify({"error": f"IslamHouse books request failed: {_ih_safe_err(exc)}"}), 502
