"""Curated Fatwa & Scholar Search Blueprint (full aramb-dev/fatwa-search parity).

Features:
- SQLite-persisted database of ALL sites & YouTube channels (seeded from aramb-dev/fatwa-search
  defaults on first load — users can Add, Edit, Delete ANY site/channel, or Reset to Defaults).
- Server-side API key management (Tavily API Key, YouTube Data API v3 Key, plus legacy Google CSE)
  stored in SQLite `settings` (fallback to .env). Secret values are NEVER sent back in plain text.
- Tavily Search API (`include_domains` scoped, 1 credit/basic search, 1,000/mo free) + zero-key
  DuckDuckGo scoped `site:` fallback + user-selectable engine (`auto`, `tavily`, `duckduckgo`, `google_cse`).
- YouTube Data API v3 with multi-channel support, `QUOTA_EXCEEDED` detection + zero-key direct links.
"""

import html as html_lib
import json
import os
import re
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List

import requests
from flask import Blueprint, jsonify, request

from db import get_connection

bp = Blueprint("fatwa_search", __name__)

SOURCES_KEY = "fatwa_sources_db"
LEGACY_CUSTOM_KEY = "fatwa_custom_sources"
API_KEYS_KEY = "fatwa_api_keys"

HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9,ar;q=0.8",
}

DEFAULT_AR_SITES: List[Dict[str, str]] = [
    {"domain": "binothaimeen.net", "label": "ابن عثيمين", "lang": "ar"},
    {"domain": "alfawzan.af.org.sa", "label": "الفوزان", "lang": "ar"},
    {"domain": "lohaidan.af.org.sa", "label": "اللحيدان", "lang": "ar"},
    {"domain": "binbaz.org.sa", "label": "ابن باز", "lang": "ar"},
    {"domain": "al-badr.net", "label": "البدر", "lang": "ar"},
    {"domain": "obied-aljabri.com", "label": "الجابري", "lang": "ar"},
    {"domain": "aletioupi.com", "label": "آل الشيخ", "lang": "ar"},
    {"domain": "miraath.net", "label": "ميراث الأنبياء", "lang": "ar"},
    {"domain": "al-albany.com", "label": "الألباني", "lang": "ar"},
    {"domain": "rabee.net", "label": "ربيع المدخلي", "lang": "ar"},
    # Yemen Salafi Scholars (official sites & archives)
    {"domain": "muqbel.net", "label": "الإمام مقبل الوادعي", "lang": "ar"},
    {"domain": "al3ilm.net", "label": "شبكة العلم الشرعي", "lang": "ar"},
    {"domain": "sh-yahia.net", "label": "يحيى الحجوري", "lang": "ar"},
    {"domain": "abubilal.net", "label": "أبو بلال الحضرمي", "lang": "ar"},
    {"domain": "alzoukory.com", "label": "عبد الحميد الزعكري", "lang": "ar"},
    {"domain": "abuamro.com", "label": "أبو عمرو الحجوري", "lang": "ar"},
    {"domain": "alilmia.net", "label": "الشبكة العلمية السلفية (العدني/باشعيب/المصقري)", "lang": "ar"},
]

DEFAULT_EN_SITES: List[str] = [
    "abdurrahman.org",
    "islamtees.wordpress.com",
    "bakkah.net",
    "greatrewards.abdurrahman.org",
    "authentic-dua.com",
    "thenoblequran.com",
    "sunnah.com",
    "salaf.com",
    "aqidah.com",
    "tawhidfirst.com",
    "abovethethrone.com",
    "manhaj.com",
    "salafis.com",
    "piousmuslim.com",
    "ibntaymiyyah.com",
    "themadkhalis.com",
    "wahhabis.com",
    "sahihalbukhari.com",
    "sahihmuslim.com",
    "nawawis40hadith.com",
    "fatwaislam.com",
    "learnaboutislam.co.uk",
    "salafisounds.com",
    "sunnahaudio.com",
    "sunnahradio.net",
    "troid.org",
    "bidah.com",
    "islamagainstextremism.com",
    "kharijites.com",
    "takfiris.com",
    "mutazilah.com",
    "asharis.com",
    "maturidis.com",
    "sayyidqutb.com",
    "ikhwanis.com",
    "barelwis.com",
    "shariah.ws",
    "dajjaal.com",
    "aboutatheism.net",
    "islamjesus.ws",
    "islammoses.com",
    "islaam.ca",
    "prophetmuhammad.name",
    "abukhadeejah.com",
    "embodyislam.org",
    "knowledgeofislamblog.wordpress.com",
    "miraathpubs.net",
    "mpubs.org",
    "dusunnah.com",
    "quran.com",
]

DEFAULT_CHANNELS: List[Dict[str, str]] = [
    {"id": "UCFjzJYgxHjk44AFoEwwgPjg", "label": "فضيلة الشيخ محمد بن صالح العثيمين"},
    {"id": "UCi7vzSJrU3beV_6Sdgpowng", "label": "العلامة الدكتور صالح الفوزان"},
    {"id": "UCMgtvQNueoOwjAgo-fMF-lQ", "label": "قناة ميراث الأنبياء المرئية"},
    {"id": "UCphY7uVzua2z_Mq1oZcOXGA", "label": "Think Reflect Ponder"},
    {"id": "UCQPQtAxx45gjN44ZOw4cqmw", "label": "قناة الشيخ أ.د عبد الله بن عبد الرحيم البخاري"},
    {"id": "UCtF3YygTiodnYSw8vD3UJtQ", "label": "قناة الشيخ محمد ابن عثيمين الرسمية"},
    {"id": "UCP44H-iDsDp-_wV85QKkdVA", "label": "موقع الشيخ خالد الظفيري"},
    {"id": "UCPPQcw5SA1yeQHttDbdxXGw", "label": "د. محمد بن غالب العُمري"},
    {"id": "UC-V7X5AL2krPtSanQEbCbAQ", "label": "شبكة بينونة للعلوم الشرعية"},
    {"id": "UCwMocSKEbLav6SZvwzTvDbQ", "label": "بوابة تراث الإمام الألباني"},
    {"id": "UC6u5aFIhKDOC_WYKVLBw8Dg", "label": "درر الشيخ الألباني"},
    {"id": "UCS-XgiMGKaiQsZNkgwsDbYg", "label": "موقع الشيخ صالح الفوزان"},
    {"id": "UCWSfNmixfPlKg9OCoqghwwg", "label": "الشيخ عبد الرزاق البدر"},
    {"id": "UCiiJRwQ0MUaQo8ZZuf18pPw", "label": "القناة الرسمية لموقع سماحة الشيخ عبدالعزيز بن باز"},
    {"id": "UCO_MLsqOIoqYXbSXfyqluxw", "label": "سماحة الشيخ عبدالعزيز بن عبدالله آل الشيخ"},
    {"id": "UCYbR2Su3mqwl88US4eyrQdg", "label": "فضيلة الشيخ محمد أمان الجامي"},
    {"id": "UCLHZET13eDxW-z1tSKTAdVg", "label": "فضيلة الشيخ صالح آل الشيخ"},
    {"id": "UCXI4M81wRAVYlFPw7V1l3Mw", "label": "فضيلة الشيخ ابن باز - Alsheikh Binbaz"},
    {"id": "UCYZkmbBbVMWxB1gyioTPLIA", "label": "مؤسسة عبد العزيز بن باز الخيرية (1)"},
    {"id": "UCleHL3J-q13VVmy7_WwFLCw", "label": "مؤسسة عبد العزيز بن باز الخيرية (2)"},
    {"id": "UC0ljB6Xfg9RWjFWNb4JO-IQ", "label": "مؤسسة عبد العزيز بن باز الخيرية (3)"},
]


def _default_db() -> Dict[str, Any]:
    sites: List[Dict[str, Any]] = []
    seen = set()
    for s in DEFAULT_AR_SITES:
        sites.append({**s, "enabled": True, "custom": False})
        seen.add(s["domain"])
    for d in DEFAULT_EN_SITES:
        if d not in seen:
            sites.append({"domain": d, "label": d, "lang": "en", "enabled": True, "custom": False})
            seen.add(d)
    channels = [{**c, "enabled": True, "custom": False} for c in DEFAULT_CHANNELS]
    return {"sites": sites, "channels": channels}


def _normalize_domain(raw: str) -> str:
    s = (raw or "").strip().lower()
    s = re.sub(r"^https?://", "", s)
    s = re.sub(r"^www\.", "", s)
    s = s.split("/", 1)[0].split("?", 1)[0].split("#", 1)[0].strip()
    if not s or "." not in s or not re.match(r"^[a-z0-9.-]+$", s):
        return ""
    return s


def _normalize_channel_id(raw: str) -> str:
    s = (raw or "").strip()
    m = re.search(r"(UC[A-Za-z0-9_-]{20,})", s)
    if m:
        return m.group(1)
    m2 = re.search(r"youtube\.com/(@[A-Za-z0-9_.-]+)", s)
    if m2:
        return m2.group(1)
    if s.startswith("@") and len(s) >= 2:
        return s
    return ""


def _load_db(conn) -> Dict[str, Any]:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (SOURCES_KEY,)).fetchone()
    if row and row["value"]:
        try:
            parsed = json.loads(row["value"])
            if isinstance(parsed.get("sites"), list) and isinstance(parsed.get("channels"), list):
                return parsed
        except Exception:
            pass

    # Seed from defaults + migrate any legacy custom additions
    db = _default_db()
    leg = conn.execute("SELECT value FROM settings WHERE key = ?", (LEGACY_CUSTOM_KEY,)).fetchone()
    if leg and leg["value"]:
        try:
            old = json.loads(leg["value"])
            seen_s = {s["domain"] for s in db["sites"]}
            for s in old.get("sites") or []:
                dom = _normalize_domain(s.get("domain", ""))
                if dom and dom not in seen_s:
                    db["sites"].append(
                        {
                            "domain": dom,
                            "label": (s.get("label") or dom).strip(),
                            "lang": s.get("lang") if s.get("lang") in ("ar", "en", "custom") else "custom",
                            "enabled": True,
                            "custom": True,
                        }
                    )
                    seen_s.add(dom)
            seen_c = {c["id"] for c in db["channels"]}
            for c in old.get("channels") or []:
                cid = (c.get("id") or "").strip()
                if cid and cid not in seen_c:
                    db["channels"].append(
                        {
                            "id": cid,
                            "label": (c.get("label") or cid).strip(),
                            "enabled": True,
                            "custom": True,
                        }
                    )
                    seen_c.add(cid)
        except Exception:
            pass
    _save_db(conn, db)
    return db


def _save_db(conn, data: Dict[str, Any]) -> None:
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
        (SOURCES_KEY, json.dumps(data, ensure_ascii=False)),
    )
    conn.commit()


def _load_api_keys(conn) -> Dict[str, str]:
    stored: Dict[str, str] = {}
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (API_KEYS_KEY,)).fetchone()
    if row and row["value"]:
        try:
            stored = json.loads(row["value"]) or {}
        except Exception:
            stored = {}
    return {
        "tavily_api_key": (
            stored.get("tavily_api_key")
            or os.environ.get("TAVILY_API_KEY")
            or ""
        ).strip(),
        "google_cse_api_key": (
            stored.get("google_cse_api_key")
            or os.environ.get("GOOGLE_CSE_API_KEY")
            or os.environ.get("GOOGLE_API_KEY")
            or ""
        ).strip(),
        "search_engine_id_ar": (
            stored.get("search_engine_id_ar")
            or os.environ.get("SEARCH_ENGINE_ID_AR")
            or os.environ.get("SEARCH_ENGINE_ID")
            or ""
        ).strip(),
        "search_engine_id_en": (
            stored.get("search_engine_id_en")
            or os.environ.get("SEARCH_ENGINE_ID_EN")
            or os.environ.get("SEARCH_ENGINE_ID")
            or ""
        ).strip(),
        "youtube_api_key": (
            stored.get("youtube_api_key")
            or os.environ.get("YOUTUBE_API_KEY")
            or os.environ.get("GOOGLE_API_KEY")
            or ""
        ).strip(),
    }


def _api_status(keys: Dict[str, str]) -> Dict[str, Any]:
    return {
        "tavily_api_key_set": bool(keys["tavily_api_key"]),
        "tavily_api": bool(keys["tavily_api_key"]),
        "google_cse_api_key_set": bool(keys["google_cse_api_key"]),
        "search_engine_id_ar_set": bool(keys["search_engine_id_ar"]),
        "search_engine_id_en_set": bool(keys["search_engine_id_en"]),
        "youtube_api_key_set": bool(keys["youtube_api_key"]),
        "google_cse_ar": bool(keys["google_cse_api_key"] and keys["search_engine_id_ar"]),
        "google_cse_en": bool(keys["google_cse_api_key"] and keys["search_engine_id_en"]),
        "youtube_api": bool(keys["youtube_api_key"]),
    }


EXCLUDED_DOMAINS: List[str] = [
    "api.quran.com",
    "previous.quran.com",
    "legacy.quran.com",
    "staging.quran.com",
    "cdn.quran.com",
    "static.quran.com",
]


def _is_junk_host(host: str) -> bool:
    h = (host or "").lower().strip()
    if not h:
        return True
    if h in EXCLUDED_DOMAINS:
        return True
    return h.startswith(("api.", "cdn.", "static.", "assets.", "img.", "media."))


def _clean_snippet(raw: str, max_len: int = 1200) -> str:
    """Strip Markdown noise (##, **, [...], table pipes) into clean readable prose."""
    if not raw:
        return ""
    s = html_lib.unescape(str(raw))
    s = re.sub(r"\r\n?", "\n", s)
    # Remove markdown links keeping anchor text: [label](url) -> label
    s = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1", s)
    # Remove stray [...] ellipsis markers & table separator rows
    s = re.sub(r"\[\s*\.\.\.\s*\]", " … ", s)
    s = re.sub(r"\|[-:\s|]{3,}\|", " ", s)
    # Strip markdown headings, blockquotes, bold/italic markers
    s = re.sub(r"(?m)^\s*#{1,6}\s+", "", s)
    s = re.sub(r"\s+#{1,6}\s+", " · ", s)
    s = re.sub(r"(?m)^\s*>\s*", "", s)
    s = re.sub(r"(\*\*|__|`)", "", s)
    s = re.sub(r"(?m)^\s*[-*•]\s+", "• ", s)
    s = re.sub(r"\s*\|\s*", " · ", s)
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"(?:\s*·\s*){2,}", " · ", s)
    s = re.sub(r"\s*…\s*(?:…\s*)+", " … ", s)
    return s[:max_len].strip()


def _make_excerpt(cleaned: str, max_len: int = 260) -> str:
    if not cleaned or len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[:max_len]
    # Prefer stopping at sentence or word boundary
    for sep in (". ", "۔ ", "؟ ", "؛ ", " "):
        idx = cut.rfind(sep)
        if idx >= int(max_len * 0.55):
            return cut[: idx + (1 if sep != " " else 0)].rstrip(" ,;·") + "…"
    return cut.rstrip() + "…"


def _format_breadcrumb(url: str) -> str:
    try:
        sp = urllib.parse.urlsplit(url)
        host = sp.netloc.replace("www.", "")
        raw_path = urllib.parse.unquote(sp.path or "").strip("/")
        if not raw_path:
            return host
        parts = [p for p in raw_path.split("/") if p][:3]
        short = [p[:28] + ("…" if len(p) > 28 else "") for p in parts]
        return f"{host} › " + " › ".join(short)
    except Exception:
        return url[:60]


def _canonical_url(url: str) -> str:
    try:
        sp = urllib.parse.urlsplit(url.strip())
        path = sp.path.rstrip("/")
        return f"{sp.scheme.lower()}://{sp.netloc.lower().replace('www.', '')}{path}"
    except Exception:
        return (url or "").strip().lower()


def _site_meta_lookup(display_link: str, sites: List[Dict[str, Any]]) -> Dict[str, str]:
    dl = (display_link or "").lower().replace("www.", "")
    # Exact match first, then suffix match for subdomains (e.g. quran.com matches sub.quran.com)
    best = None
    for s in sites:
        dom = (s.get("domain") or "").lower()
        if dl == dom:
            best = s
            break
        if dom and dl.endswith("." + dom):
            if best is None or len(dom) > len(best.get("domain", "")):
                best = s
    if best:
        return {
            "source_label": best.get("label") or dl,
            "source_lang": best.get("lang") or "custom",
            "source_domain": best.get("domain") or dl,
        }
    return {"source_label": dl, "source_lang": "en", "source_domain": dl}


def _enrich_and_rank(
    raw_items: List[Dict[str, Any]], sites: List[Dict[str, Any]]
) -> List[Dict[str, Any]]:
    seen_urls = set()
    enriched: List[Dict[str, Any]] = []
    for it in raw_items:
        url = str(it.get("link") or "").strip()
        title = re.sub(r"\s+", " ", re.sub(r"^#{1,6}\s*", "", str(it.get("title") or ""))).strip()
        if not url.startswith(("http://", "https://")) or not title:
            continue
        display_link = urllib.parse.urlsplit(url).netloc.lower().replace("www.", "")
        if _is_junk_host(display_link):
            continue
        canon = _canonical_url(url)
        if canon in seen_urls:
            continue
        seen_urls.add(canon)
        cleaned = _clean_snippet(it.get("snippet") or "")
        meta = _site_meta_lookup(display_link, sites)
        raw_score = it.get("score")
        score_pct = None
        if isinstance(raw_score, (int, float)):
            score_pct = max(0, min(100, int(round(raw_score * 100)))) if raw_score <= 1.0 else max(0, min(100, int(round(raw_score))))
        enriched.append(
            {
                "title": title,
                "link": url,
                "displayLink": display_link,
                "breadcrumb": _format_breadcrumb(url),
                "excerpt": _make_excerpt(cleaned),
                "snippet": cleaned,
                "source_label": meta["source_label"],
                "source_lang": meta["source_lang"],
                "score": score_pct,
                "favicon": str(it.get("favicon") or "").strip(),
            }
        )

    # Diversify order via round-robin per domain (top score from each site first)
    by_domain: Dict[str, List[Dict[str, Any]]] = {}
    for item in enriched:
        by_domain.setdefault(item["displayLink"], []).append(item)
    for bucket in by_domain.values():
        bucket.sort(key=lambda x: -(x["score"] if x["score"] is not None else -1))

    domain_order = sorted(
        by_domain.keys(),
        key=lambda d: -(by_domain[d][0]["score"] if by_domain[d][0]["score"] is not None else -1),
    )
    diversified: List[Dict[str, Any]] = []
    round_idx = 0
    while True:
        added_any = False
        for d in domain_order:
            b = by_domain[d]
            if round_idx < len(b):
                diversified.append(b[round_idx])
                added_any = True
        if not added_any:
            break
        round_idx += 1
    return diversified


def _tavily_site_search(
    query: str,
    domains: List[str],
    api_key: str,
    limit: int = 20,
    depth: str = "basic",
    include_answer: bool = True,
) -> Dict[str, Any]:
    """Call Tavily Search API with best practices (domain filtering, exclusions, favicons, optional answer)."""
    use_depth = "advanced" if depth == "advanced" else "basic"
    payload: Dict[str, Any] = {
        "query": query[:380],
        "search_depth": use_depth,
        "max_results": max(1, min(20, limit)),
        "include_answer": "basic" if include_answer else False,
        "include_favicon": True,
        "exclude_domains": EXCLUDED_DOMAINS,
    }
    if use_depth == "advanced":
        payload["chunks_per_source"] = 2
    if domains:
        payload["include_domains"] = [d for d in domains[:200] if not _is_junk_host(d)]
    try:
        r = requests.post(
            "https://api.tavily.com/search",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
            timeout=20 if use_depth == "advanced" else 15,
        )
    except Exception as exc:
        return {"ok": False, "status": 502, "error": f"Tavily request failed: {type(exc).__name__}"}

    try:
        data = r.json()
    except Exception:
        data = {}

    if r.status_code != 200:
        detail = ""
        if isinstance(data, dict):
            raw_d = data.get("detail")
            if isinstance(raw_d, dict):
                detail = str(raw_d.get("error") or raw_d.get("message") or "")
            elif raw_d:
                detail = str(raw_d)
            elif data.get("error"):
                detail = str(data.get("error"))
        # Ensure the key can never echo back in an error string
        if api_key and detail:
            detail = detail.replace(api_key, "[redacted]")
        if r.status_code == 401:
            msg = "Invalid Tavily API key."
        elif r.status_code in (429, 432, 433):
            msg = f"Tavily quota/rate limit reached ({r.status_code})."
        else:
            msg = detail or f"Tavily API error ({r.status_code})."
        return {"ok": False, "status": r.status_code, "error": msg}

    items: List[Dict[str, Any]] = []
    for it in data.get("results") or []:
        url = str(it.get("url") or "").strip()
        title = str(it.get("title") or "").strip()
        if not url.startswith(("http://", "https://")) or not title:
            continue
        display_link = urllib.parse.urlsplit(url).netloc.lower().replace("www.", "")
        if _is_junk_host(display_link):
            continue
        items.append(
            {
                "title": title,
                "link": url,
                "displayLink": display_link,
                "snippet": str(it.get("content") or "").strip(),
                "score": it.get("score"),
                "favicon": str(it.get("favicon") or "").strip(),
            }
        )
    answer = _clean_snippet(data.get("answer") or "", max_len=900) if include_answer else ""
    return {
        "ok": True,
        "items": items,
        "answer": answer,
        "depth": use_depth,
    }


def _ddg_site_search(query: str, domains: List[str], limit: int = 12) -> List[Dict[str, str]]:
    if not query.strip():
        return []
    if len(domains) == 1:
        scoped = f"site:{domains[0]} {query}"
    elif domains:
        clause = " OR ".join(f"site:{d}" for d in domains[:8])
        scoped = f"({clause}) {query}"
    else:
        scoped = query

    try:
        r = requests.post(
            "https://html.duckduckgo.com/html/",
            data={"q": scoped},
            headers=HTTP_HEADERS,
            timeout=12,
        )
        if r.status_code != 200:
            return []
        text = r.text
    except Exception:
        return []

    results: List[Dict[str, str]] = []
    blocks = re.findall(
        r'<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>.*?'
        r'(?:<a[^>]*class="result__snippet"[^>]*>(.*?)</a>|<div[^>]*class="result__snippet"[^>]*>(.*?)</div>)?',
        text,
        flags=re.S | re.I,
    )
    for raw_href, raw_title, snip1, snip2 in blocks:
        href = html_lib.unescape(raw_href)
        if "uddg=" in href:
            parsed = urllib.parse.parse_qs(urllib.parse.urlsplit(href).query)
            href = parsed.get("uddg", [href])[0]
        title = re.sub(r"<[^>]+>", "", html_lib.unescape(raw_title)).strip()
        snippet = re.sub(r"<[^>]+>", "", html_lib.unescape(snip1 or snip2 or "")).strip()
        if not href.startswith("http") or not title:
            continue
        display_link = urllib.parse.urlsplit(href).netloc.replace("www.", "")
        results.append(
            {
                "title": title,
                "link": href,
                "displayLink": display_link,
                "snippet": snippet,
            }
        )
        if len(results) >= limit:
            break
    return results


@bp.route("/api/sources/fatwa/config", methods=["GET"])
def fatwa_config():
    conn = get_connection()
    try:
        db = _load_db(conn)
        keys = _load_api_keys(conn)
        return jsonify(
            {
                "sites": db["sites"],
                "channels": db["channels"],
                "apis": _api_status(keys),
            }
        )
    finally:
        conn.close()


@bp.route("/api/sources/fatwa/api-keys", methods=["POST"])
def save_fatwa_api_keys():
    """Save or clear Google CSE / YouTube API keys in SQLite (never returned raw)."""
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        row = conn.execute("SELECT value FROM settings WHERE key = ?", (API_KEYS_KEY,)).fetchone()
        stored = json.loads(row["value"]) if (row and row["value"]) else {}
        for field in ("tavily_api_key", "google_cse_api_key", "search_engine_id_ar", "search_engine_id_en", "youtube_api_key"):
            if field in data:
                val = str(data.get(field) or "").strip()
                if val == "__CLEAR__":
                    stored.pop(field, None)
                elif val:
                    stored[field] = val
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
            (API_KEYS_KEY, json.dumps(stored)),
        )
        conn.commit()
        keys = _load_api_keys(conn)
        return jsonify({"saved": True, "apis": _api_status(keys)})
    finally:
        conn.close()


@bp.route("/api/sources/fatwa/reset-defaults", methods=["POST"])
def reset_fatwa_defaults():
    """Restore original aramb-dev/fatwa-search sites & channels (optionally keep custom)."""
    data = request.get_json(silent=True) or {}
    keep_custom = bool(data.get("keep_custom", True))
    conn = get_connection()
    try:
        old = _load_db(conn)
        fresh = _default_db()
        if keep_custom:
            seen_s = {s["domain"] for s in fresh["sites"]}
            for s in old["sites"]:
                if s.get("custom") and s["domain"] not in seen_s:
                    fresh["sites"].append(s)
                    seen_s.add(s["domain"])
            seen_c = {c["id"] for c in fresh["channels"]}
            for c in old["channels"]:
                if c.get("custom") and c["id"] not in seen_c:
                    fresh["channels"].append(c)
                    seen_c.add(c["id"])
        _save_db(conn, fresh)
        return jsonify({"reset": True, "sites": fresh["sites"], "channels": fresh["channels"]})
    finally:
        conn.close()


# ---- Full CRUD on ALL Websites (Default + Custom) ----
@bp.route("/api/sources/fatwa/sites", methods=["POST"])
def add_site():
    data = request.get_json(silent=True) or {}
    domain = _normalize_domain(data.get("domain", ""))
    if not domain:
        return jsonify({"error": "Enter a valid website domain (e.g. abdurrahman.org)."}), 400
    label = (data.get("label") or domain).strip()[:80]
    lang = data.get("lang") if data.get("lang") in ("ar", "en", "custom") else "custom"

    conn = get_connection()
    try:
        db = _load_db(conn)
        if any(s["domain"] == domain for s in db["sites"]):
            return jsonify({"error": f"{domain} is already in your sites database."}), 409
        item = {"domain": domain, "label": label, "lang": lang, "enabled": True, "custom": True}
        db["sites"].insert(0, item)
        _save_db(conn, db)
        return jsonify({"added": item, "sites": db["sites"]})
    finally:
        conn.close()


@bp.route("/api/sources/fatwa/sites", methods=["PUT"])
def edit_site():
    data = request.get_json(silent=True) or {}
    old_domain = _normalize_domain(data.get("old_domain") or data.get("domain") or "")
    new_domain = _normalize_domain(data.get("domain") or old_domain)
    if not old_domain or not new_domain:
        return jsonify({"error": "Valid domain is required."}), 400

    conn = get_connection()
    try:
        db = _load_db(conn)
        target = next((s for s in db["sites"] if s["domain"] == old_domain), None)
        if not target:
            return jsonify({"error": f"Site '{old_domain}' not found."}), 404
        if new_domain != old_domain and any(s["domain"] == new_domain for s in db["sites"]):
            return jsonify({"error": f"'{new_domain}' already exists."}), 409
        target["domain"] = new_domain
        if "label" in data:
            target["label"] = (str(data.get("label") or "").strip() or new_domain)[:80]
        if data.get("lang") in ("ar", "en", "custom"):
            target["lang"] = data["lang"]
        if "enabled" in data:
            target["enabled"] = bool(data["enabled"])
        _save_db(conn, db)
        return jsonify({"updated": target, "sites": db["sites"]})
    finally:
        conn.close()


@bp.route("/api/sources/fatwa/sites", methods=["DELETE"])
def delete_site():
    domain = _normalize_domain(request.args.get("domain") or (request.get_json(silent=True) or {}).get("domain", ""))
    if not domain:
        return jsonify({"error": "Domain is required."}), 400
    conn = get_connection()
    try:
        db = _load_db(conn)
        before = len(db["sites"])
        db["sites"] = [s for s in db["sites"] if s["domain"] != domain]
        if len(db["sites"]) == before:
            return jsonify({"error": f"Site '{domain}' not found."}), 404
        _save_db(conn, db)
        return jsonify({"removed": domain, "sites": db["sites"]})
    finally:
        conn.close()


# ---- Full CRUD on ALL YouTube Scholar Channels (Default + Custom) ----
@bp.route("/api/sources/fatwa/channels", methods=["POST"])
def add_channel():
    data = request.get_json(silent=True) or {}
    cid = _normalize_channel_id(data.get("id") or data.get("url") or "")
    if not cid:
        return jsonify({"error": "Enter a YouTube Channel ID (UC...) or @handle URL."}), 400
    label = (data.get("label") or cid).strip()[:100]

    conn = get_connection()
    try:
        db = _load_db(conn)
        if any(c["id"] == cid for c in db["channels"]):
            return jsonify({"error": "Channel is already in your database."}), 409
        item = {"id": cid, "label": label, "enabled": True, "custom": True}
        db["channels"].insert(0, item)
        _save_db(conn, db)
        return jsonify({"added": item, "channels": db["channels"]})
    finally:
        conn.close()


@bp.route("/api/sources/fatwa/channels", methods=["PUT"])
def edit_channel():
    data = request.get_json(silent=True) or {}
    old_id = (data.get("old_id") or data.get("id") or "").strip()
    new_id = _normalize_channel_id(data.get("id") or old_id) or old_id
    if not old_id:
        return jsonify({"error": "Channel ID is required."}), 400

    conn = get_connection()
    try:
        db = _load_db(conn)
        target = next((c for c in db["channels"] if c["id"] == old_id), None)
        if not target:
            return jsonify({"error": "Channel not found."}), 404
        if new_id != old_id and any(c["id"] == new_id for c in db["channels"]):
            return jsonify({"error": "Another channel already uses that ID."}), 409
        target["id"] = new_id
        if "label" in data:
            target["label"] = (str(data.get("label") or "").strip() or new_id)[:100]
        if "enabled" in data:
            target["enabled"] = bool(data["enabled"])
        _save_db(conn, db)
        return jsonify({"updated": target, "channels": db["channels"]})
    finally:
        conn.close()


@bp.route("/api/sources/fatwa/channels", methods=["DELETE"])
def delete_channel():
    cid = (request.args.get("id") or (request.get_json(silent=True) or {}).get("id") or "").strip()
    if not cid:
        return jsonify({"error": "Channel ID is required."}), 400
    conn = get_connection()
    try:
        db = _load_db(conn)
        before = len(db["channels"])
        db["channels"] = [c for c in db["channels"] if c["id"] != cid]
        if len(db["channels"]) == before:
            return jsonify({"error": "Channel not found."}), 404
        _save_db(conn, db)
        return jsonify({"removed": cid, "channels": db["channels"]})
    finally:
        conn.close()


# ---- Web Search (Tavily API + Zero-Key DuckDuckGo Fallback + Legacy Google CSE) ----
@bp.route("/api/sources/fatwa/search", methods=["GET"])
def fatwa_web_search():
    query = (request.args.get("q") or "").strip()
    lang = (request.args.get("lang") or "all").strip().lower()
    mode = (request.args.get("mode") or "scholars").strip().lower()
    engine_pref = (request.args.get("engine") or "auto").strip().lower()
    if engine_pref not in ("auto", "tavily", "duckduckgo", "google_cse"):
        engine_pref = "auto"
    sites_param = (request.args.get("sites") or "").strip()
    try:
        start = max(1, int(request.args.get("start") or 1))
    except (ValueError, TypeError):
        start = 1
    if not query:
        return jsonify({"error": "Query parameter 'q' is required."}), 400

    conn = get_connection()
    try:
        db = _load_db(conn)
        keys = _load_api_keys(conn)
    finally:
        conn.close()

    enabled_sites = [s for s in db["sites"] if s.get("enabled", True)]
    if sites_param:
        chosen = [_normalize_domain(s) for s in sites_param.split(",")]
        chosen = [d for d in chosen if d]
    elif mode == "broad":
        chosen = []
    elif lang == "ar":
        chosen = [s["domain"] for s in enabled_sites if s["lang"] == "ar"]
    elif lang == "en":
        chosen = [s["domain"] for s in enabled_sites if s["lang"] == "en"]
    elif lang == "custom":
        chosen = [s["domain"] for s in enabled_sites if s.get("custom")]
    else:
        # Include ALL enabled sites (Custom + AR + EN) so English sites are never dropped!
        chosen = (
            [s["domain"] for s in enabled_sites if s.get("custom")]
            + [s["domain"] for s in enabled_sites if not s.get("custom")]
        )

    scoped_query = f"({' OR '.join(f'site:{d}' for d in chosen[:12])}) {query}" if chosen else query
    google_url = f"https://www.google.com/search?q={urllib.parse.quote(scoped_query)}"
    ddg_url = f"https://duckduckgo.com/?q={urllib.parse.quote(scoped_query)}"

    depth = (request.args.get("depth") or "basic").strip().lower()
    if depth not in ("basic", "advanced"):
        depth = "basic"
    include_answer = (request.args.get("answer") or "1").strip() != "0"

    tavily_key = keys["tavily_api_key"]
    fallback_note = ""

    # 1. Tavily API (primary API search: 1,000/mo free, native include_domains + AI summary)
    if engine_pref == "tavily" or (engine_pref == "auto" and tavily_key):
        if not tavily_key:
            return jsonify(
                {
                    "error": "Tavily API key not set. Open API Keys to add your free Tavily key, or switch to DuckDuckGo.",
                    "google_url": google_url,
                    "ddg_url": ddg_url,
                }
            ), 400
        tv = _tavily_site_search(
            query,
            chosen,
            tavily_key,
            limit=20,
            depth=depth,
            include_answer=include_answer,
        )
        if tv["ok"]:
            items = _enrich_and_rank(tv["items"], db["sites"])
            unique_sites = len({x["displayLink"] for x in items})
            return jsonify(
                {
                    "engine": "tavily",
                    "depth": tv.get("depth", depth),
                    "answer": tv.get("answer", ""),
                    "query": query,
                    "start": 1,
                    "total_results": len(items),
                    "unique_sites": unique_sites,
                    "has_more": False,
                    "domains_searched": chosen[:60],
                    "items": items,
                    "google_url": google_url,
                    "ddg_url": ddg_url,
                    "note": (
                        f"Tavily ({tv.get('depth', depth)}) · {len(items)} results across {unique_sites} site"
                        + ("s" if unique_sites != 1 else "")
                        + (f" (searched {len(chosen)} curated)" if chosen else " (broad web)")
                    ),
                }
            )
        if engine_pref == "tavily":
            status = int(tv.get("status") or 502)
            return jsonify(
                {
                    "error": tv.get("error") or "Tavily search failed.",
                    "google_url": google_url,
                    "ddg_url": ddg_url,
                }
            ), status if status >= 400 else 502
        fallback_note = f"{tv.get('error') or 'Tavily unavailable'} — fell back to DuckDuckGo (Zero-Key)."

    # 2. Legacy Google CSE (only when explicitly selected before Jan 1, 2027 shutdown)
    if engine_pref == "google_cse":
        api_key = keys["google_cse_api_key"]
        cx = keys["search_engine_id_en"] if lang == "en" else keys["search_engine_id_ar"]
        if not cx:
            cx = keys["search_engine_id_en"] or keys["search_engine_id_ar"]
        if not (api_key and cx):
            return jsonify(
                {
                    "error": "Google CSE key/CX not configured (Google deprecated Custom Search JSON API — use Tavily API or DuckDuckGo).",
                    "google_url": google_url,
                    "ddg_url": ddg_url,
                }
            ), 400
        q_api = (
            f"({' OR '.join(f'site:{d}' for d in chosen[:10])}) {query}"
            if chosen and (sites_param or lang in ("ar", "en", "custom"))
            else query
        )
        try:
            r = requests.get(
                "https://www.googleapis.com/customsearch/v1",
                params={"key": api_key, "cx": cx, "q": q_api, "start": start},
                timeout=12,
            )
            data = r.json()
            if r.status_code == 200 and not data.get("error"):
                total = int((data.get("searchInformation") or {}).get("totalResults") or 0)
                items = _enrich_and_rank(data.get("items") or [], db["sites"])
                return jsonify(
                    {
                        "engine": "google_cse",
                        "answer": "",
                        "query": query,
                        "start": start,
                        "total_results": total,
                        "unique_sites": len({x["displayLink"] for x in items}),
                        "has_more": (start + len(items)) < min(total, 100) and len(items) > 0,
                        "domains_searched": chosen[:12],
                        "items": items,
                        "searchInformation": data.get("searchInformation") or {},
                        "google_url": google_url,
                        "ddg_url": ddg_url,
                    }
                )
            return jsonify(
                {
                    "error": (data.get("error") or {}).get("message") or f"Google CSE error ({r.status_code})",
                    "google_url": google_url,
                    "ddg_url": ddg_url,
                }
            ), r.status_code if r.status_code >= 400 else 502
        except Exception as exc:
            return jsonify({"error": f"Google CSE request failed: {exc}", "google_url": google_url, "ddg_url": ddg_url}), 502

    # 3. DuckDuckGo Zero-Key Scoped Fallback (always available)
    items = _enrich_and_rank(_ddg_site_search(query, chosen, limit=15), db["sites"])
    unique_sites = len({x["displayLink"] for x in items})
    return jsonify(
        {
            "engine": "duckduckgo_fallback",
            "answer": "",
            "query": query,
            "start": 1,
            "total_results": len(items),
            "unique_sites": unique_sites,
            "has_more": False,
            "domains_searched": chosen[:12],
            "items": items,
            "google_url": google_url,
            "ddg_url": ddg_url,
            "note": fallback_note
            or (
                f"DuckDuckGo (Zero-Key) · {len(items)} results across {unique_sites} site"
                + ("s" if unique_sites != 1 else "")
                + ("" if tavily_key else " — add a free Tavily API key (1,000/mo) via API Keys for broader multi-site coverage.")
            ),
        }
    )


def _parse_iso_duration(iso: str) -> str:
    """Convert YouTube ISO 8601 duration (e.g. PT1H12M5S) to 1:12:05 or 12:05."""
    m = re.match(r"^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", iso or "")
    if not m:
        return ""
    h, mins, secs = int(m.group(1) or 0), int(m.group(2) or 0), int(m.group(3) or 0)
    if h > 0:
        return f"{h}:{mins:02d}:{secs:02d}"
    return f"{mins}:{secs:02d}"


def _format_views(raw: str) -> str:
    try:
        n = int(raw)
    except (ValueError, TypeError):
        return ""
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M".replace(".0M", "M")
    if n >= 1_000:
        return f"{n / 1_000:.1f}K".replace(".0K", "K")
    return str(n)


def _fetch_yt_channel(
    ch: Dict[str, Any], query: str, yt_key: str, per_ch: int, order: str
) -> Dict[str, Any]:
    params: Dict[str, Any] = {
        "key": yt_key,
        "part": "snippet",
        "type": "video",
        "maxResults": per_ch,
        "order": order,
        "q": query,
    }
    if ch["id"].startswith("UC"):
        params["channelId"] = ch["id"]
    else:
        params["q"] = f"{ch.get('label') or ch['id']} {query}".strip()
    try:
        r = requests.get("https://www.googleapis.com/youtube/v3/search", params=params, timeout=12)
        data = r.json()
    except Exception:
        return {"videos": [], "quota_hit": False, "error": "network"}

    if data.get("error"):
        errs = data["error"].get("errors") or []
        quota = data["error"].get("code") == 403 and any(
            e.get("reason") == "quotaExceeded" or "quota" in str(e.get("message", "")).lower()
            for e in errs
        )
        return {"videos": [], "quota_hit": quota, "error": (data["error"].get("message") or "")}

    out: List[Dict[str, Any]] = []
    for it in data.get("items") or []:
        vid = (it.get("id") or {}).get("videoId")
        sn = it.get("snippet") or {}
        if not vid:
            continue
        desc = re.sub(r"\s+", " ", html_lib.unescape(sn.get("description") or "")).strip()
        thumbs = sn.get("thumbnails") or {}
        thumb = (thumbs.get("high") or thumbs.get("medium") or thumbs.get("default") or {}).get("url") or ""
        out.append(
            {
                "video_id": vid,
                "title": html_lib.unescape(sn.get("title") or ""),
                "description": desc[:240],
                "channel_title": sn.get("channelTitle") or ch["label"],
                "channel_label": ch["label"],
                "channel_id": sn.get("channelId") or ch["id"],
                "published_at": (sn.get("publishedAt") or "")[:10],
                "thumbnail": thumb,
                "duration": "",
                "view_count": None,
                "views_label": "",
                "url": f"https://www.youtube.com/watch?v={vid}",
            }
        )
    return {"videos": out, "quota_hit": False, "error": ""}


# ---- YouTube Scholar Channel Search (Parallel v3 + Video Metadata + Quota Fallback) ----
@bp.route("/api/sources/fatwa/youtube", methods=["GET"])
def fatwa_youtube_search():
    query = (request.args.get("q") or "").strip()
    channel_id = (request.args.get("channel_id") or "").strip()
    channel_ids_param = (request.args.get("channel_ids") or "").strip()
    order = (request.args.get("order") or "relevance").strip()
    if order not in ("relevance", "date", "viewCount"):
        order = "relevance"
    try:
        max_results = min(30, max(6, int(request.args.get("maxResults") or 18)))
    except (ValueError, TypeError):
        max_results = 18
    if not query:
        return jsonify({"error": "Query parameter 'q' is required."}), 400

    conn = get_connection()
    try:
        db = _load_db(conn)
        keys = _load_api_keys(conn)
    finally:
        conn.close()

    enabled_channels = [c for c in db["channels"] if c.get("enabled", True)]
    if channel_ids_param:
        wanted = {x.strip() for x in channel_ids_param.split(",") if x.strip()}
        selected = [c for c in enabled_channels if c["id"] in wanted]
    elif channel_id:
        selected = [c for c in enabled_channels if c["id"] == channel_id]
    else:
        selected = enabled_channels

    # Direct scholar search links (always returned as convenient backup / browse drawer)
    channel_links = []
    for ch in selected:
        cid = ch["id"]
        if cid.startswith("@"):
            url = f"https://www.youtube.com/{cid}/search?query={urllib.parse.quote(query)}"
        else:
            url = f"https://www.youtube.com/channel/{cid}/search?query={urllib.parse.quote(query)}"
        channel_links.append({"id": cid, "label": ch["label"], "search_url": url})

    yt_search_url = f"https://www.youtube.com/results?search_query={urllib.parse.quote(query)}"
    yt_key = keys["youtube_api_key"]
    fallback_note = ""

    if yt_key and selected:
        try:
            # Cap at 6 parallel channel queries to protect daily YouTube quota (100 units each)
            targets = selected[:6]
            per_ch = max_results if len(targets) == 1 else max(3, min(10, max_results // max(1, len(targets)) + 1))
            with ThreadPoolExecutor(max_workers=min(6, len(targets))) as pool:
                res_list = list(pool.map(lambda c: _fetch_yt_channel(c, query, yt_key, per_ch, order), targets))

            quota_hit = any(x["quota_hit"] for x in res_list)
            buckets: List[List[Dict[str, Any]]] = [x["videos"] for x in res_list if x["videos"]]

            # Deduplicate & round-robin interleave across channels so one channel doesn't bury others
            seen_ids = set()
            videos: List[Dict[str, Any]] = []
            round_idx = 0
            while True:
                added = False
                for b in buckets:
                    if round_idx < len(b):
                        v = b[round_idx]
                        if v["video_id"] not in seen_ids:
                            seen_ids.add(v["video_id"])
                            videos.append(v)
                        added = True
                if not added or len(videos) >= max_results:
                    break
                round_idx += 1

            # Enrich duration & view count in ONE cheap call (1 quota unit for up to 50 videos)
            if videos:
                try:
                    ids_str = ",".join(v["video_id"] for v in videos[:50])
                    vr = requests.get(
                        "https://www.googleapis.com/youtube/v3/videos",
                        params={"key": yt_key, "part": "contentDetails,statistics", "id": ids_str},
                        timeout=10,
                    )
                    if vr.ok:
                        meta_map = {}
                        for it in vr.json().get("items") or []:
                            vid = it.get("id")
                            cd = it.get("contentDetails") or {}
                            st = it.get("statistics") or {}
                            meta_map[vid] = (
                                _parse_iso_duration(cd.get("duration") or ""),
                                st.get("viewCount") or "",
                            )
                        for v in videos:
                            dur, vc = meta_map.get(v["video_id"], ("", ""))
                            v["duration"] = dur
                            v["views_label"] = _format_views(vc)
                            try:
                                v["view_count"] = int(vc) if vc else None
                            except (ValueError, TypeError):
                                v["view_count"] = None
                except Exception:
                    pass

            if quota_hit and not videos:
                fallback_note = "YouTube API daily quota reached — showing direct scholar channel search links instead."
            else:
                if order == "date":
                    videos.sort(key=lambda v: v.get("published_at") or "", reverse=True)
                elif order == "viewCount":
                    videos.sort(key=lambda v: -(v.get("view_count") or 0))
                unique_ch = len({v["channel_id"] for v in videos})
                note = (
                    f"YouTube API ({order}) · {len(videos)} videos across {unique_ch} channel"
                    + ("s" if unique_ch != 1 else "")
                    + (f" (queried {len(targets)} of {len(selected)} channels)" if len(selected) > len(targets) else "")
                )
                return jsonify(
                    {
                        "engine": "youtube_api",
                        "order": order,
                        "query": query,
                        "videos": videos,
                        "unique_channels": unique_ch,
                        "channel_links": channel_links,
                        "youtube_search_url": yt_search_url,
                        "note": note,
                    }
                )
        except Exception as exc:
            fallback_note = f"YouTube API unavailable ({type(exc).__name__}) — showing direct scholar channel links."

    return jsonify(
        {
            "engine": "direct_links",
            "order": order,
            "query": query,
            "videos": [],
            "unique_channels": 0,
            "channel_links": channel_links,
            "youtube_search_url": yt_search_url,
            "note": fallback_note
            or (
                f"Zero-Key Mode: {len(channel_links)} direct scholar channel search links. "
                "Add YOUTUBE_API_KEY via API Keys for inline thumbnails, durations, views & Studio import."
            ),
        }
    )
