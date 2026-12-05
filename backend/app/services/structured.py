"""Structured character response schema, validation, animation mapping, and streaming JSON reply extractor.

Gemini can return a validated JSON object:
  {
    "reply": "...",
    "mode": "goofy" | "caring" | "mischievous",
    "emotion": "...",
    "animation": "...",
    "gesture": "...",
    "actions": [...],
    "suggestions": [...],
    "plan": { "title": ..., "activity": ..., "proposedDate": ..., "proposedTime": ..., "location": ..., "notes": ... } | null
  }

If the model ever returns plain text instead of JSON, everything degrades gracefully to plain text + rule-based mapping.
"""
from __future__ import annotations

import json
import re
from typing import Any, Literal

from pydantic import BaseModel, Field

REGISTERED_ANIMATIONS = frozenset(
    {
        "idle",
        "wave",
        "happy",
        "laugh",
        "thinking",
        "head_tilt",
        "shrug",
        "thumbs_up",
        "point",
        "clap",
        "surprised",
        "sleepy",
        "dance",
        "sing",
        "listen",
        "relaxed",
        "celebrate",
        "think",
    }
)

REGISTERED_REACTIONS = frozenset({"happy", "laughing", "caring", "mischievous", "thinking", "confused", "neutral"})

# Mini Bunny's 21 faces (frontend: apps/smile/src/lib/bunnyMoods.ts). The model may name one in "expression".
BUNNY_EXPRESSIONS = frozenset(
    {
        "neutral", "friendly", "happy", "gentle_smile", "relaxed", "caring", "singing", "excited", "laughing", "mischievous",
        "playful_teasing", "curious", "listening", "thinking", "surprised", "sleepy", "sad", "disappointed", "angry", "calm",
        "in_love",
    }
)

_EMOTION_TO_EXPRESSION: dict[str, str] = {
    "happy": "happy", "excited": "excited", "laugh": "laughing", "laughing": "laughing", "goofy": "laughing",
    "caring": "caring", "gentle": "gentle_smile", "calm": "calm", "sad": "sad", "mischievous": "mischievous",
    "playful": "playful_teasing", "thinking": "thinking", "thoughtful": "thinking", "confused": "curious",
    "surprised": "surprised", "relaxed": "relaxed", "sleepy": "sleepy", "neutral": "friendly", "love": "in_love",
    "tired": "sleepy", "chill": "relaxed", "content": "calm", "adoring": "in_love", "grateful": "in_love", "curious": "curious",
    "teasing": "playful_teasing", "cheeky": "mischievous", "sorry": "sad", "disappointed": "disappointed", "kind": "caring",
    "supportive": "caring", "warm": "friendly", "friendly": "friendly", "funny": "laughing", "wow": "surprised",
}

_ANIMATION_TO_ACTION: dict[str, str] = {
    "dance": "dance",
    "sing": "sing",
    "celebrate": "celebrate",
    "clap": "celebrate",
    "happy": "celebrate",
    "wave": "wave",
    "thinking": "think",
    "think": "think",
    "head_tilt": "think",
}

_EMOTION_TO_REACTION: dict[str, str] = {
    "happy": "happy",
    "excited": "happy",
    "laugh": "laughing",
    "laughing": "laughing",
    "caring": "caring",
    "gentle": "caring",
    "calm": "caring",
    "sad": "caring",
    "mischievous": "mischievous",
    "playful": "mischievous",
    "goofy": "laughing",
    "thinking": "thinking",
    "thoughtful": "thinking",
    "confused": "confused",
    "surprised": "happy",
    "relaxed": "neutral",
    "sleepy": "neutral",
    "neutral": "neutral",
}


class PlanProposal(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    activity: str = Field(min_length=1, max_length=120)
    proposedDate: str = Field(default="", max_length=60)
    proposedTime: str = Field(default="", max_length=60)
    location: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=300)


class StructuredReply(BaseModel):
    reply: str = ""
    mode: Literal["goofy", "caring", "mischievous", "chill"] = "goofy"
    emotion: str = "neutral"
    expression: str = "friendly"
    animation: str = "idle"
    gesture: str | None = None
    actions: list[str] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
    plan: PlanProposal | None = None


def safe_animation(name: str | None) -> str:
    if not name:
        return "idle"
    clean = name.strip().lower().replace("-", "_")
    return clean if clean in REGISTERED_ANIMATIONS else "idle"


def frontend_action(animation: str | None, fallback_action: str | None = None) -> str | None:
    anim = safe_animation(animation)
    return _ANIMATION_TO_ACTION.get(anim) or fallback_action


def safe_expression(expression: str | None, emotion: str | None = None, fallback: str = "friendly") -> str:
    """The bunny face for a reply: a valid `expression`, else one mapped from `emotion`, else `fallback`."""
    for word in (expression, emotion):
        if not word:
            continue
        clean = str(word).strip().lower().replace("-", "_").replace(" ", "_")
        if clean in BUNNY_EXPRESSIONS:
            return clean
        if clean in _EMOTION_TO_EXPRESSION:
            return _EMOTION_TO_EXPRESSION[clean]
    return fallback


def safe_reaction(emotion: str | None, fallback_reaction: str = "neutral") -> str:
    if not emotion:
        return fallback_reaction
    clean = emotion.strip().lower()
    if clean in REGISTERED_REACTIONS:
        return clean
    return _EMOTION_TO_REACTION.get(clean, fallback_reaction)


def _strip_fences(raw: str) -> str:
    s = raw.strip()
    if s.startswith("```"):
        s = re.sub(r"^```(?:json)?\s*", "", s, flags=re.I)
        s = re.sub(r"\s*```$", "", s)
    return s.strip()


def parse_structured(raw_text: str, default_mode: str = "goofy") -> tuple[StructuredReply, bool]:
    """Parse raw model output into a validated StructuredReply. Returns (result, was_json)."""
    cleaned = _strip_fences(raw_text)
    safe_default = default_mode if default_mode in ("goofy", "caring", "mischievous", "chill") else "goofy"
    if not cleaned.startswith("{"):
        return StructuredReply(reply=raw_text, mode=safe_default), False
    try:
        data: Any = json.loads(cleaned)
        if not isinstance(data, dict) or "reply" not in data:
            return StructuredReply(reply=raw_text, mode=safe_default), False
        plan_obj = None
        if isinstance(data.get("plan"), dict) and data["plan"].get("title") and data["plan"].get("activity"):
            try:
                plan_obj = PlanProposal.model_validate(data["plan"])
            except Exception:  # noqa: BLE001
                plan_obj = None
        mode = data.get("mode") if data.get("mode") in ("goofy", "caring", "mischievous") else default_mode
        if mode not in ("goofy", "caring", "mischievous"):
            mode = "goofy"
        anim = safe_animation(data.get("animation"))
        gesture = safe_animation(data.get("gesture")) if data.get("gesture") else None
        actions = [a for a in (data.get("actions") or []) if isinstance(a, str) and a.strip()][:5]
        suggestions = [s for s in (data.get("suggestions") or []) if isinstance(s, str) and s.strip()][:4]
        return (
            StructuredReply(
                reply=str(data.get("reply") or ""),
                mode=mode,
                emotion=str(data.get("emotion") or "neutral")[:30],
                expression=safe_expression(data.get("expression"), data.get("emotion")),
                animation=anim,
                gesture=gesture,
                actions=actions,
                suggestions=suggestions,
                plan=plan_obj,
            ),
            True,
        )
    except Exception:  # noqa: BLE001
        return StructuredReply(reply=raw_text, mode=default_mode if default_mode in ("goofy", "caring", "mischievous") else "goofy"), False


class ReplyStreamExtractor:
    """Streams the `"reply"` string value out of an incoming JSON stream in real time.

    If the stream doesn't start with JSON (`{`), immediately falls back to raw passthrough.
    """

    def __init__(self) -> None:
        self._buf = ""
        self._mode: Literal["detect", "raw", "json_seek", "json_string", "json_done"] = "detect"
        self._escape = False
        self._unicode_buf = ""
        self._reading_unicode = False
        self._high_surrogate: int | None = None

    def feed(self, chunk: str) -> str:
        if not chunk:
            return ""
        if self._mode == "raw":
            return chunk
        if self._mode == "json_done":
            return ""

        out: list[str] = []
        for ch in chunk:
            if self._mode == "raw":
                out.append(ch)
                continue
            if self._mode == "detect":
                self._buf += ch
                stripped = self._buf.lstrip()
                if not stripped:
                    continue
                if stripped.startswith("```"):
                    if "\n" in stripped:
                        after = stripped.split("\n", 1)[1].lstrip()
                        if after.startswith("{"):
                            self._mode = "json_seek"
                            self._buf = after
                            out.append(self._scan_seek())
                        elif after:
                            self._mode = "raw"
                            out.append(self._buf)
                    continue
                if stripped.startswith("{"):
                    self._mode = "json_seek"
                    self._buf = stripped
                    out.append(self._scan_seek())
                else:
                    self._mode = "raw"
                    out.append(self._buf)
            elif self._mode == "json_seek":
                self._buf += ch
                out.append(self._scan_seek())
            elif self._mode == "json_string":
                res = self._consume_string_char(ch)
                if res:
                    out.append(res)
            elif self._mode == "json_done":
                break
        return "".join(out)

    def _scan_seek(self) -> str:
        m = re.search(r'"reply"\s*:\s*"', self._buf)
        if not m:
            return ""
        tail = self._buf[m.end() :]
        self._buf = ""
        self._mode = "json_string"
        out: list[str] = []
        for ch in tail:
            if self._mode == "json_done":
                break
            res = self._consume_string_char(ch)
            if res:
                out.append(res)
        return "".join(out)

    def _consume_string_char(self, ch: str) -> str:
        if self._reading_unicode:
            self._unicode_buf += ch
            if len(self._unicode_buf) == 4:
                self._reading_unicode = False
                try:
                    code = int(self._unicode_buf, 16)
                    self._unicode_buf = ""
                    if 0xD800 <= code <= 0xDBFF:
                        self._high_surrogate = code
                        return ""
                    if 0xDC00 <= code <= 0xDFFF and self._high_surrogate is not None:
                        hi = self._high_surrogate
                        self._high_surrogate = None
                        return chr(0x10000 + ((hi - 0xD800) << 10) + (code - 0xDC00))
                    self._high_surrogate = None
                    return chr(code)
                except ValueError:
                    self._high_surrogate = None
                    self._unicode_buf = ""
                    return ""
            return ""
        if self._escape:
            self._escape = False
            if ch == "n":
                return "\n"
            if ch == "t":
                return "\t"
            if ch == "r":
                return ""
            if ch == "u":
                self._reading_unicode = True
                self._unicode_buf = ""
                return ""
            return ch
        if ch == "\\":
            self._escape = True
            return ""
        if ch == '"':
            self._mode = "json_done"
            return ""
        return ch
