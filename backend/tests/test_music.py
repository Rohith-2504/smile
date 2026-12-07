import dataclasses
import urllib.error

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.security import limiter
from app.routes import music as music_route
from app.services import youtube


def use_key(monkeypatch, key):
    monkeypatch.setattr(music_route, "settings", dataclasses.replace(settings, serpapi_api_key=key))

PAYLOAD = {"video_results": [
    {"video_id": "fanUpload01", "title": "Samajavaragamana &amp; lyrics", "channel": {"name": "Some Fan"},
     "thumbnail": {"static": "https://i.ytimg.com/vi/x/mq.jpg"}},
    {"video_id": "official001", "title": "Samajavaragamana Full Video", "channel": {"name": "Aditya Music"},
     "thumbnail": {"static": "https://evil.example/x.jpg"}},
    {"title": "Channel", "channel": {"name": "T-Series"}},
]}


@pytest.fixture()
def client(monkeypatch):
    youtube.clear_cache()
    limiter._b.clear()
    with TestClient(app) as c:
        yield c


def test_not_configured(client, monkeypatch):
    use_key(monkeypatch, "")
    r = client.get("/api/music/youtube-search", params={"q": "anything"})
    assert r.status_code == 503 and "switched on" in r.json()["detail"]


def test_search_ranks_official_first_and_caches(client, monkeypatch):
    use_key(monkeypatch, "test-key")
    calls = []

    def fake(url):
        calls.append(url)
        assert "engine=youtube" in url and "search_query=Samajavaragamana" in url
        return PAYLOAD

    monkeypatch.setattr(youtube, "_fetch", fake)
    r = client.get("/api/music/youtube-search", params={"q": "  Samajavaragamana "})
    assert r.status_code == 200
    items = r.json()["items"]
    assert [i["videoId"] for i in items] == ["official001", "fanUpload01"]  # malformed non-video result dropped
    assert items[0]["official"] is True and items[0]["thumbnail"] == ""  # only i.ytimg.com thumbnails pass
    assert items[1]["title"] == "Samajavaragamana & lyrics"
    client.get("/api/music/youtube-search", params={"q": "samajavaragamana"})
    assert len(calls) == 1  # second search served from the cache


def test_provider_error_hides_key(client, monkeypatch):
    use_key(monkeypatch, "secret-key")

    def boom(url):
        raise urllib.error.HTTPError(url, 403, "Forbidden", {}, None)

    monkeypatch.setattr(youtube, "_fetch", boom)
    r = client.get("/api/music/youtube-search", params={"q": "x"})
    assert r.status_code == 503 and "isn't answering" in r.json()["detail"]
    assert "secret-key" not in r.text
