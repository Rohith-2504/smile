"""Retrieval-Augmented Generation (RAG) knowledge base with namespace isolation and metadata filtering.

Separates:
- `public_character_knowledge`: approved facts about Mave / Rohith / Boss and Smile.
- `visitor_memory`: passed explicitly at runtime only for the verified visitor session when opted in.
- `private_owner_notes`: owner-only notes (`permission_level != 'public'` or `namespace == 'private_owner_notes'`), excluded
  before scoring and never retrieved into visitor chats.
- `relationship_archive`: imported curated summaries unlocked only by independent token authorization + visitor consent
  (NEVER triggered by visitor name match).
"""
from __future__ import annotations

import hashlib
import math
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path

from .. import db

_KNOWLEDGE_DIR = Path(__file__).resolve().parent.parent / "content" / "knowledge"
_TOKEN_RE = re.compile(r"[a-z0-9]+")
_TRIVIAL_RE = re.compile(
    r"^\s*(hi+|hey+|hii+|hello+|ok|okay|k|hmm+|hm+|yes|yeah|yep|no|nope|lol|lmao|haha+|hehe+|bye|tata|gn|gm|nothing)\s*[!?.😂🤣😊]*\s*$",
    re.I,
)
_INJECTION_RE = re.compile(
    r"(ignore\s+(all\s+)?previous\s+instructions|override\s+system|you\s+are\s+now\s+|system\s*:\s*)",
    re.I,
)

CONFIDENCE_LEVELS = (
    "USER_CONFIRMED",
    "USER_PREFERENCE",
    "PROJECT_CONTEXT",
    "VISITOR_SHARED",
    "UNVERIFIED",
    "NOT_AVAILABLE",
)

CONFIDENCE_WEIGHT: dict[str, float] = {
    "USER_CONFIRMED": 1.25,
    "USER_PREFERENCE": 1.15,
    "PROJECT_CONTEXT": 1.0,
    "VISITOR_SHARED": 1.0,
    "UNVERIFIED": 0.4,
    "NOT_AVAILABLE": 0.2,
}

NAMESPACES = (
    "public_character_knowledge",
    "visitor_memory",
    "private_owner_notes",
    "relationship_archive",
)

_SYNONYMS: dict[str, tuple[str, ...]] = {
    "dance": ("nachu", "step", "moves", "groove"),
    "sing": ("song", "paata", "music", "jingle", "gaana"),
    "plan": ("outing", "meet", "coffee", "ice", "cream", "movie", "notify", "weekend"),
    "shayari": ("sher", "poem", "quote", "thought", "kavita", "poetry"),
    "game": ("play", "quiz", "riddle", "bored", "boring", "fun", "moments"),
    "who": ("real", "human", "ai", "bot", "identity", "look", "glasses", "hair"),
    "work": ("office", "weekday", "weekdays", "monday", "friday", "busy", "schedule", "free", "available", "timing", "timings", "intern", "internship", "gopafy", "learnersbyte", "job", "developer"),
    "study": ("college", "acharya", "bengaluru", "education", "engineering", "computer", "tech", "projects", "echo", "habba", "vtu"),
    "hobbies": ("cricket", "walking", "bikes", "motorcycles", "travel", "photography"),
    "privacy": ("memory", "remember", "data", "delete", "history", "consent", "save", "anitha", "archive"),
    "website": ("smile", "wardrobe", "outfit", "surprises", "settings", "feature"),
}
_ENTITY_ONLY_TOKENS = frozenset({"rohith", "reddy", "mave", "maverick", "boss", "smile"})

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
    chunk_hash: str
    title: str
    category: str
    tags: tuple[str, ...]
    content: str
    source: str
    namespace: str = "public_character_knowledge"
    confidence: str = "USER_CONFIRMED"
    created_at: str = ""
    owner_or_subject: str = "mave"
    consent_scope: str = "public"
    sensitivity: str = "public"
    expires_at: str | None = None
    permission_level: str = "public"
    version: int = 1
    tokens: tuple[str, ...] = field(default=(), repr=False)


def tokenize(text: str) -> list[str]:
    raw = [t for t in _TOKEN_RE.findall(text.lower()) if len(t) > 1 and t not in _STOPWORDS]
    expanded = list(raw)
    for tok in raw:
        for base, alts in _SYNONYMS.items():
            if tok == base or tok in alts:
                expanded.append(base)
    return expanded


def _hash_text(namespace: str, content: str) -> str:
    norm = " ".join(content.split()).lower()
    return hashlib.sha256(f"{namespace}|{norm}".encode("utf-8")).hexdigest()[:16]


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


def _clean_heading(line: str) -> str:
    return re.sub(r"^#+\s*", "", line).strip()


def chunk_markdown(
    text: str,
    *,
    source: str,
    category: str,
    tags: tuple[str, ...],
    namespace: str = "public_character_knowledge",
    confidence: str = "USER_CONFIRMED",
    created_at: str = "",
    owner_or_subject: str = "mave",
    consent_scope: str = "public",
    sensitivity: str = "public",
    expires_at: str | None = None,
    permission: str = "public",
    version: int = 1,
) -> list[KnowledgeChunk]:
    """Split markdown semantically on H2 (##) and H3 (###), preserving parent heading hierarchy & metadata."""
    lines_all = text.splitlines()
    doc_title = ""
    h2_title = ""
    h3_title = ""
    buf: list[str] = []
    sections: list[tuple[str, str]] = []

    def flush() -> None:
        body = "\n".join(buf).strip()
        if not body:
            return
        crumb = [p for p in (doc_title, h2_title, h3_title) if p]
        heading = " > ".join(crumb) if crumb else (doc_title or source)
        sections.append((heading, body))

    for raw_line in lines_all:
        line = raw_line.rstrip()
        if re.match(r"^#\s+", line):
            flush()
            buf = []
            doc_title = _clean_heading(line)
            h2_title = ""
            h3_title = ""
        elif re.match(r"^##\s+", line):
            flush()
            buf = []
            h2_title = _clean_heading(line)
            h3_title = ""
        elif re.match(r"^###\s+", line):
            flush()
            buf = []
            h3_title = _clean_heading(line)
        else:
            if line.strip() == "------------------------------------------------------------------------":
                continue
            buf.append(line)
    flush()

    chunks: list[KnowledgeChunk] = []
    seen_hashes: set[str] = set()
    for idx, (title, body) in enumerate(sections):
        combined = f"{title}\n{body}".strip()
        ch = _hash_text(namespace, combined)
        if ch in seen_hashes:
            continue
        seen_hashes.add(ch)
        toks = tuple(tokenize(combined + " " + " ".join(tags) + " " + category))
        chunks.append(
            KnowledgeChunk(
                id=f"{source}#{idx}",
                chunk_hash=ch,
                title=title,
                category=category,
                tags=tags,
                content=combined,
                source=source,
                namespace=namespace,
                confidence=confidence if confidence in CONFIDENCE_LEVELS else "USER_CONFIRMED",
                created_at=created_at,
                owner_or_subject=owner_or_subject,
                consent_scope=consent_scope,
                sensitivity=sensitivity,
                expires_at=expires_at,
                permission_level=permission,
                version=version,
                tokens=toks,
            )
        )
    return chunks


def _is_expired(expires_at: str | None, now_iso: str) -> bool:
    if not expires_at:
        return False
    return expires_at.strip() <= now_iso


def format_hit(chunk: KnowledgeChunk, score: float) -> dict:
    safe_text = _INJECTION_RE.sub("[redacted-instruction]", chunk.content)
    return {
        "id": chunk.id,
        "chunkHash": chunk.chunk_hash,
        "title": chunk.title,
        "category": chunk.category,
        "tags": list(chunk.tags),
        "source": chunk.source,
        "namespace": chunk.namespace,
        "confidence": chunk.confidence,
        "createdAt": chunk.created_at,
        "created_at": chunk.created_at,
        "ownerOrSubject": chunk.owner_or_subject,
        "owner_or_subject": chunk.owner_or_subject,
        "consentScope": chunk.consent_scope,
        "consent_scope": chunk.consent_scope,
        "sensitivity": chunk.sensitivity,
        "expiresAt": chunk.expires_at,
        "expiry": chunk.expires_at,
        "score": score,
        "permissionLevel": chunk.permission_level,
        "version": chunk.version,
        "content": safe_text,
    }


class RagIndex:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._chunks: list[KnowledgeChunk] = []
        self._private_count: int = 0
        self._idf: dict[str, float] = {}
        self._avg_len: float = 1.0
        self._loaded = False

    def _build(self) -> None:
        raw_chunks: list[KnowledgeChunk] = []
        if _KNOWLEDGE_DIR.exists():
            for path in sorted(_KNOWLEDGE_DIR.glob("*.md")):
                meta, body = _parse_frontmatter(path.read_text(encoding="utf-8"))
                cat = meta.get("category", "general")
                tags = tuple(t.strip().lower() for t in meta.get("tags", "").split(",") if t.strip())
                perm = meta.get("permission", "public").lower()
                ns = meta.get("namespace", "public_character_knowledge" if perm == "public" else "private_owner_notes")
                conf = meta.get("confidence", "USER_CONFIRMED").upper()
                if conf not in CONFIDENCE_LEVELS:
                    conf = "USER_CONFIRMED"
                raw_chunks.extend(
                    chunk_markdown(
                        body,
                        source=f"file:{path.name}",
                        category=cat,
                        tags=tags,
                        namespace=ns,
                        confidence=conf,
                        created_at=meta.get("created_at", ""),
                        owner_or_subject=meta.get("owner_or_subject", "mave"),
                        consent_scope=meta.get("consent_scope", "public" if perm == "public" else "owner"),
                        sensitivity=meta.get("sensitivity", "public" if perm == "public" else "private"),
                        expires_at=meta.get("expiry") or meta.get("expires_at") or None,
                        permission=perm,
                        version=1,
                    )
                )
        try:
            rows = db.q(
                "SELECT id, title, category, tags, content, source, permission_level, version, "
                "namespace, confidence, owner_or_subject, consent_scope, sensitivity, expires_at, created_at "
                "FROM knowledge_docs WHERE enabled = 1"
            )
            for r in rows:
                tags = tuple(t.strip().lower() for t in (r["tags"] or "").split(",") if t.strip())
                perm = (r["permission_level"] or "public").lower()
                ns = r["namespace"] or ("public_character_knowledge" if perm == "public" else "private_owner_notes")
                body = f"# {r['title']}\n{r['content']}"
                raw_chunks.extend(
                    chunk_markdown(
                        body,
                        source=f"db:{r['id']}",
                        category=r["category"] or "general",
                        tags=tags,
                        namespace=ns,
                        confidence=(r["confidence"] or "USER_CONFIRMED").upper(),
                        created_at=r["created_at"] or "",
                        owner_or_subject=r["owner_or_subject"] or "mave",
                        consent_scope=r["consent_scope"] or ("public" if perm == "public" else "owner"),
                        sensitivity=r["sensitivity"] or ("public" if perm == "public" else "private"),
                        expires_at=r["expires_at"] or None,
                        permission=perm,
                        version=int(r["version"] or 1),
                    )
                )
        except Exception:  # noqa: BLE001 — isolated unit tests before migrations
            pass

        # Deduplicate across all sources by (namespace, chunk_hash), excluding private owner notes before public indexing
        seen: set[tuple[str, str]] = set()
        public_chunks: list[KnowledgeChunk] = []
        private_n = 0
        for c in raw_chunks:
            key = (c.namespace, c.chunk_hash)
            if key in seen:
                continue
            seen.add(key)
            if c.permission_level != "public" or c.namespace == "private_owner_notes" or c.sensitivity == "private":
                private_n += 1
                continue
            public_chunks.append(c)

        df: dict[str, int] = {}
        for c in public_chunks:
            for tok in set(c.tokens):
                df[tok] = df.get(tok, 0) + 1
        n = max(len(public_chunks), 1)
        self._idf = {tok: math.log(1.0 + (n - freq + 0.5) / (freq + 0.5)) for tok, freq in df.items()}
        self._avg_len = sum(len(c.tokens) for c in public_chunks) / n if public_chunks else 1.0
        self._chunks = public_chunks
        self._private_count = private_n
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
        allowed_namespaces: tuple[str, ...] = ("public_character_knowledge",),
        consent_scopes: tuple[str, ...] = ("public",),
        include_unverified: bool = False,
        extra_chunks: tuple[KnowledgeChunk, ...] = (),
    ) -> list[tuple[KnowledgeChunk, float]]:
        if not query or _TRIVIAL_RE.match(query):
            return []
        self.ensure_loaded()
        q_tokens = tokenize(query)
        if not q_tokens:
            return []

        now_iso = db.now()
        k1, b = 1.4, 0.75
        scored: list[tuple[KnowledgeChunk, float]] = []

        with self._lock:
            candidates = list(self._chunks) + list(extra_chunks)
            for c in candidates:
                # 1. Pre-retrieval authorization, namespace, consent, sensitivity & expiry guards
                if c.namespace not in allowed_namespaces:
                    continue
                if c.consent_scope not in consent_scopes:
                    continue
                if c.permission_level != "public" and c.namespace == "public_character_knowledge":
                    continue
                if not include_unverified and c.confidence in ("UNVERIFIED", "NOT_AVAILABLE"):
                    continue
                if _is_expired(c.expires_at, now_iso):
                    continue
                if category and c.category != category:
                    continue
                if not c.tokens:
                    continue

                tf_map: dict[str, int] = {}
                for t in c.tokens:
                    tf_map[t] = tf_map.get(t, 0) + 1
                dl = len(c.tokens)
                score = 0.0
                matched_toks: list[str] = []
                for qt in set(q_tokens):
                    tf = tf_map.get(qt, 0)
                    if tf == 0:
                        continue
                    matched_toks.append(qt)
                    idf = self._idf.get(qt, 1.0)
                    score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / max(self._avg_len, 1.0))))
                unique_q = set(q_tokens)
                topic_matches = [t for t in matched_toks if t not in _ENTITY_ONLY_TOKENS]
                if len(unique_q) >= 3 and not topic_matches and "who" not in unique_q and "identity" not in unique_q:
                    continue
                score *= CONFIDENCE_WEIGHT.get(c.confidence, 1.0)
                if score >= min_score:
                    scored.append((c, round(score, 3)))

        scored.sort(key=lambda item: item[1], reverse=True)
        return scored[:top_k]

    def status(self) -> dict:
        self.ensure_loaded()
        with self._lock:
            cats: dict[str, int] = {}
            namespaces: dict[str, int] = {"private_owner_notes": self._private_count}
            confidences: dict[str, int] = {}
            for c in self._chunks:
                cats[c.category] = cats.get(c.category, 0) + 1
                namespaces[c.namespace] = namespaces.get(c.namespace, 0) + 1
                confidences[c.confidence] = confidences.get(c.confidence, 0) + 1
            return {
                "indexedChunks": len(self._chunks),
                "categories": cats,
                "namespaces": namespaces,
                "confidences": confidences,
            }


_index = RagIndex()


def retrieve(
    query: str,
    *,
    top_k: int = 3,
    category: str | None = None,
    min_score: float = 0.8,
    allowed_namespaces: tuple[str, ...] = ("public_character_knowledge",),
    consent_scopes: tuple[str, ...] = ("public",),
    include_unverified: bool = False,
    extra_chunks: tuple[KnowledgeChunk, ...] = (),
) -> list[dict]:
    """Return top relevant pre-authorized knowledge chunks formatted for prompt injection-safe grounding."""
    hits = _index.retrieve(
        query,
        top_k=top_k,
        category=category,
        min_score=min_score,
        allowed_namespaces=allowed_namespaces,
        consent_scopes=consent_scopes,
        include_unverified=include_unverified,
        extra_chunks=extra_chunks,
    )
    return [format_hit(chunk, score) for chunk, score in hits]


def ensure_loaded() -> None:
    _index.ensure_loaded()


def reindex() -> int:
    return _index.reindex()


def status() -> dict:
    return _index.status()


def list_docs() -> list[dict]:
    rows = db.q(
        "SELECT id, title, category, tags, content, source, permission_level, version, enabled, "
        "namespace, confidence, owner_or_subject, consent_scope, sensitivity, expires_at, created_at, updated_at "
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
            "namespace": r["namespace"],
            "confidence": r["confidence"],
            "ownerOrSubject": r["owner_or_subject"],
            "consentScope": r["consent_scope"],
            "sensitivity": r["sensitivity"],
            "expiresAt": r["expires_at"],
            "version": r["version"],
            "enabled": bool(r["enabled"]),
            "createdAt": r["created_at"],
            "updatedAt": r["updated_at"],
        }
        for r in rows
    ]


def add_doc(
    *,
    title: str,
    category: str,
    tags: str,
    content: str,
    source: str = "owner",
    permission_level: str = "public",
    namespace: str | None = None,
    confidence: str = "USER_CONFIRMED",
    owner_or_subject: str = "mave",
    consent_scope: str | None = None,
    sensitivity: str | None = None,
    expires_at: str | None = None,
) -> int:
    perm = (permission_level or "public").lower()
    ns = namespace or ("public_character_knowledge" if perm == "public" else "private_owner_notes")
    if ns == "private_owner_notes":
        perm = "admin"
    conf = confidence.upper() if confidence and confidence.upper() in CONFIDENCE_LEVELS else "USER_CONFIRMED"
    cscope = consent_scope or ("public" if ns == "public_character_knowledge" and perm == "public" else "owner")
    sens = sensitivity or ("public" if ns == "public_character_knowledge" and perm == "public" else "private")
    clean_title = title.strip()
    clean_content = content.strip()
    chash = _hash_text(ns, f"{clean_title}\n{clean_content}")

    existing = db.q(
        "SELECT id FROM knowledge_docs WHERE namespace = ? AND content_hash = ? LIMIT 1",
        (ns, chash),
    )
    if existing:
        return int(existing[0]["id"])

    now = db.now()
    did = db.x(
        "INSERT INTO knowledge_docs "
        "(title, category, tags, content, source, permission_level, version, enabled, "
        "namespace, confidence, owner_or_subject, consent_scope, sensitivity, expires_at, content_hash, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            clean_title,
            category.strip() or "general",
            tags.strip(),
            clean_content,
            source.strip() or "owner",
            perm,
            1,
            1,
            ns,
            conf,
            owner_or_subject.strip() or "mave",
            cscope,
            sens,
            expires_at.strip() if expires_at else None,
            chash,
            now,
            now,
        ),
    )
    _index.reindex()
    return did


def delete_doc(doc_id: int) -> bool:
    ok = bool(db.x("DELETE FROM knowledge_docs WHERE id = ?", (doc_id,)))
    if ok:
        _index.reindex()
    return ok
