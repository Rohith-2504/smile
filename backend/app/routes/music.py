"""Music Corner: search YouTube for a song (played through the official YouTube player on the site)."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from ..config import settings
from ..security import rate_limit
from ..services import youtube

router = APIRouter(prefix="/api/music")


@router.get("/youtube-search")
def youtube_search(request: Request, q: str = Query(..., min_length=1, max_length=100)) -> dict:
    rate_limit(request, "ytsearch", settings.youtube_search_per_min)
    try:
        items = youtube.search(q, settings.youtube_api_key)
    except youtube.NotConfigured:
        raise HTTPException(status_code=503, detail="Song search isn't switched on yet.") from None
    except youtube.SearchUnavailable as e:
        detail = (
            "Song search has used up today's free YouTube quota. Try again tomorrow."
            if str(e) == "quota"
            else "YouTube search isn't answering right now. Try again in a moment."
        )
        raise HTTPException(status_code=503, detail=detail) from None
    return {"query": q, "items": items}
