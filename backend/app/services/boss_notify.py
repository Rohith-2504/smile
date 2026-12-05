"""When "Book the Boss" is switched off and someone on the authorized-names list asks about the Boss's schedule,
the bunny offers to let the Boss know. If they say yes, the owner gets an email with who asked and what they said.

The flow is stateless: the offer is a fixed sentence in the assistant's reply, and a "yes" right after it sends the
email. Because the browser sends the conversation, a visitor could fake that sentence — so the email is only sent
for a listed name while bookings are off, and at most once every few minutes per name.
"""
from __future__ import annotations

import hashlib
import html
import re
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from . import booking as bk

OFFER_MARK = "know you asked"  # part of the offer sentence; how the next turn recognises a pending offer
YES_CHIP = "Yes, please notify"
NO_CHIP = "No, it's fine"
COOLDOWN = timedelta(minutes=2)

SCHEDULE_Q = re.compile(
    r"\b(schedule|calendar|free (today|tomorrow|now|this|on|at|later|tonight)|are (you|u) free|is (he|she|boss|the boss) free|"
    r"busy|availab|when can (i|we)|can (i|we) meet|meet (up|him|her|you|boss|the boss)|book(ing)?|appointment|plans? (for|today|tomorrow|this)|"
    r"time for me|hang ?out|catch up|what (is|'s) (he|she|boss|the boss) doing|where is (he|she|boss|the boss))\b",
    re.I,
)
YES = re.compile(r"^\s*(yes|yeah|yea|yep|yup|sure|ok(ay)?|please|pls|do it|go ahead|notify|tell (him|her|them|boss)|haan?|ha|avunu|aunu|houdu|ji)\b", re.I)
# The AI's own reply offering to pass something on ("should I let Boss know?", "I can notify him") → show the card.
AI_OFFER = re.compile(r"\b(notify|let (him|her|boss|the boss) know|pass (it|this|that|your message) (along|on)|"
                      r"tell (him|her|boss|the boss)|message (him|boss|the boss)|inform (him|boss|the boss))\b", re.I)
NO = re.compile(r"^\s*(no|nope|nah|not now|don'?t|never ?mind|it'?s fine|leave it|vaddu|beda|nahi)\b", re.I)


def _cfg() -> dict:
    return bk.booking_settings()


def offer_text(owner: str) -> str:
    return (f"{owner} isn't taking bookings right now, so I can't check that schedule for you. "
            f"Should I let {owner} {OFFER_MARK}? I'll pass your message along. 💌")


def offered_last(messages: list[dict]) -> bool:
    """Was the previous assistant turn the notify offer?"""
    return len(messages) >= 2 and messages[-2]["role"] == "assistant" and OFFER_MARK in messages[-2]["content"]


def eligible(name: str | None, cfg: dict | None = None) -> bool:
    cfg = cfg or _cfg()
    return (not cfg["enabled"]) and cfg["chatNotify"] and bk.is_listed(name, cfg)


def question_before_offer(messages: list[dict]) -> str:
    """The visitor's message that led to the offer (the user turn before the offer)."""
    return messages[-3]["content"] if len(messages) >= 3 and messages[-3]["role"] == "user" else ""


def _cooldown_key(name: str) -> str:
    return "bossnotify." + hashlib.sha256(bk.normalize_name(name).casefold().encode()).hexdigest()[:16]


def recently_sent(name: str) -> bool:
    last = bk._get_many(_cooldown_key(name)).get(_cooldown_key(name))
    if not last:
        return False
    try:
        return datetime.now(timezone.utc) - datetime.fromisoformat(last) < COOLDOWN
    except ValueError:
        return False


def notify_email(name: str, question: str, recent: list[str]) -> EmailMessage:
    owner = _cfg()["ownerName"]
    e = html.escape
    when = datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime("%a, %d %b %Y · %I:%M %p IST")
    site = bk._site_url()
    msg = EmailMessage()
    msg["Subject"] = f"[Smile] {bk._one_line(name, 60)} asked about your schedule"
    lines = [f"Hey {owner}!", "", f"{name} asked about your schedule on Smile while Book the Boss was switched off,",
             "and asked me to let you know.", "", f"What they asked: {question or '—'}", f"When: {when}"]
    if recent:
        lines += ["", "Their recent messages:"] + [f"  • {m}" for m in recent]
    if site:
        lines += ["", f"Open your dashboard: {site}/me"]
    msg.set_content("\n".join(lines))

    recent_html = "".join(f'<li style="margin:0 0 6px">{e(m)}</li>' for m in recent)
    button = (f'<p style="margin:22px 0 4px"><a href="{e(site, quote=True)}/me" style="display:inline-block;background:{bk._BROWN};color:#fff;'
              f'text-decoration:none;font-weight:700;padding:12px 26px;border-radius:999px">Open your dashboard</a></p>' if site else "")
    msg.add_alternative(f"""<!doctype html><html><body style="margin:0;padding:24px 12px;background:{bk._CREAM}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:{bk._PAPER};border-radius:18px;border:1px solid #ecd9c4">
<tr><td style="padding:26px 30px;font-family:{bk._SANS};color:{bk._INK};font-size:15.5px;line-height:1.6">
  <div style="font-family:{bk._HAND};font-size:30px;color:{bk._INK}">Smile <span style="color:{bk._ORANGE}">♡</span></div>
  <p style="font-size:20px;font-weight:800;margin:14px 0 6px">Hey {e(owner)}! 👋</p>
  <p style="margin:0 0 14px"><b>{e(name)}</b> asked about your schedule while <i>Book the Boss</i> was switched off, and asked me to let you know.</p>
  <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;background:#f8e3cf;border-radius:12px"><tr><td style="padding:14px 16px">
    <div style="font-size:13px;color:{bk._MUTED}">What they asked</div>
    <div style="font-weight:700">{e(question or "—")}</div>
    <div style="font-size:13px;color:{bk._MUTED};margin-top:10px">When</div>
    <div>{e(when)}</div>
  </td></tr></table>
  {f'<p style="margin:16px 0 6px;color:{bk._MUTED};font-size:13px">Their recent messages</p><ul style="margin:0;padding-left:18px">{recent_html}</ul>' if recent else ""}
  {button}
  <p style="margin:18px 0 0;font-size:12px;color:{bk._MUTED}">You can turn Book the Boss back on, or change who's on the list, in /me → Booking settings.</p>
</td></tr></table></td></tr></table></body></html>""", subtype="html")
    return msg


def _send_recorded(msg: EmailMessage) -> None:
    """Send, and on failure keep the reason where the owner sees it (/me → Email settings → Last error)."""
    try:
        bk.send(msg)
    except Exception as e:
        try:
            bk.record_smtp_result(False, f"Chat notification: {e}")
        except Exception:  # noqa: BLE001
            pass
        raise


def send_message(name: str, question: str, recent: list[str]) -> None:
    """Email the owner that a listed person wants them to know something. Raises on failure."""
    _send_recorded(notify_email(name, bk._one_line(question, 300), [bk._one_line(m, 200) for m in recent][-4:]))
    bk._put({_cooldown_key(name): datetime.now(timezone.utc).isoformat(timespec="seconds")})


def send_notification(name: str, messages: list[dict]) -> None:
    """The typed-"yes" path: email the owner. Raises booking.EmailError if email isn't set up or fails."""
    recent = [m["content"] for m in messages[:-1] if m["role"] == "user"]
    send_message(name, question_before_offer(messages), recent)


PLAN_COOLDOWN = timedelta(seconds=60)


def plan_email(name: str, plan: dict) -> EmailMessage:
    """'Notify Boss about this plan' — the plan the visitor reviewed and confirmed in the chat."""
    owner = _cfg()["ownerName"]
    e = html.escape
    when = datetime.now(timezone(timedelta(hours=5, minutes=30))).strftime("%a, %d %b %Y · %I:%M %p IST")
    rows = [("Plan", plan.get("title")), ("Activity", plan.get("activity")), ("Date", plan.get("proposedDate")),
            ("Time", plan.get("proposedTime")), ("Where", plan.get("location")), ("Notes", plan.get("notes")),
            ("Their message", plan.get("visitorMessage")), ("Sent", when)]
    rows = [(k, bk._one_line(v or "", 300)) for k, v in rows if (v or "").strip()]
    site = bk._site_url()
    msg = EmailMessage()
    msg["Subject"] = f"[Smile] {bk._one_line(name, 60)} has a plan for you: {bk._one_line(plan.get('title') or '', 80)}"
    text = [f"Hey {owner}!", "", f"{name} made a plan with the bunny on Smile and asked me to let you know.", ""]
    text += [f"{k}: {v}" for k, v in rows]
    if site:
        text += ["", f"Open your dashboard: {site}/me"]
    msg.set_content("\n".join(text))
    cells = "".join(f'<div style="font-size:13px;color:{bk._MUTED};margin-top:8px">{e(k)}</div><div style="font-weight:700">{e(v)}</div>' for k, v in rows)
    button = (f'<p style="margin:22px 0 4px"><a href="{e(site, quote=True)}/me" style="display:inline-block;background:{bk._BROWN};color:#fff;'
              f'text-decoration:none;font-weight:700;padding:12px 26px;border-radius:999px">Open your dashboard</a></p>' if site else "")
    msg.add_alternative(f"""<!doctype html><html><body style="margin:0;padding:24px 12px;background:{bk._CREAM}">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:{bk._PAPER};border-radius:18px;border:1px solid #ecd9c4">
<tr><td style="padding:26px 30px;font-family:{bk._SANS};color:{bk._INK};font-size:15.5px;line-height:1.6">
  <div style="font-family:{bk._HAND};font-size:30px;color:{bk._INK}">Smile <span style="color:{bk._ORANGE}">♡</span></div>
  <p style="font-size:20px;font-weight:800;margin:14px 0 6px">Hey {e(owner)}! 👋</p>
  <p style="margin:0 0 14px"><b>{e(name)}</b> made a plan with the bunny and asked me to let you know.</p>
  <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;background:#f8e3cf;border-radius:12px"><tr><td style="padding:6px 16px 14px">{cells}</td></tr></table>
  {button}
</td></tr></table></td></tr></table></body></html>""", subtype="html")
    return msg


def send_plan(name: str, plan: dict) -> None:
    """Email a confirmed plan to the owner. Raises booking.EmailError."""
    _send_recorded(plan_email(name, plan))


def plan_recently_sent(name: str) -> bool:
    last = bk._get_many("plannotify.").get("plannotify." + _cooldown_key(name).split(".", 1)[1])
    try:
        return bool(last) and datetime.now(timezone.utc) - datetime.fromisoformat(last) < PLAN_COOLDOWN
    except ValueError:
        return False


def mark_plan_sent(name: str) -> None:
    bk._put({"plannotify." + _cooldown_key(name).split(".", 1)[1]: datetime.now(timezone.utc).isoformat(timespec="seconds")})


def reply_for(name: str | None, messages: list[dict]) -> tuple[str, str, list[str]] | None:
    """Decide whether this turn is part of the notify flow (without sending anything yet).

    Returns (kind, reply, chips) with kind "offer", "send" or "declined"; None means a normal chat turn."""
    if not name:
        return None
    cfg = _cfg()
    if not eligible(name, cfg):
        return None
    owner = cfg["ownerName"]
    last = messages[-1]["content"]
    if offered_last(messages):
        if YES.search(last):
            return "send", "", []
        if NO.search(last):
            return "declined", f"No problem! I won't bother {owner}. 🙂", []
    if SCHEDULE_Q.search(last):
        return "offer", offer_text(owner), []
    return None
