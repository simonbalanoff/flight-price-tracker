import json
import logging
from .database import connect, serialize, departure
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


def add(args, item, target, market, *, owner, search=False):
    # Flight IDs begin with an airport code. Reserve '*' for a whole search.
    flight = "*" if search else item["id"]
    trip = json.dumps(vars(args), default=str, sort_keys=True)
    with closing(connect()) as db, db:
        cursor = db.execute("INSERT INTO watches(trip,flight,target,owner) VALUES (?,?,?,?) ON CONFLICT DO NOTHING RETURNING id",
                            (trip, flight, target, owner))
        inserted = cursor.fetchone()
        if inserted:
            observe(db, inserted[0], item, market, "ok")
        else:
            previous = db.execute("SELECT id,archived FROM watches WHERE trip=? AND flight=? AND owner=?",
                                  (trip, flight, owner)).fetchone()
            db.execute("UPDATE watches SET target=?,archived=0 WHERE id=?", (target, previous["id"]))
            if previous["archived"]:
                observe(db, previous["id"], item, market, "ok")


def listing(owner):
    with closing(connect()) as db:
        result = []
        for row in db.execute("SELECT * FROM watches WHERE owner=? ORDER BY id DESC",(owner,)):
            args = unpack(row["trip"])
            samples = db.execute("SELECT stamp,price FROM observations WHERE watch=? ORDER BY rowid",
                                 (row["id"],)).fetchall()
            departed = args.depart < date.today()
            ended = departed or bool(row["archived"])
            delay = 3600 if row["status"] == "failed" else INTERVAL
            result.append(dict(id=row["id"], mail=alerts.rule(db, owner, row["id"]), trip=json.loads(row["trip"]),
                               search=row["flight"] == "*",
                               item=json.loads(row["details"]), target=row["target"],
                               market=json.loads(row["market"] or "null"),
                               url=track.prepare(args)[2], checked=row["checked"],
                               prices=[s["price"] for s in samples], seen=samples[-1]["stamp"],
                               stamps=[s["stamp"] for s in samples], departed=departed,
                               nextCheck=None if ended else row["checked"] + delay,
                               status="ended" if ended else row["status"]))
        return result


def archive(key, owner, archived):
    with closing(connect()) as db, db:
        changed = db.execute(f"""UPDATE watches SET archived=? WHERE id=? AND owner=?
                              AND {departure(db)} >= ?""",
                             (int(archived), key, owner, date.today().isoformat()))
        if changed.rowcount and archived:
            db.execute("DELETE FROM mail_queue WHERE watch=?", (key,))
        return changed.rowcount


def remove(key, owner):
    with closing(connect()) as db, db:
        db.execute("DELETE FROM mail_rules WHERE watch=? AND owner=?", (key,owner))
        return db.execute("DELETE FROM watches WHERE id=? AND owner=?", (key, owner)).rowcount


def search_group(row):
    # Several watches can evaluate different criteria on one set of live fares.
    trip = json.loads(row["trip"])
    trip.pop("watch_airlines", None)
    trip.pop("filters", None)
    return json.dumps(trip, sort_keys=True)


def check_due(limit=None):
    with lock, closing(connect()) as db:
        # Skip archived rows and recheck interrupted lookups sooner than valid results.
        now = time.time()
        due = db.execute(f"""SELECT * FROM watches WHERE archived=0 AND {departure(db)} >= ?
                            AND (checked<=? OR (status='failed' AND checked<=?)) ORDER BY checked, id""",
                         (date.today().isoformat(), now - INTERVAL, now - 3600)).fetchall()
        check_rows(db, due[:limit])
        return len(due[:limit])


def refresh(key, owner):
    with closing(connect()) as db:
        if not lock.acquire(blocking=False):
            return {"error": "A fare check is in progress. Try again shortly."}, 409
        try:
            row = db.execute(f"""SELECT * FROM watches WHERE id=? AND owner=? AND archived=0
                                AND {departure(db)} >= ?""",
                             (key, owner, date.today().isoformat())).fetchone()
            if not row:
                return {"error": "Active watch not found."}, 404
            check_rows(db, [row])
            current = db.execute("SELECT status FROM watches WHERE id=? AND owner=? AND archived=0",
                                 (key, owner)).fetchone()
            if not current:
                return {"error": "Watch is no longer active."}, 409
            return {"status": current["status"]}, 200
        finally:
            lock.release()


def check_rows(db, rows):
    for trip, group in groupby(sorted(rows, key=search_group), search_group):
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
                serialize(db)
                current = db.execute("SELECT * FROM watches WHERE id=?", (row["id"],)).fetchone()
                if (not current or current["archived"] or current["checked"] != row["checked"]
                        or args.depart < date.today()):
                    continue
                if item:
                    alerts.enqueue(db, current, item, int(time.time()))
                observe(db, row["id"], item, market, "ok" if item else item_status)


def run():
    while True:
        try:
            check_due()
        except Exception:
            logging.exception("Unable to update watches")
        try:
            with closing(connect()) as db:
                alerts.flush(db)
        except Exception:
            logging.exception("Unable to process email notifications")
        time.sleep(60)
