"""AI provider abstraction. Providers stream reply text; the chat route adds safety, reactions and stats.

- OfflineProvider: free, local, rule-based Tenglish replies. Always available; the website labels it clearly.
- ClaudeProvider: the Anthropic API, server-side only. Credentials come from the environment
  (ANTHROPIC_API_KEY, or an `ant auth login` profile) — never from the browser.
"""
from __future__ import annotations

import asyncio
import hashlib
import re
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import AsyncIterator

from ..config import settings


@dataclass
class Usage:
    input_tokens: int | None = None
    output_tokens: int | None = None
    refused: bool = False
    notes: list[str] = field(default_factory=list)


# Per-request hints for providers that can't read the system prompt (the offline one): mode, a thought to share.
hints: ContextVar[dict] = ContextVar("smile_ai_hints", default={})


class ProviderError(Exception):
    def __init__(self, kind: str, message: str):
        super().__init__(message)
        self.kind = kind


class Provider:
    name = "base"
    offline = False

    async def stream(self, system: str, messages: list[dict], usage: Usage) -> AsyncIterator[str]:  # pragma: no cover
        raise NotImplementedError
        yield ""


# ---------------------------------------------------------------- offline (rule-based)
_RULES: list[tuple[str, list[str]]] = [
    (r"\b(who are you|are you (real|mave|human|a bot|ai)|nuvvu evaru|are you a person)\b",
     ["I'm Mini Mave — an AI character inspired by Mave, not Mave himself. Nobody's typing behind me, promise 😊",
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
     ["Music ante naaku chala istam! I've got a few original songs — Mini Mave → Activities.",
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
_THOUGHT_INTROS = [
    "Wait wait, idi chudu. I liked this one:",
    "Konni lines simple ga untayi, but they stay with us:",
    "Sarle, one little thought for today:",
    "Ohooo, here's a good one:",
]


class OfflineProvider(Provider):
    name = "offline"
    offline = True

    def reply(self, messages: list[dict], mode: str = "goofy", thought: dict | None = None) -> str:
        last = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        turn = sum(1 for m in messages if m["role"] == "user")
        seed = int(hashlib.sha1(f"{last}|{turn}".encode()).hexdigest(), 16)
        if thought:
            meaning = f"\n({thought['translation']})" if thought.get("translation") else ""
            return f"{_THOUGHT_INTROS[seed % len(_THOUGHT_INTROS)]}\n\n{thought['text']}{meaning}\n— {thought['credit']}"
        for pattern, options in _RULES:
            if re.search(pattern, last, re.I):
                return options[seed % len(options)]
        options = _FALLBACK.get(mode, _FALLBACK["goofy"])
        return options[seed % len(options)]

    async def stream(self, system: str, messages: list[dict], usage: Usage) -> AsyncIterator[str]:
        h = hints.get()
        text = self.reply(messages, h.get("mode", "goofy"), h.get("thought"))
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
                yield "\n\nHmm, I can't help with that one — but I'm happy to chat about something else 😊"
        except a.AuthenticationError as e:
            raise ProviderError("auth", "The AI service isn't configured on the server.") from e
        except a.RateLimitError as e:
            raise ProviderError("rate_limit", "Mini Mave is getting a lot of messages — try again in a moment.") from e
        except a.APIConnectionError as e:
            raise ProviderError("connection", "Couldn't reach the AI service. Please try again.") from e
        except a.APIStatusError as e:
            raise ProviderError("api", "The AI service had a problem. Please try again.") from e


_provider: Provider | None = None


def provider() -> Provider:
    global _provider
    if _provider is None:
        _provider = ClaudeProvider() if settings.ai_provider == "claude" else OfflineProvider()
    return _provider


def set_provider(p: Provider) -> None:
    """Tests inject providers here."""
    global _provider
    _provider = p
