"""Little Things to Remember — public, read-only. Favourites live in the visitor's browser, not here."""
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from .. import db
from ..config import settings
from ..security import rate_limit
from ..services import thoughts as th

router = APIRouter(prefix="/api/thoughts")


@router.get("/categories")
def categories(request: Request) -> list[dict]:
    rate_limit(request, "api", settings.api_rate_per_min)
    counts = {r["category"]: r["n"] for r in db.q("SELECT category, COUNT(*) AS n FROM thoughts WHERE published = 1 GROUP BY category")}
    return [dict(c, count=counts.get(c["id"], 0)) for c in th.CATEGORIES]


@router.get("")
def list_thoughts(request: Request, category: str | None = Query(None, max_length=30)) -> list[dict]:
    rate_limit(request, "api", settings.api_rate_per_min)
    return [th.public(t) for t in th.published(category)]


@router.get("/today")
def today(request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    t = th.today()
    if not t:
        raise HTTPException(status_code=404, detail="No thoughts published yet.")
    return th.public(t)


@router.get("/random")
def random_thought(
    request: Request,
    category: str | None = Query(None, max_length=30),
    mood: str | None = Query(None, pattern=r"^[a-z_]{1,20}$"),
    exclude: str = Query("", max_length=400, pattern=r"^[0-9,]*$"),
) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    seen = {int(x) for x in exclude.split(",") if x}
    t = th.pick(category, mood, seen) or th.pick(category, mood)  # start over once everything has been seen
    if not t:
        raise HTTPException(status_code=404, detail="No thoughts in this category yet.")
    return th.public(t)


@router.get("/{tid}")
def one(tid: int, request: Request) -> dict:
    rate_limit(request, "api", settings.api_rate_per_min)
    rows = db.q("SELECT * FROM thoughts WHERE id = ? AND published = 1", (tid,))
    if not rows:
        raise HTTPException(status_code=404, detail="Not found.")
    return th.public(rows[0])
