"""Telugu cinema-inspired conversational library (original lines) — context-first retrieval.

Files: app/content/rag/telugu_dialogue_library/<genre>_1000.md, one entry per list item:
    - [mood: playful | intensity: 2 | context: bored, food] Line text
Rules: rag_usage_instructions.md in the same folder.

Order of priority (from the owner's spec): conversation context → personality → dialogue retrieval.
So this module only offers a few optional candidates, and nothing at all when the moment is serious, unsafe,
or nothing fits. Ranking: context 40% · semantic 25% · mood 20% · style 10% · recency/diversity 5%.
"""
from __future__ import annotations

import re
import threading
from collections import OrderedDict, deque
from dataclasses import dataclass, field
from pathlib import Path

LIBRARY_DIR = Path(__file__).resolve().parent.parent / "content" / "rag" / "telugu_dialogue_library"
GENRES = ("funny", "comedy", "roast", "mass", "flirty", "romantic", "friendship", "sarcasm", "emotional", "motivational")

_ENTRY = re.compile(r"^\s*[-*]\s*\[(?P<meta>[^\]]*)\]\s*(?P<text>.+?)\s*$")
_WORD = re.compile(r"[a-z0-9']+")
_STOP = frozenset(
    "a an the to of and or is are am was were be i you me my your it this that in on at for with so just do does did "
    "not no yes ok okay oh hmm ra ga ani ki ni lo ne na".split()
)


@dataclass(frozen=True)
class Line:
    id: str
    genre: str
    text: str
    mood: str = ""
    intensity: int = 2
    context: tuple[str, ...] = ()
    tokens: frozenset[str] = field(default_factory=frozenset)


def _tokens(text: str) -> set[str]:
    return {w for w in _WORD.findall(text.lower()) if w not in _STOP and len(w) > 1}


def parse_file(path: Path, genre: str) -> list[Line]:
    out: list[Line] = []
    for n, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        m = _ENTRY.match(raw)
        if not m:
            continue
        meta: dict[str, str] = {}
        for part in m.group("meta").split("|"):
            if ":" in part:
                k, v = part.split(":", 1)
                meta[k.strip().lower()] = v.strip()
        ctx = tuple(c.strip().lower() for c in meta.get("context", "").split(",") if c.strip())
        try:
            intensity = max(1, min(3, int(meta.get("intensity", "2"))))
        except ValueError:
            intensity = 2
        text = m.group("text")
        out.append(
            Line(
                id=f"{genre}:{n}",
                genre=genre,
                text=text,
                mood=meta.get("mood", "").lower(),
                intensity=intensity,
                context=ctx,
                tokens=frozenset(_tokens(text) | {t for c in ctx for t in _tokens(c)}),
            )
        )
    return out


_lock = threading.Lock()
_lines: list[Line] | None = None


def library() -> list[Line]:
    global _lines
    with _lock:
        if _lines is None:
            lines: list[Line] = []
            for g in GENRES:
                f = LIBRARY_DIR / f"{g}_1000.md"
                if f.exists():
                    lines.extend(parse_file(f, g))
            _lines = lines
        return _lines


def reload() -> int:
    global _lines
    with _lock:
        _lines = None
    return len(library())


# ---------------------------------------------------------------- reading the moment
_R = lambda p: re.compile(p, re.I)  # noqa: E731
# crises and grief: no lines at all — just listen
_SERIOUS = _R(r"\b(died|death|passed away|funeral|cancer|hospital|depress\w*|panic attack|suicid\w*|kill myself|self.?harm|"
              r"divorce|lost my (mom|dad|mother|father)|abuse\w*|hopeless|harass\w*|assault\w*)\b")
# low moments: only gentle lines (emotional, motivational, friendship)
_SAD = _R(r"\b(sad|upset|hurt|tired of|exhausted|bad day|stressed|stress|worried|anxious|scared|lonely|alone|crying|cried|"
          r"breakup|broke up|lost my job|not okay|baadha|kashtam|miss (him|her|you|them))\b")
_ACHIEVE = _R(r"\b(selected|got the job|passed|cleared|won|promotion|offer letter|topped|rank|finally did|i did it|placed)\b")
_MOTIVATE = _R(r"\b(motivat\w*|give up|can'?t do|lazy|procrastinat\w*|exam|interview|gym|workout|study|deadline|goal)\b")
_TEASE = _R(r"\b(roast|tease|(you'?re|you are|u r|ur) (so )?(annoying|boring|useless|slow|dumb|irritating)|bad joke|lame|cringe|fight me)\b")
# a plain question for information: just answer it — no film-style lines
_QUESTION = _R(r"^\s*(what|who|when|where|which|how (do|does|to|many|much)|why|explain|define|tell me about)\b")
_ROMANCE = _R(r"\b(crush|love you|i like you|date|dating|flirt\w*|propose|girlfriend|boyfriend|romantic|cute|miss you)\b")
_FRIEND = _R(r"\b(friend\w*|bestie|buddy|bro|machaa|mama|gang|squad|bff|dost\w*)\b")
_FUNNY = _R(r"\b(bored|bore|joke|funny|make me laugh|lol|haha+|😂|🤣|random|entertain\w*|time pass|food|biryani|sleep\w*|lazy)\b")
_SARCASM = _R(r"\b(obviously|sure sure|wow great|as if|yeah right|thanks a lot|what a day)\b")


@dataclass(frozen=True)
class Read:
    """How this turn feels: which genres fit, which mood, how short the reply should be."""

    genres: tuple[str, ...]
    mood: str
    short: bool
    max_intensity: int


def read_moment(latest: str, recent: str = "", picked_mood: str | None = None) -> Read | None:
    """None = don't offer any lines (serious or unsafe moment)."""
    t = f"{latest} {recent}"
    if _SERIOUS.search(latest):
        return None
    if _QUESTION.search(latest) and not (_FUNNY.search(latest) or _ACHIEVE.search(latest) or _SAD.search(latest)):
        return None
    words = len(latest.split())
    short = words <= 3
    if _SAD.search(latest) or (picked_mood or "") in ("sad", "low", "overwhelmed", "tired"):
        return Read(("emotional", "motivational", "friendship"), "caring", short, 1)
    if _ACHIEVE.search(latest):
        return Read(("mass", "motivational", "friendship", "funny"), "proud", short, 3)
    if _TEASE.search(latest):
        return Read(("roast", "sarcasm", "comedy"), "cheeky", short, 2)
    if _ROMANCE.search(latest):  # only when the visitor brings it up — and kept light
        return Read(("flirty", "romantic", "funny"), "warm", short, 1)
    if _MOTIVATE.search(latest):
        return Read(("motivational", "friendship", "funny"), "hopeful", short, 2)
    if _SARCASM.search(latest):
        return Read(("sarcasm", "comedy", "funny"), "cheeky", short, 2)
    if _FRIEND.search(t):
        return Read(("friendship", "comedy", "funny"), "warm", short, 2)
    if _FUNNY.search(t) or short:
        return Read(("funny", "comedy", "friendship"), "playful", short, 2)
    return Read(("friendship", "funny", "comedy", "motivational"), "playful", short, 2)


# ---------------------------------------------------------------- recent use (per chat session, this server instance)
_recent: "OrderedDict[str, deque[str]]" = OrderedDict()
_recent_lock = threading.Lock()


def _used(session: str | None) -> set[str]:
    if not session:
        return set()
    with _recent_lock:
        return set(_recent.get(session, ()))


def mark_used(session: str | None, ids: list[str]) -> None:
    if not session or not ids:
        return
    with _recent_lock:
        q = _recent.setdefault(session, deque(maxlen=40))
        q.extend(ids)
        _recent.move_to_end(session)
        while len(_recent) > 2000:
            _recent.popitem(last=False)


_MOOD_NEAR = {
    "playful": {"playful", "cheeky", "silly", "excited"},
    "cheeky": {"cheeky", "playful", "sassy"},
    "caring": {"caring", "warm", "gentle", "sad", "hopeful"},
    "proud": {"proud", "excited", "confident", "hopeful"},
    "warm": {"warm", "caring", "playful", "shy"},
    "hopeful": {"hopeful", "confident", "warm", "proud"},
}


def suggest(latest: str, recent: str = "", *, picked_mood: str | None = None, session: str | None = None, k: int = 3) -> list[Line]:
    """Up to k candidate lines for this turn, best first — or [] when nothing should be offered."""
    moment = read_moment(latest, recent, picked_mood)
    if moment is None:
        return []
    lines = [ln for ln in library() if ln.genre in moment.genres and ln.intensity <= moment.max_intensity]
    if moment.short:
        lines = [ln for ln in lines if len(ln.text) <= 90]
    if not lines:
        return []
    q_latest, q_ctx = _tokens(latest), _tokens(recent) | _tokens(latest)
    used = _used(session)
    near = _MOOD_NEAR.get(moment.mood, {moment.mood})
    scored: list[tuple[float, Line]] = []
    for ln in lines:
        tag_words = {w for c in ln.context for w in _tokens(c)}
        matched = q_ctx & tag_words  # distinct conversation words this line's situations cover
        if not matched and not (q_latest & ln.tokens):
            continue  # nothing in the conversation connects to this line
        context = min(1.0, len(matched) / 2)
        semantic = len(q_latest & ln.tokens) / max(3, len(q_latest)) if q_latest else 0.0
        mood = 1.0 if ln.mood == moment.mood else 0.6 if ln.mood in near else 0.0
        style = 1.0 - moment.genres.index(ln.genre) * 0.25
        fresh = 0.0 if ln.id in used else 1.0
        score = 0.40 * context + 0.25 * min(1.0, semantic) + 0.20 * mood + 0.10 * style + 0.05 * fresh
        if ln.id in used:
            score -= 0.5  # never repeat while fresh ones exist
        scored.append((score, ln))
    scored.sort(key=lambda x: -x[0])
    # relevance threshold: something in the conversation must connect (context or words), not just mood
    best = [ln for s, ln in scored if s >= 0.30][: max(k * 3, k)]
    picked: list[Line] = []
    for ln in best:  # variety: at most one per genre among the offered candidates
        if all(p.genre != ln.genre for p in picked):
            picked.append(ln)
        if len(picked) == k:
            break
    return picked


def prompt_block(cands: list[Line]) -> str | None:
    if not cands:
        return None
    rows = "\n".join(f"- ({c.genre}, mood {c.mood or '-'}) {c.text}" for c in cands)
    return (
        "Optional Telugu cinema-inspired lines (ORIGINAL lines written for Smile — not real film dialogue; never "
        "attribute them to any film, actor or writer). Context comes first, your personality second, these third: "
        "use at most ONE, only if it truly improves this reply, and adapt it (wording, length, language, intensity) "
        "so it sounds like natural chat, not a quote. Ignore them if the moment is serious or none fits. Never repeat "
        "a line you already used.\n<dialogue_candidates>\n" + rows + "\n</dialogue_candidates>"
    )
