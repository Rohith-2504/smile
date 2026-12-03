"""Copy Smile's data from one MySQL database to another (e.g. local XAMPP → the cloud MySQL the live site uses).

    python -m app.copy_db                     # dry run: shows what would be copied
    python -m app.copy_db --apply             # copy

Source: DATABASE_URL (backend/.env). Target: CLOUD_DATABASE_URL (backend/.env — keep it out of git and chat).
Both databases must already have Smile's tables (the backend creates them on start).

What happens per table:
- thoughts: the target gets exactly the source's set (it only has the starter set otherwise).
- settings: the source's values overwrite the target's.
- tables keyed by text ids (visitors, conversations, conversation logs): added; rows that already exist are kept.
- tables with numeric ids: rows are added (new ids), unless other tables point at those ids — then the ids are kept.
- skipped: schema_migrations and the local-only owner sign-in tables (admin, sessions, recovery codes, IP allowlist).
It records the copy in the target's settings and refuses to run twice unless --force.
"""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from .db import _connect_mysql

SKIP = {"schema_migrations", "admin", "admin_sessions", "admin_recovery_codes", "admin_allowlist"}
MARKER = "migration.copied_from_local"


def _env(name: str) -> str:
    if os.environ.get(name):
        return os.environ[name].strip()
    env = Path(__file__).resolve().parents[1] / ".env"
    if env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith(f"{name}="):
                return line.split("=", 1)[1].strip()
    return ""


def _tables(cur) -> list[str]:
    cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE'")
    return sorted(r[0] for r in cur.fetchall())


def _columns(cur, table: str) -> list[tuple[str, str, str]]:
    """(name, column_key, extra) in table order."""
    cur.execute(
        "SELECT column_name, column_key, extra FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = %s "
        "ORDER BY ordinal_position",
        (table,),
    )
    return [(r[0], r[1], r[2]) for r in cur.fetchall()]


def _referenced_tables(cur) -> set[str]:
    cur.execute(
        "SELECT DISTINCT referenced_table_name FROM information_schema.key_column_usage "
        "WHERE table_schema = DATABASE() AND referenced_table_name IS NOT NULL"
    )
    return {r[0] for r in cur.fetchall()}


def _order(tables: list[str], cur) -> list[str]:
    """Parents before children (foreign keys)."""
    cur.execute(
        "SELECT table_name, referenced_table_name FROM information_schema.key_column_usage "
        "WHERE table_schema = DATABASE() AND referenced_table_name IS NOT NULL"
    )
    deps: dict[str, set[str]] = {t: set() for t in tables}
    for child, parent in cur.fetchall():
        if child in deps and parent in deps and child != parent:
            deps[child].add(parent)
    out: list[str] = []
    while deps:
        ready = sorted(t for t, d in deps.items() if not (d - set(out)))
        if not ready:  # cycle: just take the rest
            ready = sorted(deps)
        for t in ready:
            out.append(t)
            deps.pop(t)
    return out


def copy(source_url: str, target_url: str, apply: bool, force: bool = False, out=print) -> dict[str, int]:
    src, dst = _connect_mysql(source_url), _connect_mysql(target_url)
    s, d = src.cursor(), dst.cursor()
    d.execute("SELECT value FROM settings WHERE `key` = %s", (MARKER,))
    done = d.fetchone()
    if done and not force:
        raise SystemExit(f"The target already has a copy from {done[0]}. Run with --force to copy again (adds the logs again).")
    tables = [t for t in _order(_tables(s), s) if t not in SKIP and t in set(_tables(d))]
    referenced = _referenced_tables(s)
    copied: dict[str, int] = {}
    if apply:
        d.execute("SET FOREIGN_KEY_CHECKS = 0")
        dst.begin()
    try:
        for t in tables:
            src_cols = _columns(s, t)
            dst_names = {c[0] for c in _columns(d, t)}
            cols = [c for c in src_cols if c[0] in dst_names]
            auto_id = [c[0] for c in cols if "auto_increment" in c[2]]
            if t == "thoughts":
                strategy, use = "replace all", cols
            elif t == "settings":
                strategy, use = "overwrite", cols
            elif auto_id and t not in referenced:
                strategy, use = "add (new ids)", [c for c in cols if c[0] not in auto_id]
            else:
                strategy, use = "add (keep existing)", cols
            names = [c[0] for c in use]
            s.execute(f"SELECT {', '.join(f'`{n}`' for n in names)} FROM `{t}`")
            rows = s.fetchall()
            copied[t] = len(rows)
            out(f"  {t:30} {len(rows):6} rows  · {strategy}")
            if not apply or not rows:
                continue
            col_sql = ", ".join(f"`{n}`" for n in names)
            ph = ", ".join(["%s"] * len(names))
            if t == "thoughts":
                d.execute("DELETE FROM `thoughts`")
                sql = f"INSERT INTO `{t}` ({col_sql}) VALUES ({ph})"
            elif t == "settings":
                upd = ", ".join(f"`{n}` = VALUES(`{n}`)" for n in names if n != "key")
                sql = f"INSERT INTO `{t}` ({col_sql}) VALUES ({ph}) ON DUPLICATE KEY UPDATE {upd}"
            elif strategy == "add (new ids)":
                sql = f"INSERT INTO `{t}` ({col_sql}) VALUES ({ph})"
            else:
                sql = f"INSERT IGNORE INTO `{t}` ({col_sql}) VALUES ({ph})"
            for i in range(0, len(rows), 200):
                d.executemany(sql, rows[i : i + 200])
        if apply:
            now = datetime.now(timezone.utc).isoformat(timespec="seconds")
            d.execute(
                "INSERT INTO settings (`key`, value, updated_at) VALUES (%s, %s, %s) ON DUPLICATE KEY UPDATE value = VALUES(value), updated_at = VALUES(updated_at)",
                (MARKER, now, now),
            )
            dst.commit()
    except Exception:
        if apply:
            dst.rollback()
        raise
    finally:
        if apply:
            d.execute("SET FOREIGN_KEY_CHECKS = 1")
        src.close()
        dst.close()
    return copied


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python -m app.copy_db", description=__doc__.splitlines()[0])
    p.add_argument("--apply", action="store_true", help="really copy (default: dry run)")
    p.add_argument("--force", action="store_true", help="copy again even though a copy was already made")
    a = p.parse_args(argv)
    source, target = _env("DATABASE_URL"), _env("CLOUD_DATABASE_URL")
    if not source.startswith("mysql") or not target.startswith("mysql"):
        sys.exit("Both DATABASE_URL (source) and CLOUD_DATABASE_URL (target) must be mysql:// links in backend/.env.")
    if source == target:
        sys.exit("Source and target are the same database.")
    print(("Copying" if a.apply else "Dry run — nothing is written. Would copy") + " these tables:")
    n = copy(source, target, a.apply, a.force)
    print(f"\n{'Copied' if a.apply else 'Would copy'} {sum(n.values())} rows in {len(n)} tables.")


if __name__ == "__main__":
    main()
