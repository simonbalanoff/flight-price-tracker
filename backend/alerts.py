"""Verified email delivery. The existing local scheduler owns the durable queue."""
import json
import logging
import os
import secrets
import smtplib
import ssl
import time
import tomllib
from contextlib import closing
from datetime import date, datetime, timezone
from email.message import EmailMessage
from pathlib import Path

from flask import Blueprint, g, request

mail = Blueprint("mail", __name__)
CONFIG = Path(__file__).resolve().parent.parent / "mail.toml"
DEFAULT = {"hours": 0, "crossing": False, "percent": None}


def config():
    try:
        data = tomllib.loads(CONFIG.read_text()) if CONFIG.exists() else {}
        settings = {k: os.getenv("SMTP_"+k.upper(), data.get(k))
                    for k in ("host","port","sender","username","password")}
        settings["port"] = int(settings["port"] or 465)
        if (all(settings[k] for k in ("host","sender","username","password"))
                and 0 < settings["port"] <= 65535):
            return settings
    except (ValueError, OSError, TypeError):
        logging.warning("Check mail.toml")
    return None


def deliver(recipient, subject, body):
    settings = config()
    if not settings:
        raise OSError("Mail not configured")
    msg = EmailMessage()
    msg["To"], msg["From"], msg["Subject"] = recipient, settings["sender"], subject
    msg.set_content(body)
    context = ssl.create_default_context()
    port = settings["port"]
    host = settings["host"]
    smtp = (smtplib.SMTP_SSL(host, port, timeout=15, context=context) if port==465
            else smtplib.SMTP(host, port, timeout=15))
    with smtp:
        if port != 465:
            smtp.starttls(context=context)
        smtp.login(settings["username"], settings["password"])
        smtp.send_message(msg, to_addrs=[recipient])


def rule(db, owner, watch=0):
    row = db.execute("SELECT * FROM mail_rules WHERE owner=? AND watch=?", (owner,watch)).fetchone()
    return dict(hours=row["hours"],crossing=bool(row["crossing"]),percent=row["percent"]) if row else None


@mail.route("/alerts", methods=["GET","POST"])
def settings():
    from .watches import connect
    with closing(connect()) as db, db:
        if request.method == "POST":
            data = request.get_json()
            if not isinstance(data,dict):
                return {"error":"Invalid email settings."},400
            key = data.get("watch",0)
            if type(key) is not int or key<0 or (key and not db.execute(
                    "SELECT id FROM watches WHERE owner=? AND id=?",(g.uid,key)).fetchone()):
                return {"error":"Unknown watch."},404
            if key and data.get("inherit") is True:
                db.execute("DELETE FROM mail_rules WHERE owner=? AND watch=?",(g.uid,key))
            else:
                hours, crossing, percent = data.get("hours"),data.get("crossing"),data.get("percent")
                if (type(hours) is not int or hours not in (0,6,24,168) or type(crossing) is not bool
                    or (percent is not None and (type(percent) is not int or not 0<=percent<=100))):
                    return {"error":"Choose a schedule and a drop from 0 to 100%."},400
                db.execute("INSERT OR REPLACE INTO mail_rules VALUES(?,?,?,?,?,?)",
                           (g.uid,key,hours,crossing,percent,int(time.time())))
            if data.get("pause") is not None:
                if type(data["pause"]) is not bool or key:
                    db.rollback()
                    return {"error":"Invalid pause setting."},400
                db.execute("UPDATE users SET paused=? WHERE id=?",(data["pause"],g.uid))
            db.execute("""DELETE FROM mail_queue WHERE watch IN
                       (SELECT id FROM watches WHERE owner=? AND (?=0 OR id=?))""",(g.uid,key,key))
        user = db.execute("SELECT * FROM users WHERE id=?", (g.uid,)).fetchone()
        return dict(available=bool(config()), verified=bool(user["verified"]), paused=bool(user["paused"]),
                    defaults=rule(db,g.uid) or DEFAULT)


@mail.post("/alerts/verify")
def verify():
    from .accounts import digest
    from .watches import connect
    data=request.get_json()
    if not isinstance(data,dict):
        return {"error":"Invalid code."},400
    now=int(time.time())
    with closing(connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        row=db.execute("SELECT * FROM mail_verify WHERE user=?",(g.uid,)).fetchone()
        if "code" in data:
            if not row or row["stamp"]+600<=now or row["tries"]>=5:
                return {"error":"Request a new verification code."},400
            if not secrets.compare_digest(row["token"],digest(str(data["code"]))):
                db.execute("UPDATE mail_verify SET tries=tries+1 WHERE user=?",(g.uid,))
                return {"error":"Incorrect verification code."},400
            db.execute("UPDATE users SET verified=1 WHERE id=?",(g.uid,))
            db.execute("DELETE FROM mail_verify WHERE user=?",(g.uid,))
            return {"verified":True}
        if not config():
            return {"error":"The tracker owner needs to configure email delivery."},503
        if row and row["stamp"]+60>now:
            return {"error":"Wait a minute before requesting another code."},429
        code=f"{secrets.randbelow(100000000):08}"
        db.execute("INSERT OR REPLACE INTO mail_verify VALUES(?,?,?,0)",(g.uid,digest(code),now))
    try:
        deliver(g.user["email"],"Verify your Flight Tracker email",
                f"Your verification code is {code}. It expires in 10 minutes. If you didn’t request this, ignore it.")
    except (OSError, ValueError, smtplib.SMTPException):
        return {"error":"Email delivery failed. Ask the owner to check SMTP settings."},502
    return {"sent":True}


def enqueue(db, row, item, now):
    uid, key = row["owner"],row["id"]
    if not db.execute("SELECT id FROM users WHERE id=? AND verified=1 AND paused=0",(uid,)).fetchone():
        return
    prefs = db.execute("""SELECT * FROM mail_rules WHERE owner=? AND watch IN (0,?)
                       ORDER BY watch DESC LIMIT 1""",(uid,key)).fetchone()
    if not prefs:
        return
    previous, price = json.loads(row["details"])["price"], item["price"]
    target, percent = row["target"],prefs["percent"]
    delta=previous-price
    crossing=prefs["crossing"] and target and price<=target<previous
    dropped=percent is not None and delta>0 and delta*100>=previous*percent
    due = prefs["hours"] == 6 or (prefs["hours"] and
          now >= max(row["last_summary"], prefs["changed"])+prefs["hours"]*3600)
    if not (crossing or dropped or due) or not config():
        return
    trip=json.loads(row["trip"])
    route=trip["origin"]+(" ↔ " if trip["back"] else " → ")+trip["destination"]
    dates=trip["depart"]+(" – "+trip["back"] if trip["back"] else "")
    reason="Target met" if crossing else (f"Down ${delta}" if dropped else "Fare update")
    kind="Starting round-trip fare" if trip["back"] and not item.get("returnFlight") else "Fare"
    lines=[f"{route} · {dates}",f"{kind}: ${price} USD · {item['airline']}",
           f"Previous check: ${previous} USD",datetime.fromtimestamp(now,timezone.utc).strftime("Checked %b %d, %Y at %H:%M UTC")]
    if target:
        lines.append(f"Your target: ${target}")
    if item.get("itinerary"):
        lines.extend(["","Check Google Flights:",item["itinerary"]])
    lines.extend(["","Manage or pause email in Flight Tracker under Watching → Email."])
    db.execute("INSERT INTO mail_queue(watch,subject,body,due) VALUES(?,?,?,?)",
               (key,f"{reason} · {route} · ${price}", "\n".join(lines), now))
    if due:
        db.execute("UPDATE watches SET last_summary=? WHERE id=?",(now,key))


def flush(db):
    if not config():
        return
    now=int(time.time())
    pending=db.execute("""SELECT q.*,u.email,w.trip FROM mail_queue q
          JOIN watches w ON q.watch=w.id JOIN users u ON w.owner=u.id
          WHERE u.verified=1 AND u.paused=0 AND q.due<=? ORDER BY q.id LIMIT 20""",(now,)).fetchall()
    for msg in pending:
        if not db.execute("SELECT 1 FROM mail_queue WHERE id=?",(msg["id"],)).fetchone():
            continue
        if json.loads(msg["trip"])["depart"]>=date.today().isoformat():
            try:
                deliver(msg["email"],msg["subject"],msg["body"])
            except (OSError,ValueError,smtplib.SMTPException):
                logging.warning("Fare email delivery failed")
                if msg["tries"]<4:
                    with db:
                        db.execute("UPDATE mail_queue SET tries=tries+1,due=? WHERE id=?",
                                   (now+300*2**msg["tries"],msg["id"]))
                    continue
        with db:
            db.execute("DELETE FROM mail_queue WHERE id=?",(msg["id"],))
