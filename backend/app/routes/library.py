"""Public read-only library endpoints backing expandable collections across Smile."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request, Response

from ..config import settings
from ..security import public_cache, rate_limit
from ..services import library as lib

router = APIRouter(prefix="/api/library")


@router.get("/summary")
def library_summary(request: Request, response: Response) -> list[dict]:
    rate_limit(request, "api", settings.api_rate_per_min)
    public_cache(response, 300)
    return lib.summary()


@router.get("/{collection}")
def collection_items(
    collection: str,
    request: Request,
    response: Response,
    category: str | None = Query(None, max_length=64),
    mood: str | None = Query(None, max_length=32),
    q: str | None = Query(None, max_length=80),
    page: int = Query(1, ge=1, le=500),
    limit: int = Query(18, ge=1, le=60),
) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    if collection not in lib.COLLECTION_IDS:
        raise HTTPException(status_code=404, detail="Unknown content collection.")
    public_cache(response, 300)
    return lib.list_entries(collection, category=category, mood=mood, q=q, page=page, limit=limit)


@router.get("/{collection}/random")
def collection_random(
    collection: str,
    request: Request,
    category: str | None = Query(None, max_length=64),
    mood: str | None = Query(None, max_length=32),
    count: int = Query(1, ge=1, le=24),
    exclude: str = Query("", max_length=600),
) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    if collection not in lib.COLLECTION_IDS:
        raise HTTPException(status_code=404, detail="Unknown content collection.")
    seen = {x.strip() for x in exclude.split(",") if x.strip()}
    items = lib.pick_random(collection, category=category, mood=mood, count=count, exclude=seen)
    return {"collection": collection, "items": items, "item": items[0] if items else None}
