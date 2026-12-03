"""Storage: SQLite locally (a file, zero setup) or PostgreSQL in production (e.g. Supabase) when a database URL is set.

The app talks to the database only through `q` (read rows), `x` (write) and `connect` (open + migrate).
SQL is written with `?` placeholders; for PostgreSQL it is translated to `%s`. The few SQLite-specific
expressions have portable helpers here (`jtext`, `jnum`). Versioned migrations: app/migrations (SQLite)
and app/migrations_pg (PostgreSQL) — the same versions, one file per dialect.
"""
from __future__ import annotations

import functools
import os
import re
import sqlite3
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import settings

_HERE = Path(__file__).resolve().parent
_MIGRATIONS = {"sqlite": _HERE / "migrations", "postgres": _HERE / "migrations_pg", "mysql": _HERE / "migrations_mysql"}
_lock = threading.RLock()
_conn: Any = None
dialect = "sqlite"
_serial_tables: set[str] = set()


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# ---------------------------------------------------------------- rows (same behaviour on both databases)
class Row:
    """Like sqlite3.Row: row["name"], row[0], dict(row), tuple(row)."""

    __slots__ = ("_cols", "_vals")

    def __init__(self, cols: list[str], vals: tuple):
        self._cols, self._vals = cols, tuple(vals)

    def keys(self) -> list[str]:
        return list(self._cols)

    def __getitem__(self, k: int | str | slice) -> Any:
        if isinstance(k, (int, slice)):
            return self._vals[k]
        try:
            return self._vals[self._cols.index(k)]
        except ValueError:
            raise IndexError(f"No item with that key: {k}") from None

    def __iter__(self):
        return iter(self._vals)

    def __len__(self) -> int:
        return len(self._vals)

    def __eq__(self, other: object) -> bool:
        return isinstance(other, Row) and self._cols == other._cols and self._vals == other._vals

    def __repr__(self) -> str:
        return f"Row({dict(zip(self._cols, self._vals))!r})"


# ---------------------------------------------------------------- portable SQL helpers
def jtext(col: str, key: str) -> str:
    """A JSON field as a value for grouping / display (SQLite: its native type; PostgreSQL/MySQL: text)."""
    assert re.fullmatch(r"[a-z_]+", col) and re.fullmatch(r"[A-Za-z0-9_]+", key)
    if dialect == "postgres":
        return f"(({col})::jsonb ->> '{key}')"
    if dialect == "mysql":
        return f"JSON_UNQUOTE(JSON_EXTRACT({col}, '$.{key}'))"
    return f"json_extract({col}, '$.{key}')"


def jnum(col: str, key: str) -> str:
    """A JSON number or boolean as a number (true → 1, false → 0), comparable with = 0 / = 1 on all databases."""
    assert re.fullmatch(r"[a-z_]+", col) and re.fullmatch(r"[A-Za-z0-9_]+", key)
    if dialect == "postgres":
        j = f"(({col})::jsonb -> '{key}')"
        return (
            f"(CASE jsonb_typeof({j}) WHEN 'boolean' THEN (CASE WHEN ({j})::text = 'true' THEN 1.0 ELSE 0.0 END)"
            f" WHEN 'number' THEN (({j})::text)::float8 END)"
        )
    if dialect == "mysql":
        j = f"JSON_EXTRACT({col}, '$.{key}')"
        return (
            f"(CASE JSON_TYPE({j}) WHEN 'BOOLEAN' THEN IF({j} = CAST('true' AS JSON), 1.0, 0.0)"
            f" ELSE CAST(JSON_UNQUOTE({j}) AS DOUBLE) END)"
        )
    return f"json_extract({col}, '$.{key}')"


@functools.lru_cache(maxsize=512)
def _pg_sql(sql: str, has_params: bool) -> str:
    """`?` → `%s` outside string literals; a literal `%` → `%%` when parameters are passed."""
    out, quote = [], False
    for ch in sql:
        if ch == "'":
            quote = not quote
            out.append(ch)
        elif ch == "?" and not quote:
            out.append("%s")
        elif ch == "%" and has_params:
            out.append("%%")
        else:
            out.append(ch)
    return "".join(out)


def _pg_params(params: tuple | list) -> tuple | None:
    if not params:
        return None
    # SQLite stores booleans as 0/1 INTEGER columns; keep that on PostgreSQL too
    return tuple(int(p) if isinstance(p, bool) else p for p in params)


_INSERT_TABLE = re.compile(r"^\s*INSERT\s+INTO\s+([A-Za-z_][A-Za-z0-9_]*)", re.I)


# ---------------------------------------------------------------- connection
def database_url() -> str:
    return settings.database_url


def _normalize_pg_url(url: str) -> str:
    """Percent-encode special characters in the password (like @, #, /, [, ]) if unencoded."""
    if "://" not in url or "@" not in url:
        return url
    scheme, rest = url.split("://", 1)
    creds, hostpart = rest.rsplit("@", 1)
    if ":" in creds:
        from urllib.parse import quote, unquote

        user, pw = creds.split(":", 1)
        pw_enc = quote(unquote(pw), safe="")
        return f"{scheme}://{user}:{pw_enc}@{hostpart}"
    return url


_ON_CONFLICT_RE = re.compile(r"\s+ON\s+CONFLICT\s*\([^)]+\)\s+DO\s+UPDATE\s+SET\s+(.+)$", re.I | re.S)


@functools.lru_cache(maxsize=512)
def _mysql_sql(sql: str, has_params: bool) -> str:
    """Translate SQLite-style SQL (`?`, `ON CONFLICT ... DO UPDATE`, `settings.key`) to MySQL."""
    s = _pg_sql(sql, has_params)
    m = _ON_CONFLICT_RE.search(s)
    if m:
        assigns = re.sub(r"\bexcluded\.([A-Za-z_][A-Za-z0-9_]*)", r"VALUES(\1)", m.group(1))
        s = s[: m.start()] + " ON DUPLICATE KEY UPDATE " + assigns
    if re.search(r"\bsettings\b", s, re.I):
        # Backtick reserved column name `key` outside single quotes when querying `settings`
        parts = s.split("'")
        for i in range(0, len(parts), 2):
            parts[i] = re.sub(r"\bkey\b", "`key`", parts[i])
        s = "'".join(parts)
    return s


def _connect_mysql(url: str):
    from urllib.parse import unquote, urlparse

    import pymysql

    norm = url.replace("mysql+pymysql://", "mysql://", 1)
    u = urlparse(norm)
    return pymysql.connect(
        host=u.hostname or "127.0.0.1",
        port=u.port or 3306,
        user=unquote(u.username or "root"),
        password=unquote(u.password or ""),
        database=(u.path or "/smile").lstrip("/") or "smile",
        charset="utf8mb4",
        autocommit=True,
        connect_timeout=8,
        ssl=mysql_ssl(norm),
    )


_LOCAL_HOSTS = {"127.0.0.1", "localhost", "::1", ""}


def mysql_ssl(url: str):
    """TLS for MySQL. Cloud MySQL (Aiven, TiDB Cloud …) requires it; a local XAMPP doesn't use it.

    The link's ssl-mode decides (as in MySQL's own tools):
      DISABLED          plain connection
      REQUIRED          encrypted, certificate not checked (Aiven's links say this)
      VERIFY_CA         encrypted + certificate checked against the CA
      VERIFY_IDENTITY   encrypted + certificate + host name checked
    Without ssl-mode: VERIFY_IDENTITY for remote hosts (the system's trusted CAs), DISABLED for this machine.
    The provider's CA certificate can be given as PEM text in SMILE_DB_SSL_CA (e.g. Aiven's ca.pem)."""
    import ssl
    from urllib.parse import parse_qs, urlparse

    u = urlparse(url)
    q = {k.lower().replace("_", "-"): v[-1] for k, v in parse_qs(u.query).items()}
    mode = (q.get("ssl-mode") or q.get("sslmode") or "").upper().replace("-", "_")
    if not mode and q.get("ssl", "").lower() in ("true", "1", "on", "required"):
        mode = "REQUIRED"
    if not mode:
        mode = "DISABLED" if (u.hostname or "") in _LOCAL_HOSTS else "VERIFY_IDENTITY"
    if mode in ("DISABLED", "DISABLE", "FALSE"):
        return None
    ca_pem = os.environ.get("SMILE_DB_SSL_CA", "").strip()
    ctx = ssl.create_default_context(cadata=ca_pem or None)
    if mode in ("REQUIRED", "REQUIRE", "PREFERRED", "PREFER"):
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
    elif mode == "VERIFY_CA":
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_REQUIRED
    # VERIFY_IDENTITY: the default context already checks the certificate and the host name
    return ctx


def _connect_postgres(url: str):
    import psycopg  # imported only when a PostgreSQL URL is configured
    from psycopg.types.numeric import FloatLoader

    url = _normalize_pg_url(url)

    def row_factory(cur):
        cols = [c.name for c in cur.description] if cur.description else []
        return lambda values: Row(cols, values)

    conn = psycopg.connect(
        url,
        autocommit=True,
        prepare_threshold=None,  # poolers in transaction mode (Supabase, port 6543) don't keep prepared statements
        connect_timeout=8,
        row_factory=row_factory,
    )
    conn.adapters.register_loader("numeric", FloatLoader)  # sums/averages as floats, like SQLite (not Decimal)
    return conn


class DatabaseUnavailable(RuntimeError):
    """The database couldn't be reached recently; callers fall back instead of waiting on it again."""


# After a failed PostgreSQL connection, don't try again for a while: every attempt costs a slow timeout, and repeated
# failed logins make poolers (e.g. Supabase) block the project for several minutes.
CONNECT_BACKOFF_SECONDS = 30.0
_failed_at: float | None = None


def available() -> bool:
    """False while backing off after a failed connection."""
    return _failed_at is None or time.monotonic() - _failed_at >= CONNECT_BACKOFF_SECONDS


def connect(path: Path | None = None):
    """Open (once) and migrate the database."""
    global _conn, dialect, _failed_at
    with _lock:
        if _conn is None:
            url = database_url() if path is None else ""
            if url:
                is_mysql = url.startswith(("mysql://", "mysql+pymysql://"))
                dialect = "mysql" if is_mysql else "postgres"
                if not available():
                    raise DatabaseUnavailable("database unreachable (backing off)")
                try:
                    if is_mysql:
                        conn = _connect_mysql(url)
                        _conn = conn
                        migrate(conn)
                        from .services.thoughts import seed_if_empty

                        seed_if_empty()
                    else:
                        conn = _connect_postgres(url)
                        _conn = conn
                        with conn.transaction():
                            # one instance migrates at a time (several serverless instances may start together)
                            conn.execute("SELECT pg_advisory_xact_lock(724153)")
                            migrate(conn)
                            _load_serial_tables()
                            from .services.thoughts import seed_if_empty

                            seed_if_empty()
                except Exception as e:
                    _failed_at = time.monotonic()
                    if _conn is not None:
                        try:
                            _conn.close()
                        except Exception:  # noqa: BLE001
                            pass
                    _conn = None
                    # one clear error type for "no database" (wrong password, unreachable host, missing driver …)
                    raise DatabaseUnavailable(f"{type(e).__name__}: {str(e)[:200]}") from e
                _failed_at = None
            else:
                dialect = "sqlite"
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


def _load_serial_tables() -> None:
    _serial_tables.clear()
    for r in _conn.execute(
        "SELECT table_name FROM information_schema.columns WHERE table_schema = current_schema() "
        "AND column_name = 'id' AND (is_identity = 'YES' OR column_default LIKE 'nextval%')"
    ):
        _serial_tables.add(r[0])


def close() -> None:
    global _conn
    with _lock:
        if _conn is not None:
            try:
                _conn.close()
            finally:
                _conn = None


def reset_for_tests(path: Path):
    """Fresh database for a test. With SMILE_TEST_DATABASE_URL set, the whole suite runs on PostgreSQL instead."""
    with _lock:
        close()
        test_url = os.environ.get("SMILE_TEST_DATABASE_URL", "")
        if test_url:
            c = _connect_postgres(test_url)
            c.execute("DROP SCHEMA IF EXISTS public CASCADE")
            c.execute("CREATE SCHEMA public")
            c.close()
            object.__setattr__(settings, "database_url", test_url)
            return connect()
        if settings.database_url:
            object.__setattr__(settings, "database_url", "")
        return connect(path)


def migrate(conn) -> list[str]:
    if dialect == "mysql":
        with conn.cursor() as cur:
            cur.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(191) PRIMARY KEY, applied_at VARCHAR(64) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4")
            cur.execute("SELECT version FROM schema_migrations")
            done = {r[0] for r in cur.fetchall()}
        applied = []
        for f in sorted(_MIGRATIONS[dialect].glob("*.sql")):
            if f.stem in done:
                continue
            sql = f.read_text(encoding="utf-8")
            with conn.cursor() as cur:
                for stmt in (s.strip() for s in sql.split(";") if s.strip()):
                    cur.execute(stmt)
                cur.execute("INSERT INTO schema_migrations (version, applied_at) VALUES (%s, %s)", (f.stem, now()))
            applied.append(f.stem)
        return applied
    conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)")
    done = {r[0] for r in conn.execute("SELECT version FROM schema_migrations")}
    applied = []
    for f in sorted(_MIGRATIONS[dialect].glob("*.sql")):
        if f.stem in done:
            continue
        sql = f.read_text(encoding="utf-8")
        if dialect == "postgres":
            conn.execute(sql)  # already inside the caller's transaction
            conn.execute("INSERT INTO schema_migrations (version, applied_at) VALUES (%s, %s)", (f.stem, now()))
        else:
            conn.executescript("BEGIN;\n" + sql + "\nCOMMIT;")
            conn.execute("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", (f.stem, now()))
        applied.append(f.stem)
    return applied


# ---------------------------------------------------------------- queries
def _run(sql: str, params: tuple | list):
    """Execute on the current connection; on PostgreSQL/MySQL reconnect once if the connection was dropped."""
    global _conn
    conn = connect()
    if dialect == "sqlite":
        return conn.execute(sql, params)
    if dialect == "mysql":
        import pymysql

        msql = _mysql_sql(sql, bool(params))
        mparams = _pg_params(params)
        for attempt in (1, 2):
            try:
                cur = conn.cursor()
                cur.execute(msql, mparams)
                return cur
            except pymysql.OperationalError:
                if attempt == 2:
                    raise
                _conn = None
                conn = connect()
    import psycopg

    for attempt in (1, 2):
        try:
            return conn.execute(_pg_sql(sql, bool(params)), _pg_params(params))
        except psycopg.OperationalError:
            if attempt == 2 or not conn.closed:
                raise
            _conn = None  # dropped by the server / pooler (idle timeout): open a new one and retry
            conn = connect()


def q(sql: str, params: tuple | list = ()) -> list:
    with _lock:
        cur = _run(sql, params)
        if dialect == "postgres":
            return cur.fetchall() if cur.description else []
        if dialect == "mysql":
            if not cur.description:
                cur.close()
                return []
            cols = [c[0] for c in cur.description]
            rows = [Row(cols, r) for r in cur.fetchall()]
            cur.close()
            return rows
        return list(cur)


def x(sql: str, params: tuple | list = ()) -> int:
    """Execute a write. INSERT → the new row id; UPDATE/DELETE → the number of rows affected.
    (sqlite3 sets cursor.lastrowid after every statement, so it can't be used to tell the two apart.)"""
    with _lock:
        is_insert = sql.lstrip()[:6].upper() == "INSERT"
        if dialect == "postgres":
            m = _INSERT_TABLE.match(sql)
            if is_insert and m and m.group(1) in _serial_tables and "RETURNING" not in sql.upper():
                cur = _run(sql.rstrip().rstrip(";") + " RETURNING id", params)
                row = cur.fetchone()
                return row[0] if row else 0
            return _run(sql, params).rowcount
        cur = _run(sql, params)
        out = cur.lastrowid if is_insert else cur.rowcount
        if dialect == "mysql":
            cur.close()
        return out


def size_bytes() -> int | None:
    """Size of the database (for the owner dashboard)."""
    if dialect == "postgres":
        return int(q("SELECT pg_database_size(current_database())")[0][0])
    if dialect == "mysql":
        r = q("SELECT COALESCE(SUM(data_length + index_length), 0) AS b FROM information_schema.tables WHERE table_schema = DATABASE()")
        return int(r[0][0]) if r else 0
    try:
        return os.path.getsize(settings.db_path)
    except OSError:
        return None
