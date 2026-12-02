"""SQLite storage (local prototype; the schema is portable to PostgreSQL). Versioned SQL migrations in app/migrations."""
from __future__ import annotations

import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

from .config import settings

_MIGRATIONS = Path(__file__).resolve().parent / "migrations"
_lock = threading.RLock()
_conn: sqlite3.Connection | None = None


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect(path: Path | None = None) -> sqlite3.Connection:
    """Open (once) and migrate the database."""
    global _conn
    with _lock:
        if _conn is None:
            p = Path(path or settings.db_path)
            p.parent.mkdir(parents=True, exist_ok=True)
            _conn = sqlite3.connect(p, check_same_thread=False, isolation_level=None)
            _conn.row_factory = sqlite3.Row
            _conn.execute("PRAGMA foreign_keys = ON")
            _conn.execute("PRAGMA journal_mode = WAL")
            migrate(_conn)
            from .services.thoughts import seed_if_empty  # first-run content (needs the schema, so after migrate)

            seed_if_empty()
        return _conn


def reset_for_tests(path: Path) -> sqlite3.Connection:
    global _conn
    with _lock:
        if _conn is not None:
            _conn.close()
        _conn = None
        return connect(path)


def migrate(conn: sqlite3.Connection) -> list[str]:
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)")
    done = {r[0] for r in conn.execute("SELECT version FROM schema_migrations")}
    applied = []
    for f in sorted(_MIGRATIONS.glob("*.sql")):
        if f.stem in done:
            continue
        conn.executescript("BEGIN;\n" + f.read_text(encoding="utf-8") + "\nCOMMIT;")
        conn.execute("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", (f.stem, now()))
        applied.append(f.stem)
    return applied


def q(sql: str, params: tuple | list = ()) -> list[sqlite3.Row]:
    with _lock:
        return list(connect().execute(sql, params))


def x(sql: str, params: tuple | list = ()) -> int:
    """Execute a write. INSERT → the new row id; UPDATE/DELETE → the number of rows affected.
    (sqlite3 sets cursor.lastrowid after every statement, so it can't be used to tell the two apart.)"""
    with _lock:
        cur = connect().execute(sql, params)
        return cur.lastrowid if sql.lstrip()[:6].upper() == "INSERT" else cur.rowcount
