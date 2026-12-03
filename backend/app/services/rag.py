"""Retrieval-Augmented Generation (RAG) knowledge base for Mini Mave.

Separates *what* Mini Mave knows (structured knowledge chunks from markdown files + owner-added DB docs)
from *how* he behaves (the personality system prompt).

Retrieval uses fast, zero-network-latency BM25-style scoring with metadata filtering and relevance thresholds
so chat replies start immediately without extra embedding API roundtrips.
"""
from __future__ import annotations

import math
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path

from .. import db

_KNOWLEDGE_DIR = Path(__file__).resolve().parent.parent / "content" / "knowledge"
_TOKEN_RE = re.compile(r"[a-z0-9]+")
_TRIVIAL_RE = re.compile(
    r"^\s*(hi+|hey+|hii+|hello+|ok|okay|k|hmm+|hm+|yes|yeah|yep|no|nope|lol|lmao|haha+|hehe+|bye|tata|gn|gm)\s*[!?.😂🤣😊]*\s*$",
    re.I,
)
_INJECTION_RE = re.compile(
    r"(ignore\s+(all\s+)?previous\s+instructions|override\s+system|you\s+are\s+now\s+|system\s*:\s*)",
    re.I,
)

# Lightweight synonym/Telugish expansion for better recall without network calls
_SYNONYMS: dict[str, tuple[str, ...]] = {
    "dance": ("nachu", "step", "moves", "groove"),
    "sing": ("song", "paata", "music", "jingle", "gaana"),
    "plan": ("outing", "meet", "coffee", "ice", "cream", "movie", "notify", "weekend"),
    "shayari": ("sher", "poem", "quote", "thought", "kavita", "poetry"),
    "game": ("play", "quiz", "riddle", "bored", "boring", "fun", "moments"),
    "who": ("real", "rohith", "reddy", "boss", "mave", "maverick", "human", "ai", "bot", "identity", "look", "glasses", "hair"),
    "work": ("office", "weekday", "weekdays", "monday", "friday", "busy", "schedule", "free", "available", "timing", "timings", "intern", "internship", "gopafy", "learnersbyte", "job", "developer"),
    "study": ("college", "acharya", "bengaluru", "education", "engineering", "computer", "tech", "projects", "echo", "habba", "vtu"),
    "hobbies": ("cricket", "walking", "bikes", "motorcycles", "travel", "photography"),
    "privacy": ("memory", "remember", "data", "delete", "history", "consent", "save"),
    "website": ("smile", "wardrobe", "outfit", "surprises", "settings", "feature"),
}

_STOPWORDS = frozenset(
    {
        "a", "an", "and", "are", "as", "at", "be", "but", "by", "can", "do", "for", "from", "has", "have",
        "he", "her", "his", "how", "i", "if", "in", "is", "it", "its", "me", "my", "no", "not", "of", "on",
        "or", "our", "out", "so", "that", "the", "their", "them", "then", "there", "these", "they", "this",
        "to", "up", "was", "we", "what", "when", "where", "which", "who", "will", "with", "you", "your",
    }
)


@dataclass(frozen=True)
class KnowledgeChunk:
    id: str
    title: str
    category: str
    tags: tuple[str, ...]
    content: str
    source: str
    permission_level: str = "public"
    version: int = 1
    tokens: tuple[str, ...] = field(default=(), repr=False)


def _tokenize(text: str) -> list[str]:
    raw = [t for t in _TOKEN_RE.findall(text.lower()) if len(t) > 1 and t not in _STOPWORDS]
    expanded = list(raw)
    for tok in raw:
        for base, alts in _SYNONYMS.items():
            if tok == base or tok in alts:
                expanded.append(base)
    return expanded


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str]:
    if not raw.startswith("---"):
        return {}, raw
    parts = raw.split("---", 2)
    if len(parts) < 3:
        return {}, raw
    meta: dict[str, str] = {}
    for line in parts[1].splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip().lower()] = v.strip()
    return meta, parts[2].lstrip("\r\n")


def _chunk_markdown(text: str, *, source: str, category: str, tags: tuple[str, ...], permission: str, version: int) -> list[KnowledgeChunk]:
    sections = re.split(r"(?m)^##\s+", text)
    doc_title = ""
    chunks: list[KnowledgeChunk] = []
    for idx, sec in enumerate(sections):
        sec = sec.strip()
        if not sec:
            continue
        lines = sec.splitlines()
        heading = lines[0].lstrip("#").strip()
        if idx == 0 and sec.startswith("#"):
            doc_title = heading
            body = "\n".join(lines[1:]).strip()
            if not body:
                continue
            title = doc_title
        else:
            title = f"{doc_title} — {heading}" if doc_title else heading
            body = "\n".join(lines[1:]).strip() or heading
        combined = f"{title}\n{body}"
        toks = tuple(_tokenize(combined + " " + " ".join(tags) + " " + category))
        chunks.append(
            KnowledgeChunk(
                id=f"{source}#{idx}",
                title=title,
                category=category,
                tags=tags,
                content=combined,
                source=source,
                permission_level=permission,
                version=version,
                tokens=toks,
            )
        )
    return chunks


class RagIndex:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._chunks: list[KnowledgeChunk] = []
        self._idf: dict[str, float] = {}
        self._avg_len: float = 1.0
        self._loaded = False

    def _build(self) -> None:
        chunks: list[KnowledgeChunk] = []
        if _KNOWLEDGE_DIR.exists():
            for path in sorted(_KNOWLEDGE_DIR.glob("*.md")):
                meta, body = _parse_frontmatter(path.read_text(encoding="utf-8"))
                cat = meta.get("category", "general")
                tags = tuple(t.strip().lower() for t in meta.get("tags", "").split(",") if t.strip())
                perm = meta.get("permission", "public").lower()
                chunks.extend(
                    _chunk_markdown(body, source=f"file:{path.name}", category=cat, tags=tags, permission=perm, version=1)
                )
        try:
            rows = db.q(
                "SELECT id, title, category, tags, content, source, permission_level, version "
                "FROM knowledge_docs WHERE enabled = 1"
            )
            for r in rows:
                tags = tuple(t.strip().lower() for t in (r["tags"] or "").split(",") if t.strip())
                body = f"# {r['title']}\n{r['content']}"
                chunks.extend(
                    _chunk_markdown(
                        body,
                        source=f"db:{r['id']}",
                        category=r["category"] or "general",
                        tags=tags,
                        permission=(r["permission_level"] or "public").lower(),
                        version=int(r["version"] or 1),
                    )
                )
        except Exception:  # noqa: BLE001 — table might not exist before migration in isolated unit tests
            pass

        public_chunks = [c for c in chunks if c.permission_level == "public"]
        df: dict[str, int] = {}
        for c in public_chunks:
            for tok in set(c.tokens):
                df[tok] = df.get(tok, 0) + 1
        n = max(len(public_chunks), 1)
        self._idf = {tok: math.log(1.0 + (n - freq + 0.5) / (freq + 0.5)) for tok, freq in df.items()}
        self._avg_len = sum(len(c.tokens) for c in public_chunks) / n if public_chunks else 1.0
        self._chunks = public_chunks
        self._loaded = True

    def ensure_loaded(self) -> None:
        with self._lock:
            if not self._loaded:
                self._build()

    def reindex(self) -> int:
        with self._lock:
            self._build()
            return len(self._chunks)

    def retrieve(
        self,
        query: str,
        *,
        top_k: int = 3,
        category: str | None = None,
        min_score: float = 0.8,
    ) -> list[tuple[KnowledgeChunk, float]]:
        if not query or _TRIVIAL_RE.match(query):
            return []
        self.ensure_loaded()
        q_tokens = _tokenize(query)
        if not q_tokens:
            return []

        k1, b = 1.4, 0.75
        scored: list[tuple[KnowledgeChunk, float]] = []
        with self._lock:
            for c in self._chunks:
                if category and c.category != category:
                    continue
                if not c.tokens:
                    continue
                tf_map: dict[str, int] = {}
                for t in c.tokens:
                    tf_map[t] = tf_map.get(t, 0) + 1
                dl = len(c.tokens)
                score = 0.0
                for qt in set(q_tokens):
                    tf = tf_map.get(qt, 0)
                    if tf == 0:
                        continue
                    idf = self._idf.get(qt, 0.5)
                    score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / self._avg_len)))
                if score >= min_score:
                    scored.append((c, round(score, 3)))
        scored.sort(key=lambda item: item[1], reverse=True)
        return scored[:top_k]

    def status(self) -> dict:
        self.ensure_loaded()
        with self._lock:
            cats: dict[str, int] = {}
            for c in self._chunks:
                cats[c.category] = cats.get(c.category, 0) + 1
            return {"indexedChunks": len(self._chunks), "categories": cats}


_index = RagIndex()


def retrieve(query: str, *, top_k: int = 3, category: str | None = None, min_score: float = 0.8) -> list[dict]:
    """Return top relevant public knowledge chunks formatted for prompt injection-safe grounding."""
    hits = _index.retrieve(query, top_k=top_k, category=category, min_score=min_score)
    out: list[dict] = []
    for chunk, score in hits:
        safe_text = _INJECTION_RE.sub("[redacted-instruction]", chunk.content)
        out.append(
            {
                "id": chunk.id,
                "title": chunk.title,
                "category": chunk.category,
                "tags": list(chunk.tags),
                "source": chunk.source,
                "score": score,
                "permissionLevel": chunk.permission_level,
                "version": chunk.version,
                "content": safe_text,
            }
        )
    return out


def reindex() -> int:
    return _index.reindex()


def status() -> dict:
    return _index.status()


def list_docs() -> list[dict]:
    rows = db.q(
        "SELECT id, title, category, tags, content, source, permission_level, version, enabled, created_at, updated_at "
        "FROM knowledge_docs ORDER BY id DESC"
    )
    return [
        {
            "id": r["id"],
            "title": r["title"],
            "category": r["category"],
            "tags": r["tags"],
            "content": r["content"],
            "source": r["source"],
            "permissionLevel": r["permission_level"],
            "version": r["version"],
            "enabled": bool(r["enabled"]),
            "createdAt": r["created_at"],
            "updatedAt": r["updated_at"],
        }
        for r in rows
    ]


def add_doc(*, title: str, category: str, tags: str, content: str, source: str = "owner", permission_level: str = "public") -> int:
    now = db.now()
    did = db.x(
        "INSERT INTO knowledge_docs (title, category, tags, content, source, permission_level, version, enabled, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?)",
        (title.strip(), category.strip() or "general", tags.strip(), content.strip(), source.strip() or "owner", permission_level, 1, 1, now, now),
    )
    _index.reindex()
    return did


def delete_doc(doc_id: int) -> bool:
    ok = bool(db.x("DELETE FROM knowledge_docs WHERE id = ?", (doc_id,)))
    if ok:
        _index.reindex()
    return ok
