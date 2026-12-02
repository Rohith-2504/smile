import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import db
from app.config import settings
from app.main import app
from app.security import limiter
from app.services import ai


@pytest.fixture()
def client(tmp_path: Path):
    db.reset_for_tests(tmp_path / "test.db")
    ai.set_provider(ai.OfflineProvider())
    limiter._b.clear()
    with TestClient(app) as c:
        yield c


def sse(text: str) -> list[tuple[str, dict]]:
    out = []
    for block in text.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines() if ": " in line)
        if "event" in lines:
            out.append((lines["event"], json.loads(lines["data"])))
    return out


def chat(c, text, **kw):
    body = {"sessionId": "test_session_1", "messages": [{"role": "user", "content": text}], **kw}
    return c.post("/api/chat", json=body)


def test_health(client):
    r = client.get("/api/health").json()
    assert r["ok"] and r["provider"] == "offline" and r["offline"] is True


def test_chat_streams_meta_delta_done(client):
    r = chat(client, "hi Mini Mave")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    events = sse(r.text)
    names = [e for e, _ in events]
    assert names[0] == "meta" and events[0][1]["offline"] is True
    assert "delta" in names and names[-1] == "done"
    reply = "".join(d["text"] for e, d in events if e == "delta")
    assert len(reply) > 3


def test_chat_discloses_it_is_ai(client):
    reply = "".join(d["text"] for e, d in sse(chat(client, "are you real? are you mave?").text) if e == "delta")
    assert "AI" in reply


def test_chat_validation(client):
    assert client.post("/api/chat", json={"sessionId": "x", "messages": []}).status_code == 422
    too_long = {"sessionId": "test_session_1", "messages": [{"role": "user", "content": "a" * 2001}]}
    assert client.post("/api/chat", json=too_long).status_code == 422
    last_assistant = {"sessionId": "test_session_1", "messages": [{"role": "assistant", "content": "hi"}]}
    assert client.post("/api/chat", json=last_assistant).status_code == 422


def test_crisis_message_always_gets_helplines(client):
    events = sse(chat(client, "i want to end my life").text)
    support = [d for e, d in events if e == "support"]
    assert support and "14416" in support[0]["text"] and "112" in support[0]["text"]
    assert events[-1][1]["safety"] == "crisis" and events[-1][1]["reaction"] == "caring"
    reply = "".join(d["text"] for e, d in events if e == "delta")
    assert "reach out" in reply and "interesting" not in reply  # never a canned/flippant reply after a crisis
    # stats record the category, never the text
    row = db.q("SELECT * FROM chat_stats ORDER BY id DESC LIMIT 1")[0]
    assert row["safety_category"] == "crisis"


def test_memory_requires_opt_in_and_is_fully_controllable(client):
    assert client.post("/api/memory", json={"text": "likes biryani"}).status_code == 403
    assert client.get("/api/memory").json() == {"enabled": False, "items": []}
    # saying "no" does not create a visitor record or cookie
    client.put("/api/consent", json={"memory": False})
    assert "smile_vid" not in client.cookies
    r = client.put("/api/consent", json={"memory": True}).json()
    assert r["memory"] is True and "smile_vid" in client.cookies
    item = client.post("/api/memory", json={"text": "likes biryani"}).json()
    edited = client.patch(f"/api/memory/{item['id']}", json={"text": "loves biryani"}).json()
    assert edited["text"] == "loves biryani"
    assert len(client.get("/api/memory").json()["items"]) == 1
    assert client.delete(f"/api/memory/{item['id']}").status_code == 204
    client.post("/api/memory", json={"text": "a"})
    client.post("/api/memory", json={"text": "b"})
    assert client.delete("/api/memory").status_code == 204
    assert client.get("/api/memory").json()["items"] == []
    # consent changes are logged
    assert len(db.q("SELECT * FROM consent_log")) == 1


def test_memory_reaches_the_prompt_only_with_consent(client, monkeypatch):
    seen = {}

    class Spy(ai.OfflineProvider):
        async def stream(self, system, messages, usage):
            seen["system"] = system
            async for w in super().stream(system, messages, usage):
                yield w

    ai.set_provider(Spy())
    client.put("/api/consent", json={"memory": True})
    client.post("/api/memory", json={"text": "my cat is called Pilli"})
    chat(client, "hello", useMemory=True)
    assert "Pilli" in seen["system"]
    client.put("/api/consent", json={"memory": False})
    chat(client, "hello", useMemory=True)
    assert "Pilli" not in seen["system"]


def test_delete_all_data_forgets_the_visitor(client):
    client.put("/api/consent", json={"memory": True, "analytics": True})
    client.post("/api/memory", json={"text": "x"})
    client.post("/api/events", json={"sessionId": "test_session_1", "events": [{"name": "home_opened"}]})
    assert db.q("SELECT visitor_id FROM events")[0]["visitor_id"] is not None
    assert client.delete("/api/data").status_code == 204
    assert db.q("SELECT COUNT(*) AS n FROM visitors")[0]["n"] == 0
    assert db.q("SELECT COUNT(*) AS n FROM memories")[0]["n"] == 0
    assert db.q("SELECT visitor_id FROM events")[0]["visitor_id"] is None
    assert db.q("SELECT completed_at FROM deletion_requests")[0]["completed_at"] is not None


def test_events_allowlist_and_privacy_signals(client):
    batch = {"sessionId": "test_session_1", "events": [
        {"name": "outfit_selected", "props": {"outfit": "signature", "message": "secret text"}},
        {"name": "keylogger", "props": {}},
        {"name": "song_played", "props": {"song": "<script>"}},
    ]}
    assert client.post("/api/events", json=batch).status_code == 204
    rows = db.q("SELECT name, props, visitor_id FROM events ORDER BY id")
    assert [r["name"] for r in rows] == ["outfit_selected", "song_played"]
    assert json.loads(rows[0]["props"]) == {"outfit": "signature"}  # unknown keys dropped
    assert json.loads(rows[1]["props"]) == {}  # unsafe value dropped
    assert rows[0]["visitor_id"] is None  # no consent → anonymous
    client.post("/api/events", json={"sessionId": "test_session_1", "events": [{"name": "home_opened"}]}, headers={"Sec-GPC": "1"})
    assert len(db.q("SELECT * FROM events")) == 2  # Global Privacy Control honoured


def test_rate_limit(client, monkeypatch):
    monkeypatch.setattr(type(settings), "chat_rate_per_min", property(lambda s: 3), raising=False)
    codes = [chat(client, "hi").status_code for _ in range(6)]
    assert 429 in codes


def test_forwarded_header_ignored_from_untrusted_peer(client):
    from starlette.requests import Request

    from app.security import client_ip

    scope = {"type": "http", "client": ("203.0.113.9", 1234), "headers": [(b"x-forwarded-for", b"1.2.3.4")]}
    assert client_ip(Request(scope)) == "203.0.113.9"  # no trusted proxies configured → header ignored


def test_provider_errors_are_friendly(client):
    class Broken(ai.Provider):
        name = "claude"

        async def stream(self, system, messages, usage):
            raise ai.ProviderError("connection", "Couldn't reach the AI service. Please try again.")
            yield ""

    ai.set_provider(Broken())
    events = sse(chat(client, "hello").text)
    assert events[-1][0] == "error" and events[-1][1]["retryable"] is True


def test_responses_are_compressed_but_chat_still_streams(client):
    r = client.get("/api/activities", headers={"Accept-Encoding": "gzip"})
    assert r.headers.get("content-encoding") == "gzip"
    r = chat(client, "hello")
    assert r.headers["content-type"].startswith("text/event-stream") and "content-encoding" not in r.headers
