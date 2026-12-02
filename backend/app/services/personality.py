"""Mini Mave's three interaction modes and how one is chosen.

The mode is a light steer, not a script: it tells the model (or the offline replies) which side of Mave to lead with,
and tells the character which body language to use. It is picked from the conversation itself plus anything the visitor
chose (a mood in the mood picker, or a preferred mode in Settings) — never from guesses about who they are.
"""
from __future__ import annotations

import re
from typing import Literal

Mode = Literal["goofy", "caring", "mischievous"]
MODES: tuple[Mode, ...] = ("goofy", "caring", "mischievous")

GUIDE: dict[Mode, str] = {
    "goofy": "Goofy Mave: silly reactions, jokes, funny questions, happy to sing or dance on request, playful teasing that never stings.",
    "caring": "Caring Mave: calm, gentle, listens more than talks, reflects back what they said, no lectures and no forced positivity.",
    "mischievous": "Mischievous Mave: playful teasing, quick comebacks, light sarcasm and Telugu-English banter — warm underneath, never mean.",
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


def choose_mode(messages: list[dict], mood: str | None = None, preference: str | None = None, safety: str | None = None) -> Mode:
    """Safety first (always caring), then an explicit preference, then the conversation, then the picked mood."""
    if safety:
        return "caring"
    if preference in MODES:
        return preference  # type: ignore[return-value]
    recent = " ".join(m["content"] for m in messages[-4:] if m["role"] == "user")
    last = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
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
