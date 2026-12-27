from pathlib import Path

from flask import Flask, send_from_directory
from backend.api import api

dist = Path(__file__).parent / "frontend" / "dist"
app = Flask(__name__, static_folder=str(dist / "assets"), static_url_path="/assets")
app.config.update(TRUSTED_HOSTS=["localhost", "127.0.0.1"], MAX_CONTENT_LENGTH=4096)
app.register_blueprint(api, url_prefix="/api")


@app.get("/results")
@app.get("/")
def home():
    return send_from_directory(dist, "index.html")


if __name__ == "__main__":
    from threading import Thread
    from backend.watches import run
    Thread(target=run, daemon=True).start()
    app.run(port=5050)
