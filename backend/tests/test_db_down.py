"""When the database is unreachable, chat still answers (it only needs the AI), and the backend backs off
instead of retrying the connection on every request."""
import pytest

from app import db
from app.services import ai

from .test_api import chat, client, sse  # noqa: F401  (client is a fixture)


def test_chat_answers_while_the_database_is_down(client, monkeypatch):  # noqa: F811
    def down(*a, **k):
        raise db.DatabaseUnavailable("database unreachable")

    monkeypatch.setattr(db, "q", down)
    monkeypatch.setattr(db, "x", down)
    ai.set_provider(ai.OfflineProvider())
    r = chat(client, "hi")
    assert r.status_code == 200
    events = sse(r.text)
    assert [k for k, _ in events][-1] == "done"
    assert "".join(d["text"] for k, d in events if k == "delta").strip()


def test_failed_connection_backs_off(monkeypatch):
    calls = {"n": 0}

    def refuse(url):
        calls["n"] += 1
        raise ConnectionError("too many authentication failures")

    monkeypatch.setattr(db, "_conn", None)
    monkeypatch.setattr(db, "_failed_at", None)
    monkeypatch.setattr(db, "database_url", lambda: "postgresql://u:p@example.invalid:6543/postgres")
    monkeypatch.setattr(db, "_connect_postgres", refuse)
    with pytest.raises(db.DatabaseUnavailable, match="ConnectionError"):
        db.connect()
    for _ in range(5):
        with pytest.raises(db.DatabaseUnavailable):
            db.connect()  # no new login attempts while backing off
    assert calls["n"] == 1 and not db.available()
    monkeypatch.setattr(db, "_failed_at", db._failed_at - db.CONNECT_BACKOFF_SECONDS - 1)
    with pytest.raises(db.DatabaseUnavailable):
        db.connect()  # tries again after the pause
    assert calls["n"] == 2
    monkeypatch.setattr(db, "dialect", "sqlite")
