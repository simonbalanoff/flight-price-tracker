"""Signed-in users cannot invoke the scheduler. Only the scheduler secret can."""
import os
import secrets
import time
from contextlib import closing

from flask import request

from . import alerts, watches
from .database import connect, hosted


def tick():
    secret = os.getenv("CRON_SECRET")
    if not secret or not hosted():
        return {"error": "Scheduler disabled"}, 503
    if not secrets.compare_digest(request.headers.get("Authorization", "").encode(),
                                  ("Bearer " + secret).encode()):
        return {"error": "Unauthorized"}, 401

    # A pooled Neon connection cannot hold session locks between transactions.
    lease = secrets.token_hex(16)
    now = int(time.time())
    with closing(connect()) as db:
        claim = db.execute("""INSERT INTO scheduler(job,lease,expires) VALUES('tick',?,?)
                           ON CONFLICT(job) DO UPDATE SET lease=excluded.lease,expires=excluded.expires
                           WHERE scheduler.expires<=? RETURNING lease""", (lease, now+300, now))
        if not claim.fetchone():
            return {"busy": True}
        try:
            db.execute("DELETE FROM snapshots WHERE expires<=?", (now,))
            try:
                checked = watches.check_due(limit=1)
            finally:
                alerts.flush(db, limit=1)
            return {"checked": checked}
        finally:
            db.execute("DELETE FROM scheduler WHERE job='tick' AND lease=?", (lease,))
