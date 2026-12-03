"""SQL must run on SQLite (tests), PostgreSQL and MySQL (production). MySQL rejects a subquery in FROM without an
alias, and the 503 handler must only cover real connection problems, not bad queries."""
import re
from pathlib import Path

import pymysql

from app.main import _is_connection_error

APP = Path(__file__).resolve().parents[1] / "app"


def test_every_subquery_in_from_has_an_alias():
    bad = []
    for f in APP.rglob("*.py"):
        text = f.read_text(encoding="utf-8")
        for m in re.finditer(r"FROM \((SELECT[^()]*(?:\([^()]*\)[^()]*)*)\)(\s*\w*)", text, re.I):
            alias = m.group(2).strip()
            if not alias or alias.upper() in ("WHERE", "GROUP", "ORDER", "LIMIT", "JOIN"):
                bad.append(f"{f.name}: {m.group(0)[:80]}")
    assert not bad, bad


def test_only_connection_errors_are_503():
    assert _is_connection_error(pymysql.err.OperationalError(2003, "Can't connect"))
    assert _is_connection_error(pymysql.err.OperationalError(1045, "Access denied"))
    assert not _is_connection_error(pymysql.err.OperationalError(1248, "Every derived table must have its own alias"))
    assert not _is_connection_error(pymysql.err.ProgrammingError(1146, "Table doesn't exist"))
    assert not _is_connection_error(ValueError("x"))
