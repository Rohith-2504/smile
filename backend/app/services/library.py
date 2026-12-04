"""Structured content-library service: idempotent seeding, search, pagination, and random picks."""
from __future__ import annotations

import json
import random

from .. import db
from ..content.library_seed import ALL_ENTRIES, COLLECTION_META, COLLECTIONS

COLLECTION_IDS = set(COLLECTIONS.keys())


def seed_library_if_empty() -> int:
    """Seed content_entries idempotently across SQLite, PostgreSQL, and MySQL in chunks."""
    try:
        existing_rows = db.q("SELECT id, collection, category, meta_json FROM content_entries")
        existing = {r["id"] for r in existing_rows}
    except Exception:  # noqa: BLE001 — table may not exist before migration 0007
        return 0

    # Sync structured outfit catalog entries so wardrobe categories & PBR styling specs stay current
    outfits_map = {e["id"]: e for e in COLLECTIONS["outfits"]}
    existing_outfits = {r["id"]: r for r in existing_rows if r["collection"] == "outfits"}
    stale_outfits = [oid for oid in existing_outfits if oid not in outfits_map]
    if stale_outfits:
        placeholders = ", ".join(["?"] * len(stale_outfits))
        db.x(f"DELETE FROM content_entries WHERE id IN ({placeholders})", stale_outfits)
    for oid, item in outfits_map.items():
        cur = existing_outfits.get(oid)
        want_meta = json.dumps(item.get("meta", {}), ensure_ascii=False)
        if cur and (cur["category"] != item["category"] or (cur["meta_json"] or "") != want_meta):
            db.x(
                "UPDATE content_entries SET title = ?, category = ?, body = ?, tags = ?, mood = ?, meta_json = ?, sort_order = ? WHERE id = ?",
                (item["title"], item["category"], item["body"], item["tags"], item["mood"], want_meta, int(item.get("sort_order", 0)), oid),
            )

    missing = [e for e in ALL_ENTRIES if e["id"] not in existing]
    if not missing:
        return 0

    now = db.now()
    cols = "(id, collection, title, category, body, tags, mood, difficulty, meta_json, sort_order, created_at)"
    row_ph = "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    chunk_size = 75
    inserted = 0
    for i in range(0, len(missing), chunk_size):
        batch = missing[i : i + chunk_size]
        sql = f"INSERT INTO content_entries {cols} VALUES {', '.join([row_ph] * len(batch))}"
        params: list = []
        for item in batch:
            params.extend(
                [
                    item["id"],
                    item["collection"],
                    item["title"],
                    item["category"],
                    item["body"],
                    item["tags"],
                    item["mood"],
                    item["difficulty"],
                    json.dumps(item.get("meta", {}), ensure_ascii=False),
                    int(item.get("sort_order", 0)),
                    now,
                ]
            )
        db.x(sql, params)
        inserted += len(batch)
    return inserted


def _public_row(r) -> dict:
    r = dict(r)
    try:
        meta = json.loads(r.get("meta_json") or "{}")
    except ValueError:
        meta = {}
    return {
        "id": r["id"],
        "collection": r["collection"],
        "title": r["title"],
        "category": r["category"],
        "body": r["body"],
        "tags": [t for t in (r.get("tags") or "").split(",") if t],
        "mood": r.get("mood") or "",
        "difficulty": r.get("difficulty") or "",
        "meta": meta,
    }


def categories_for(collection: str) -> list[dict]:
    rows = db.q(
        "SELECT category, COUNT(*) AS n FROM content_entries WHERE collection = ? GROUP BY category ORDER BY n DESC, category ASC",
        (collection,),
    )
    return [{"id": r["category"], "label": r["category"].replace("_", " ").title(), "count": int(r["n"])} for r in rows]


def summary() -> list[dict]:
    counts = {r["collection"]: int(r["n"]) for r in db.q("SELECT collection, COUNT(*) AS n FROM content_entries GROUP BY collection")}
    thought_count = int((db.q("SELECT COUNT(*) AS n FROM thoughts WHERE published = 1") or [{"n": 0}])[0]["n"])
    out: list[dict] = []
    for cid, info in COLLECTION_META.items():
        out.append({"id": cid, **info, "count": counts.get(cid, 0)})
    out.append(
        {
            "id": "thoughts",
            "label": "Little Thoughts",
            "description": "Original lines, Telugu thoughts, shayari, and verified quotations",
            "route": "/thoughts",
            "count": thought_count,
        }
    )
    return out


def list_entries(
    collection: str,
    category: str | None = None,
    mood: str | None = None,
    q: str | None = None,
    page: int = 1,
    limit: int = 18,
) -> dict:
    where = ["collection = ?"]
    params: list = [collection]
    if category and category != "all":
        where.append("category = ?")
        params.append(category)
    if mood and mood != "all":
        where.append("mood = ?")
        params.append(mood)
    if q and q.strip():
        needle = f"%{q.strip().lower()}%"
        where.append("(LOWER(title) LIKE ? OR LOWER(body) LIKE ? OR LOWER(tags) LIKE ? OR LOWER(meta_json) LIKE ?)")
        params.extend([needle, needle, needle, needle])

    clause = " AND ".join(where)
    total = int((db.q(f"SELECT COUNT(*) AS n FROM content_entries WHERE {clause}", params) or [{"n": 0}])[0]["n"])
    pages = max(1, (total + limit - 1) // limit)
    safe_page = min(max(1, page), pages)
    offset = (safe_page - 1) * limit
    rows = db.q(
        f"SELECT * FROM content_entries WHERE {clause} ORDER BY sort_order ASC, id ASC LIMIT ? OFFSET ?",
        [*params, limit, offset],
    )
    info = COLLECTION_META.get(collection, {"label": collection.replace("_", " ").title(), "description": "", "route": "/"})
    return {
        "collection": collection,
        **info,
        "total": total,
        "page": safe_page,
        "limit": limit,
        "pages": pages,
        "categories": categories_for(collection),
        "items": [_public_row(r) for r in rows],
    }


def pick_random(
    collection: str,
    category: str | None = None,
    mood: str | None = None,
    count: int = 1,
    exclude: set[str] | None = None,
) -> list[dict]:
    where = ["collection = ?"]
    params: list = [collection]
    if category and category != "all":
        where.append("category = ?")
        params.append(category)
    if mood and mood != "all":
        where.append("mood = ?")
        params.append(mood)
    rows = [dict(r) for r in db.q(f"SELECT * FROM content_entries WHERE {' AND '.join(where)} ORDER BY sort_order ASC", params)]
    if not rows:
        return []
    pool = [r for r in rows if not exclude or r["id"] not in exclude] or rows
    n = min(max(1, count), len(pool))
    chosen = random.sample(pool, n)
    return [_public_row(r) for r in chosen]
