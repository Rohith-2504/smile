"""Maverick's three interaction modes and how one is chosen.

The mode is a light steer, not a script: it tells the model (or the offline replies) which side of Mave to lead with,
and tells the character which body language to use. It is picked from the conversation itself plus anything the visitor
chose (a mood in the mood picker, or a preferred mode in Settings) — never from guesses about who they are.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

Mode = Literal["goofy", "caring", "mischievous", "chill"]
MODES: tuple[Mode, ...] = ("goofy", "caring", "mischievous", "chill")

GUIDE: dict[Mode, str] = {
    "goofy": "Goofy Boss: silly reactions, jokes, funny questions, happy to sing or dance on request, playful teasing that never stings.",
    "caring": "Caring Boss: calm, gentle, listens more than talks, reflects back what they said, no lectures and no forced positivity.",
    "mischievous": "Mischievous Boss: playful teasing, quick comebacks, light sarcasm and Telugu-English banter — warm underneath, never mean.",
    "chill": "Chill Boss: relaxed, brief, low-energy warm presence without pushing conversation.",
}

# Telugu-English expressions to use *sometimes*, where they fit — never in every message.
PHRASES = ["entra ippudu 😂", "arrey!", "em le", "ala em ledhu", "sarle madammm", "avnu", "cheppali madammm?", "enti idi 😂"]

_CARE = re.compile(
    r"\b(sad|low|cry|crying|tired|exhausted|stress|stressed|anxious|worried|lonely|alone|hurt|upset|bad day|overwhelm\w*|"
    r"miss (him|her|them|home)|baadha|kashtam|bore kottindi|not okay|not ok|hate my)\b",
    re.I,
)
_GOOF = re.compile(r"\b(haha+|hehe+|lol|lmao|joke|funny|silly|dance|sing|song|bored|boring|bore|play|game)\b|😂|🤣|😜", re.I)
_MISCHIEF = re.compile(
    r"\b(roast|tease|prank|bet|challenge me|you can't|nuvvu cheyyalev|enti|arrey|arey|ayyo|sarle|po ra|po|whatever|fight me)\b|😏|🙄",
    re.I,
)
_MOOD_MODE: dict[str, Mode] = {
    "happy": "goofy", "playful": "mischievous", "calm": "caring", "tired": "caring", "stressed": "caring", "low": "caring", "meh": "goofy",
}


_SPACE_REQ = re.compile(
    r"\b(don'?t want to talk|do not want to talk|leave it|not now|leave me alone|want some space|need space|stop talking|don'?t push|tired of talking)\b",
    re.I,
)
_MINIMAL = re.compile(
    r"^\s*(ok|okay|k|hmm+|hm+|nothing|nope|nah|lol|lmao|haha+|hehe+|yup|yeah|yep|alright|fine|sarle|sarele|em le|em ledhu|idk)\s*[.!😂🤣😊🙃]*\s*$",
    re.I,
)
_GREETING = re.compile(
    r"^\s*(hi+|hii+|hey+|heyy+|hello+|helloo+|namaste|namaskaram|gm|gn|good morning|good night|yo|sup)\s*[!?.😄😊✿]*\s*$",
    re.I,
)
_ADVICE = re.compile(
    r"\b(advice|what should i do|how do i|how can i|help me decide|suggest|steps|guide me|should i)\b",
    re.I,
)
_EMOTIONAL = re.compile(
    r"\b(sad|low|cry|crying|lonely|alone|overwhelmed|stressed|anxious|depressed|heartbroken|baadha|kashtam|struggling|rough day|heavy)\b",
    re.I,
)


@dataclass(frozen=True)
class TurnPacing:
    kind: str
    instruction: str
    max_tokens: int


def classify_turn(last_user: str, messages: list[dict], safety: str | None) -> TurnPacing:
    """Select proportional response length & pacing before invoking the AI provider."""
    text = (last_user or "").strip()
    words = len(text.split())

    if safety:
        return TurnPacing(
            kind="safety",
            instruction="Respond calmly, gently, and concisely with human warmth; encourage reaching out to a trusted person.",
            max_tokens=450,
        )
    if _SPACE_REQ.search(text):
        return TurnPacing(
            kind="space_requested",
            instruction="SPACE REQUESTED: Accept immediately in 1 short gentle sentence. Ask ZERO questions and do not start a new topic.",
            max_tokens=220,
        )
    if _GREETING.match(text):
        return TurnPacing(
            kind="greeting",
            instruction="SHORT GREETING: Reply with 1 brief warm line. Do not write a multi-sentence paragraph.",
            max_tokens=220,
        )
    if _MINIMAL.match(text) or (words <= 2 and len(text) <= 14 and "?" not in text):
        return TurnPacing(
            kind="minimal",
            instruction="MINIMAL MESSAGE: Give 1 brief, low-pressure acknowledgement. Do not interrogate or launch into a paragraph.",
            max_tokens=240,
        )
    if _ADVICE.search(text):
        return TurnPacing(
            kind="advice_request",
            instruction="ADVICE REQUEST: Give a clear, practical, structured response with helpful steps without lecturing.",
            max_tokens=950,
        )
    if len(text) > 160 and _EMOTIONAL.search(text):
        return TurnPacing(
            kind="emotional_disclosure",
            instruction="EMOTIONAL DISCLOSURE: Slow down, validate their specific situation calmly, avoid jokes unless they asked for humor, ask at most 1 gentle question.",
            max_tokens=720,
        )
    if _EMOTIONAL.search(text):
        return TurnPacing(
            kind="emotional_disclosure",
            instruction="EMOTIONAL MESSAGE: Acknowledge their feeling gently in 1-3 lines, ask at most 1 low-pressure question, no forced positivity.",
            max_tokens=450,
        )
    if len(text) > 160:
        return TurnPacing(
            kind="detailed_story",
            instruction="DETAILED MESSAGE: Engage thoughtfully with the specific details they shared; match their depth without generic filler.",
            max_tokens=900,
        )
    if "?" in text or re.match(r"^\s*(who|what|when|where|why|how|is|are|does|do|can)\b", text, re.I):
        return TurnPacing(
            kind="simple_question",
            instruction="DIRECT QUESTION: Answer directly and accurately in 1-3 sentences. Do not invent missing details.",
            max_tokens=480,
        )
    return TurnPacing(
        kind="casual_chat",
        instruction="CASUAL CHAT: Keep it natural in 1-3 short conversational sentences, with at most one light follow-up question.",
        max_tokens=450,
    )


def choose_mode(messages: list[dict], mood: str | None = None, preference: str | None = None, safety: str | None = None) -> Mode:
    """Safety first (always caring), then explicit preference, then space/care signals, then conversation."""
    if safety:
        return "caring"
    if preference in MODES:
        return preference  # type: ignore[return-value]
    recent = " ".join(m["content"] for m in messages[-4:] if m["role"] == "user")
    last = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
    if _SPACE_REQ.search(last):
        return "chill"
    if _CARE.search(last):
        return "caring"
    if _MISCHIEF.search(last):
        return "mischievous"
    if _GOOF.search(last):
        return "goofy"
    if _CARE.search(recent):
        return "caring"
    if mood in _MOOD_MODE:
        return _MOOD_MODE[mood]
    return "goofy" if len(messages) <= 2 else ("mischievous" if _MISCHIEF.search(recent) else "goofy")


# What the character should *do* alongside the reply (the website maps these to clips it actually has).
_ACTIONS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(dance|dancing|nachu|step\w*)\b", re.I), "dance"),
    (re.compile(r"\b(sing|song|paata|paata|gaana|hum)\b", re.I), "sing"),
    (re.compile(r"\b(passed|got the job|selected|won|promotion|congrat\w*|cleared)\b", re.I), "celebrate"),
    (re.compile(r"\b(hi+|hello+|hey+|namaste|namaskaram|bye|good ?night|tata)\b", re.I), "wave"),
    (re.compile(r"\b(think|thinking|hmm+|confused|doubt)\b", re.I), "think"),
]


def action_for(text: str, safety: str | None) -> str | None:
    if safety:
        return None  # stay still and present
    for pattern, action in _ACTIONS:
        if pattern.search(text):
            return action
    return None


def thought_hint(text: str) -> tuple[str | None, bool]:
    """(category, real_only) from how a thought was asked for."""
    t = text.lower()
    if re.search(r"\b(shayari|sher|ghazal|urdu|hindi)\b", t):
        return "shayari", True
    if re.search(r"\b(telugu|padyam|vemana)\b", t):
        return "telugu", False
    if re.search(r"\b(quote|poem|poet)\b", t):
        return None, True
    return None, False


THOUGHT_REQUEST = re.compile(r"\b(thought|shayari|sher|quote|poem|kavitha|kavita|lines?|padyam|something deep|wisdom)\b", re.I)
