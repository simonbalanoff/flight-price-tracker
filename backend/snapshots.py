"""Temporary search selections survive routing to different serverless instances."""
import json
import time
from collections import OrderedDict
from contextlib import closing
from threading import Lock

from .database import connect, hosted
from .watches import unpack

local = OrderedDict()
guard = Lock()
TTL = 1800


def save(owner, token, data, flight=""):
    payload = json.dumps(data, default=str, separators=(",", ":"))
    expires = int(time.time()) + TTL
    if hosted():
        with closing(connect()) as db:
            db.execute("""INSERT INTO snapshots(token,flight,owner,expires,payload) VALUES(?,?,?,?,?)
                       ON CONFLICT(token,flight) DO UPDATE SET payload=excluded.payload,
                       expires=excluded.expires WHERE snapshots.owner=excluded.owner""",
                       (token, flight, owner or 0, expires, payload))
    else:
        with guard:
            local[owner, token, flight] = expires, payload
            if len(local) > 96:
                local.popitem(last=False)


def load(owner, token, flight=""):
    if hosted():
        with closing(connect()) as db:
            row = db.execute("""SELECT payload FROM snapshots WHERE token=? AND flight=?
                              AND owner=? AND expires>?""", (token, flight, owner or 0, time.time())).fetchone()
            if not row:
                return None
            payload = row["payload"]
    else:
        with guard:
            expires, payload = local.get((owner, token, flight), (0, None))
        if expires <= time.time():
            return None
    data = json.loads(payload)
    if flight:
        return data
    args, options, market = data
    return unpack(json.dumps(args)), options, market
