"""Strict privacy enforcement & messaging inbox tests for /me."""
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import db
from app.admin import auth
from app.main import app
from app.security import limiter
from app.services import ai

PW = "a-long-owner-passphrase-2026"
H = {"X-Smile-Admin": "1"}
LOCAL = ("127.0.0.1", 50000)
VISITOR_A = ("198.51.100.10", 50000)
VISITOR_B = ("198.51.100.20", 50000)


def client(ip: tuple[str, int]) -> TestClient:
    return TestClient(app, client=ip)


@pytest.fixture()
def env(tmp_path: Path):
    db.reset_for_tests(tmp_path / "inbox.db")
    limiter._b.clear()
    ai.set_provider(ai.OfflineProvider())
    auth.create_owner(PW)
    owner = client(LOCAL)
    assert owner.post("/api/me/login", json={"password": PW}, headers=H).status_code == 200
    return owner


def test_temporary_chat_never_exposes_private_messages_to_owner(env):
    v = client(VISITOR_A)
    secret = "PRIVATE_UNSAVED_SECRET_48291"
    r = v.post(
        "/api/chat",
        json={"sessionId": "sess_temp_only", "messages": [{"role": "user", "content": secret}], "saveHistory": False},
    )
    assert r.status_code == 200

    # Even directly in the DB table, zero private messages should be stored
    assert db.q("SELECT COUNT(*) FROM conversation_log_messages")[0][0] == 0

    logs = env.get("/api/me/conversation-logs", headers=H).json()
    assert len(logs) == 1
    item = logs[0]
    assert item["historyAvailable"] is False
    assert item["consentGranted"] is False
    assert item["visitorLabel"] == "Temporary session"
    assert item["visitorName"] is None
    assert item["title"] == ""
    assert item["lastMessagePreview"] is None
    assert item["unread"] is False
    assert item["turnCount"] == 1
    assert secret not in env.get("/api/me/conversation-logs", headers=H).text

    # Searching by the hidden text must NOT return the unconsented session
    assert env.get(f"/api/me/conversation-logs?q={secret}", headers=H).json() == []

    # Detail endpoint exposes ONLY operational metadata and explicitly marks history unavailable
    detail = env.get(f"/api/me/conversation-logs/{item['id']}", headers=H).json()
    assert detail["historyAvailable"] is False
    assert detail["messages"] == []
    assert detail["turnCount"] == 1
    assert "unavailable" in detail["unavailableReason"].lower()


def test_consented_chat_with_history_supports_read_search_archive_and_pagination(env):
    v = client(VISITOR_B)
    assert v.put("/api/consent", json={"history": True}).status_code == 200
    assert v.put("/api/profile", json={"name": "Ananya"}).status_code == 200

    for i in range(4):
        resp = v.post(
            "/api/chat",
            json={
                "sessionId": "sess_consented_1",
                "messages": [{"role": "user", "content": f"Turn {i} with special keyword mango_{i}"}],
                "saveHistory": True,
            },
        )
        assert resp.status_code == 200

    logs = env.get("/api/me/conversation-logs", headers=H).json()
    assert len(logs) == 1
    row = logs[0]
    assert row["historyAvailable"] is True
    assert row["visitorName"] == "Ananya"
    assert row["visitorLabel"] == "Ananya"
    assert row["unread"] is True
    assert row["messages"] == 8
    assert row["turnCount"] == 4
    assert row["lastMessagePreview"] is not None

    # Unread filter finds it before opening
    assert len(env.get("/api/me/conversation-logs?filter=unread", headers=H).json()) == 1

    # Reverse pagination: load newest 4 messages first, then older 4 with beforeId
    page1 = env.get(f"/api/me/conversation-logs/{row['id']}?limit=4", headers=H).json()
    assert page1["historyAvailable"] is True
    assert page1["hasMore"] is True
    assert len(page1["messages"]) == 4
    assert page1["messages"] == sorted(page1["messages"], key=lambda m: m["id"])
    assert page1["unread"] is False

    # Opening marked it read, so unread filter is now empty
    assert env.get("/api/me/conversation-logs?filter=unread", headers=H).json() == []

    page2 = env.get(
        f"/api/me/conversation-logs/{row['id']}?limit=4&beforeId={page1['oldestId']}&markRead=false",
        headers=H,
    ).json()
    assert page2["hasMore"] is False
    assert len(page2["messages"]) == 4
    assert page2["messages"][-1]["id"] < page1["messages"][0]["id"]

    # In-chat search works
    matched = env.get(f"/api/me/conversation-logs/{row['id']}?q=mango_1", headers=H).json()
    assert len(matched["messages"]) == 1
    assert "mango_1" in matched["messages"][0]["content"]

    # New message marks conversation unread again reliably even in same second
    resp2 = v.post(
        "/api/chat",
        json={"sessionId": "sess_consented_1", "messages": [{"role": "user", "content": "One more note"}], "saveHistory": True},
    )
    assert resp2.status_code == 200
    assert env.get("/api/me/conversation-logs?filter=unread", headers=H).json()[0]["id"] == row["id"]

    # Archive & unarchive filters work
    assert env.post(f"/api/me/conversation-logs/{row['id']}/archive", json={"archived": True}, headers=H).status_code == 200
    assert env.get("/api/me/conversation-logs?filter=active", headers=H).json() == []
    assert len(env.get("/api/me/conversation-logs?filter=archived", headers=H).json()) == 1

    assert env.post(f"/api/me/conversation-logs/{row['id']}/archive", json={"archived": False}, headers=H).status_code == 200
    assert len(env.get("/api/me/conversation-logs?filter=active", headers=H).json()) == 1


def test_withdrawing_history_consent_or_forgetting_wipes_owner_inbox_history(env):
    v = client(VISITOR_A)
    ref = v.put("/api/consent", json={"history": True}).json()["reference"]
    secret = "WITHDRAWN_SECRET_99123"
    assert (
        v.post("/api/chat", json={"sessionId": "sess_withdraw", "messages": [{"role": "user", "content": secret}], "saveHistory": True}).status_code
        == 200
    )

    detail = env.get("/api/me/conversation-logs/sess_withdraw", headers=H).json()
    assert detail["historyAvailable"] is True
    assert secret in detail["messages"][0]["content"]

    # Visitor switches off history consent -> stored owner inbox messages immediately purged
    assert v.put("/api/consent", json={"history": False}).status_code == 200
    assert db.q("SELECT COUNT(*) FROM conversation_log_messages")[0][0] == 0

    after = env.get("/api/me/conversation-logs/sess_withdraw", headers=H).json()
    assert after["historyAvailable"] is False
    assert after["messages"] == []
    assert secret not in env.get("/api/me/conversation-logs/sess_withdraw", headers=H).text

    # Re-opt in, create saved conversation, then visitor deletes that individual chat -> scrubbed from /me
    assert v.put("/api/consent", json={"history": True}).status_code == 200
    r_conv = v.post("/api/chat", json={"sessionId": "sess_del_single", "messages": [{"role": "user", "content": "single delete check"}], "saveHistory": True})
    assert r_conv.status_code == 200
    cid = v.get("/api/chat/conversations").json()["items"][0]["id"]
    assert env.get("/api/me/conversation-logs/sess_del_single", headers=H).json()["historyAvailable"] is True
    assert v.delete(f"/api/chat/conversations/{cid}").status_code == 204
    assert env.get("/api/me/conversation-logs/sess_del_single", headers=H).json()["historyAvailable"] is False
    assert "single delete check" not in env.get("/api/me/conversation-logs/sess_del_single", headers=H).text

    # Chat again, then owner deletes visitor data by reference -> log deleted cleanly
    assert v.put("/api/consent", json={"history": True}).status_code == 200
    assert (
        v.post("/api/chat", json={"sessionId": "sess_forget", "messages": [{"role": "user", "content": "forget me please"}], "saveHistory": True}).status_code
        == 200
    )
    assert len(env.get("/api/me/conversation-logs", headers=H).json()) >= 1
    assert env.post("/api/me/visitor-data/delete", json={"password": PW, "reference": ref}, headers=H).status_code == 200
    assert env.get("/api/me/conversation-logs", headers=H).json() == []
