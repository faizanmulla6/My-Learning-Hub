import json
import re
import threading
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List

import requests

from ai_service import call_ai_provider


def extract_islamic_references_with_ai(
    notes_markdown: str,
    provider_key: str,
    provider_cfg: Dict[str, Any],
) -> Dict[str, List[Dict[str, str]]]:
    system_prompt = (
        "You are a precise Islamic-text extraction assistant. "
        "Extract every Quranic Ayah, every Hadith, and every Tafsir or Salaf/scholar statement/quote from the provided text. "
        "Return ONLY valid JSON with this exact schema:\n"
        '{"quran": [{"quote": "...", "surah_ayah": "e.g. 2:255 or empty", "search_phrase": "short Arabic or English phrase"}], '
        '"hadith": [{"quote": "...", "narrator_or_source": "...", "search_phrase": "short Arabic or English phrase"}], '
        '"salaf_tafsir": [{"quote": "...", "scholar_or_source": "...", "search_phrase": "short Arabic or English phrase"}]}\n'
        "If none are found for a category, return an empty array. Do not invent references."
    )
    raw = call_ai_provider(
        provider_key=provider_key,
        provider_cfg=provider_cfg,
        system_prompt=system_prompt,
        user_prompt=notes_markdown[:30000],
        temperature=0.0,
        max_tokens=2048,
    )
    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.IGNORECASE)
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if not match:
        return {"quran": [], "hadith": [], "salaf_tafsir": []}
    data = json.loads(match.group(0))
    return {
        "quran": data.get("quran") or [],
        "hadith": data.get("hadith") or [],
        "salaf_tafsir": data.get("salaf_tafsir") or [],
    }


def _extract_mcp_text(result: Any) -> str:
    if isinstance(result, dict):
        content = result.get("content")
        if isinstance(content, list):
            texts = [
                c.get("text", "")
                for c in content
                if isinstance(c, dict) and c.get("type") == "text"
            ]
            return "\n".join(t for t in texts if t).strip()
        if isinstance(result.get("text"), str):
            return result["text"]
    return str(result) if result else ""


def _extract_grading_info(text: str) -> Dict[str, str]:
    target_text = text or ""
    # Prefer structured JSON summary.scholars_gradings when Khizanat Al-Maarif returns a dossier
    try:
        parsed = json.loads(target_text)
        if isinstance(parsed, dict):
            sg = (parsed.get("summary") or {}).get("scholars_gradings")
            if isinstance(sg, list) and sg:
                target_text = " | ".join(str(x) for x in sg[:3])
            elif isinstance(sg, str) and sg.strip():
                target_text = sg
    except Exception:
        # Also handle truncated JSON dossiers via regex on scholars_gradings
        m_sg = re.search(r'"scholars_gradings"\s*:\s*(\[[^\]]{1,600}\]|"[^"]{1,400}")', target_text)
        if m_sg:
            target_text = m_sg.group(1)

    low = target_text.lower()
    if "لم يُربط به حكم" in target_text or "جرِّب search_dorar" in target_text:
        return {"grading": "Unverified", "grading_scholar": ""}

    # Guard against negated gradings & common non-grading usages ("موضوع" = topic, "صحيح البخاري", "الحسن البصري").
    grade = "Unverified"
    neg_sahih = re.search(r"(?:not\s+sahih|not\s+authentic|unauthentic|ليس\s+(?:ب)?صحيح|غير\s+صحيح|لا\s+يصح)", low)
    if re.search(r"\b(?:mawdu['’]?|fabricated|forged)\b", low) or re.search(r"(?:حديث\s+موضوع|حكم[ه:\s]+موضوع|إسناده\s+موضوع|\bموضوع\b(?=\s*[،.|)]|\s*$))", target_text):
        grade = "Mawdu'"
    elif re.search(r"\bhasan\s+sahih\b", low) or "حسن صحيح" in target_text:
        grade = "Hasan Sahih"
    elif re.search(r"\bda['’]?if\b|\bweak\b", low) or re.search(r"(?:ضعيف|إسناده\s+ضعيف|سنده\s+ضعيف)", target_text):
        grade = "Da'if"
    elif not neg_sahih and (
        re.search(r"\bsahih\b(?!\s+(?:al[- ]?bukhari|muslim|ibn\s+hibban|ibn\s+khuzaymah))", low)
        or re.search(r"\bauthentic\b", low)
        or re.search(r"صحيح(?!\s+(?:البخاري|مسلم|ابن\s+حبان|ابن\s+خزيمة))", target_text)
    ):
        grade = "Sahih"
    elif re.search(r"\bhasan\b(?!\s+al[- ]?basri)", low) or re.search(r"(?<!أبو\s)(?<!أبي\s)(?<!ال)حسن(?!\s+البصري)", target_text):
        grade = "Hasan"

    scholar = ""
    scholar_patterns = [
        (r"al[- ]?albani|الألباني", "Al-Albani"),
        (r"arnaut|ارناؤوط|الأرناؤوط", "Shuaib al-Arnaut"),
        (r"ahmad shakir|أحمد شاكر", "Ahmad Shakir"),
        (r"ibn hajar|ابن حجر", "Ibn Hajar"),
        (r"ibn baz|ابن باز", "Ibn Baz"),
        (r"al[- ]?bukhari|البخاري", "Al-Bukhari"),
        (r"(?:imam|sahih|رواه|أخرجه)\s+muslim|(?:رواه|أخرجه|صحيح|الإمام)\s+مسلم", "Muslim"),
        (r"tirmidhi|الترمذي", "Al-Tirmidhi"),
        (r"dhahabi|الذهبي", "Al-Dhahabi"),
        (r"ibn taymiyyah|ابن تيمية", "Ibn Taymiyyah"),
    ]
    for pat, label in scholar_patterns:
        if re.search(pat, target_text, re.IGNORECASE):
            scholar = label
            break
    return {"grading": grade, "grading_scholar": scholar}


DEFAULT_MCP_FEATURES: Dict[str, bool] = {
    "include_asbab": True,
    "multi_tafsir": True,
    "hadith_grading": True,
    "classical_citations": True,
    "use_cached_evidence": True,
}


def _clean_asbab_text(raw: str) -> str:
    """Strip Markdown headings and reject empty/'no asbab found' MCP messages."""
    txt = (raw or "").strip()
    if not txt:
        return ""
    # Strip markdown heading lines like '## أسباب النزول — سورة 6، الآية 116'
    lines = [
        ln.strip()
        for ln in txt.splitlines()
        if ln.strip() and not ln.strip().startswith("#")
    ]
    cleaned = " ".join(lines).strip()
    if len(cleaned) < 25:
        return ""
    low = cleaned.lower()
    reject_phrases = (
        "no asbab",
        "not available",
        "no reliable",
        "لا توجد أسباب",
        "لا يوجد سبب",
        "غير متوفر",
        "لا تتوفر",
        "لم يثبت سبب",
    )
    if any(p in low or p in cleaned for p in reject_phrases):
        return ""
    return cleaned[:500]


def verify_quran_item(
    item: Dict[str, str],
    mcp_servers: List[Dict[str, Any]] = None,
    mcp_rpc_fn=None,
    mcp_features: Dict[str, bool] = None,
    dead_servers: set = None,
    dead_lock: threading.Lock = None,
) -> Dict[str, Any]:
    feats = {**DEFAULT_MCP_FEATURES, **(mcp_features or {})}
    surah_ayah = (item.get("surah_ayah") or "").strip()
    search_phrase = (item.get("search_phrase") or item.get("quote") or "").strip()

    def _is_dead(u: str) -> bool:
        if dead_servers is None:
            return False
        if dead_lock:
            with dead_lock:
                return u in dead_servers
        return u in dead_servers

    def _mark_dead(u: str) -> None:
        if dead_servers is None:
            return
        if dead_lock:
            with dead_lock:
                dead_servers.add(u)
        else:
            dead_servers.add(u)

    def _fetch_mcp_tafsir_and_asbab(s_num: int, a_num: int) -> Dict[str, Any]:
        tafsirs: List[Dict[str, str]] = []
        asbab = ""
        if not mcp_servers or not mcp_rpc_fn:
            return {"tafsirs": tafsirs, "asbab": asbab, "tafsir_summary": ""}
        for srv in mcp_servers:
            if not srv.get("enabled", True):
                continue
            url = srv.get("url") or ""
            if _is_dead(url):
                continue
            if "tafsir.dalail.ai" in url:
                explain_ok = False
                try:
                    res = mcp_rpc_fn(
                        url,
                        srv.get("api_key", ""),
                        "tools/call",
                        {
                            "name": "explain_ayah",
                            "arguments": {
                                "surah": s_num,
                                "ayah": a_num,
                                "tafsirBookId": "muyassar",
                                "includeAsbab": bool(feats.get("include_asbab", True)),
                                "includeIraab": False,
                                "includeMutashabihat": False,
                            },
                        },
                    )
                    explain_ok = True
                    txt = _extract_mcp_text(res)
                    if txt:
                        tafsirs.append({"source": "Dalail.ai (Al-Muyassar)", "text": txt[:4000]})
                        if feats.get("include_asbab", True):
                            m_asbab = re.search(
                                r"(?:asbab|revelation|سبب النزول|أسباب النزول)[:\s\-]*([^\n]{20,500})",
                                txt,
                                re.IGNORECASE,
                            )
                            if m_asbab:
                                cand = _clean_asbab_text(m_asbab.group(1))
                                if cand:
                                    asbab = cand
                except Exception:
                    _mark_dead(url)
                if explain_ok and feats.get("include_asbab", True) and not asbab and not _is_dead(url):
                    try:
                        res_a = mcp_rpc_fn(
                            url,
                            srv.get("api_key", ""),
                            "tools/call",
                            {"name": "get_asbab_nuzul", "arguments": {"surah": s_num, "ayah": a_num}},
                        )
                        txt_a = _extract_mcp_text(res_a)
                        cand_a = _clean_asbab_text(txt_a)
                        if cand_a:
                            asbab = cand_a
                    except Exception:
                        pass
            elif "mcp.tafsir.net" in url and (feats.get("multi_tafsir", True) or not tafsirs):
                try:
                    res = mcp_rpc_fn(
                        url,
                        srv.get("api_key", ""),
                        "tools/call",
                        {"name": "fetch_tafsir", "arguments": {"surah": s_num, "ayah": a_num}},
                    )
                    txt = _extract_mcp_text(res)
                    if txt:
                        tafsirs.append({"source": "Tafsir.net", "text": txt[:4000]})
                except Exception:
                    _mark_dead(url)

        summary_parts = [f"[{t['source']}] {t['text'][:900]}" for t in tafsirs]
        return {
            "tafsirs": tafsirs,
            "asbab": asbab,
            "tafsir_summary": "\n\n".join(summary_parts),
        }

    # 1. Direct lookup if surah:ayah like 2:255 is present
    m = re.search(r"(\d{1,3})\s*[:：]\s*(\d{1,3})", surah_ayah)
    if m:
        s_num, a_num = int(m.group(1)), int(m.group(2))
        if 1 <= s_num <= 114 and 1 <= a_num <= 286:
            ref = f"{s_num}:{a_num}"
            try:
                resp = requests.get(
                    f"https://api.alquran.cloud/v1/ayah/{ref}/editions/quran-uthmani,en.sahih",
                    timeout=8,
                )
                if resp.ok:
                    editions = resp.json().get("data") or []
                    if len(editions) >= 2:
                        ar = editions[0]
                        en = editions[1]
                        surah_name = ar.get("surah", {}).get("englishName", "")
                        rich = _fetch_mcp_tafsir_and_asbab(s_num, a_num)
                        return {
                            "type": "quran",
                            "include": True,
                            "quote_in_notes": item.get("quote", ""),
                            "reference": f"{surah_name} ({ref})",
                            "status": "verified",
                            "verified_arabic": ar.get("text", ""),
                            "verified_translation": en.get("text", ""),
                            "tafsir_summary": rich["tafsir_summary"],
                            "tafsirs": rich["tafsirs"],
                            "asbab_nuzul": rich["asbab"],
                            "source_url": f"https://quran.com/{s_num}/{a_num}",
                        }
            except Exception:
                pass

    # 2. Phrase search fallback on AlQuran Cloud
    if search_phrase:
        try:
            q_clean = search_phrase[:80]
            resp = requests.get(
                f"https://api.alquran.cloud/v1/search/{requests.utils.quote(q_clean)}/all/en.sahih",
                timeout=8,
            )
            if resp.ok:
                matches = resp.json().get("data", {}).get("matches") or []
                if matches:
                    top = matches[0]
                    s_num = int(top.get("surah", {}).get("number") or 1)
                    a_num = int(top.get("numberInSurah") or 1)
                    s_name = top.get("surah", {}).get("englishName", "")
                    rich = _fetch_mcp_tafsir_and_asbab(s_num, a_num)
                    return {
                        "type": "quran",
                        "include": True,
                        "quote_in_notes": item.get("quote", ""),
                        "reference": f"{s_name} ({s_num}:{a_num})",
                        "status": "partial",
                        "verified_arabic": "",
                        "verified_translation": top.get("text", ""),
                        "tafsir_summary": rich["tafsir_summary"],
                        "tafsirs": rich["tafsirs"],
                        "asbab_nuzul": rich["asbab"],
                        "source_url": f"https://quran.com/{s_num}/{a_num}",
                    }
        except Exception:
            pass

    return {
        "type": "quran",
        "include": True,
        "quote_in_notes": item.get("quote", ""),
        "reference": surah_ayah or "Unspecified",
        "status": "not_found",
        "verified_arabic": "",
        "verified_translation": "",
        "tafsir_summary": "",
        "tafsirs": [],
        "asbab_nuzul": "",
        "source_url": "",
    }


def verify_hadith_item(
    item: Dict[str, str],
    qaf_api_key: str,
    mcp_servers: List[Dict[str, Any]] = None,
    mcp_rpc_fn=None,
    mcp_features: Dict[str, bool] = None,
    dead_servers: set = None,
    dead_lock: threading.Lock = None,
) -> Dict[str, Any]:
    feats = {**DEFAULT_MCP_FEATURES, **(mcp_features or {})}
    phrase = (item.get("search_phrase") or item.get("quote") or "").strip()
    narrator = (item.get("narrator_or_source") or "").strip()

    # 1. Try Khizanat Al-Maarif MCP (study_hadith) first when enabled
    if phrase and mcp_servers and mcp_rpc_fn:
        for srv in mcp_servers:
            if not srv.get("enabled", True):
                continue
            url = srv.get("url") or ""
            if "khizanat-almaarif" in url:
                if dead_servers is not None:
                    with (dead_lock or threading.Lock()):
                        if url in dead_servers:
                            continue
                try:
                    res = mcp_rpc_fn(
                        url,
                        srv.get("api_key", ""),
                        "tools/call",
                        {
                            "name": "study_hadith",
                            "arguments": {
                                "text": phrase[:180],
                                "depth": "مختصر",
                                "max_chars": 8000,
                            },
                        },
                    )
                    txt = _extract_mcp_text(res)
                    if txt and len(txt) > 30:
                        ginfo = _extract_grading_info(txt) if feats.get("hadith_grading", True) else {"grading": "", "grading_scholar": ""}
                        return {
                            "type": "hadith",
                            "include": True,
                            "quote_in_notes": item.get("quote", ""),
                            "reference": narrator or "Khizanat Al-Maarif Dossier",
                            "status": "verified",
                            "verified_text": txt[:750],
                            "grading": ginfo["grading"],
                            "grading_scholar": ginfo["grading_scholar"],
                            "source_title": "Khizanat Al-Maarif (study_hadith)",
                            "source_url": "",
                        }
                except Exception:
                    if dead_servers is not None and dead_lock is not None:
                        with dead_lock:
                            dead_servers.add(url)

    # 2. Fallback / supplement with Qaf.ai v1 API
    if not qaf_api_key:
        return {
            "type": "hadith",
            "quote_in_notes": item.get("quote", ""),
            "reference": narrator or "Unspecified",
            "status": "needs_key",
            "verified_text": "Enable Khizanat Al-Maarif MCP or configure Qaf.ai API key in Settings.",
            "source_title": "",
            "source_url": "",
        }

    if phrase:
        try:
            resp = requests.post(
                "https://api.qaf.ai/v1/search",
                headers={
                    "Authorization": f"Bearer {qaf_api_key}",
                    "Content-Type": "application/json",
                },
                json={"query": phrase[:180]},
                timeout=8,
            )
            if resp.ok:
                results = resp.json().get("results") or []
                if results:
                    top = results[0]
                    vtxt = (top.get("text") or "")[:550]
                    ginfo = _extract_grading_info(vtxt + " " + (top.get("title") or ""))
                    return {
                        "type": "hadith",
                        "include": True,
                        "quote_in_notes": item.get("quote", ""),
                        "reference": narrator or top.get("title", ""),
                        "status": "verified",
                        "verified_text": vtxt,
                        "grading": ginfo["grading"],
                        "grading_scholar": ginfo["grading_scholar"],
                        "source_title": top.get("title", "Qaf.ai Library"),
                        "source_url": top.get("url") or top.get("turathUrl") or "",
                    }
        except Exception:
            pass

    return {
        "type": "hadith",
        "include": True,
        "quote_in_notes": item.get("quote", ""),
        "reference": narrator or "Unspecified",
        "status": "not_found",
        "grading": "Unverified",
        "grading_scholar": "",
        "verified_text": "No exact passage match found in Khizanat Al-Maarif or Qaf.ai.",
        "source_title": "",
        "source_url": "",
    }


def verify_salaf_tafsir_item(
    item: Dict[str, str],
    qaf_api_key: str,
    mcp_servers: List[Dict[str, Any]] = None,
    mcp_rpc_fn=None,
) -> Dict[str, Any]:
    phrase = (item.get("search_phrase") or item.get("quote") or "").strip()
    scholar = (item.get("scholar_or_source") or "").strip()

    if phrase and mcp_servers and mcp_rpc_fn:
        for srv in mcp_servers:
            if not srv.get("enabled", True):
                continue
            url = srv.get("url") or ""
            if "khizanat-almaarif" in url:
                try:
                    res = mcp_rpc_fn(
                        url,
                        srv.get("api_key", ""),
                        "tools/call",
                        {"name": "search_text", "arguments": {"query": phrase[:150]}},
                    )
                    txt = _extract_mcp_text(res)
                    if txt and len(txt) > 30:
                        return {
                            "type": "salaf_tafsir",
                            "include": True,
                            "quote_in_notes": item.get("quote", ""),
                            "reference": scholar or "Khizanat Al-Maarif",
                            "status": "verified",
                            "verified_text": txt[:550],
                            "source_title": "Khizanat Al-Maarif MCP",
                            "source_url": "",
                        }
                except Exception:
                    pass
            elif "tafsir.dalail.ai" in url:
                try:
                    res = mcp_rpc_fn(
                        url,
                        srv.get("api_key", ""),
                        "tools/call",
                        {"name": "search_in_tafsir", "arguments": {"query": phrase[:150]}},
                    )
                    txt = _extract_mcp_text(res)
                    if txt and len(txt) > 30:
                        return {
                            "type": "salaf_tafsir",
                            "include": True,
                            "quote_in_notes": item.get("quote", ""),
                            "reference": scholar or "Dalail.ai Tafsir",
                            "status": "verified",
                            "verified_text": txt[:550],
                            "source_title": "Dalail.ai Tafsir MCP",
                            "source_url": "",
                        }
                except Exception:
                    pass

    if qaf_api_key and phrase:
        try:
            resp = requests.post(
                "https://api.qaf.ai/v1/search",
                headers={
                    "Authorization": f"Bearer {qaf_api_key}",
                    "Content-Type": "application/json",
                },
                json={"query": phrase[:180]},
                timeout=8,
            )
            if resp.ok:
                results = resp.json().get("results") or []
                if results:
                    top = results[0]
                    return {
                        "type": "salaf_tafsir",
                        "include": True,
                        "quote_in_notes": item.get("quote", ""),
                        "reference": scholar or top.get("title", ""),
                        "status": "verified",
                        "verified_text": (top.get("text") or "")[:550],
                        "source_title": top.get("title", "Qaf.ai Library"),
                        "source_url": top.get("url") or top.get("turathUrl") or "",
                    }
        except Exception:
            pass

    return {
        "type": "salaf_tafsir",
        "include": True,
        "quote_in_notes": item.get("quote", ""),
        "reference": scholar or "Unspecified",
        "status": "not_found",
        "verified_text": "[Attribution unverified]",
        "source_title": "",
        "source_url": "",
    }


def cross_check_notes(
    notes_markdown: str,
    provider_key: str,
    provider_cfg: Dict[str, Any],
    qaf_api_key: str,
    mcp_servers: List[Dict[str, Any]] = None,
    mcp_rpc_fn=None,
    mcp_features: Dict[str, bool] = None,
) -> Dict[str, Any]:
    feats = {**DEFAULT_MCP_FEATURES, **(mcp_features or {})}
    extracted = extract_islamic_references_with_ai(
        notes_markdown=notes_markdown,
        provider_key=provider_key,
        provider_cfg=provider_cfg,
    )

    # Deduplicate identical references before firing network lookups
    def _dedup(items: List[Dict[str, str]], key_field: str, limit: int) -> List[Dict[str, str]]:
        seen, out = set(), []
        for it in items:
            if not isinstance(it, dict):
                continue
            k = (it.get(key_field) or it.get("search_phrase") or it.get("quote") or "").strip().lower()
            if not k or k in seen:
                continue
            seen.add(k)
            out.append(it)
            if len(out) >= limit:
                break
        return out

    q_items = _dedup(extracted.get("quran", []), "surah_ayah", 15)
    h_items = _dedup(extracted.get("hadith", []), "search_phrase", 15)
    s_items = (
        _dedup(extracted.get("salaf_tafsir", []), "search_phrase", 10)
        if feats.get("classical_citations", True)
        else []
    )

    dead_servers: set = set()
    dead_lock = threading.Lock()

    # Run all Quran, Hadith, and Classical/Salaf checks concurrently instead of sequentially!
    with ThreadPoolExecutor(max_workers=8) as pool:
        q_futs = [
            pool.submit(
                verify_quran_item,
                q,
                mcp_servers=mcp_servers,
                mcp_rpc_fn=mcp_rpc_fn,
                mcp_features=feats,
                dead_servers=dead_servers,
                dead_lock=dead_lock,
            )
            for q in q_items
        ]
        h_futs = [
            pool.submit(
                verify_hadith_item,
                h,
                qaf_api_key,
                mcp_servers=mcp_servers,
                mcp_rpc_fn=mcp_rpc_fn,
                mcp_features=feats,
                dead_servers=dead_servers,
                dead_lock=dead_lock,
            )
            for h in h_items
        ]
        s_futs = [
            pool.submit(
                verify_salaf_tafsir_item,
                s,
                qaf_api_key,
                mcp_servers=mcp_servers,
                mcp_rpc_fn=mcp_rpc_fn,
            )
            for s in s_items
        ]
        return {
            "quran": [f.result() for f in q_futs],
            "hadith": [f.result() for f in h_futs],
            "salaf_tafsir": [f.result() for f in s_futs],
        }
