"""Gemini chat provider: request shape, streaming, usage, blocked replies and errors — with a fake client (no network)."""
from types import SimpleNamespace

import pytest
from google.genai import errors, types

from app import config as cfg
from app.services import ai

from .test_api import chat, client, sse  # noqa: F401  (client is a fixture)


@pytest.fixture(autouse=True)
def _own_database(tmp_path):
    """The provider remembers working / resting models in the settings table: keep that in a throwaway database."""
    from app import db

    db.reset_for_tests(tmp_path / "gemini.db")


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


AVAILABLE = ["gemini-3.5-flash", "gemini-3.8-flash-lite", "gemini-3.8-flash-preview", "gemini-3.6-pro", "embedding-001"]


class FakeModels:
    def __init__(self, chunks=None, error: Exception | None = None, available: list[str] | None = None, missing=(), unavailable=(), fail_on_first_chunk=False, exhausted=()):
        self.chunks, self.error, self.calls = chunks or [], error, []
        self.available, self.missing, self.listed = AVAILABLE if available is None else available, set(missing), 0
        self.unavailable, self.fail_on_first_chunk, self.exhausted = set(unavailable), fail_on_first_chunk, set(exhausted)

    async def list(self):
        self.listed += 1

        async def gen():
            for n in self.available:
                acts = ["embedContent"] if n.startswith("embedding") else ["generateContent", "countTokens"]
                yield types.Model(name=f"models/{n}", supported_actions=acts)

        return gen()

    async def generate_content_stream(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        if model in self.missing:
            raise errors.ClientError(404, {"error": {"code": 404, "message": f"models/{model} is not found", "status": "NOT_FOUND"}})
        if model in self.exhausted:
            raise errors.ClientError(429, {"error": {"code": 429, "message": "Quota exceeded for this model.", "status": "RESOURCE_EXHAUSTED"}})
        overloaded = errors.ServerError(503, {"error": {"code": 503, "message": "The model is overloaded.", "status": "UNAVAILABLE"}})
        if model in self.unavailable and not self.fail_on_first_chunk:
            raise overloaded
        if self.error:
            raise self.error

        async def gen():
            if model in self.unavailable:
                raise overloaded  # some failures only show up when the stream starts
            for c in self.chunks:
                yield c

        return gen()


def gemini(chunks=None, error=None, **kw) -> tuple[ai.GeminiProvider, FakeModels]:
    models = FakeModels(chunks, error, **kw)
    return ai.GeminiProvider(client=SimpleNamespace(aio=SimpleNamespace(models=models))), models


async def collect(p: ai.Provider, messages=None, usage: ai.Usage | None = None) -> str:
    out = ""
    async for t in p.stream("You are Maverick.", messages or [{"role": "user", "content": "hi"}], usage or ai.Usage()):
        out += t
    return out


@pytest.mark.anyio
async def test_streams_text_with_persona_roles_and_usage():
    p, models = gemini(reply("Hiii! ", "Em chestunnav? 😊"))
    usage = ai.Usage()
    msgs = [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello!"}, {"role": "user", "content": "how are you"}]
    assert await collect(p, msgs, usage) == "Hiii! Em chestunnav? 😊"
    call = models.calls[0]
    assert call["model"] == "gemini-3.5-flash" and p.model == "gemini-3.5-flash"  # picked automatically, once
    assert call["config"].system_instruction == "You are Maverick."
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
    p, models = gemini(error=errors.ServerError(503, {"error": {"code": 503, "message": "overloaded", "status": "UNAVAILABLE"}}))
    with pytest.raises(ai.ProviderError) as e:
        await collect(p)
    assert e.value.kind == "rate_limit" and "lot of messages" in str(e.value) and len(models.calls) == 3  # tried 3 models, then a friendly note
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
    assert s.ai_provider == "gemini" and s.gemini_model == "auto" and s.ai_model == "auto"
    assert (s.price_in_per_mtok, s.price_out_per_mtok) == (0.0, 0.0)  # free tier
    monkeypatch.setenv("SMILE_PRICE_IN_PER_MTOK", "0.5")
    assert cfg.Settings().price_in_per_mtok == 0.5
    monkeypatch.setenv("SMILE_AI_PROVIDER", "offline")
    s = cfg.Settings()
    assert s.ai_model is None and s.price_in_per_mtok == 0.5 and s.price_out_per_mtok == 20.0


def test_provider_selection(monkeypatch):
    monkeypatch.setattr(ai, "_provider", None)
    monkeypatch.setattr(ai, "settings", SimpleNamespace(ai_provider="gemini", gemini_model="auto"))
    monkeypatch.setenv("GEMINI_API_KEY", "test-not-a-real-key")
    assert isinstance(ai.provider(), ai.GeminiProvider)
    ai.set_provider(ai.OfflineProvider())


@pytest.fixture()
def anyio_backend():
    return "asyncio"


def test_choose_gemini_model():
    pick = ai.choose_gemini_model
    assert pick(["gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.8-flash-lite", "gemini-4-pro"]) == "gemini-3.8-flash"
    assert pick(["gemini-3.8-flash-preview", "gemini-3.8-flash-lite", "gemini-3-pro"]) == "gemini-3.8-flash-preview"
    assert pick(["gemini-3-pro", "gemini-3.8-flash-image", "gemini-3.6-pro"]) == "gemini-3.6-pro"
    with pytest.raises(ai.NoGeminiModel):
        pick(["embedding-001", "imagen-4"])


@pytest.mark.anyio
async def test_list_is_asked_once_and_the_choice_is_kept():
    p, models = gemini(reply("Hi"))
    await collect(p)
    await collect(p)
    assert models.listed == 1 and [c["model"] for c in models.calls] == ["gemini-3.5-flash"] * 2


@pytest.mark.anyio
async def test_a_pinned_model_that_google_no_longer_has_falls_back(monkeypatch):
    monkeypatch.setattr(ai, "settings", SimpleNamespace(gemini_model="gemini-flash-latest"))
    p, models = gemini(reply("Hello!"), missing={"gemini-flash-latest"})
    assert await collect(p) == "Hello!"
    assert [c["model"] for c in models.calls] == ["gemini-flash-latest", "gemini-3.5-flash"] and p.model == "gemini-3.5-flash"
    assert await collect(p) == "Hello!" and models.calls[-1]["model"] == "gemini-3.5-flash" and models.listed == 1


@pytest.mark.anyio
async def test_no_usable_model_is_a_friendly_error():
    p, _ = gemini(reply("x"), available=["embedding-001"])
    with pytest.raises(ai.ProviderError) as e:
        await collect(p)
    assert e.value.kind == "api" and e.value.code == "no model"


def test_rank_gemini_models_puts_lite_after_flash():
    names = ["gemini-3.8-flash-lite", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.9-flash-preview", "gemini-4-pro", "gemini-3.8-flash-image"]
    assert ai.rank_gemini_models(names) == ["gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.9-flash-preview", "gemini-3.8-flash-lite", "gemini-4-pro"]


@pytest.mark.anyio
async def test_an_overloaded_model_falls_back_to_the_next_one_and_sticks():
    p, models = gemini(reply("Hi there!"), unavailable={"gemini-3.5-flash"})
    assert await collect(p) == "Hi there!"
    # 3.5-flash is the best stable Flash; it's overloaded, so the next-best (the Flash preview) answers
    assert [c["model"] for c in models.calls] == ["gemini-3.5-flash", "gemini-3.8-flash-preview"]
    assert await collect(p) == "Hi there!" and models.calls[-1]["model"] == "gemini-3.8-flash-preview"


@pytest.mark.anyio
async def test_errors_on_the_first_chunk_also_fall_back():
    p, models = gemini(reply("Hello!"), unavailable={"gemini-3.5-flash"}, fail_on_first_chunk=True)
    assert await collect(p) == "Hello!"
    assert [c["model"] for c in models.calls] == ["gemini-3.5-flash", "gemini-3.8-flash-preview"]


@pytest.mark.anyio
async def test_gives_up_after_three_models():
    p, models = gemini(reply("x"), unavailable={"gemini-3.5-flash", "gemini-3.8-flash-preview", "gemini-3.8-flash-lite"})
    with pytest.raises(ai.ProviderError) as e:
        await collect(p)
    assert e.value.code == "503 UNAVAILABLE" and len(models.calls) == 3


@pytest.mark.anyio
async def test_a_model_out_of_quota_falls_back():
    p, models = gemini(reply("Hey!"), exhausted={"gemini-3.5-flash", "gemini-3.8-flash-preview"})
    assert await collect(p) == "Hey!"
    assert [c["model"] for c in models.calls] == ["gemini-3.5-flash", "gemini-3.8-flash-preview", "gemini-3.8-flash-lite"]


@pytest.mark.anyio
async def test_all_models_out_of_quota_is_a_friendly_rate_limit():
    p, _ = gemini(reply("x"), exhausted={"gemini-3.5-flash", "gemini-3.8-flash-preview", "gemini-3.8-flash-lite"})
    with pytest.raises(ai.ProviderError) as e:
        await collect(p)
    assert e.value.kind == "rate_limit" and e.value.code == "429 RESOURCE_EXHAUSTED"


@pytest.mark.anyio
async def test_a_slow_model_is_skipped(monkeypatch):
    import asyncio

    monkeypatch.setattr(ai, "GEMINI_TRY_SECONDS", 0.2)
    p, models = gemini(reply("Quick!"))
    real = models.generate_content_stream

    async def slow_first(*, model, contents, config):
        if model == "gemini-3.5-flash":
            await asyncio.sleep(5)
        return await real(model=model, contents=contents, config=config)

    models.generate_content_stream = slow_first
    assert await collect(p) == "Quick!" and p.model == "gemini-3.8-flash-preview"


@pytest.mark.anyio
async def test_think_less_setting_is_dropped_for_models_that_reject_it():
    p, models = gemini(reply("Hi!"))
    real = models.generate_content_stream

    async def picky(*, model, contents, config):
        if config.thinking_config is not None:
            raise errors.ClientError(400, {"error": {"code": 400, "message": "Thinking level is not supported for this model.", "status": "INVALID_ARGUMENT"}})
        return await real(model=model, contents=contents, config=config)

    models.generate_content_stream = picky
    assert await collect(p) == "Hi!" and p.model == "gemini-3.5-flash"  # same model, just without the setting
    assert models.calls[-1]["config"].thinking_config is None


def test_think_less_settings_by_model():
    p, _ = gemini(reply("x"))
    assert p._config("s", "gemini-3.5-flash").thinking_config.thinking_level is not None
    assert p._config("s", "gemini-2.5-flash").thinking_config.thinking_budget == 0
    assert p._config("s", "gemini-2.5-flash-lite").thinking_config is None
    assert p._config("s", "gemini-3.6-pro").thinking_config is None


@pytest.mark.anyio
async def test_other_server_instances_remember_the_working_model():
    p, models = gemini(reply("Hello!"), unavailable={"gemini-3.5-flash"})
    assert await collect(p) == "Hello!" and p.model == "gemini-3.8-flash-preview"
    # a fresh instance (e.g. another serverless function) goes straight to the model that worked
    q, models2 = gemini(reply("Hello again!"), unavailable={"gemini-3.5-flash"})
    assert await collect(q) == "Hello again!"
    assert [c["model"] for c in models2.calls] == ["gemini-3.8-flash-preview"]
