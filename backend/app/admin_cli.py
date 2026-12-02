"""Owner administration from the server itself — the trusted path that always works, even if you're locked out of /me.

    python -m app.admin_cli init --allow-local        first-time setup: password, authenticator, recovery codes
    python -m app.admin_cli status                    account, lockout, allowlist, sessions
    python -m app.admin_cli allow 203.0.113.7 --label "home laptop"   (or a range: 203.0.113.0/24, or a Tailscale range)
    python -m app.admin_cli disallow 3                remove allowlist entry #3
    python -m app.admin_cli list-allow
    python -m app.admin_cli unlock                    clear a sign-in lockout
    python -m app.admin_cli revoke-sessions           sign out everywhere
    python -m app.admin_cli reset                     new password + new authenticator + new recovery codes
    python -m app.admin_cli audit [-n 50]
    python -m app.admin_cli remove-owner              delete the owner account (the dashboard can't be used until init)

Run from the backend folder with the same environment (SMILE_DB_PATH) as the server. Every action is audited as "cli".
"""
from __future__ import annotations

import argparse
import getpass
import os
import sys

from . import db
from .config import settings
from .admin import auth

CLI = "cli"


def _password() -> str:
    env = os.environ.get("SMILE_INIT_PASSWORD")
    if env:
        return env
    while True:
        p1 = getpass.getpass("New owner password (12+ characters): ")
        problem = auth.password_problem(p1)
        if problem:
            print(problem)
            continue
        if getpass.getpass("Repeat it: ") != p1:
            print("They didn't match. Try again.")
            continue
        return p1


def _show_qr(uri: str) -> None:
    try:
        import qrcode  # optional, free and local (pip install qrcode)
    except ImportError:
        return
    qr = qrcode.QRCode(border=1)
    qr.add_data(uri)
    qr.make(fit=True)
    try:
        qr.print_ascii(invert=True)
    except UnicodeEncodeError:
        pass


def _enrol(password: str, mfa: bool) -> None:
    secret, codes = auth.create_owner(password, mfa=mfa)
    if not mfa:
        return
    uri = auth.otpauth_uri(secret)
    print("\n1) Add Smile to your authenticator app (Google Authenticator, Microsoft Authenticator, Aegis, 1Password, Bitwarden…).")
    _show_qr(uri)
    print(f"   Or enter this key manually: {secret}")
    print(f"   ({uri})")
    if sys.stdin.isatty() and not os.environ.get("SMILE_INIT_PASSWORD"):
        for _ in range(5):
            code = input("\n2) Type the 6-digit code your app shows now: ").strip()
            if auth.totp_match(secret, code, 0) is not None:
                print("   Code accepted.")
                break
            print("   That code didn't match — check the time on this machine and your phone, then try again.")
        else:
            auth.remove_owner()
            sys.exit("Setup cancelled: no valid code. Run init again.")
    print("\n3) Recovery codes — each works once, instead of an authenticator code. Store them offline (paper / password manager):\n")
    for c in codes:
        print(f"     {c}")
    print("\nThey will not be shown again. You can make a new set later from /me → Security.")


def cmd_init(a: argparse.Namespace) -> None:
    if auth.owner() and not a.force:
        sys.exit("An owner account already exists. Use `reset` to replace the password and authenticator, or `init --force`.")
    _enrol(_password(), a.authenticator)
    auth.audit(CLI, "owner_initialised", {"mfa": a.authenticator})
    if a.allow_local:
        for net, label in (("127.0.0.1/32", "this machine"), ("::1/128", "this machine (IPv6)")):
            if not any(e["cidr"] == net for e in auth.allowlist()):
                auth.allow(net, label, CLI)
                auth.audit(CLI, "allowlist_added", {"cidr": net, "label": label})
    for cidr in a.allow or []:
        net = auth.normalise_cidr(cidr)
        auth.allow(net, "added at setup", CLI)
        auth.audit(CLI, "allowlist_added", {"cidr": net})
    if settings.admin_ip_gate and not auth.allowlist():
        print("\nNote: SMILE_ADMIN_IP_GATE is on and the allowlist is empty, so /me answers 404 to everyone. Add your address with `allow`.")
    print("\nDone. Sign in at /me with this password." + (" and a code from your authenticator app." if a.authenticator else ""))


def cmd_migrate(a: argparse.Namespace) -> None:
    where = "PostgreSQL (DATABASE_URL)" if db.dialect == "postgres" else f"SQLite ({settings.db_path})"
    versions = [r[0] for r in db.q("SELECT version FROM schema_migrations ORDER BY version")]
    print(f"Database ready: {where}. Migrations applied: {', '.join(versions)}.")


def cmd_reset(a: argparse.Namespace) -> None:
    if not auth.owner():
        sys.exit("No owner account yet — use init.")
    _enrol(_password(), a.authenticator)
    auth.audit(CLI, "owner_reset", {"mfa": a.authenticator})
    print("\nNew password set" + (" with a new authenticator and recovery codes" if a.authenticator else "") + "; every session was signed out.")


def cmd_status(a: argparse.Namespace) -> None:
    o = auth.owner()
    if not o:
        print("Owner account: not set up (run init).")
    else:
        lu = auth.locked_until()
        print(f"Owner account: created {o['created_at']}, password changed {o['password_changed_at']}")
        print(f"  failed attempts: {o['failed_count']}, locked until: {lu.isoformat(timespec='seconds') if lu else '-'}")
        print(f"  recovery codes left: {auth.recovery_codes_left()}")
    cmd_list_allow(a)
    ss = auth.active_sessions()
    print(f"Active sessions: {len(ss)}")
    for s in ss:
        print(f"  #{s['id']} from {s['ip']} since {s['created_at']} (last seen {s['last_seen']})")


def cmd_allow(a: argparse.Namespace) -> None:
    net = auth.normalise_cidr(a.cidr)
    eid = auth.allow(net, a.label or "", CLI, a.hours)
    auth.audit(CLI, "allowlist_added", {"id": eid, "cidr": net, "label": a.label, "hours": a.hours})
    print(f"Allowed {net} (#{eid}){' for ' + str(a.hours) + ' h' if a.hours else ''}.")


def cmd_disallow(a: argparse.Namespace) -> None:
    if not auth.disallow(a.id):
        sys.exit(f"No allowlist entry #{a.id}.")
    auth.audit(CLI, "allowlist_removed", {"id": a.id})
    print(f"Removed #{a.id}.")


def cmd_list_allow(a: argparse.Namespace) -> None:
    rows = auth.allowlist()
    print(f"Allowlist ({len(rows)}):" if rows else "Allowlist: empty — /me answers 404 to every address.")
    for e in rows:
        exp = f", expires {e['expires_at']}" if e["expires_at"] else ""
        print(f"  #{e['id']} {e['cidr']}  {e['label']}  (by {e['added_by']}{exp})")


def cmd_unlock(a: argparse.Namespace) -> None:
    db.x("UPDATE admin SET failed_count = 0, locked_until = NULL WHERE id = 1")
    auth.audit(CLI, "unlocked")
    print("Lockout cleared.")


def cmd_revoke(a: argparse.Namespace) -> None:
    n = auth.revoke_all_sessions()
    auth.audit(CLI, "sessions_revoked_all", {"count": n})
    print(f"Signed out {n} session(s).")


def cmd_audit(a: argparse.Namespace) -> None:
    for r in reversed(db.q("SELECT at, ip, action, detail, ok FROM admin_audit ORDER BY id DESC LIMIT ?", (a.n,))):
        print(f"{r['at']}  {'ok ' if r['ok'] else 'NO '} {r['action']:<26} {r['ip']:<16} {r['detail']}")


def cmd_remove_owner(a: argparse.Namespace) -> None:
    if not a.yes and input("Delete the owner account, its recovery codes and sessions? Type DELETE: ").strip() != "DELETE":
        sys.exit("Cancelled.")
    auth.remove_owner()
    auth.audit(CLI, "owner_removed")
    print("Owner account removed. Run init to set it up again.")


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="python -m app.admin_cli", description="Smile owner administration (server-side).")
    sub = p.add_subparsers(dest="cmd", required=True)
    i = sub.add_parser("init", help="first-time owner setup")
    i.add_argument("--allow-local", action="store_true", help="allow this machine (127.0.0.1, ::1) — for local use")
    i.add_argument("--allow", action="append", metavar="CIDR", help="also allow this address or network")
    i.add_argument("--force", action="store_true", help="replace an existing owner account")
    i.add_argument("--authenticator", action="store_true", help="also require a code from an authenticator app (2-step sign-in)")
    i.set_defaults(fn=cmd_init)
    r = sub.add_parser("reset", help="set a new owner password (signs out everywhere)")
    r.add_argument("--authenticator", action="store_true", help="also require a code from an authenticator app")
    r.set_defaults(fn=cmd_reset)
    sub.add_parser("migrate", help="create / update the database tables and exit").set_defaults(fn=cmd_migrate)
    sub.add_parser("status", help="account, allowlist and sessions").set_defaults(fn=cmd_status)
    al = sub.add_parser("allow", help="allow an address or network to reach /me")
    al.add_argument("cidr")
    al.add_argument("--label", default="")
    al.add_argument("--hours", type=float, default=None, help="temporary entry")
    al.set_defaults(fn=cmd_allow)
    d = sub.add_parser("disallow", help="remove an allowlist entry")
    d.add_argument("id", type=int)
    d.set_defaults(fn=cmd_disallow)
    sub.add_parser("list-allow", help="show the allowlist").set_defaults(fn=cmd_list_allow)
    sub.add_parser("unlock", help="clear a sign-in lockout").set_defaults(fn=cmd_unlock)
    sub.add_parser("revoke-sessions", help="sign out everywhere").set_defaults(fn=cmd_revoke)
    au = sub.add_parser("audit", help="recent audit log")
    au.add_argument("-n", type=int, default=50)
    au.set_defaults(fn=cmd_audit)
    ro = sub.add_parser("remove-owner", help="delete the owner account")
    ro.add_argument("--yes", action="store_true")
    ro.set_defaults(fn=cmd_remove_owner)
    a = p.parse_args(argv)
    db.connect()
    try:
        a.fn(a)
    except ValueError as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
