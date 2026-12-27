import json
import re
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qs, urlparse

import requests
from youtube_transcript_api import YouTubeTranscriptApi

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def format_timestamp(seconds: float) -> str:
    total = max(0, int(round(seconds)))
    hrs = total // 3600
    mins = (total % 3600) // 60
    secs = total % 60
    return f"{hrs:02d}:{mins:02d}:{secs:02d}"


def extract_video_id(url: str) -> Optional[str]:
    url = url.strip()
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", url):
        return url
    parsed = urlparse(url)
    host = (parsed.netloc or "").lower()
    if "youtu.be" in host:
        vid = parsed.path.lstrip("/").split("/")[0]
        return vid if len(vid) == 11 else None
    if "youtube.com" in host or "youtube-nocookie.com" in host:
        qs = parse_qs(parsed.query)
        if "v" in qs and qs["v"]:
            return qs["v"][0][:11]
        parts = [p for p in parsed.path.split("/") if p]
        for marker in ("embed", "shorts", "live", "v"):
            if marker in parts:
                idx = parts.index(marker)
                if idx + 1 < len(parts):
                    return parts[idx + 1][:11]
    return None


def extract_playlist_id(url: str) -> Optional[str]:
    parsed = urlparse(url.strip())
    qs = parse_qs(parsed.query)
    if "list" in qs and qs["list"]:
        return qs["list"][0]
    return None


def fetch_video_metadata(video_id: str) -> Dict[str, Any]:
    watch_url = f"https://www.youtube.com/watch?v={video_id}"
    title = f"YouTube Lecture ({video_id})"
    channel = "Unknown Channel"
    thumbnail_url = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
    duration_seconds = 0

    try:
        oembed_resp = requests.get(
            "https://www.youtube.com/oembed",
            params={"url": watch_url, "format": "json"},
            headers={"User-Agent": USER_AGENT},
            timeout=10,
        )
        if oembed_resp.ok:
            data = oembed_resp.json()
            title = data.get("title") or title
            channel = data.get("author_name") or channel
            thumbnail_url = data.get("thumbnail_url") or thumbnail_url
    except Exception:
        pass

    try:
        page_resp = requests.get(
            watch_url,
            headers={"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9"},
            timeout=10,
        )
        if page_resp.ok:
            m_dur = re.search(r'"lengthSeconds":"(\d+)"', page_resp.text)
            if m_dur:
                duration_seconds = int(m_dur.group(1))
    except Exception:
        pass

    return {
        "youtube_video_id": video_id,
        "url": watch_url,
        "title": title,
        "channel": channel,
        "thumbnail_url": thumbnail_url,
        "duration_seconds": duration_seconds,
    }


def fetch_playlist_details(playlist_id: str) -> Dict[str, Any]:
    playlist_url = f"https://www.youtube.com/playlist?list={playlist_id}"

    # Primary: yt-dlp flat extraction (gets full playlists including >100 videos without YouTube API)
    try:
        import yt_dlp

        ydl_opts = {
            "extract_flat": "in_playlist",
            "quiet": True,
            "no_warnings": True,
            "ignoreerrors": True,
        }
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(playlist_url, download=False)
        if info and info.get("entries"):
            title = info.get("title") or f"YouTube Playlist ({playlist_id})"
            channel = info.get("uploader") or info.get("channel") or ""
            videos: List[Dict[str, Any]] = []
            seen_ids = set()
            for entry in info.get("entries") or []:
                if not entry:
                    continue
                vid = entry.get("id")
                if not vid or vid in seen_ids:
                    continue
                seen_ids.add(vid)
                v_title = entry.get("title") or f"Video {vid}"
                if v_title in ("[Deleted video]", "[Private video]"):
                    continue
                videos.append(
                    {
                        "youtube_video_id": vid,
                        "url": f"https://www.youtube.com/watch?v={vid}",
                        "title": v_title,
                        "channel": entry.get("uploader") or entry.get("channel") or channel,
                        "duration_seconds": int(entry.get("duration") or 0),
                        "thumbnail_url": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                        "playlist_index": len(videos) + 1,
                        "upload_date": entry.get("upload_date") or "",
                    }
                )
            if videos:
                return {
                    "youtube_playlist_id": playlist_id,
                    "title": title,
                    "channel": channel,
                    "url": playlist_url,
                    "videos": videos,
                }
    except Exception:
        pass

    # Fallback: ytInitialData HTML scrape
    resp = requests.get(
        playlist_url,
        headers={"User-Agent": USER_AGENT, "Accept-Language": "en-US,en;q=0.9"},
        timeout=15,
    )
    resp.raise_for_status()
    html = resp.text

    match = re.search(r"var ytInitialData = (\{.*?\});</script>", html, re.DOTALL)
    if not match:
        match = re.search(r"ytInitialData\s*=\s*(\{.*?\});", html, re.DOTALL)
    if not match:
        raise ValueError("Could not parse playlist data from YouTube.")

    data = json.loads(match.group(1))

    title = f"YouTube Playlist ({playlist_id})"
    channel = ""
    try:
        header = data.get("header", {}).get("playlistHeaderRenderer", {})
        title = header.get("title", {}).get("simpleText") or title
        owner = header.get("ownerText", {}).get("runs", [])
        if owner:
            channel = owner[0].get("text", "")
    except Exception:
        pass

    # Fallback title from metadata
    if title.startswith("YouTube Playlist ("):
        try:
            title = (
                data.get("metadata", {})
                .get("playlistMetadataRenderer", {})
                .get("title")
                or title
            )
        except Exception:
            pass

    videos: List[Dict[str, Any]] = []
    seen_ids = set()

    def walk_for_videos(node: Any) -> None:
        if isinstance(node, dict):
            if "playlistVideoRenderer" in node:
                renderer = node["playlistVideoRenderer"]
                vid = renderer.get("videoId")
                if vid and vid not in seen_ids:
                    seen_ids.add(vid)
                    runs = renderer.get("title", {}).get("runs", [])
                    v_title = (
                        runs[0].get("text")
                        if runs
                        else renderer.get("title", {}).get("simpleText", f"Video {vid}")
                    )
                    dur_sec = int(renderer.get("lengthSeconds", 0) or 0)
                    owner_runs = renderer.get("shortBylineText", {}).get("runs", [])
                    v_channel = owner_runs[0].get("text", channel) if owner_runs else channel
                    videos.append(
                        {
                            "youtube_video_id": vid,
                            "url": f"https://www.youtube.com/watch?v={vid}",
                            "title": v_title,
                            "channel": v_channel,
                            "duration_seconds": dur_sec,
                            "thumbnail_url": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
                        }
                    )
            for v in node.values():
                walk_for_videos(v)
        elif isinstance(node, list):
            for item in node:
                walk_for_videos(item)

    walk_for_videos(data)

    return {
        "youtube_playlist_id": playlist_id,
        "title": title,
        "channel": channel,
        "url": playlist_url,
        "videos": videos,
    }


def extract_transcript(video_id: str) -> Tuple[str, List[Dict[str, Any]]]:
    """
    Extracts original spoken captions while preserving original language.
    Returns (language_code_or_name, segments).
    """
    api = YouTubeTranscriptApi()
    try:
        transcript_list = api.list(video_id)
    except Exception as exc:
        msg = str(exc)
        if "IpBlocked" in type(exc).__name__ or "RequestBlocked" in type(exc).__name__ or "blocking requests from your IP" in msg or "429" in msg:
            raise ValueError(
                "YouTube temporarily blocked automated transcript requests from this IP. "
                "Use 'Paste / Upload' in the Transcript Manager to paste the transcript or upload an .srt/.vtt/.txt file."
            )
        raise ValueError(f"Could not extract transcript: {msg[:240]}")

    chosen = None
    # Prefer manually created captions first, then auto-generated, preserving original language
    manual = []
    generated = []
    for t in transcript_list:
        if getattr(t, "is_generated", False):
            generated.append(t)
        else:
            manual.append(t)

    if manual:
        chosen = manual[0]
    elif generated:
        chosen = generated[0]

    if chosen is None:
        raise ValueError("No captions/transcript available for this video.")

    fetched = chosen.fetch()
    lang = getattr(chosen, "language", None) or getattr(chosen, "language_code", "auto")

    segments: List[Dict[str, Any]] = []
    for idx, snippet in enumerate(fetched):
        # Support both object attributes (v1.x) and dict items
        start = float(getattr(snippet, "start", None) if hasattr(snippet, "start") else snippet.get("start", 0.0))
        duration = float(getattr(snippet, "duration", None) if hasattr(snippet, "duration") else snippet.get("duration", 0.0))
        text = str(getattr(snippet, "text", None) if hasattr(snippet, "text") else snippet.get("text", "")).strip()
        text = re.sub(r"\s+", " ", text)
        if not text:
            continue
        segments.append(
            {
                "seq_index": idx,
                "start_seconds": start,
                "duration_seconds": duration,
                "timestamp_str": format_timestamp(start),
                "text": text,
            }
        )

    return str(lang), segments
