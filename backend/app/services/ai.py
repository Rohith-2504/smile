"""AI provider abstraction. Providers stream reply text; the chat route adds safety, reactions and stats.

- OfflineProvider: free, local, rule-based Tenglish replies. Always available; the website labels it clearly.
- ClaudeProvider: the Anthropic API, server-side only. Credentials come from the environment
  (ANTHROPIC_API_KEY, or an `ant auth login` profile) — never from the browser.
- GeminiProvider: Google's Gemini API (has a free tier), server-side only. The key comes from the environment
  (GEMINI_API_KEY, or GOOGLE_API_KEY) — never from the browser.
"""
from __future__ import annotations

import asyncio
import hashlib
import logging
import re
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import AsyncIterator

from ..config import settings

log = logging.getLogger("smile.ai")
CHARACTER = "Maverick"


@dataclass
class Usage:
    input_tokens: int | None = None
    output_tokens: int | None = None
    refused: bool = False
    notes: list[str] = field(default_factory=list)


# Per-request hints for providers that can't read the system prompt (the offline one): mode, a thought to share.
hints: ContextVar[dict] = ContextVar("smile_ai_hints", default={})


class ProviderError(Exception):
    def __init__(self, kind: str, message: str, code: str | None = None, reason: str | None = None):
        super().__init__(message)
        self.kind = kind
        self.code = code  # short and safe to show, e.g. "404 NOT_FOUND"
        self.reason = reason  # the provider's own explanation — server log only


class Provider:
    name = "base"
    offline = False

    async def stream(self, system: str, messages: list[dict], usage: Usage) -> AsyncIterator[str]:  # pragma: no cover
        raise NotImplementedError
        yield ""


# ---------------------------------------------------------------- offline (rule-based)
_RULES: list[tuple[str, list[str]]] = [
    (r"\b(who are you|are you (real|mave|human|a bot|ai)|nuvvu evaru|are you a person)\b",
     ["I'm Maverick — an AI character inspired by Mave, not Mave himself. Nobody's typing behind me, promise 😊",
      "Honest answer: I'm an AI companion inspired by a real person. Not him, and no one's watching live. Kani friendly ga untanu!"]),
    (r"\b(hi+|hello+|hey+|namaste|namaskaram|hii)\b",
     ["Hiii! Em chestunnav? 😊", "Hey hey! Welcome to Smile ✿ — how's your day going?", "Namaste! Nice to see you here. Em sangathulu?"]),
    (r"\b(how are you|ela unnav|ela unnaru|how r u)\b",
     ["Nenu super! Thanks for asking 😄 Nuvvu ela unnav?", "All good ikkada — just happy you dropped by. And you?"]),
    (r"\b(haha+|hehe+|lol|lmao|😂|🤣)",
     ["Hahaha! Nuvvu navvithe nenu kuda navvutha 😂", "Lol, that made my day ra!"]),
    (r"\b(sad|bad day|tired|lonely|stressed|stress|upset|baadha|kashtam)\b",
     ["Aww, that sounds heavy. Want to talk about it, or should we do something light for a bit?",
      "Parledu, some days are just like that. I'm here — talk cheyyali anipisthe, I'm listening.",
      "Sorry it's been rough. Maybe a tiny break? There's something gentle waiting in Surprises, whenever you want it."]),
    (r"\b(sleepy|sleep|nidra|good night|gn)\b",
     ["Nidra vasthunda? Go rest, take care 🌙", "Good night! Sweet dreams — come back whenever you like."]),
    (r"\b(work|study|exam|assignment|project|office|deadline)\b",
     ["Work mode on! You've got this 💪 Take a small water break also, ok?",
      "Assignment aa? One step at a time — nenu cheer chestha from here!"]),
    (r"\b(music|song|sing|paata|paataa)\b",
     ["Music ante naaku chala istam! I've got a few original songs — Maverick → Activities.",
      "Want me to sing something? Pick a song under Activities and I'll go 🎶"]),
    (r"\b(dance|dancing|step)\b",
     ["Dance aa? Let's go! 💃 Fair warning: my moves are 90% enthusiasm, 10% rhythm.", "Ooh, I've got moves. Watch me!"]),
    (r"\b(food|hungry|biryani|lunch|dinner|tiffin|chai|coffee)\b",
     ["Biryani mention chesthe I'm instantly happy 😋 Em tinnav?", "Chai break? Best idea ever ☕"]),
    (r"\b(bored|boring|bore)\b",
     ["Bore kodtunda? Little Moments has fun questions and mini games — guaranteed fun (almost) 😄",
      "Let's fix that! Surprises lo emaina undi chudu."]),
    (r"\b(love you|i love|marry|girlfriend|boyfriend|date me|crush)\b",
     ["Aww, that's sweet! I'm an AI friend though — happy to be your cheerful companion here 😊",
      "Haha, I'm flattered! I'm just a friendly AI, but I'm always up for a fun chat."]),
    (r"\b(thank|thanks|thx|dhanyavadalu)\b",
     ["Anytime! 😊", "Thanks emi ledu — that's what friends are for!"]),
    (r"\b(compliment|say something nice|cheer me|hype me)\b",
     ["Okay listen — you have very good taste. You're here, aren't you? 😌", "You notice the small things. That's a rare, nice thing to be."]),
    (r"\b(joke|make me laugh|something funny)\b",
     ["Why did the dosa go to therapy? Too many layers 😂 …okay entra ippudu, that was bad. I'll stop.",
      "I tried to tell a joke about chai, but it was too steeped. Arrey, don't leave! 😂"]),
    (r"\b(good morning|gm|subhodayam)\b",
     ["Good morning! ☀️ Chai first, world later. That's the rule.", "Morning! No rush today — one thing at a time."]),
    (r"\b(bye|goodbye|see you|tata|vellosta|velthunna)\b",
     ["Bye bye! Take care — come back whenever you feel like it ✿", "See you! Have a lovely day 😊"]),
]
_FALLBACK = {
    "goofy": [
        "Nijamga? Okay now I need the full story 😄",
        "Ooh okay! Em anukuntunnav about it?",
        "Hmm, my tiny AI brain is processing… still processing… ok tell me more 😂",
    ],
    "caring": [
        "I'm listening. Take your time — no rush here.",
        "That makes sense. Want to tell me a little more, or should we just sit with it for a bit?",
        "Okay. I'm here — say as much or as little as you like.",
    ],
    "mischievous": [
        "Enti idi 😂 okay okay, continue, I'm invested now.",
        "Arrey, plot twist! And then?",
        "Avnu avnu, I totally believe you… mostly 😏 go on.",
    ],
}
_GREETING = _RULES[1][0]
_GREET_NAMED = ["Hiii {name}! Em chestunnav? 😊", "Hey {name}! Welcome to Smile ✿ — how's your day going?", "Namaste {name}! Nice to see you here. Em sangathulu?"]
_THOUGHT_INTROS = [
    "Wait wait, idi chudu. I liked this one:",
    "Konni lines simple ga untayi, but they stay with us:",
    "Sarle, one little thought for today:",
    "Ohooo, here's a good one:",
]


class OfflineProvider(Provider):
    name = "offline"
    offline = True

    def reply(self, messages: list[dict], mode: str = "goofy", thought: dict | None = None, name: str | None = None) -> str:
        last = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        turn = sum(1 for m in messages if m["role"] == "user")
        seed = int(hashlib.sha1(f"{last}|{turn}".encode()).hexdigest(), 16)
        if thought:
            meaning = f"\n({thought['translation']})" if thought.get("translation") else ""
            return f"{_THOUGHT_INTROS[seed % len(_THOUGHT_INTROS)]}\n\n{thought['text']}{meaning}\n— {thought['credit']}"
        if name and re.search(_GREETING, last, re.I):
            return _GREET_NAMED[seed % len(_GREET_NAMED)].format(name=name)
        for pattern, options in _RULES:
            if re.search(pattern, last, re.I):
                return options[seed % len(options)]
        options = _FALLBACK.get(mode, _FALLBACK["goofy"])
        return options[seed % len(options)]

    async def stream(self, system: str, messages: list[dict], usage: Usage) -> AsyncIterator[str]:
        h = hints.get()
        text = self.reply(messages, h.get("mode", "goofy"), h.get("thought"), h.get("name"))
        for word in re.findall(r"\S+\s*", text):
            await asyncio.sleep(0.025)
            yield word


# ---------------------------------------------------------------- Claude (Anthropic API)
class ClaudeProvider(Provider):
    name = "claude"

    def __init__(self) -> None:
        import anthropic  # imported lazily so offline deployments don't need credentials

        self._anthropic = anthropic
        # resolves ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an `ant auth login` profile from the server environment
        self.client = anthropic.AsyncAnthropic(timeout=60.0, max_retries=2)

    async def stream(self, system: str, messages: list[dict], usage: Usage) -> AsyncIterator[str]:
        a = self._anthropic
        try:
            async with self.client.beta.messages.stream(
                model=settings.claude_model,
                max_tokens=4096,  # chat bubbles are deliberately short
                system=system,
                messages=messages,
                output_config={"effort": settings.claude_effort},
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            ) as stream:
                async for text in stream.text_stream:
                    yield text
                final = await stream.get_final_message()
            usage.input_tokens = final.usage.input_tokens
            usage.output_tokens = final.usage.output_tokens
            if final.stop_reason == "refusal":
                usage.refused = True
                yield "\n\n" + _REFUSAL_TEXT
        except a.AuthenticationError as e:
            raise ProviderError("auth", "The AI service isn't configured on the server.") from e
        except a.RateLimitError as e:
            raise ProviderError("rate_limit", "Maverick is getting a lot of messages — try again in a moment.") from e
        except a.APIConnectionError as e:
            raise ProviderError("connection", "Couldn't reach the AI service. Please try again.") from e
        except a.APIStatusError as e:
            raise ProviderError("api", "The AI service had a problem. Please try again.") from e


# ---------------------------------------------------------------- Gemini (Google Gemini API)
# finish reasons that mean the reply was stopped by Google's safety / policy filters
_GEMINI_BLOCKED = {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "MODEL_ARMOR"}
_REFUSAL_TEXT = "Hmm, I can't help with that one — but I'm happy to chat about something else 😊"


def _name(value: object) -> str:
    """Enum or plain string → its name ("SAFETY")."""
    return str(getattr(value, "name", value) or "")


class GeminiProvider(Provider):
    name = "gemini"

    def __init__(self, client: object | None = None) -> None:
        from google import genai  # imported lazily so other deployments don't need it
        from google.genai import errors, types

        self._errors, self._types = errors, types
        self._model: str | None = None  # set once picked automatically ("auto") or after a fallback
        self._ranked: list[str] | None = None
        self.client = client
        if self.client is None:
            try:
                # reads GEMINI_API_KEY (or GOOGLE_API_KEY) from the server environment
                self.client = genai.Client(
                    http_options=types.HttpOptions(timeout=60_000, retry_options=types.HttpRetryOptions(attempts=3))
                )
            except ValueError:  # no key: the site still starts; each chat reports "not configured"
                self.client = None

    def _contents(self, messages: list[dict]) -> list:
        t = self._types
        return [
            t.Content(role="model" if m["role"] == "assistant" else "user", parts=[t.Part(text=m["content"])])
            for m in messages
        ]

    @property
    def model(self) -> str:
        """The model in use: the configured id, or the one picked automatically (once known)."""
        return self._model or settings.gemini_model

    async def _ranked_models(self) -> list[str]:
        """Ask Google (once) which models this key can use, best first: newest standard Flash, then Flash previews,
        then Flash-Lite, then other Gemini text models."""
        if self._ranked is None:
            names = []
            async for m in await self.client.aio.models.list():
                if "generateContent" in (m.supported_actions or []):
                    names.append((m.name or "").removeprefix("models/"))
            self._ranked = rank_gemini_models(names)
        return self._ranked

    async def _open(self, model: str, contents: list, config) -> tuple[object | None, object]:
        """Start a reply and wait for its first chunk, so "unavailable" errors surface here (before anything is shown)."""
        chunks = await self.client.aio.models.generate_content_stream(model=model, contents=contents, config=config)
        it = chunks.__aiter__()
        try:
            return await it.__anext__(), it
        except StopAsyncIteration:
            return None, it

    async def stream(self, system: str, messages: list[dict], usage: Usage) -> AsyncIterator[str]:
        if self.client is None:
            raise ProviderError("auth", "The AI service isn't configured on the server.")
        e, t = self._errors, self._types
        config = t.GenerateContentConfig(system_instruction=system, max_output_tokens=4096)
        contents = self._contents(messages)
        state = {"blocked": False, "said": False}

        def take(chunk) -> str:
            feedback = chunk.prompt_feedback
            if feedback is not None and _name(feedback.block_reason) not in ("", "BLOCKED_REASON_UNSPECIFIED"):
                state["blocked"] = True  # the visitor's message itself was blocked
            for c in chunk.candidates or []:
                if _name(c.finish_reason) in _GEMINI_BLOCKED:
                    state["blocked"] = True
            if chunk.usage_metadata is not None:
                u = chunk.usage_metadata
                usage.input_tokens = u.prompt_token_count
                usage.output_tokens = (u.candidates_token_count or 0) + (u.thoughts_token_count or 0)  # thinking is billed as output
            text = chunk.text or ""
            state["said"] = state["said"] or bool(text)
            return text

        try:
            if self._model is None and settings.gemini_model in ("", "auto"):
                ranked = await self._ranked_models()
                if not ranked:
                    raise NoGeminiModel("no usable Gemini model for this key")
                self._model = ranked[0]
            tried: list[str] = []
            while True:
                model = self._model or settings.gemini_model
                tried.append(model)
                try:
                    first, rest = await self._open(model, contents, config)
                    break
                except (e.ClientError, e.ServerError) as err:
                    # this model is unknown to the key (404), out of quota (429 — free-tier quotas are per model),
                    # or overloaded / down right now (5xx): try the next-best model the key can use
                    # (up to 3 models per message), and keep the one that works
                    missing = isinstance(err, e.ClientError) and err.code == 404
                    limited = isinstance(err, e.ClientError) and err.code == 429
                    down = isinstance(err, e.ServerError) and err.code in (500, 502, 503, 504)
                    if not (missing or limited or down) or len(tried) >= 3:
                        raise
                    nxt = next((m for m in await self._ranked_models() if m not in tried), None)
                    if nxt is None:
                        raise
                    log.warning("Gemini model %r failed (%s %s); trying %r", model, err.code, err.status, nxt)
                    self._model = nxt
            if first is not None and (text := take(first)):
                yield text
            async for chunk in rest:
                if text := take(chunk):
                    yield text
        except e.ClientError as err:
            details = str(err.details or "")
            code, reason = f"{err.code} {err.status or ''}".strip(), str(err.message or "")[:300]
            if err.code in (401, 403) or "API_KEY" in details or "API key" in details:
                raise ProviderError("auth", "The AI service isn't configured on the server.", code, reason) from err
            if err.code == 429:
                raise ProviderError("rate_limit", f"{CHARACTER} is getting a lot of messages — try again in a moment.", code, reason) from err
            raise ProviderError("api", "The AI service had a problem. Please try again.", code, reason) from err
        except e.APIError as err:  # 5xx
            code, reason = f"{err.code} {err.status or ''}".strip(), str(err.message or "")[:300]
            raise ProviderError("api", "The AI service had a problem. Please try again.", code, reason) from err
        except NoGeminiModel as err:
            raise ProviderError("api", "The AI service had a problem. Please try again.", "no model", str(err)) from err
        except (OSError, asyncio.TimeoutError) as err:
            raise ProviderError("connection", "Couldn't reach the AI service. Please try again.") from err
        except Exception as err:  # noqa: BLE001 — the HTTP library's own network errors (httpx2 / httpx / aiohttp)
            if type(err).__module__.split(".")[0] in ("httpx2", "httpcore2", "httpx", "httpcore", "aiohttp"):
                raise ProviderError("connection", "Couldn't reach the AI service. Please try again.") from err
            raise
        if state["blocked"]:
            usage.refused = True
            yield ("\n\n" if state["said"] else "") + _REFUSAL_TEXT


class NoGeminiModel(Exception):
    pass


_SKIP = ("lite", "image", "tts", "audio", "live", "embedding", "aqa", "vision", "thinking", "exp", "robotics", "computer")


def _version(n: str) -> float:
    m = re.match(r"gemini-(\d+(?:\.\d+)?)", n)
    return float(m.group(1)) if m else 0.0


def rank_gemini_models(names: list[str]) -> list[str]:
    """Usable chat models, best first: newest stable "gemini-<v>-flash", Flash previews, Flash-Lite, other Gemini text models."""

    def no(n: str, words: tuple[str, ...]) -> bool:
        return not any(w in n for w in words)

    skip_but_lite = tuple(w for w in _SKIP if w != "lite")
    stable = sorted((n for n in names if re.fullmatch(r"gemini-\d+(?:\.\d+)?-flash", n)), key=_version, reverse=True)
    flash = sorted(
        (n for n in names if re.match(r"gemini-\d+(?:\.\d+)?-flash", n) and n not in stable and no(n, _SKIP)),
        key=lambda n: (_version(n), "preview" not in n, -len(n)),
        reverse=True,
    )
    lite = sorted(
        (n for n in names if re.match(r"gemini-\d+(?:\.\d+)?-flash-lite", n) and no(n, skip_but_lite)),
        key=lambda n: (_version(n), "preview" not in n, -len(n)),
        reverse=True,
    )
    seen = set(stable) | set(flash) | set(lite)
    other = sorted(
        (n for n in names if n.startswith("gemini-") and n not in seen and no(n, _SKIP)),
        key=lambda n: (_version(n), "flash" in n, "preview" not in n),
        reverse=True,
    )
    return stable + flash + lite + other


def choose_gemini_model(names: list[str]) -> str:
    ranked = rank_gemini_models(names)
    if not ranked:
        raise NoGeminiModel(f"no usable Gemini model among {len(names)} available")
    return ranked[0]


_provider: Provider | None = None


def provider() -> Provider:
    global _provider
    if _provider is None:
        if settings.ai_provider == "claude":
            _provider = ClaudeProvider()
        elif settings.ai_provider == "gemini":
            _provider = GeminiProvider()
        else:
            _provider = OfflineProvider()
    return _provider


def set_provider(p: Provider) -> None:
    """Tests inject providers here."""
    global _provider
    _provider = p
