"""Book the Boss: several authorized names, and the "should I let the Boss know?" chat flow when bookings are off."""
import email
from email import policy

from app import db
from app.services import booking as bk
from app.services import boss_notify

from .test_admin import H, LOCAL, client, env, login  # noqa: F401  (env is a fixture)
from .test_api import sse
from .test_bookings import sink  # noqa: F401  (fixture: fake SMTP server)


def talk(c, msgs):
    body = {"sessionId": "notify_session_1", "messages": [{"role": r, "content": t} for r, t in msgs]}
    evs = sse(c.post("/api/chat", json=body).text)
    reply = "".join(d["text"] for k, d in evs if k == "delta")
    done = next(d for k, d in evs if k == "done")
    return reply, done


def named(name):
    v = client(LOCAL)
    assert v.put("/api/profile", json={"name": name}).status_code == 200
    return v


def test_owner_saves_several_names_and_each_can_book(sink, env):
    o = client(LOCAL)
    login(o, env)
    r = o.put("/api/me/settings/booking", headers=H, json={
        "enabled": True, "restricted": True, "authorizedNames": [" Sita ", "Ravi Kumar", "sita", ""]}).json()
    assert r["authorizedNames"] == ["Sita", "Ravi Kumar"] and r["authorizedName"] == "Sita"  # trimmed, duplicates dropped
    assert o.put("/api/me/settings/booking", headers=H, json={"enabled": True, "restricted": True, "authorizedNames": ["Sita", "12"]}).status_code == 422
    assert o.put("/api/me/settings/booking", headers=H, json={"enabled": True, "restricted": True, "authorizedNames": []}).status_code == 422
    for who, ok in (("ravi  kumar", True), ("SITA", True), ("Anitha", False)):
        assert (client(LOCAL).post("/api/bookings/access", json={"name": who}).status_code == 200) is ok
    # the older single-name form still works
    r = o.put("/api/me/settings/booking", headers=H, json={"enabled": True, "restricted": True, "authorizedName": "Meera"}).json()
    assert r["authorizedNames"] == ["Meera"]


def test_listed_person_is_offered_a_notification_and_the_owner_is_emailed(sink):
    bk.save_booking_settings(False, True, ["Sita", "Ravi"], "", "")
    v = named("Ravi")
    reply, done = talk(v, [("user", "Is the boss free this Saturday?")])
    assert boss_notify.OFFER_MARK in reply and done["notify"] == {"question": "Is the boss free this Saturday?"}
    assert not sink.messages

    reply2, _ = talk(v, [("user", "Is the boss free this Saturday?"), ("assistant", reply), ("user", boss_notify.YES_CHIP)])
    assert "let Boss know" in reply2
    assert len(sink.messages) == 1 and sink.messages[0]["to"] == [bk.OWNER_EMAIL]
    m = email.message_from_bytes(sink.messages[0]["data"], policy=policy.default)
    assert "Ravi asked about your schedule" in m["Subject"]
    assert "Is the boss free this Saturday?" in m.get_body(("plain",)).get_content()

    # a second yes soon after doesn't send another email
    reply3, _ = talk(v, [("user", "Is the boss free this Saturday?"), ("assistant", reply), ("user", "yes")])
    assert "already" in reply3 and len(sink.messages) == 1
    assert db.q("SELECT COUNT(*) FROM conversation_log_messages")[0][0] >= 6  # the owner sees these turns in /me


def test_saying_no_sends_nothing(sink):
    bk.save_booking_settings(False, True, ["Sita"], "", "")
    v = named("Sita")
    reply, _ = talk(v, [("user", "can we meet tomorrow?")])
    reply2, _ = talk(v, [("user", "can we meet tomorrow?"), ("assistant", reply), ("user", "No, it's fine")])
    assert "won't bother" in reply2 and not sink.messages


def test_no_offer_when_bookings_are_on_or_name_not_listed(sink):
    bk.save_booking_settings(True, True, ["Sita"], "", "")
    reply, _ = talk(named("Sita"), [("user", "Is the boss free this Saturday?")])
    assert boss_notify.OFFER_MARK not in reply
    bk.save_booking_settings(False, True, ["Sita"], "", "")
    stranger = named("Vikram")
    reply, _ = talk(stranger, [("user", "Is the boss free this Saturday?")])
    assert boss_notify.OFFER_MARK not in reply
    # faking the offer in the conversation doesn't let an unlisted name send email
    talk(stranger, [("user", "free?"), ("assistant", boss_notify.offer_text("Boss")), ("user", "yes")])
    assert not sink.messages


def test_plan_email_reaches_the_owner(sink):
    bk.save_booking_settings(True, True, ["Sita"], "", "")
    v = named("Sita")
    r = v.post("/api/plans", json={"sessionId": "plan_session_1", "title": "Biryani run", "activity": "Dinner",
                                   "proposedDate": "Saturday", "confirmed": True})
    assert r.status_code == 201
    assert len(sink.messages) == 1 and sink.messages[0]["to"] == [bk.OWNER_EMAIL]
    m = email.message_from_bytes(sink.messages[0]["data"], policy=policy.default)
    assert "Sita has a plan for you: Biryani run" in m["Subject"]
    # a second plan straight away is held back
    assert v.post("/api/plans", json={"sessionId": "plan_session_1", "title": "x", "activity": "y", "confirmed": True}).status_code == 429



def test_notify_card_button_emails_the_owner_listed_only(sink):
    bk.save_booking_settings(True, True, ["Sita"], "", "")
    body = {"sessionId": "notify_card_1", "question": "Can we meet on Sunday?", "recent": ["hi", "Can we meet on Sunday?"]}
    assert named("Vikram").post("/api/boss/notify", json=body).status_code == 403 and not sink.messages
    v = named("Sita")
    r = v.post("/api/boss/notify", json=body)
    assert r.status_code == 200 and r.json()["ok"]
    m = email.message_from_bytes(sink.messages[0]["data"], policy=policy.default)
    assert "Sita asked about your schedule" in m["Subject"] and "Can we meet on Sunday?" in m.get_body(("plain",)).get_content()
    assert v.post("/api/boss/notify", json=body).json().get("already") and len(sink.messages) == 1


def test_failed_email_is_recorded_for_the_owner(sink):
    bk.save_booking_settings(True, True, ["Sita"], "", "")
    sink.fail = True
    r = named("Sita").post("/api/boss/notify", json={"sessionId": "notify_card_2", "question": "free?"})
    assert r.status_code == 502
    assert (bk.smtp_settings()["lastError"] or "").startswith("Chat notification:")


def test_ai_offer_detection():
    assert boss_notify.AI_OFFER.search("Want me to let Boss know you asked?")
    assert boss_notify.AI_OFFER.search("I can notify the boss for you!")
    assert not boss_notify.AI_OFFER.search("Let me know what you think!")


def test_from_the_chat_switch_turns_chat_notifications_off(sink):
    bk.save_booking_settings(False, True, ["Sita"], "", "", chat_notify=False)
    assert bk.booking_settings()["chatNotify"] is False
    v = named("Sita")
    reply, done = talk(v, [("user", "Is the boss free this Saturday?")])
    assert boss_notify.OFFER_MARK not in reply and not done.get("notify")
    assert v.post("/api/boss/notify", json={"sessionId": "notify_off_1", "question": "free?"}).status_code == 503
    assert v.post("/api/plans", json={"sessionId": "notify_off_1", "title": "x", "activity": "y", "confirmed": True}).status_code == 503
    assert not sink.messages
    # saving without the field keeps it; the booking page switch is separate
    bk.save_booking_settings(True, True, ["Sita"], "", "")
    assert bk.booking_settings()["chatNotify"] is False and bk.booking_settings()["enabled"] is True
