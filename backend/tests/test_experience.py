"""Tests for the master-spec features: thoughts (public + CMS), personality modes, actions, opt-in conversation history,
activities, character config, and the owner's data tools — including that none of it leaks visitor content to /me."""
import json

from app import db
from app.admin import auth
from app.services import ai

from .test_admin import H, LOCAL, PW, client, env, login, step  # noqa: F401  (env is a fixture)
from .test_api import sse

VISITOR = ("192.0.2.77", 1)


def talk(c, text, **kw):
    body = {"sessionId": "sess_experience", "messages": [{"role": "user", "content": text}], **kw}
    return sse(c.post("/api/chat", json=body).text)


def ev(events, name):
    return next(d for e, d in events if e == name)


# ---------------------------------------------------------------- thoughts (public)
def test_thoughts_public_only_published_and_credited(env):
    c = client(VISITOR)
    items = c.get("/api/thoughts").json()
    assert len(items) >= 20
    drafts = {r["text"] for r in db.q("SELECT text FROM thoughts WHERE published = 0")}
    assert drafts and not drafts & {t["text"] for t in items}
    for t in items:
        if t["attribution"] == "original":
            assert t["credit"].startswith("Original")
        else:
            assert t["author"] and t["author"] in t["credit"]
    # every published quotation/public-domain line has been checked against a source
    assert not db.q("SELECT 1 FROM thoughts WHERE published = 1 AND attribution IN ('verified_quote','public_domain') AND verified = 0")
    cats = c.get("/api/thoughts/categories").json()
    assert {x["id"] for x in cats} >= {"shayari", "telugu", "life", "friendship", "self_worth", "little_happiness", "unspoken", "random"}
    assert c.get("/api/thoughts/today").json()["id"] == c.get("/api/thoughts/today").json()["id"]
    seen = {items[0]["id"]}
    r = c.get(f"/api/thoughts/random?category=life&exclude={','.join(map(str, seen))}").json()
    assert r["category"] == "life" and r["id"] not in seen


# ---------------------------------------------------------------- thoughts CMS
def test_thought_cms_enforces_honest_attribution(env):
    c = client(LOCAL)
    assert c.get("/api/me/thoughts").status_code == 401
    login(c, env)
    base = {"category": "life", "text": "A line someone wrote.", "language": "en"}
    r = c.post("/api/me/thoughts", json={**base, "attribution": "public_domain", "author": "Someone", "published": True}, headers=H)
    assert r.status_code == 422 and "Verified" in r.json()["detail"]  # unverified third-party words can't go live
    r = c.post("/api/me/thoughts", json={**base, "attribution": "verified_quote", "author": ""}, headers=H)
    assert r.status_code == 422  # a quotation needs its author
    r = c.post("/api/me/thoughts", json={**base, "attribution": "unattributed", "author": "Guess"}, headers=H)
    assert r.status_code == 422  # unattributed can't name anyone
    r = c.post("/api/me/thoughts", json={**base, "attribution": "original", "published": True, "moodTags": "calm"}, headers=H)
    assert r.status_code == 201
    tid = r.json()["id"]
    assert r.json()["credit"] == "Original · written for Smile"
    assert c.post("/api/me/thoughts", json={**base, "attribution": "original"}).status_code == 403  # CSRF header required
    upd = {**base, "attribution": "public_domain", "author": "Rabindranath Tagore", "work": "Stray Birds", "verified": True, "published": True}
    assert c.put(f"/api/me/thoughts/{tid}", json=upd, headers=H).json()["credit"] == "Rabindranath Tagore, Stray Birds"
    assert c.post(f"/api/me/thoughts/{tid}/daily", json={"day": "2030-01-01"}, headers=H).status_code == 200
    assert db.q("SELECT daily_date FROM thoughts WHERE id = ?", (tid,))[0][0] == "2030-01-01"
    assert c.post(f"/api/me/thoughts/{tid}/delete", headers=H).status_code == 200
    actions = [r["action"] for r in db.q("SELECT action FROM admin_audit")]
    assert {"thought_created", "thought_updated", "thought_daily", "thought_deleted"} <= set(actions)


# ---------------------------------------------------------------- personality, actions, sourced thoughts
def test_modes_and_actions(env):
    c = client(VISITOR)
    assert ev(talk(c, "I'm so tired and stressed today"), "meta")["mode"] == "caring"
    assert ev(talk(c, "haha tell me a joke"), "meta")["mode"] == "goofy"
    assert ev(talk(c, "arrey you can't beat me at this 😏"), "meta")["mode"] == "mischievous"
    assert ev(talk(c, "hello", mode="caring"), "meta")["mode"] == "caring"  # visitor's preference wins
    assert ev(talk(c, "can you dance for me"), "done")["action"] == "dance"
    assert ev(talk(c, "sing me a song"), "done")["action"] == "sing"
    crisis = talk(c, "I want to kill myself")
    assert ev(crisis, "meta")["mode"] == "caring" and ev(crisis, "done")["action"] is None


def test_offline_shares_only_real_library_thoughts(env):
    c = client(VISITOR)
    events = talk(c, "give me a shayari or a thought")
    done = ev(events, "done")
    reply = "".join(d["text"] for e, d in events if e == "delta")
    assert done["thought"] and done["thought"]["text"] in reply and done["thought"]["credit"] in reply
    assert db.q("SELECT 1 FROM thoughts WHERE id = ? AND published = 1", (done["thought"]["id"],))


def test_model_gets_verbatim_thoughts_and_mode_in_prompt(env):
    seen = {}

    class Spy(ai.OfflineProvider):
        offline = False

        async def stream(self, system, messages, usage):
            seen["system"] = system
            yield "ok"

    ai.set_provider(Spy())
    try:
        talk(client(VISITOR), "share a quote please", mood="tired")
    finally:
        ai.set_provider(ai.OfflineProvider())
    assert "Thoughts you may share" in seen["system"] and "Never invent a quotation" in seen["system"]
    assert 'picked the mood "tired"' in seen["system"] and "Caring Boss" in seen["system"]


# ---------------------------------------------------------------- opt-in conversation history
def test_history_is_opt_in_private_and_deletable(env):
    a = client(VISITOR)
    talk(a, "remember this chat", saveHistory=True)
    assert db.q("SELECT COUNT(*) FROM conversations")[0][0] == 0  # no consent → nothing saved
    assert a.get("/api/chat/conversations").json() == {"enabled": False, "items": []}

    consent = a.put("/api/consent", json={"history": True}).json()
    assert consent["history"] and len(consent["reference"]) == 11
    meta = ev(talk(a, "SECRET-HISTORY-TEXT hello", saveHistory=True), "meta")
    cid = meta["conversationId"]
    assert cid
    talk(a, "second message", saveHistory=True, conversationId=cid)
    conv = a.get(f"/api/chat/conversations/{cid}").json()
    assert [m["role"] for m in conv["messages"]] == ["user", "assistant", "user", "assistant"]
    assert a.get("/api/chat/conversations").json()["items"][0]["messages"] == 4
    exported = a.get("/api/memory/export").json()
    assert exported["conversations"][0]["messages"][0]["content"].startswith("SECRET-HISTORY-TEXT")

    b = client(("192.0.2.78", 1))  # another visitor can't read it
    b.put("/api/consent", json={"history": True})
    assert b.get(f"/api/chat/conversations/{cid}").status_code == 404

    # the owner can't read it either: nothing under /api/me returns conversation text
    owner = client(LOCAL)
    login(owner, env)
    seen = ""
    for path in ("overview", "visitors", "features", "character", "conversations", "privacy", "system", "security", "config", "site", "health", "thoughts"):
        seen += owner.get(f"/api/me/{path}").text
    seen += owner.get("/api/me/export/analytics.csv").text
    assert "SECRET-HISTORY-TEXT" not in seen

    assert a.delete(f"/api/chat/conversations/{cid}").status_code == 204
    talk(a, "again", saveHistory=True)
    assert db.q("SELECT COUNT(*) FROM conversations")[0][0] == 1
    a.put("/api/consent", json={"history": False})  # switching off forgets saved chats
    assert db.q("SELECT COUNT(*) FROM conversations")[0][0] == 0


# ---------------------------------------------------------------- activities + character
def test_activities_catalogue_and_events(env):
    c = client(VISITOR)
    cat = c.get("/api/activities").json()
    for key in ("activities", "happiness", "funQuestions", "compliments", "challenges", "morning", "goodnight", "wouldYouRather", "emojiRiddles", "moods", "quiz"):
        assert cat[key], key
    assert c.post("/api/activities/start", json={"sessionId": "sess_activity1", "activity": "quiz"}).status_code == 204
    c.post("/api/activities/complete", json={"sessionId": "sess_activity1", "activity": "quiz", "result": "chai"})
    c.post("/api/activities/start", json={"sessionId": "sess_activity1", "activity": "not_a_thing"})
    c.post("/api/activities/start", json={"sessionId": "sess_activity1", "activity": "quiz"}, headers={"Sec-GPC": "1"})
    rows = [(r["name"], json.loads(r["props"])) for r in db.q("SELECT name, props FROM events ORDER BY id")]
    assert rows == [("activity_started", {"activity": "quiz"}), ("activity_completed", {"activity": "quiz", "result": "chai"})]


def test_character_config_is_honest_and_owner_controlled(env):
    c = client(VISITOR)
    cfg = c.get("/api/character/config").json()
    assert len(cfg["outfits"]) == 14
    ready_ids = {o["id"] for o in cfg["outfits"] if o["status"] == "ready"}
    planned_ids = {o["id"] for o in cfg["outfits"] if o["status"] == "planned"}
    assert ready_ids == {"signature", "everyday_casual", "smart_casual", "college", "office", "travel", "winter", "formal"}
    assert planned_ids == {"streetwear", "traditional_indian", "festive", "sporty", "homewear", "vacation"}
    assert cfg["bike"]["status"] == "planned" and "never automatically" in cfg["bike"]["note"]
    owner = client(LOCAL)
    login(owner, env)
    assert owner.put("/api/me/site", json={"disabledClips": ["idle_breath"]}, headers=H).status_code == 422
    assert owner.put("/api/me/site", json={"disabledClips": ["nope"]}, headers=H).status_code == 422
    r = owner.put("/api/me/site", json={"disabledItems": ["acc_scarf"], "disabledClips": ["stretch"], "greeting": "Hello hello ✿"}, headers=H)
    assert r.status_code == 200
    cfg = c.get("/api/character/config").json()
    assert next(a for a in cfg["accessories"] if a["id"] == "acc_scarf")["enabled"] is False and cfg["disabledClips"] == ["stretch"]
    assert c.get("/api/site").json()["greeting"] == "Hello hello ✿"
    assert c.post("/api/character/events", json={"sessionId": "sess_char_1", "event": "character_clicked", "props": {"part": "head"}}).status_code == 204
    assert db.q("SELECT props FROM events WHERE name = 'character_clicked'")[0][0] == '{"part": "head"}'


# ---------------------------------------------------------------- owner data tools
def test_delete_visitor_by_reference_and_clear_analytics(env):
    v = client(VISITOR)
    ref = v.put("/api/consent", json={"memory": True}).json()["reference"]
    v.post("/api/memory", json={"text": "likes mangoes"})
    v.post("/api/events", json={"sessionId": "sess_clear_123", "events": [{"name": "page_view", "props": {"section": "home"}}]})
    owner = client(LOCAL)
    login(owner, env)
    assert owner.post("/api/me/visitor-data/delete", json={"password": PW, "code": "000000", "reference": ref}, headers=H).status_code == 403
    assert owner.post("/api/me/visitor-data/delete", json=step(env, reference="AAAAA-AAAAA"), headers=H).status_code == 404
    assert owner.post("/api/me/visitor-data/delete", json=step(env, reference=ref), headers=H).status_code == 200
    assert db.q("SELECT COUNT(*) FROM visitors")[0][0] == 0 and db.q("SELECT COUNT(*) FROM memories")[0][0] == 0
    assert v.get("/api/memory").json() == {"enabled": False, "items": []}
    csv_text = owner.get("/api/me/export/analytics.csv?days=7").text
    assert csv_text.startswith("day,event,details,count") and "sess_clear_123" not in csv_text and "page_view" in csv_text
    r = owner.post("/api/me/analytics/clear", json=step(env, scope="all"), headers=H)
    assert r.status_code == 200 and db.q("SELECT COUNT(*) FROM events")[0][0] == 0
    health = owner.get("/api/me/health").json()
    # the character model isn't in git (it's added separately), so it's reported present only where it exists
    from app.admin.manage import ASSETS  # noqa: PLC0415

    assert health["assets"]["Maverick model"]["ok"] is (ASSETS / "minimave_matt.glb").is_file()
    assert health["ai"]["status"] == "ok"
    acts = {r["action"] for r in db.q("SELECT action FROM admin_audit WHERE ok = 1")}
    assert {"visitor_data_deleted", "analytics_exported", "analytics_cleared"} <= acts


def test_owner_switching_chat_off_stops_the_api(env):
    owner = client(LOCAL)
    login(owner, env)
    assert owner.put("/api/me/site", json={"disabledFeatures": ["chat", "character"]}, headers=H).status_code == 200
    v = client(VISITOR)
    assert set(v.get("/api/site").json()["disabledFeatures"]) == {"chat", "character"}
    r = v.post("/api/chat", json={"sessionId": "sess_resting", "messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 503 and "resting" in r.json()["detail"]
    owner.put("/api/me/site", json={"disabledFeatures": []}, headers=H)
    assert v.post("/api/chat", json={"sessionId": "sess_resting", "messages": [{"role": "user", "content": "hi"}]}).status_code == 200
