"""A subtle character reaction for the reply (the website maps it to an animation/expression).
Heuristic and gentle: it never claims to know how the visitor feels."""
from __future__ import annotations

import re

REACTIONS = ("happy", "laughing", "caring", "mischievous", "thinking", "confused", "neutral")


def reaction_for(user_text: str, reply: str, safety: str | None) -> str:
    u, r = (user_text or "").lower(), (reply or "").lower()
    if safety:
        return "caring"
    if re.search(r"\b(haha+|hehe+|lol|lmao|rofl)\b|😂|🤣", u + " " + r):
        return "laughing"
    if re.search(r"\b(sad|tired|lonely|stress|stressed|bad day|upset|cry|worried|anxious|baadha|kashtam)\b", u):
        return "caring"
    if re.search(r"\b(tease|kidding|joking|prank|naughty|arey)\b|😜|😏", u + " " + r):
        return "mischievous"
    if re.search(r"\b(yay|great|awesome|thank|thanks|super|happy|congrats|won|passed)\b|🎉|😊", u + " " + r):
        return "happy"
    if re.search(r"\b(what|huh|confus|don'?t get)\b\??$", u.strip()):
        return "confused"
    if u.strip().endswith("?"):
        return "thinking"
    return "neutral"
