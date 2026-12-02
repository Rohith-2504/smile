"""Gemini chat provider: request shape, streaming, usage, blocked replies and errors — with a fake client (no network)."""
from types import SimpleNamespace

import pytest
from google.genai import errors, types

from app import config as cfg
from app.services import ai

from .test_api import chat, client, sse  # noqa: F401  (client is a fixture)


def reply(*texts: str, finish: str | None = "STOP", block: str | None = None, usage: tuple[int, int, int] | None = (12, 5, 3)):
    """Fake streamed chunks: one per text, finish reason and usage on the last one."""
    chunks = []
    for i, text in enumerate(texts or ("",)):
        last = i == len(texts or ("",)) - 1
        chunks.append(
            types.GenerateContentResponse(
                candidates=[
                    types.Candidate(
                        content=types.Content(role="model", parts=[types.Part(text=text)] if text else []),
                        finish_reason=finish if last else None,
                    )
                ]
                if not block
                else [],
                prompt_feedback=types.GenerateContentResponsePromptFeedback(block_reason=block) if block else None,
                usage_metadata=types.GenerateContentResponseUsageMetadata(
                    prompt_token_count=usage[0], candidates_token_count=usage[1], thoughts_token_count=usage[2]
                )
                if last and usage
                else None,
            )
        )
    return chunks


class FakeModels:
    def __init__(self, chunks=None, error: Exception | None = None):
        self.chunks, self.error, self.calls = chunks or [], error, []

    async def generate_content_stream(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        if self.error:
            raise self.error

        async def gen():
            for c in self.chunks:
                yield c

        return gen()


def gemini(chunks=None, error=None) -> tuple[ai.GeminiProvider, FakeModels]:
    models = FakeModels(chunks, error)
    return ai.GeminiProvider(client=SimpleNamespace(aio=SimpleNamespace(models=models))), models


async def collect(p: ai.Provider, messages=None, usage: ai.Usage | None = None) -> str:
    out = ""
    async for t in p.stream("You are Mini Mave.", messages or [{"role": "user", "content": "hi"}], usage or ai.Usage()):
        out += t
    return out


@pytest.mark.anyio
async def test_streams_text_with_persona_roles_and_usage():
    p, models = gemini(reply("Hiii! ", "Em chestunnav? 😊"))
    usage = ai.Usage()
    msgs = [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello!"}, {"role": "user", "content": "how are you"}]
    assert await collect(p, msgs, usage) == "Hiii! Em chestunnav? 😊"
    call = models.calls[0]
    assert call["model"] == cfg.settings.gemini_model
    assert call["config"].system_instruction == "You are Mini Mave."
    assert [c.role for c in call["contents"]] == ["user", "model", "user"]
    assert call["contents"][1].parts[0].text == "hello!"
    assert (usage.input_tokens, usage.output_tokens, usage.refused) == (12, 8, False)  # thinking counts as output


@pytest.mark.anyio
async def test_blocked_replies_become_a_friendly_refusal():
    for chunks in (reply("", finish="SAFETY"), reply(block="PROHIBITED_CONTENT", usage=None)):
        p, _ = gemini(chunks)
        usage = ai.Usage()
        assert await collect(p, usage=usage) == ai._REFUSAL_TEXT
        assert usage.refused is True


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("code", "body", "kind"),
    [
        (400, {"error": {"code": 400, "message": "API key not valid. Please pass a valid API key.", "status": "INVALID_ARGUMENT"}}, "auth"),
        (403, {"error": {"code": 403, "message": "Permission denied", "status": "PERMISSION_DENIED"}}, "auth"),
        (429, {"error": {"code": 429, "message": "Resource exhausted", "status": "RESOURCE_EXHAUSTED"}}, "rate_limit"),
        (404, {"error": {"code": 404, "message": "models/x is not found", "status": "NOT_FOUND"}}, "api"),
    ],
)
async def test_client_errors_map_to_friendly_kinds(code, body, kind):
    p, _ = gemini(error=errors.ClientError(code, body))
    with pytest.raises(ai.ProviderError) as e:
        await collect(p)
    assert e.value.kind == kind
    assert e.value.code == f"{code} {body['error']['status']}" and e.value.reason == body["error"]["message"]


def test_chat_error_carries_a_short_code(client):  # noqa: F811
    body = {"error": {"code": 404, "message": "models/x is not found", "status": "NOT_FOUND"}}
    p, _ = gemini(error=errors.ClientError(404, body))
    ai.set_provider(p)
    events = sse(chat(client, "hello").text)
    assert events[-1] == ("error", {"message": "The AI service had a problem. Please try again.", "retryable": True, "code": "404 NOT_FOUND"})


@pytest.mark.anyio
async def test_server_and_network_errors():
    p, _ = gemini(error=errors.ServerError(503, {"error": {"code": 503, "message": "overloaded", "status": "UNAVAILABLE"}}))
    with pytest.raises(ai.ProviderError) as e:
        await collect(p)
    assert e.value.kind == "api"
    import httpx
    import httpx2  # what google-genai uses

    for err in (httpx2.ConnectError("no route"), httpx2.ReadTimeout("slow"), httpx.ConnectError("no route")):
        p, _ = gemini(error=err)
        with pytest.raises(ai.ProviderError) as e:
            await collect(p)
        assert e.value.kind == "connection"


@pytest.mark.anyio
async def test_missing_key_is_reported_not_crashing(monkeypatch):
    for k in ("GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_GENAI_USE_VERTEXAI"):
        monkeypatch.delenv(k, raising=False)
    p = ai.GeminiProvider()  # constructing without a key must not raise: the rest of the site keeps working
    with pytest.raises(ai.ProviderError) as e:
        await collect(p)
    assert e.value.kind == "auth"


def test_chat_route_streams_gemini_replies(client):  # noqa: F811
    p, _ = gemini(reply("Namaste! ", "Nice to see you."))
    ai.set_provider(p)
    events = sse(chat(client, "hello").text)
    kinds = [k for k, _ in events]
    assert events[0] == ("meta", events[0][1]) and events[0][1]["provider"] == "gemini" and events[0][1]["offline"] is False
    assert "".join(d["text"] for k, d in events if k == "delta") == "Namaste! Nice to see you."
    assert kinds[-1] == "done"
    health = client.get("/api/health").json()
    assert health["provider"] == "gemini" and health["offline"] is False


def test_settings_for_gemini(monkeypatch):
    for k in ("SMILE_GEMINI_MODEL", "SMILE_PRICE_IN_PER_MTOK", "SMILE_PRICE_OUT_PER_MTOK"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("SMILE_AI_PROVIDER", "gemini")
    s = cfg.Settings()
    assert s.ai_provider == "gemini" and s.gemini_model == "gemini-flash-latest" and s.ai_model == "gemini-flash-latest"
    assert (s.price_in_per_mtok, s.price_out_per_mtok) == (0.0, 0.0)  # free tier
    monkeypatch.setenv("SMILE_PRICE_IN_PER_MTOK", "0.5")
    assert cfg.Settings().price_in_per_mtok == 0.5
    monkeypatch.setenv("SMILE_AI_PROVIDER", "offline")
    s = cfg.Settings()
    assert s.ai_model is None and s.price_in_per_mtok == 0.5 and s.price_out_per_mtok == 20.0


def test_provider_selection(monkeypatch):
    monkeypatch.setattr(ai, "_provider", None)
    monkeypatch.setattr(ai, "settings", SimpleNamespace(ai_provider="gemini", gemini_model="gemini-flash-latest"))
    monkeypatch.setenv("GEMINI_API_KEY", "test-not-a-real-key")
    assert isinstance(ai.provider(), ai.GeminiProvider)
    ai.set_provider(ai.OfflineProvider())


@pytest.fixture()
def anyio_backend():
    return "asyncio"
