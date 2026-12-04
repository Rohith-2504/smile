"""Tests for expanded content library seeding, targets (100-250/collection), search, pagination & random endpoints."""
from .test_admin import client, env  # noqa: F401

VISITOR = ("192.0.2.88", 1)

MINIMUMS = {
    "mystery_envelope": 100,
    "wheel_outcomes": 100,
    "detective_cases": 100,
    "quizzes": 100,
    "jokes_prompts": 200,
    "challenges": 100,
    "surprises": 150,
    "thoughts": 200,
    "poems_shayari": 100,
    "compliments": 100,
    "mini_stories": 100,
    "conversation_starters": 150,
    "game_variations": 100,
    "outfits": 100,
    "accessories": 100,
    "expressions_moods": 100,
    "character_actions": 100,
    "environments_themes": 100,
    "dance_routines": 100,
    "singing_performances": 100,
    "playful_reactions": 100,
}


def test_library_summary_hits_all_collection_targets(env):
    c = client(VISITOR)
    r = c.get("/api/library/summary")
    assert r.status_code == 200
    rows = {row["id"]: row for row in r.json()}
    for cid, floor in MINIMUMS.items():
        assert cid in rows, f"missing collection {cid}"
        assert rows[cid]["count"] >= floor, f"{cid} has {rows[cid]['count']} < {floor}"


def test_library_pagination_filtering_search_and_random(env):
    c = client(VISITOR)

    # Paginated listing + search
    p1 = c.get("/api/library/detective_cases?page=1&limit=10").json()
    p2 = c.get("/api/library/detective_cases?page=2&limit=10").json()
    assert len(p1["items"]) == 10
    assert len(p2["items"]) == 10
    assert {x["id"] for x in p1["items"]}.isdisjoint({x["id"] for x in p2["items"]})
    assert p1["total"] >= 100
    assert p1["pages"] >= 10

    # Category filter & search across all 14 wardrobe categories
    filtered = c.get("/api/library/outfits?category=smart_casual&limit=12").json()
    cat_ids = {x["id"] for x in filtered["categories"]}
    assert {
        "signature_casual", "everyday_casual", "smart_casual", "streetwear",
        "college", "office", "traditional_indian", "festive", "sporty",
        "travel", "winter", "homewear", "vacation", "formal",
    } <= cat_ids
    assert filtered["total"] >= 8
    assert all(x["category"] == "smart_casual" for x in filtered["items"])

    searched = c.get("/api/library/quizzes?q=piano").json()
    assert searched["total"] >= 1

    # Random sampling respects count & exclusions
    rnd = c.get("/api/library/surprises/random?count=5").json()
    assert len(rnd["items"]) == 5
    first_id = rnd["items"][0]["id"]
    nxt = c.get(f"/api/library/surprises/random?count=3&exclude={first_id}").json()
    assert all(x["id"] != first_id for x in nxt["items"])

    # Structured metadata check on key collections
    case = c.get("/api/library/detective_cases/random?count=1").json()["item"]
    assert len(case["meta"]["clues"]) >= 3 and len(case["meta"]["suspects"]) >= 3
    story = c.get("/api/library/mini_stories/random?count=1").json()["item"]
    assert len(story["meta"]["choices"]) >= 2
    quiz = c.get("/api/library/quizzes/random?count=1").json()["item"]
    assert len(quiz["meta"]["options"]) == 4

    # Unknown collection cleanly 404s
    assert c.get("/api/library/not_a_real_collection").status_code == 404
