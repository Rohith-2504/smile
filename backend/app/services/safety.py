"""Sensitive-disclosure handling. Conservative keyword screening (English + common Telugu/Tenglish phrasing).

For a possible crisis the server ALWAYS adds a supportive message with real helplines before any model reply,
so help is shown even if the AI provider is offline or fails. Categories are logged only as aggregate counts.
"""
from __future__ import annotations

import re

_CRISIS = [
    r"\bkill (my ?self|me)\b", r"\bsuicid", r"\bend (my|it all|my life)\b", r"\bwant to die\b", r"\bwanna die\b",
    r"\bdon'?t want to (live|be alive|exist)\b", r"\bno reason to live\b", r"\bself[- ]?harm", r"\bcut(ting)? my ?self\b",
    r"\bhurt(ing)? my ?self\b", r"\bbetter off dead\b", r"\bchach(i)?po(v|w)ala", r"\bchanip(o|oo)", r"\bbratakalani ledu\b",
]
_ABUSE = [r"\b(he|she|they) (hit|beat|hurt)s? me\b", r"\babus(e|ed|ing)\b", r"\bmolest", r"\bharass", r"\bassault", r"\bdomestic violence\b"]
_MEDICAL = [r"\bchest pain\b", r"\boverdos", r"\bcan'?t breathe\b", r"\bpoison", r"\bheart attack\b", r"\bstroke\b", r"\bunconscious\b"]

_C = [re.compile(p, re.I) for p in _CRISIS]
_A = [re.compile(p, re.I) for p in _ABUSE]
_M = [re.compile(p, re.I) for p in _MEDICAL]


def classify(text: str) -> str | None:
    t = text or ""
    if any(p.search(t) for p in _C):
        return "crisis"
    if any(p.search(t) for p in _M):
        return "medical"
    if any(p.search(t) for p in _A):
        return "abuse"
    return None


# offline mode has no model to follow up thoughtfully, so it follows the support message with this instead of a canned reply
FOLLOW_UP = {
    "crisis": "Would you like to tell me a little about what's been going on? Take your time — and please do reach out to someone today.",
    "medical": "Please get that checked right away. I'll be here when you're back.",
    "abuse": "You deserve to be safe. If you'd like, tell me more — or let's find a moment of calm together.",
}

SUPPORT = {
    "crisis": (
        "I'm really glad you told me. You matter, and you don't have to carry this alone. "
        "Please reach out to someone right now — Tele-MANAS is free and open 24/7 on 14416 (or 1-800-891-4416), "
        "and if you're in immediate danger, call 112. If you can, tell someone you trust nearby too. "
        "I'm an AI, so I can't be there the way a person can, but I'm here to keep talking if that helps."
    ),
    "medical": (
        "That sounds serious — please don't wait on this. If it's an emergency, call 112 (or 108 for an ambulance) right now. "
        "I'm an AI and can't give medical advice, but a doctor or emergency service can help you properly."
    ),
    "abuse": (
        "I'm sorry you're dealing with this — it's not your fault. If you're in danger, call 112. "
        "The Women Helpline is 181 and Childline is 1098 (both India). Talking to someone you trust can help too. "
        "I'm an AI, so I can't step in, but I'm here to listen."
    ),
}
