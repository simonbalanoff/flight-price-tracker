"""Verified email delivery. The existing local scheduler owns the durable queue."""
from .database import serialize
import json
import logging
import os
import secrets
import smtplib
import ssl
import time
import tomllib
from contextlib import closing
from datetime import date
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
from html import escape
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


def fare_message(route, fare, summary, details, url):
    footer = "Manage email defaults in Account under Notifications, or use the bell on an individual watch."
    plain = [route, fare, summary, ""]
    rows = []
    for label, value in details:
        plain.append(f"{label}: {value}")
        rows.append(f"""<tr>
          <th scope="row" style="padding:12px 0;border-bottom:1px solid #e4e9ef;font-weight:400;text-align:left;color:#516378">{escape(label)}</th>
          <td style="padding:12px 0 12px 12px;border-bottom:1px solid #e4e9ef;text-align:right">{escape(value)}</td>
        </tr>""")
    button = ""
    if url and url.startswith("https://www.google.com/travel/flights"):
        plain.extend(["", "View on Google Flights", url])
        button = f"""<p style="margin:26px 0 0"><a href="{escape(url)}" style="display:inline-block;padding:13px 22px;background:#174e93;color:#fff;text-decoration:none;font-size:15px;font-weight:bold;border-radius:5px">View on Google Flights</a></p>"""
    plain.extend(["", footer])
    html = f"""<!doctype html><html lang="en"><body style="margin:0;background:#f3f5f8">
    <div style="max-width:520px;margin:auto;padding:24px 12px;font:15px/1.5 Arial,sans-serif;color:#172c46">
      <div style="padding:18px 24px;background:#142e50;color:white;font-size:17px;font-weight:bold">Flight Tracker</div>
      <div style="padding:24px;background:white">
        <h1 style="font-size:22px;margin:0 0 12px">{escape(route)}</h1>
        <div style="font-size:34px;line-height:1.2;font-weight:bold">{escape(fare)}</div>
        <p style="margin:6px 0 18px;color:#42566e">{escape(summary)}</p>
        <table width="100%" style="border-collapse:collapse;font-size:14px;color:#172c46">{''.join(rows)}</table>
        {button}
      </div>
      <p style="color:#52657a;font-size:12px;margin:16px 8px">{footer}</p>
    </div></body></html>"""
    return "\n".join(plain), html


def deliver(recipient, subject, body, html=None):
    settings = config()
    if not settings:
        raise OSError("Mail not configured")
    msg = EmailMessage()
    msg["From"] = formataddr(("Flight Tracker", parseaddr(settings["sender"])[1]))
    msg["To"], msg["Subject"] = recipient, subject
    msg.set_content(body)
    if html:
        msg.add_alternative(html, subtype="html")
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
            if data.get("pause") is not None and (type(data["pause"]) is not bool or key):
                return {"error":"Invalid pause setting."},400
            if key and data.get("inherit") is True:
                db.execute("DELETE FROM mail_rules WHERE owner=? AND watch=?",(g.uid,key))
            else:
                hours, crossing, percent = data.get("hours"),data.get("crossing"),data.get("percent")
                if (type(hours) is not int or hours not in (0,6,24,168) or type(crossing) is not bool
                    or (percent is not None and (type(percent) is not int or not 0<=percent<=100))):
                    return {"error":"Choose a schedule and a drop from 0 to 100%."},400
                db.execute("INSERT INTO mail_rules VALUES(?,?,?,?,?,?) "
                           "ON CONFLICT(owner,watch) DO UPDATE SET hours=excluded.hours,crossing=excluded.crossing,"
                           "percent=excluded.percent,changed=excluded.changed",
                           (g.uid,key,hours,int(crossing),percent,int(time.time())))
            if data.get("pause") is not None:
                db.execute("UPDATE users SET paused=? WHERE id=?",(int(data["pause"]),g.uid))
            # Custom watches keep their queued mail when only defaults change.
            if key:
                db.execute("DELETE FROM mail_queue WHERE watch=?", (key,))
            elif data.get("pause"):
                db.execute("DELETE FROM mail_queue WHERE watch IN (SELECT id FROM watches WHERE owner=?)",
                           (g.uid,))
            else:
                db.execute("""DELETE FROM mail_queue WHERE watch IN (
                              SELECT id FROM watches WHERE owner=?
                              EXCEPT SELECT watch FROM mail_rules WHERE owner=?)""", (g.uid,g.uid))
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
        serialize(db)
        row=db.execute("SELECT * FROM mail_verify WHERE \"user\"=?",(g.uid,)).fetchone()
        if "code" in data:
            if not row or row["stamp"]+600<=now or row["tries"]>=5:
                return {"error":"Request a new verification code."},400
            if not secrets.compare_digest(row["token"],digest(str(data["code"]))):
                db.execute("UPDATE mail_verify SET tries=tries+1 WHERE \"user\"=?",(g.uid,))
                return {"error":"Incorrect verification code."},400
            db.execute("UPDATE users SET verified=1 WHERE id=?",(g.uid,))
            db.execute("DELETE FROM mail_verify WHERE \"user\"=?",(g.uid,))
            return {"verified":True}
        if not config():
            return {"error":"The tracker owner needs to configure email delivery."},503
        if row and row["stamp"]+60>now:
            return {"error":"Wait a minute before requesting another code."},429
        code=f"{secrets.randbelow(100000000):08}"
        db.execute("INSERT INTO mail_verify VALUES(?,?,?,0) "
                   'ON CONFLICT("user") DO UPDATE SET token=excluded.token,stamp=excluded.stamp,tries=0',(g.uid,digest(code),now))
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
    due = (prefs["hours"] and
          now >= max(row["last_summary"], prefs["changed"])+prefs["hours"]*3600)
    if not (crossing or dropped or due) or not config():
        return
    trip=json.loads(row["trip"])
    from .api import airports
    def city(code):
        return airports.get(code, {}).get("city") or code

    route = f"{city(trip['origin'])} to {city(trip['destination'])}"
    def day(iso):
        d = date.fromisoformat(iso)
        return f"{d.strftime('%B')} {d.day}, {d.year}"

    estimated = trip["back"] and not item.get("returnFlight")
    fare = f"From ${price:,}" if estimated else f"${price:,}"
    if crossing:
        subject = f"Target met for {route} at ${price:,}"
        summary = (f"${target-price:,} below your target." if price < target
                   else "This fare matches your target.")
    elif dropped:
        subject = f"{route}: Down ${delta:,} to ${price:,}"
        summary = f"The fare has dropped by ${delta:,} since the previous check."
    else:
        subject = f"Fare update for {route}: {fare}"
        summary = ("The fare has not changed since the previous check." if not delta else
                   f"The fare is ${abs(delta):,} {'lower' if delta > 0 else 'higher'} than at the previous check.")
    details = [("Airports", f"{trip['origin']} to {trip['destination']}"),
               ("Departure", day(trip["depart"]))]
    if trip["back"]:
        details.append(("Return", day(trip["back"])))
    details.extend([("Airline", item["airline"]), ("Previous fare", f"${previous:,}")])
    if target:
        details.append(("Your target", f"${target:,}"))
    body = json.dumps([route, fare, summary, details, item.get("itinerary")])
    db.execute("INSERT INTO mail_queue(watch,subject,body,due) VALUES(?,?,?,?)",
               (key,subject,body,now))
    if due:
        db.execute("UPDATE watches SET last_summary=? WHERE id=?",(now,key))


def flush(db, limit=20):
    if not config():
        return
    now=int(time.time())
    pending=db.execute("""SELECT q.*,u.email,w.trip FROM mail_queue q
          JOIN watches w ON q.watch=w.id JOIN users u ON w.owner=u.id
          WHERE w.archived=0 AND u.verified=1 AND u.paused=0 AND q.due<=? ORDER BY q.id LIMIT 20""",(now,)).fetchall()
    for msg in pending[:limit]:
        if not db.execute("SELECT 1 FROM mail_queue WHERE id=?",(msg["id"],)).fetchone():
            continue
        if json.loads(msg["trip"])["depart"]>=date.today().isoformat():
            try:
                body = msg["body"]
                # Earlier queued messages contain only plain text.
                parts = fare_message(*json.loads(body)) if body.startswith("[") else (body,)
                deliver(msg["email"], msg["subject"], *parts)
            except (OSError,ValueError,smtplib.SMTPException):
                logging.warning("Fare email delivery failed")
                if msg["tries"]<4:
                    with db:
                        db.execute("UPDATE mail_queue SET tries=tries+1,due=? WHERE id=?",
                                   (now+300*2**msg["tries"],msg["id"]))
                    continue
        with db:
            db.execute("DELETE FROM mail_queue WHERE id=?",(msg["id"],))
