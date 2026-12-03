"""Little Things to Remember: storage helpers, public shaping, daily pick and mood-aware suggestions."""
from __future__ import annotations

import hashlib
import random
from datetime import date

from .. import db
from ..content.thoughts_seed import CATEGORIES, CATEGORY_IDS, THOUGHTS

ATTRIBUTIONS = ("verified_quote", "public_domain", "original", "unattributed")
FIELDS = ("category", "language", "text", "original_script", "transliteration", "translation", "author", "work", "source_note",
          "attribution", "verified", "mood_tags", "published", "featured")


def seed_if_empty() -> int:
    existing = {r["text"] for r in db.q("SELECT text FROM thoughts")}
    missing = [t for t in THOUGHTS if t.get("text", "") not in existing]
    inserted = 0
    if missing:
        now = db.now()
        cols = f"({', '.join(FIELDS)}, created_at, updated_at, created_by)"
        row_ph = f"({', '.join('?' * len(FIELDS))}, ?, ?, 'seed')"
        chunk = 50
        for i in range(0, len(missing), chunk):
            batch = missing[i : i + chunk]
            sql = f"INSERT INTO thoughts {cols} VALUES {', '.join([row_ph] * len(batch))}"
            params: list = []
            for t in batch:
                row = {k: t.get(k, "") for k in FIELDS}
                row["verified"] = int(bool(t.get("verified", False)))
                row["published"] = int(t.get("published", True))
                row["featured"] = int(t.get("featured", False))
                params.extend([*[row[k] for k in FIELDS], now, now])
            db.x(sql, params)
            inserted += len(batch)
    from .library import seed_library_if_empty

    seed_library_if_empty()
    return inserted


def credit(r: dict) -> str:
    """The attribution line shown on the site — never more certain than the record."""
    a = r["attribution"]
    if a == "original":
        return f"Original · by {r['author']}" if r["author"] else "Original · written for Smile"
    if a == "unattributed":
        return "Unattributed"
    who = r["author"] or "Unknown"
    return f"{who}, {r['work']}" if r["work"] else who


def public(r) -> dict:
    r = dict(r)
    return {
        "id": r["id"],
        "category": r["category"],
        "language": r["language"],
        "text": r["text"],
        "originalScript": r["original_script"] or None,
        "transliteration": r["transliteration"] or None,
        "translation": r["translation"] or None,
        "author": r["author"] or None,
        "work": r["work"] or None,
        "attribution": r["attribution"],
        "credit": credit(r),
        "moodTags": [m for m in r["mood_tags"].split(",") if m],
        "featured": bool(r["featured"]),
    }


def admin(r) -> dict:
    out = public(r)
    r = dict(r)
    out.update(
        sourceNote=r["source_note"], verified=bool(r["verified"]), published=bool(r["published"]), dailyDate=r["daily_date"],
        createdAt=r["created_at"], updatedAt=r["updated_at"], createdBy=r["created_by"], moodTags=r["mood_tags"],
    )
    return out


def published(category: str | None = None) -> list[dict]:
    if category:
        return [dict(r) for r in db.q("SELECT * FROM thoughts WHERE published = 1 AND category = ? ORDER BY id", (category,))]
    return [dict(r) for r in db.q("SELECT * FROM thoughts WHERE published = 1 ORDER BY id")]


def today(d: date | None = None) -> dict | None:
    """The owner's pick for today if set; otherwise featured entries first, then everything, chosen by the date."""
    d = d or date.today()
    pinned = db.q("SELECT * FROM thoughts WHERE published = 1 AND daily_date = ?", (d.isoformat(),))
    if pinned:
        return dict(pinned[0])
    pool = [dict(r) for r in db.q("SELECT * FROM thoughts WHERE published = 1 AND featured = 1 ORDER BY id")] or published()
    if not pool:
        return None
    i = int(hashlib.sha256(d.isoformat().encode()).hexdigest(), 16) % len(pool)
    return pool[i]


def pick(category: str | None = None, mood: str | None = None, exclude: set[int] | None = None, rng: random.Random | None = None) -> dict | None:
    rng = rng or random.Random()
    pool = [t for t in published(category) if not exclude or t["id"] not in exclude]
    if mood:
        tagged = [t for t in pool if mood in t["mood_tags"].split(",")]
        pool = tagged or pool
    return rng.choice(pool) if pool else None


def suggestions(mood: str | None, n: int = 3, category: str | None = None, real_only: bool = False) -> list[dict]:
    """A few published thoughts the model may quote verbatim (it may not quote anything else).
    `category` narrows to what was asked for (shayari, Telugu…); `real_only` skips Smile's own writing (for "a quote")."""
    pool = published(category) if category else published()
    if real_only:
        pool = [t for t in pool if t["attribution"] != "original"] or pool
    if not pool:
        pool = published()
    tagged = [t for t in pool if mood and mood in t["mood_tags"].split(",")]
    rng = random.Random()
    chosen = rng.sample(tagged, min(n, len(tagged))) if tagged else []
    rest = [t for t in pool if t not in chosen]
    chosen += rng.sample(rest, min(n - len(chosen), len(rest)))
    return chosen


def validate(body: dict) -> str | None:
    if body.get("category") not in CATEGORY_IDS:
        return "Pick one of the categories."
    if body.get("attribution") not in ATTRIBUTIONS:
        return "Pick an attribution status."
    if not (body.get("text") or "").strip():
        return "The text can't be empty."
    a, author = body["attribution"], (body.get("author") or "").strip()
    if a in ("verified_quote", "public_domain") and not author:
        return "A quotation or public-domain line needs its author. If you can't verify who wrote it, mark it Unattributed."
    if a == "unattributed" and author:
        return "Unattributed entries can't name an author — choose Verified quote or Public domain if you know who wrote it."
    if body.get("published") and a in ("verified_quote", "public_domain") and not body.get("verified"):
        return "Check the wording against a source and tick Verified before publishing someone else's words."
    if len(body.get("text", "")) > 600:
        return "Keep it short — 600 characters at most (short excerpts only for others' work)."
    return None


__all__ = ["CATEGORIES", "ATTRIBUTIONS", "seed_if_empty", "public", "admin", "published", "today", "pick", "suggestions", "validate", "credit"]
