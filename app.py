import os
from urllib.parse import urlsplit
from pathlib import Path

from flask import Flask, send_from_directory, request
from backend.api import api
from backend.alerts import mail
from backend.accounts import auth, identify, owner_code

dist = Path(__file__).parent / "frontend" / "dist"
app = Flask(__name__, static_folder=str(dist / "assets"), static_url_path="/assets")
app.config.update(TRUSTED_HOSTS=["localhost", "127.0.0.1"], MAX_CONTENT_LENGTH=4096)
base = os.getenv("TRACKER_URL", "http://127.0.0.1:5050").rstrip("/")
parsed = urlsplit(base)
if (not parsed.hostname or parsed.username or parsed.path or parsed.query or parsed.fragment
        or (parsed.scheme != "https" and not (parsed.scheme=="http" and parsed.hostname in ("localhost","127.0.0.1")))):
    raise ValueError("TRACKER_URL must be an HTTPS origin or local HTTP address")
app.config["TRACKER_URL"] = base
app.config["TRUSTED_HOSTS"].append(parsed.hostname)
app.register_blueprint(api, url_prefix="/api")
app.register_blueprint(mail,url_prefix="/api")
app.register_blueprint(auth, url_prefix="/api")
app.cli.add_command(owner_code)

@app.before_request
def authenticate_api():
    if request.path.startswith("/api/"):
        return identify()



@app.after_request
def response_headers(response):
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; style-src 'self' 'unsafe-inline'; "
        "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    )
    if request.path.startswith("/api/") and request.path != "/api/airports":
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/account")
@app.get("/profile")
@app.get("/results")
@app.get("/")
def home():
    return send_from_directory(dist, "index.html")


if __name__ == "__main__":
    from threading import Thread
    from backend.watches import run
    Thread(target=run, daemon=True).start()
    app.run(port=5050)
