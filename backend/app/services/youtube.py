"""Song search on YouTube for Music Corner (YouTube Data API v3, server-side key).

Only embeddable music videos are returned, with uploads from official labels and artist channels ranked first,
so the site plays the rights holder's own video wherever one exists. Results are cached for a day because every
search costs 100 of the free 10,000 daily quota units.
"""
from __future__ import annotations

import html
import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
CACHE_TTL_S = 24 * 3600
CACHE_MAX = 500
RESULTS = 6

# Labels and production houses whose uploads are the official versions of Indian film and pop songs.
OFFICIAL_CHANNELS = {
    "aditya music", "lahari music", "lahari music | t-series", "t-series", "t-series telugu", "t-series kannada",
    "sony music south", "sony music india", "saregama music", "saregama telugu", "saregama kannada", "saregama tamil",
    "zee music company", "zee music south", "zee music kannada", "tips official", "tips music", "speed records",
    "mango music", "think music india", "sun pictures", "geetha arts", "uv creations", "mythri movie makers",
    "sri venkateswara creations", "anand audio", "prk audio", "a2 music", "d beats", "divo music", "divo tv",
    "junglee music", "yrf", "eros now music", "venus", "shemaroo filmi gaane", "times music", "hombale films",
    "kvn productions", "sva cinema", "haarika & hassine creations", "suresh productions", "jhankar music",
}
_OFFICIAL_HINT = re.compile(r"(- topic$|vevo$|official|records$|music company$)", re.I)

_cache: dict[str, tuple[float, list[dict]]] = {}
_lock = threading.Lock()


class NotConfigured(Exception):
    """No YOUTUBE_API_KEY on the server."""


class SearchUnavailable(Exception):
    """YouTube refused or failed (quota used up, bad key, network)."""


def _norm(q: str) -> str:
    return re.sub(r"\s+", " ", q).strip().lower()


def is_official(channel: str) -> bool:
    c = channel.strip().lower()
    return c in OFFICIAL_CHANNELS or bool(_OFFICIAL_HINT.search(c))


def rank(items: list[dict]) -> list[dict]:
    """Official uploads first (stable within each group, so YouTube's relevance order is kept)."""
    return sorted(items, key=lambda it: 0 if it["official"] else 1)


def _parse(payload: dict) -> list[dict]:
    out = []
    for it in payload.get("items", []):
        vid = (it.get("id") or {}).get("videoId")
        sn = it.get("snippet") or {}
        if not vid or not re.fullmatch(r"[A-Za-z0-9_-]{6,20}", vid):
            continue
        if sn.get("liveBroadcastContent") not in (None, "none"):
            continue  # skip live streams and premieres
        channel = html.unescape(sn.get("channelTitle", ""))
        thumbs = sn.get("thumbnails") or {}
        thumb = (thumbs.get("medium") or thumbs.get("default") or {}).get("url", "")
        out.append({
            "videoId": vid,
            "title": html.unescape(sn.get("title", ""))[:160],
            "channel": channel[:80],
            "thumbnail": thumb if thumb.startswith("https://i.ytimg.com/") else "",
            "official": is_official(channel),
        })
    return out


def _fetch(url: str) -> dict:
    req = urllib.request.Request(url, headers={"Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=8) as r:
        return json.load(r)


def search(query: str, api_key: str) -> list[dict]:
    q = _norm(query)
    if not q:
        return []
    now = time.time()
    with _lock:
        hit = _cache.get(q)
        if hit and now - hit[0] < CACHE_TTL_S:
            return hit[1]
    if not api_key:
        raise NotConfigured()
    params = {
        "part": "snippet", "q": q, "type": "video", "maxResults": "12", "videoEmbeddable": "true",
        "videoSyndicated": "true", "videoCategoryId": "10", "safeSearch": "strict", "regionCode": "IN",
        "key": api_key,
    }
    url = SEARCH_URL + "?" + urllib.parse.urlencode(params)
    try:
        payload = _fetch(url)
    except urllib.error.HTTPError as e:  # never include the URL: it carries the key
        raise SearchUnavailable("quota" if e.code == 403 else f"http {e.code}") from None
    except Exception:  # noqa: BLE001 — network errors, bad JSON
        raise SearchUnavailable("network") from None
    items = rank(_parse(payload))[:RESULTS]
    with _lock:
        if len(_cache) >= CACHE_MAX:
            for k, _ in sorted(_cache.items(), key=lambda kv: kv[1][0])[: CACHE_MAX // 5]:
                _cache.pop(k, None)
        _cache[q] = (now, items)
    return items


def clear_cache() -> None:
    with _lock:
        _cache.clear()
