"""Mini Bunny: the chat picks a valid face for every reply, and the owner's bunny settings are clamped and validated."""
from app.services.structured import BUNNY_EXPRESSIONS, parse_structured, safe_expression
from app.site_config import BUNNY_DEFAULTS, clean_bunny

from .test_admin import H, LOCAL, client, env, login  # noqa: F401  (env is a fixture)
from .test_api import chat, sse
from .test_api import client as api_client  # noqa: F401  (fixture)


def test_expression_list_is_the_21_faces():
    assert len(BUNNY_EXPRESSIONS) == 21 and len(set(BUNNY_EXPRESSIONS)) == 21
    assert {"caring", "in_love", "playful_teasing", "angry", "calm"} <= set(BUNNY_EXPRESSIONS)


def test_safe_expression_validates_and_falls_back():
    assert safe_expression("Playful Teasing") == "playful_teasing"
    assert safe_expression("in-love") == "in_love"
    assert safe_expression("evil grin", "sad") == "sad"  # unknown expression -> mapped emotion
    assert safe_expression(None, "tired") == "sleepy"
    assert safe_expression("<script>", "nonsense") == "friendly"
    assert safe_expression("", None, fallback="neutral") == "neutral"


def test_structured_reply_carries_a_valid_expression():
    r, _ = parse_structured('{"reply": "Yay!", "emotion": "happy", "expression": "excited"}')
    assert r is not None and r.expression == "excited"
    r, _ = parse_structured('{"reply": "Hmm", "emotion": "thoughtful", "expression": "scary_face"}')
    assert r is not None and r.expression in BUNNY_EXPRESSIONS and r.expression != "scary_face"


def test_done_event_always_has_a_valid_expression(api_client):
    events = sse(chat(api_client, "hi Maverick").text)
    assert events[-1][0] == "done" and events[-1][1]["expression"] in BUNNY_EXPRESSIONS
    crisis = sse(chat(api_client, "i want to end my life").text)
    assert crisis[-1][1]["expression"] == "caring"


def test_clean_bunny_clamps_and_drops_junk():
    assert clean_bunny(None) == BUNNY_DEFAULTS
    out = clean_bunny({"intensity": 9, "idleFrequency": -1, "transitionSpeed": "fast", "touchReactions": False, "effects": 1, "x": 2})
    assert out["intensity"] == 1.3 and out["idleFrequency"] == 0.0 and out["transitionSpeed"] == 1.0
    assert out["touchReactions"] is False and out["effects"] is True and "x" not in out


def test_owner_saves_bunny_settings_and_site_serves_them(env):
    visitor = client(("192.0.2.80", 1))
    assert visitor.get("/api/site").json()["bunny"] == BUNNY_DEFAULTS
    owner = client(LOCAL)
    login(owner, env)
    assert owner.put("/api/me/site", json={"bunny": {"hack": True}}, headers=H).status_code == 422
    r = owner.put("/api/me/site", json={"bunny": {"intensity": 0.6, "musicReactions": False}}, headers=H)
    assert r.status_code == 200
    b = visitor.get("/api/site").json()["bunny"]
    assert b["intensity"] == 0.6 and b["musicReactions"] is False and b["chatReactions"] is True
