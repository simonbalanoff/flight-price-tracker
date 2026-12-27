import json
import logging
import sqlite3
import threading
import time
from contextlib import closing
from datetime import date
from itertools import groupby
from types import SimpleNamespace

import track
from . import flights, filters

INTERVAL = 6 * 3600
lock = threading.Lock()


def connect():
    db = sqlite3.connect(track.DATABASE)
    db.row_factory = sqlite3.Row
    db.executescript("""
        CREATE TABLE IF NOT EXISTS watches(
            id INTEGER PRIMARY KEY AUTOINCREMENT, trip TEXT, flight TEXT, target INTEGER,
            details TEXT, market TEXT, checked INTEGER, status TEXT, UNIQUE(trip, flight));
        CREATE TABLE IF NOT EXISTS observations(
            watch INTEGER REFERENCES watches(id) ON DELETE CASCADE, stamp INTEGER, price INTEGER);
        PRAGMA foreign_keys = ON;
    """)
    return db


def unpack(trip):
    args = SimpleNamespace(**json.loads(trip))
    args.depart = date.fromisoformat(args.depart)
    if args.back:
        args.back = date.fromisoformat(args.back)
    return args


def observe(db, key, item, market, status):
    now = int(time.time())
    db.execute("""UPDATE watches SET checked=?, status=?, details=COALESCE(?,details),
                  market=COALESCE(?,market) WHERE id=?""",
               (now, status, json.dumps(item) if item else None,
                json.dumps(market) if market else None, key))
    if item:
        db.execute("INSERT INTO observations VALUES (?,?,?)", (key, now, item["price"]))


def best_match(options, airlines, criteria=None):
    return min((f for f in options if (not airlines or f["airline"] in airlines)
                and filters.matches(f, criteria or {})),
               key=lambda f: f["price"], default=None)


def add(args, item, target, market, *, search=False):
    # Flight IDs begin with an airport code. Reserve '*' for a whole search.
    flight = "*" if search else item["id"]
    trip = json.dumps(vars(args), default=str, sort_keys=True)
    with closing(connect()) as db, db:
        cursor = db.execute("INSERT OR IGNORE INTO watches(trip,flight,target) VALUES (?,?,?)",
                            (trip, flight, target))
        if cursor.rowcount:
            observe(db, cursor.lastrowid, item, market, "ok")
        else:
            db.execute("UPDATE watches SET target=? WHERE trip=? AND flight=?",
                       (target, trip, flight))


def listing():
    with closing(connect()) as db:
        result = []
        for row in db.execute("SELECT * FROM watches ORDER BY id DESC"):
            args = unpack(row["trip"])
            samples = db.execute("SELECT stamp,price FROM observations WHERE watch=? ORDER BY rowid",
                                 (row["id"],)).fetchall()
            result.append(dict(id=row["id"], trip=json.loads(row["trip"]),
                               search=row["flight"] == "*",
                               item=json.loads(row["details"]), target=row["target"],
                               market=json.loads(row["market"] or "null"),
                               url=track.prepare(args)[2], checked=row["checked"],
                               prices=[s["price"] for s in samples], seen=samples[-1]["stamp"],
                               status="ended" if args.depart < date.today() else row["status"]))
        return result


def remove(key):
    with closing(connect()) as db, db:
        db.execute("DELETE FROM watches WHERE id=?", (key,))


def check_due():
    with lock, closing(connect()) as db:
        due = db.execute("SELECT * FROM watches WHERE checked<=? ORDER BY trip",
                         (time.time() - INTERVAL,)).fetchall()
        for trip, group in groupby(due, lambda row: row["trip"]):
            args = unpack(trip)
            if args.depart < date.today():
                continue
            try:
                choices, market = flights.fetch(track.make_query(args), args)
                items = {item["id"]: item for item in choices}
                status = "missing"
            except Exception:
                logging.exception("Watch check failed")
                items, market, status = {}, None, "failed"
            with db:
                for row in group:
                    if row["flight"] == "*":
                        item = best_match(items.values(), args.watch_airlines, getattr(args, "filters", None))
                    else:
                        item = items.get(row["flight"])
                    if db.execute("SELECT 1 FROM watches WHERE id=?", (row["id"],)).fetchone():
                        observe(db, row["id"], item, market, "ok" if item else status)


def run():
    while True:
        try:
            check_due()
        except Exception:
            logging.exception("Unable to update watches")
        time.sleep(60)
