"""Local, invitation-only accounts with revocable browser sessions."""
import hashlib
import re
import secrets
import time
from contextlib import closing

import click
from flask import Blueprint, g, jsonify, request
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
    db.execute("INSERT INTO invitations VALUES (?,?,?)", (digest(code), expires, owner))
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
            row = db.execute("""SELECT u.* FROM users u JOIN sessions s ON u.id=s.user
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
                        secure=request.is_secure, samesite="Lax")
    return response


def valid_password(value):
    return isinstance(value, str) and 11 <= len(value) <= 256


@auth.post("/login")
@auth.post("/register")
def authenticate():
    data = request.get_json()
    if not isinstance(data, dict) or not isinstance(data.get("email"), str):
        return {"error": "Enter your email and password."}, 400
    email, password = data["email"].strip().lower(), data.get("password")
    if len(email)>254 or not re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}",email):
        return {"error": "Enter a valid email."}, 400
    if not valid_password(password):
        return {"error": "Use a password with 11 to 256 characters."}, 400
    with closing(watches.connect()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM attempts WHERE stamp<?", (time.time()-600,))
        ip = request.remote_addr or "local"
        if db.execute("SELECT COUNT(*) FROM attempts WHERE ip=?", (ip,)).fetchone()[0] >= 12:
            return {"error": "Too many attempts. Try again in 10 minutes."}, 429
        attempt = db.execute("INSERT INTO attempts VALUES (?,?)", (ip, time.time())).lastrowid
        row = db.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        if request.path.endswith("/register"):
            code = data.get("code")
            if not isinstance(code, str):
                return {"error": "Enter an invitation code."}, 400
            key = digest(code.strip())
            invitation = db.execute("SELECT owner FROM invitations WHERE token=? AND expires>?",
                                    (key, time.time())).fetchone()
            setup = not db.execute("SELECT 1 FROM users").fetchone()
            if not invitation or bool(invitation["owner"]) != setup:
                return {"error": "Invalid or expired invitation."}, 400
            if row:
                return {"error": "This email already has an account. Sign in instead."}, 409
            uid = db.execute("INSERT INTO users(email,password) VALUES (?,?)",
                             (email, generate_password_hash(password))).lastrowid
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


@auth.post("/invitations")
def invitation():
    if g.uid != 1:
        return {"error": "Only the owner can invite people."}, 403
    with closing(watches.connect()) as db, db:
        return {"code": invite(db)}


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
        db.execute("UPDATE users SET password=? WHERE id=?", (generate_password_hash(data["password"]), g.uid))
        db.execute("DELETE FROM sessions WHERE user=?", (g.uid,))
        return sign_in(db, g.uid)
