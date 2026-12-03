"""Privacy-safe authorized relationship archive handling (`relationship_archive` namespace).

CRITICAL PRIVACY RULE:
Entering a visitor's name (such as "Anitha") NEVER authenticates that person and NEVER unlocks
private messages, imported exports, transcripts, audio notes, or owner-only notes.

An archive can ONLY be accessed in a chat session when ALL three checks hold:
1. Owner explicitly enabled an authorized archive record with `permission_confirmed = True`, curated minimal summary,
   non-expired window, and generated a strong hashed access token.
2. The visitor holds that exact valid token in the request (NEVER inferred from visitor name).
3. That specific visitor (`visitor_id`) explicitly opted in via `/api/archive-consent` after seeing the transparent notice.
"""
from __future__ import annotations

import hashlib
import secrets

from .. import db
from .rag import KnowledgeChunk, chunk_markdown


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()


def create_archive(
    *,
    subject_key: str,
    source_label: str,
    source_type: str,
    date_range: str,
    permission_confirmed: bool,
    curated_summary: str,
    visitor_notice: str,
    expires_at: str | None = None,
) -> tuple[int, str]:
    if not permission_confirmed:
        raise ValueError("Participant permission confirmation is required before importing archive material.")
    raw_token = f"arc_{secrets.token_urlsafe(18)}"
    tok_hash = _hash_token(raw_token)
    now = db.now()
    aid = db.x(
        "INSERT INTO authorized_archives "
        "(namespace, subject_key, source_label, source_type, date_range, permission_confirmed, "
        "curated_summary, visitor_notice, access_token_hash, consent_scope, enabled, expires_at, created_at, updated_at) "
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            "relationship_archive",
            subject_key.strip().lower() or "anitha",
            source_label.strip(),
            source_type.strip() or "curated_summary",
            date_range.strip(),
            1,
            curated_summary.strip(),
            visitor_notice.strip()
            or "Curated summary from an authorized conversation export is available only with your consent.",
            tok_hash,
            "authorized_archive",
            1,
            expires_at.strip() if expires_at else None,
            now,
            now,
        ),
    )
    return aid, raw_token


def list_archives() -> list[dict]:
    rows = db.q(
        "SELECT id, subject_key, source_label, source_type, date_range, permission_confirmed, "
        "curated_summary, visitor_notice, consent_scope, enabled, expires_at, revoked_at, created_at, updated_at "
        "FROM authorized_archives ORDER BY id DESC"
    )
    return [
        {
            "id": int(r["id"]),
            "subjectKey": r["subject_key"],
            "sourceLabel": r["source_label"],
            "sourceType": r["source_type"],
            "dateRange": r["date_range"],
            "permissionConfirmed": bool(r["permission_confirmed"]),
            "curatedSummary": r["curated_summary"],
            "visitorNotice": r["visitor_notice"],
            "consentScope": r["consent_scope"],
            "enabled": bool(r["enabled"]),
            "expiresAt": r["expires_at"],
            "revokedAt": r["revoked_at"],
            "createdAt": r["created_at"],
            "updatedAt": r["updated_at"],
        }
        for r in rows
    ]


def revoke_archive(archive_id: int) -> bool:
    now = db.now()
    ok = bool(
        db.x(
            "UPDATE authorized_archives SET enabled = 0, revoked_at = ?, updated_at = ? WHERE id = ?",
            (now, now, archive_id),
        )
    )
    if ok:
        db.x("UPDATE visitor_archive_grants SET consented = 0, revoked_at = ? WHERE archive_id = ?", (now, archive_id))
    return ok


def delete_archive(archive_id: int) -> bool:
    db.x("DELETE FROM visitor_archive_grants WHERE archive_id = ?", (archive_id,))
    return bool(db.x("DELETE FROM authorized_archives WHERE id = ?", (archive_id,)))


def verify_token(raw_token: str | None) -> dict | None:
    if not raw_token or len(raw_token.strip()) < 12:
        return None
    tok_hash = _hash_token(raw_token)
    rows = db.q(
        "SELECT id, subject_key, source_label, source_type, date_range, permission_confirmed, "
        "curated_summary, visitor_notice, consent_scope, enabled, expires_at, revoked_at, created_at "
        "FROM authorized_archives WHERE access_token_hash = ? LIMIT 1",
        (tok_hash,),
    )
    if not rows:
        return None
    r = rows[0]
    now = db.now()
    if not r["enabled"] or not r["permission_confirmed"] or r["revoked_at"]:
        return None
    if r["expires_at"] and r["expires_at"] <= now:
        return None
    return dict(r)


def visitor_grant_state(vid: str | None, archive_id: int) -> bool:
    if not vid:
        return False
    rows = db.q(
        "SELECT consented, revoked_at FROM visitor_archive_grants WHERE visitor_id = ? AND archive_id = ? LIMIT 1",
        (vid, archive_id),
    )
    return bool(rows and rows[0]["consented"] and not rows[0]["revoked_at"])


def set_visitor_grant(vid: str, archive_id: int, consented: bool) -> bool:
    now = db.now()
    existing = db.q(
        "SELECT id FROM visitor_archive_grants WHERE visitor_id = ? AND archive_id = ? LIMIT 1",
        (vid, archive_id),
    )
    if consented:
        if existing:
            db.x(
                "UPDATE visitor_archive_grants SET consented = 1, granted_at = ?, revoked_at = NULL WHERE id = ?",
                (now, existing[0]["id"]),
            )
        else:
            db.x(
                "INSERT INTO visitor_archive_grants (visitor_id, archive_id, consented, granted_at) VALUES (?,?,?,?)",
                (vid, archive_id, 1, now),
            )
    else:
        if existing:
            db.x(
                "UPDATE visitor_archive_grants SET consented = 0, revoked_at = ? WHERE id = ?",
                (now, existing[0]["id"]),
            )
        else:
            db.x(
                "INSERT INTO visitor_archive_grants (visitor_id, archive_id, consented, revoked_at) VALUES (?,?,?,?)",
                (vid, archive_id, 0, now),
            )
    return consented


def resolve_authorized_chunks(vid: str | None, raw_token: str | None) -> tuple[tuple[KnowledgeChunk, ...], dict | None]:
    """Never inspects visitor name. Requires verified archive token + explicit visitor consent."""
    arc = verify_token(raw_token)
    if not arc:
        return (), None
    meta = {
        "archiveId": int(arc["id"]),
        "subjectKey": arc["subject_key"],
        "sourceLabel": arc["source_label"],
        "dateRange": arc["date_range"],
        "visitorNotice": arc["visitor_notice"],
        "consented": visitor_grant_state(vid, int(arc["id"])),
    }
    if not meta["consented"]:
        return (), meta
    chunks = chunk_markdown(
        f"# Authorized Curated Context ({arc['source_label']})\n{arc['curated_summary']}",
        source=f"archive:{arc['id']}:{arc['source_label']}",
        category="authorized_archive",
        tags=(arc["subject_key"], "curated"),
        namespace="relationship_archive",
        confidence="USER_CONFIRMED",
        created_at=arc["created_at"],
        owner_or_subject=arc["subject_key"],
        consent_scope=arc["consent_scope"] or "authorized_archive",
        sensitivity="restricted",
        expires_at=arc["expires_at"],
        permission="public",
        version=1,
    )
    return tuple(chunks), meta
