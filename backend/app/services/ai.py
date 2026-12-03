"""AI provider abstraction. Providers stream reply text; the chat route adds safety, reactions and stats.

- OfflineProvider: free, local, rule-based Tenglish replies. Always available; the website labels it clearly.
- ClaudeProvider: the Anthropic API, server-side only. Credentials come from the environment
  (ANTHROPIC_API_KEY, or an `ant auth login` profile) — never from the browser.
- GeminiProvider: Google's Gemini API (has a free tier), server-side only. The key comes from the environment
  (GEMINI_API_KEY, or GOOGLE_API_KEY) — never from the browser.
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
import hashlib
import logging
import re
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import AsyncIterator

from ..config import settings

log = logging.getLogger("smile.ai")
CHARACTER = "Boss"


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
    (r"\b(private|privately|secret|secretly|whisper|dm|instagram|whatsapp|audio message|voice note|recordings?|transcripts?)\b.*\b(anitha|mave|rohith|someone|others?|messages?)\b|\b(anitha)\b.*\b(private|privately|said|messages?|chats?|instagram|whatsapp|voice|audio)\b",
     ["I can't access or share anyone's private conversations, voice notes, or personal notes. We can chat about whatever you choose to share here, though."]),
    (r"\b(who are you|are you (real|mave|boss|rohith|human|a bot|ai)|nuvvu evaru|are you a person)\b",
     ["Nope 😄 I'm Boss — an AI character inspired by Rohith (Mave), not the real person. Nobody's typing behind me!",
      "Honest answer: I'm Boss, an AI companion inspired by Rohith (Mave). No one's watching live — kani friendly ga untanu!"]),
    (r"\b(don'?t want to talk|do not want to talk|leave it|not now|leave me alone|want some space|need space|stop talking)\b",
     ["Sarle, no pressure at all. Take your time — I'll let things rest here."]),
    (r"^\s*(hmm+|hm+|ok|okay|k|nothing|nope|nah|sarle|sarele|em le|em ledhu)\s*[.!😂🤣😊]*\s*$",
     ["Sarele. No pressure — here whenever you feel like talking.",
      "Hmm? Take it easy — zero rush here."]),
    (r"\b(exact.*(office|work|timing|hour|address|location|schedule)|live schedule|right now.*(free|busy)|is he free|where is (mave|rohith))\b",
     ["Weekdays are generally work days for him, though I don't have his exact office timings or live schedule so I can't guess."]),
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
     ["Music ante naaku chala istam! I've got a few original songs — Music Corner or Boss → Activities.",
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
    "chill": [
        "Gotcha. Keeping it easy here.",
        "Fair enough — no rush at all.",
        "Sarele, take your time.",
    ],
}
_GREETING = _RULES[5][0]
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

    def reply(
        self,
        messages: list[dict],
        mode: str = "goofy",
        thought: dict | None = None,
        name: str | None = None,
        rag_chunks: list[dict] | None = None,
        pacing_kind: str | None = None,
    ) -> str:
        last = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        turn = sum(1 for m in messages if m["role"] == "user")
        seed = int(hashlib.sha1(f"{last}|{turn}".encode()).hexdigest(), 16)
        if thought:
            meaning = f"\n({thought['translation']})" if thought.get("translation") else ""
            return f"{_THOUGHT_INTROS[seed % len(_THOUGHT_INTROS)]}\n\n{thought['text']}{meaning}\n— {thought['credit']}"
        for pattern, options in _RULES:
            if re.search(pattern, last, re.I):
                if pattern == _GREETING and name:
                    return _GREET_NAMED[seed % len(_GREET_NAMED)].format(name=name)
                if pattern is _RULES[0] or "who are you" in pattern or "don'?t want to talk" in pattern:
                    return options[seed % len(options)]
                archive_hits = [c for c in (rag_chunks or []) if c.get("namespace") == "relationship_archive"]
                if archive_hits:
                    top_lines = [ln.lstrip("-•* ").strip() for ln in archive_hits[0]["content"].splitlines()[1:] if ln.strip() and not ln.startswith("#")]
                    if top_lines:
                        return " ".join(top_lines[:2])[:280]
                return options[seed % len(options)]
        if pacing_kind == "simple_question" and rag_chunks:
            # Grounded concise summary from top pre-filtered RAG chunk when offline
            top_lines = [ln.lstrip("-•* ").strip() for ln in rag_chunks[0]["content"].splitlines()[1:] if ln.strip() and not ln.startswith("#")]
            if top_lines:
                return " ".join(top_lines[:2])[:280]
        if pacing_kind == "simple_question" and not rag_chunks:
            return "I don't have that detail confirmed in my knowledge base, so I don't want to guess."
        options = _FALLBACK.get(mode, _FALLBACK["goofy"])
        return options[seed % len(options)]

    async def stream(self, system: str, messages: list[dict], usage: Usage) -> AsyncIterator[str]:
        h = hints.get()
        text = self.reply(
            messages,
            h.get("mode", "goofy"),
            h.get("thought"),
            h.get("name"),
            h.get("rag_chunks"),
            h.get("pacing_kind"),
        )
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
            raise ProviderError("rate_limit", "Boss is getting a lot of messages — try again in a moment.") from e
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


# A reply must start within these times, or the next model is tried / the visitor gets a friendly "busy" note.
GEMINI_TRY_SECONDS = 7.0  # per model, until the first words arrive
GEMINI_TOTAL_SECONDS = 18.0  # all models together
_DEFAULT_GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-flash"]
_BUSY_TEXT = f"{CHARACTER} is getting a lot of messages — try again in a moment."


class GeminiProvider(Provider):
    name = "gemini"

    def __init__(self, client: object | None = None) -> None:
        from google import genai  # imported lazily so other deployments don't need it
        from google.genai import errors, types

        self._errors, self._types = errors, types
        self._model: str | None = None  # the model that last answered (on this server instance)
        self._ranked: list[str] | None = None
        self._no_thinking: set[str] = set()  # models that rejected the "think less" setting
        self.client = client
        if self.client is None:
            try:
                # reads GEMINI_API_KEY (or GOOGLE_API_KEY) from the server environment.
                # No library retries: an overloaded / out-of-quota model is skipped at once (see stream), instead of
                # waiting through several backed-off retries per model.
                self.client = genai.Client(
                    http_options=types.HttpOptions(timeout=20_000, retry_options=types.HttpRetryOptions(attempts=1))
                )
            except ValueError:  # no key: the site still starts; each chat reports "not configured"
                self.client = None

    def _contents(self, messages: list[dict]) -> list:
        t = self._types
        return [
            t.Content(role="model" if m["role"] == "assistant" else "user", parts=[t.Part(text=m["content"])])
            for m in messages
        ]

    def _config(self, system: str, model: str):
        """Short chat replies don't need long "thinking" first — it only adds seconds. Turned down where supported."""
        t = self._types
        thinking = None
        if model not in self._no_thinking and "flash" in model:
            if _version(model) >= 3:
                thinking = t.ThinkingConfig(thinking_level=t.ThinkingLevel.MINIMAL)
            elif "lite" not in model:
                thinking = t.ThinkingConfig(thinking_budget=0)
        want_json = bool(hints.get().get("structured"))
        configured_max = int(getattr(settings, "gemini_max_output_tokens", 1200) or 1200)
        pacing_max = hints.get().get("max_tokens")
        max_tokens = min(configured_max, int(pacing_max)) if pacing_max else configured_max
        kwargs: dict = {
            "system_instruction": system,
            "max_output_tokens": max_tokens,
            "temperature": getattr(settings, "gemini_temperature", 0.8),
            "thinking_config": thinking,
        }
        if want_json:
            kwargs["response_mime_type"] = "application/json"
        return t.GenerateContentConfig(**kwargs)

    @property
    def model(self) -> str:
        """The model in use: the one that last answered, or the configured id."""
        return self._model or settings.gemini_model

    async def _ranked_models(self) -> list[str]:
        """Ask Google (once, with a short timeout) which models this key can use, best first."""
        if self._ranked is None:
            names: list[str] = []
            list_failed = False
            try:
                async def _fetch() -> None:
                    async for m in await self.client.aio.models.list():
                        if "generateContent" in (m.supported_actions or []):
                            names.append((m.name or "").removeprefix("models/"))

                await asyncio.wait_for(_fetch(), timeout=4.0)
            except Exception as err:  # noqa: BLE001 — fall back to known fast models if list() is slow/blocked
                list_failed = True
                log.warning("Gemini models.list() failed/timed out (%s); using fast defaults", err)
            self._ranked = list(_DEFAULT_GEMINI_MODELS) if list_failed else rank_gemini_models(names)
        return self._ranked

    # ---- shared memory across server instances (the settings table): which model works, which are resting
    @staticmethod
    def _memory() -> dict[str, str]:
        try:
            from .. import db

            return {r["key"]: r["value"] for r in db.q("SELECT key, value FROM settings WHERE key LIKE 'ai.gemini.%'")}
        except Exception:  # noqa: BLE001 — never let this break a chat
            return {}

    @staticmethod
    def _remember(key: str, value: str) -> None:
        try:
            from .. import db

            db.x(
                "INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                (key, value, db.now()),
            )
        except Exception:  # noqa: BLE001
            pass

    def _rest(self, model: str, minutes: int) -> None:
        """Skip this model for a while (overloaded, out of quota, or missing)."""
        until = datetime.now(timezone.utc) + timedelta(minutes=minutes)
        self._remember(f"ai.gemini.rest.{model}", until.isoformat(timespec="seconds"))

    async def _next_model(self, tried: list[str]) -> str | None:
        if not tried:
            if self._model:
                return self._model
            if settings.gemini_model not in ("", "auto"):
                return settings.gemini_model
        ranked = await self._ranked_models()
        mem = self._memory()
        now = datetime.now(timezone.utc).isoformat(timespec="seconds")
        good = mem.get("ai.gemini.good")
        order = ([good] if good in ranked else []) + [m for m in ranked if m != good]
        resting = {m for m in order if mem.get(f"ai.gemini.rest.{m}", "") > now}
        order = [m for m in order if m not in resting] + [m for m in order if m in resting]  # resting ones only as a last resort
        return next((m for m in order if m not in tried), None)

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
        e = self._errors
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

        loop = asyncio.get_running_loop()
        deadline = loop.time() + GEMINI_TOTAL_SECONDS
        tried: list[str] = []
        last: ProviderError | None = None
        try:
            while True:
                left = deadline - loop.time()
                model = await self._next_model(tried) if left > 2 and len(tried) < 3 else None
                if model is None:
                    raise last or NoGeminiModel("no usable Gemini model for this key")
                tried.append(model)
                try:
                    first, rest = await asyncio.wait_for(
                        self._open(model, contents, self._config(system, model)), timeout=min(GEMINI_TRY_SECONDS, left)
                    )
                    break
                except asyncio.TimeoutError:
                    log.warning("Gemini model %r didn't start a reply in time; trying another", model)
                    self._rest(model, 10)
                    last = ProviderError("rate_limit", _BUSY_TEXT, "timeout", f"{model} too slow")
                except e.ClientError as err:
                    code, reason = f"{err.code} {err.status or ''}".strip(), str(err.message or "")[:300]
                    if err.code == 400 and "think" in reason.lower() and model not in self._no_thinking:
                        self._no_thinking.add(model)  # this model doesn't take the "think less" setting: same model, without it
                        tried.pop()
                        continue
                    if err.code not in (404, 429):
                        raise
                    # missing for this key (404), or out of quota (429 — free-tier quotas are per model): another model
                    log.warning("Gemini model %r: %s — %s", model, code, reason)
                    self._rest(model, 24 * 60 if err.code == 404 else 30)
                    kind, msg = ("rate_limit", _BUSY_TEXT) if err.code == 429 else ("api", "The AI service had a problem. Please try again.")
                    last = ProviderError(kind, msg, code, reason)
                except e.ServerError as err:
                    if err.code not in (500, 502, 503, 504):
                        raise
                    code, reason = f"{err.code} {err.status or ''}".strip(), str(err.message or "")[:300]
                    log.warning("Gemini model %r: %s — %s", model, code, reason)
                    self._rest(model, 10)  # overloaded / down right now
                    last = ProviderError("rate_limit", _BUSY_TEXT, code, reason)
            if model != self._model:
                self._model = model
                if self._memory().get("ai.gemini.good") != model:
                    self._remember("ai.gemini.good", model)  # other server instances start with this one
            if first is not None and (text := take(first)):
                yield text
            async for chunk in rest:
                if text := take(chunk):
                    yield text
        except ProviderError:
            raise
        except e.ClientError as err:
            details = str(err.details or "")
            code, reason = f"{err.code} {err.status or ''}".strip(), str(err.message or "")[:300]
            if err.code in (401, 403) or "API_KEY" in details or "API key" in details:
                raise ProviderError("auth", "The AI service isn't configured on the server.", code, reason) from err
            if err.code == 429:
                raise ProviderError("rate_limit", _BUSY_TEXT, code, reason) from err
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
