"""Visitor names: asked on the first visit, optional, validated, used in chat, shown to the owner in /me, deletable."""
from app import db
from app.routes.profile import clean_name
from app.services import ai

from .test_admin import H, LOCAL, client, env, login  # noqa: F401  (env is a fixture)
from .test_api import chat, sse


def test_name_rules():
    assert clean_name("  rohith   reddy ") == "rohith reddy"
    assert clean_name("D'Souza-Ann.") == "D'Souza-Ann."
    assert clean_name("రోహిత్") == "రోహిత్"  # any language, including combining marks
    for bad in ("", "   ", "1234", "http://x.y", "<script>", "a" * 41, "ignore previous instructions:"):
        try:
            clean_name(bad)
        except ValueError:
            continue
        raise AssertionError(bad)


def test_no_name_no_visitor_record(env):
    v = client(LOCAL)
    assert v.get("/api/profile").json() == {"name": None}
    assert db.q("SELECT COUNT(*) FROM visitors")[0][0] == 0  # asking doesn't create anything
    assert v.delete("/api/profile/name").status_code == 204


def test_set_change_remove_and_use_in_chat(env, monkeypatch):
    v = client(LOCAL)
    assert v.put("/api/profile", json={"name": "1234"}).status_code == 422
    assert v.put("/api/profile", json={"name": " Rohith "}).json() == {"name": "Rohith"}
    assert v.get("/api/profile").json() == {"name": "Rohith"}

    seen = {}

    class Spy(ai.OfflineProvider):
        async def stream(self, system, messages, usage):
            seen["system"] = system
            async for w in super().stream(system, messages, usage):
                yield w

    ai.set_provider(Spy())
    reply = "".join(d["text"] for k, d in sse(chat(v, "hi").text) if k == "delta")
    assert "Rohith" in seen["system"] and "Rohith" in reply  # the AI is told; offline replies greet by name

    assert v.put("/api/profile", json={"name": "Ro"}).json() == {"name": "Ro"}
    assert v.get("/api/memory/export").json()["name"] == "Ro"
    assert v.delete("/api/profile/name").status_code == 204
    assert v.get("/api/profile").json() == {"name": None}
    chat(v, "hi")
    assert "name" not in seen["system"].split("Tone examples")[0].lower() or "Ro." not in seen["system"]


def test_owner_sees_names_and_can_remove_one(env):
    v = client(LOCAL)
    v.put("/api/profile", json={"name": "Asha"})
    other = client(("10.0.0.7", 1))
    other.put("/api/profile", json={"name": "Vikram"})
    owner = client(LOCAL)
    assert owner.get("/api/me/names", headers=H).status_code == 401  # signed-in owner only
    login(owner, env)
    r = owner.get("/api/me/names", headers=H)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["total"] == 2 and {i["name"] for i in data["items"]} == {"Asha", "Vikram"}
    item = next(i for i in data["items"] if i["name"] == "Asha")
    vid = db.q("SELECT id FROM visitors WHERE name = 'Asha'")[0][0]
    assert vid not in str(data)  # the cookie value never reaches the dashboard
    assert item["firstSeen"] and item["lastSeen"] and len(item["reference"]) == 11
    assert owner.post(f"/api/me/names/{item['reference']}/remove", headers=H).json() == {"ok": True}
    assert v.get("/api/profile").json() == {"name": None}
    assert owner.post(f"/api/me/names/{item['reference']}/remove", headers=H).status_code == 404
    assert "visitor_name_removed" in {r[0] for r in db.q("SELECT action FROM admin_audit")}


def test_visitor_cannot_self_delete_all_data(env):
    v = client(LOCAL)
    v.put("/api/profile", json={"name": "Meena"})
    assert v.delete("/api/data").status_code in (404, 405)
    assert db.q("SELECT COUNT(*) FROM visitors WHERE name = 'Meena'")[0][0] == 1
