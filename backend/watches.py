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
from . import flights, filters, alerts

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
        CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY, enabled INTEGER, percent INTEGER);
        CREATE INDEX IF NOT EXISTS by_watch ON observations(watch);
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


def pair(out, inbound):
    return {**out, "id": out["id"] + "~" + inbound["id"], "returnFlight": inbound,
            "price": inbound["price"], "itinerary": inbound["itinerary"]}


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


def search_group(row):
    # Several watches can evaluate different criteria on one set of live fares.
    trip = json.loads(row["trip"])
    trip.pop("watch_airlines", None)
    trip.pop("filters", None)
    return json.dumps(trip, sort_keys=True)


def check_due():
    with lock, closing(connect()) as db:
        # Skip archived rows and recheck interrupted lookups sooner than valid results.
        now = time.time()
        due = db.execute("""SELECT * FROM watches WHERE json_extract(trip,'$.depart') >= ?
                            AND (checked<=? OR (status='failed' AND checked<=?)) ORDER BY trip""",
                         (date.today().isoformat(), now - INTERVAL, now - 3600)).fetchall()
        for trip, group in groupby(sorted(due, key=search_group), search_group):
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
            # Fetch each selected outbound's returns once, outside SQLite transactions.
            returns = {}
            for row in group:
                item_status = status
                if "~" in row["flight"]:
                    out_id, in_id = row["flight"].split("~", 1)
                    out = items.get(out_id)
                    item = None
                    if out:
                        if out_id not in returns:
                            try:
                                options, _ = flights.fetch(track.make_query(args), args, outbound=out)
                                returns[out_id] = {f["id"]: f for f in options}
                            except Exception:
                                logging.exception("Return check failed")
                                returns[out_id] = None
                        if returns[out_id] is None:
                            item_status = "failed"
                        elif in_id in returns[out_id]:
                            item = pair(out, returns[out_id][in_id])
                elif row["flight"] == "*":
                    criteria = json.loads(row["trip"])
                    item = best_match(items.values(), criteria["watch_airlines"], criteria.get("filters"))
                else:
                    item = items.get(row["flight"])
                with db:
                    current = db.execute("SELECT * FROM watches WHERE id=?", (row["id"],)).fetchone()
                    if not current:
                        continue
                    prefs = alerts.settings(db)
                    observe(db, row["id"], item, market, "ok" if item else item_status)
                if item and prefs["enabled"]:
                    previous = json.loads(current["details"])["price"]
                    body = alerts.message(previous, item["price"], current["target"], prefs["percent"])
                    if body:
                        alerts.notify(f"{args.origin} → {args.destination} · {args.depart}", body)


def run():
    while True:
        try:
            check_due()
        except Exception:
            logging.exception("Unable to update watches")
        time.sleep(60)
