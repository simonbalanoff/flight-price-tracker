"""Local, invitation-only accounts with revocable browser sessions."""
from .database import serialize, hosted
import hashlib
import re
import secrets
import time
from contextlib import closing

import click
from flask import Blueprint, current_app, g, jsonify, request
from werkzeug.security import check_password_hash, generate_password_hash

from . import watches

auth = Blueprint("accounts", __name__)
COOKIE = "flight_session"
LIFETIME = 14 * 86400


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def invite(db, owner=False):
    code = secrets.token_urlsafe(24)
    expires = int(time.time()) + (1800 if owner else 7 * 86400)
    db.execute("DELETE FROM invitations WHERE expires<=? OR owner=1", (time.time(),))
    db.execute("INSERT INTO invitations VALUES (?,?,?)", (digest(code), expires, int(owner)))
    return code


@click.command("owner-code")
def owner_code():
    """Get a short-lived local setup code for the first account."""
    with closing(watches.connect()) as db, db:
        if db.execute("SELECT 1 FROM users").fetchone():
            raise click.ClickException("The owner account has already been set up.")
        click.echo("Private owner code (valid for 30 minutes): " + invite(db, True))


def identify():
    g.user = None
    g.uid = None
    cookie = request.cookies.get(COOKIE)
    if cookie:
        with closing(watches.connect()) as db:
            row = db.execute("""SELECT u.* FROM users u JOIN sessions s ON u.id=s."user"
                                WHERE s.token=? AND s.expires>?""",
                             (digest(cookie), time.time())).fetchone()
            if row:
                g.user, g.uid = row, row["id"]
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        if request.headers.get("Sec-Fetch-Site") == "cross-site":
            return {"error": "Cross-site requests are disabled."}, 403
        if request.method != "DELETE" and not request.is_json:
            return {"error": "Expected JSON."}, 415
    public = {"api.search", "api.directory", "api.nearby", "api.return_options",
              "accounts.session", "accounts.authenticate", "accounts.logout"}
    if request.path=="/api/forgot-password" or request.endpoint=="accounts.account_link":
        return
    if request.endpoint not in public and not g.uid:
        return {"error": "Sign in to continue."}, 401


def profile():
    if not g.uid:
        return None
    return dict(id=g.uid, email=g.user["email"], owner=g.uid == 1,
                theme=g.user["theme"], origin=g.user["origin"], cabin=g.user["cabin"], maxStops=g.user["max_stops"])


@auth.get("/session")
def session():
    with closing(watches.connect()) as db:
        setup = not db.execute("SELECT 1 FROM users").fetchone()
    return dict(user=profile(), setup=setup)


def sign_in(db, uid):
    token = secrets.token_urlsafe(32)
    db.execute("DELETE FROM sessions WHERE expires<=? OR token=?",
               (time.time(), digest(request.cookies.get(COOKIE, ""))))
    db.execute("INSERT INTO sessions VALUES (?,?,?)", (digest(token), uid, time.time()+LIFETIME))
    response = jsonify(ok=True)
    response.set_cookie(COOKIE, token, max_age=LIFETIME, httponly=True,
                        secure=request.is_secure or current_app.config["TRACKER_URL"].startswith("https://"), samesite="Lax")
    return response


def valid_email(email):
    return len(email)<=254 and re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}",email)


def valid_password(value):
    return isinstance(value, str) and 11 <= len(value) <= 256


@auth.post("/login")
@auth.post("/register")
def authenticate():
    data = request.get_json()
    if not isinstance(data, dict) or not isinstance(data.get("email"), str):
        return {"error": "Enter your email and password."}, 400
    email, password = data["email"].strip().lower(), data.get("password")
    if not valid_email(email):
        return {"error": "Enter a valid email."}, 400
    if not valid_password(password):
        return {"error": "Use a password with 11 to 256 characters."}, 400
    with closing(watches.connect()) as db, db:
        serialize(db)
        db.execute("DELETE FROM attempts WHERE stamp<?", (time.time()-600,))
        ip = request.remote_addr or "local"
        if db.execute("SELECT COUNT(*) FROM attempts WHERE ip=?", (ip,)).fetchone()[0] >= 12:
            return {"error": "Too many attempts. Try again in 10 minutes."}, 429
        attempt = db.execute("INSERT INTO attempts(ip,stamp) VALUES (?,?) RETURNING rowid", (ip, time.time())).fetchone()[0]
        row = db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if request.path.endswith("/register"):
            code = data.get("code")
            if not isinstance(code, str):
                return {"error": "Enter an invitation code."}, 400
            key = digest(code.strip())
            invitation = db.execute("SELECT owner FROM invitations WHERE token=? AND expires>?",
                                    (key, time.time())).fetchone()
            setup = not db.execute("SELECT 1 FROM users").fetchone()
            if not invitation or not invitation["owner"] or not setup:
                return {"error": "Invalid or expired invitation."}, 400
            if row:
                return {"error": "This email already has an account. Sign in instead."}, 409
            uid = db.execute("INSERT INTO users(email,password) VALUES (?,?) RETURNING id",
                             (email, generate_password_hash(password))).fetchone()[0]
            db.execute("DELETE FROM invitations WHERE token=?", (key,))
        else:
            if not row or not check_password_hash(row["password"], password):
                return {"error": "Incorrect email or password."}, 401
            uid = row["id"]
        db.execute("DELETE FROM attempts WHERE rowid=?", (attempt,))
        return sign_in(db, uid)


@auth.post("/logout")
def logout():
    with closing(watches.connect()) as db, db:
        db.execute("DELETE FROM sessions WHERE token=?", (digest(request.cookies.get(COOKIE, "")),))
    response = jsonify(ok=True)
    response.delete_cookie(COOKIE)
    return response


@auth.patch("/preferences")
def preferences():
    from .api import airports
    data = request.get_json()
    if not isinstance(data, dict):
        return {"error": "Invalid preferences."}, 400
    theme = data.get("theme", g.user["theme"])
    cabin = data.get("cabin", g.user["cabin"])
    origin = data.get("origin", g.user["origin"])
    maximum = data.get("maxStops", g.user["max_stops"])
    if maximum is not None and (type(maximum) is not int or maximum not in range(4)):
        return {"error": "Choose a valid maximum number of stops."}, 400
    if (theme not in ("system", "light", "dark") or not isinstance(origin, str)
            or (origin and origin not in airports)
            or cabin not in ("economy", "premium-economy", "business", "first")):
        return {"error": "Check the airport code, cabin and theme."}, 400
    with closing(watches.connect()) as db, db:
        db.execute("UPDATE users SET theme=?,origin=?,cabin=?,max_stops=? WHERE id=?", (theme, origin, cabin, maximum, g.uid))
    return {"ok": True}


@auth.post("/password")
def password():
    data = request.get_json()
    if not isinstance(data, dict) or not valid_password(data.get("password")):
        return {"error": "Use a password with 11 to 256 characters."}, 400
    current = data.get("current")
    if not isinstance(current, str) or not check_password_hash(g.user["password"], current):
        return {"error": "Check your current password."}, 400
    with closing(watches.connect()) as db, db:
        hashed = generate_password_hash(data["password"])
        token = digest(request.cookies.get(COOKIE, ""))
        updated = db.execute("""UPDATE users SET password=? WHERE id=? AND password=?
                              AND EXISTS (SELECT 1 FROM sessions
                                          WHERE token=? AND \"user\"=? AND expires>?)""",
                             (hashed, g.uid, g.user["password"], token, g.uid, time.time()))
        if not updated.rowcount:
            return {"error": "Please sign in again."}, 401
        db.execute("DELETE FROM sessions WHERE \"user\"=?", (g.uid,))
        db.execute("DELETE FROM account_links WHERE email=?", (g.user["email"],))
        return sign_in(db, g.uid)


def send_link(email, purpose, token):
    from . import alerts
    from flask import current_app
    from html import escape
    url = current_app.config["TRACKER_URL"] + "/account#" + token
    if purpose == "invite":
        title = "You’re invited to Flight Tracker"
        text = "Create your account to follow flight prices and receive fare updates."
        button = "Create account"
        expiry = "7 days"
    else:
        title = "Reset your Flight Tracker password"
        text = "We received a request to change your password. Use this link to choose a new one."
        button = "Reset password"
        expiry = "30 minutes"
    footer = f"This link works once and expires in {expiry}. If you weren’t expecting this email, you can ignore it."
    plain = f"{title}\n\n{text}\n\n{button}: {url}\n\n{footer}"
    html = f"""<!doctype html><html lang="en"><body style="margin:0;background:#f3f5f8">
    <div style="max-width:520px;margin:auto;padding:24px 12px;font:15px/1.5 Arial,sans-serif;color:#172c46">
    <div style="padding:18px 24px;background:#142e50;color:white;font-size:17px;font-weight:bold">Flight Tracker</div>
    <div style="padding:24px;background:white"><h1 style="font-size:22px;margin:0">{title}</h1>
    <p>{text}</p><a href="{escape(url)}" style="display:inline-block;padding:13px 22px;background:#174e93;color:white;text-decoration:none;font-weight:bold;border-radius:5px">{button}</a></div>
    <p style="color:#52657a;font-size:12px;margin:16px 8px">{footer}</p></div></body></html>"""
    alerts.deliver(email,title,plain,html)


@auth.post("/invitations")
@auth.post("/forgot-password")
def request_link():
    from . import alerts
    inviting = request.path.endswith("/invitations")
    if inviting and g.uid != 1:
        return {"error":"Only the owner can invite people."},403
    data = request.get_json()
    email = data.get("email") if isinstance(data, dict) else None
    if not isinstance(email,str) or not valid_email(email.strip().lower()):
        return {"error":"Enter a valid email."},400
    if not alerts.config():
        return {"error":"Email delivery is unavailable. Contact the tracker owner."},503
    email = email.strip().lower()
    purpose = "invite" if inviting else "reset"
    now = int(time.time())
    token = secrets.token_urlsafe(32)
    with closing(watches.connect()) as db, db:
        serialize(db)
        ip = purpose + ":" + (request.remote_addr or "local")
        db.execute("DELETE FROM attempts WHERE stamp<?",(now-600,))
        if db.execute("SELECT count(*) FROM attempts WHERE ip=?", (ip,)).fetchone()[0]>=10:
            return {"error":"Too many requests. Try again in 10 minutes."},429
        db.execute("INSERT INTO attempts(ip,stamp) VALUES (?,?)",(ip,now))
        db.execute("DELETE FROM account_links WHERE expires<=?",(now,))
        exists = db.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone()
        if inviting and exists:
            return {"error":"This person already has an account."},409
        if not inviting and not exists:
            return {"ok":True}
        if db.execute("SELECT 1 FROM account_links WHERE email=? AND created>?",(email,now-60)).fetchone():
            if inviting:
                return {"error":"Please wait a minute before resending."},429
            return {"ok":True}
        expires = now + (7*86400 if inviting else 1800)
        db.execute("DELETE FROM account_links WHERE email=?", (email,))
        db.execute("INSERT INTO account_links VALUES(?,?,?,?,?)",
                   (digest(token),email,purpose,now,expires))
    if not inviting:
        if hosted():
            deliver_link(email, purpose, token)
            return {"ok":True}
        from threading import Thread
        from flask import current_app
        app = current_app._get_current_object()
        def send_reset():
            with app.app_context():
                deliver_link(email, purpose, token)
        Thread(target=send_reset, daemon=True).start()
        return {"ok":True}
    if not deliver_link(email,purpose,token):
        return {"error":"Couldn’t send the invitation. Check your email settings."},502
    return {"ok":True}


def deliver_link(email,purpose,token):
    import logging
    import smtplib
    try:
        send_link(email,purpose,token)
    except (OSError,ValueError,smtplib.SMTPException):
        with closing(watches.connect()) as db, db:
            db.execute("DELETE FROM account_links WHERE token=?",(digest(token),))
        logging.warning("Account email delivery failed")
        return False
    return True


@auth.post("/account-link")
def account_link():
    data=request.get_json()
    token=data.get("token") if isinstance(data,dict) else None
    invalid={"error":"This link has expired or was already used. Request a new link."},400
    if not isinstance(token,str) or len(token)!=43:
        return invalid
    with closing(watches.connect()) as db, db:
        serialize(db)
        row=db.execute("SELECT * FROM account_links WHERE token=? AND expires>?",
                       (digest(token),time.time())).fetchone()
        if not row:
            return invalid
        email=row["email"]
        if "password" not in data:
            return {"email":email,"purpose":row["purpose"]}
        if not valid_password(data["password"]):
            return {"error":"Use a password with 11 to 256 characters."},400
        user=db.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        hashed=generate_password_hash(data["password"])
        if row["purpose"]=="invite":
            if user:
                return invalid
            uid=db.execute("INSERT INTO users(email,password,verified) VALUES(?,?,1) RETURNING id",(email,hashed)).fetchone()[0]
        else:
            if not user:
                return invalid
            uid=user["id"]
            db.execute("UPDATE users SET password=?,verified=1 WHERE id=?",(hashed,uid))
            db.execute("DELETE FROM sessions WHERE \"user\"=?",(uid,))
        db.execute("DELETE FROM account_links WHERE email=?",(email,))
        return sign_in(db,uid)
