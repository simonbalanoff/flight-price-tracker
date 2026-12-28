from datetime import date
from uuid import uuid4
from time import monotonic
from collections import OrderedDict
from threading import Lock
import re
import json

from . import flights, watches, filters, cache
from contextlib import closing

from types import SimpleNamespace

import airportsdata
from flask import Blueprint, Response, request, current_app, g

import track

recent = OrderedDict()
return_sets = OrderedDict()
cache_lock = Lock()
api = Blueprint("api", __name__)
airports = airportsdata.load("IATA")


airport_json = json.dumps([[code, a["city"], a["name"], a["country"]]
                           for code, a in airports.items()], separators=(",", ":")).encode()


@api.get("/airports")
def directory():
    response = Response(airport_json, mimetype="application/json")
    response.cache_control.public = True
    response.cache_control.max_age = 86400
    response.add_etag()
    return response.make_conditional(request)


@api.post("/search")
def search():
    data = request.get_json()
    if not isinstance(data, dict):
        return {"error": "Invalid search."}, 400
    origin, dest = data.get("origin"), data.get("destination")
    if not all(isinstance(code, str) and code in airports for code in (origin, dest)) or origin == dest:
        return {"error": "Choose two different airports."}, 400
    try:
        depart = date.fromisoformat(data["depart"])
        back = date.fromisoformat(data["back"]) if data.get("back") else None
        if depart < date.today() or (back and back < depart):
            raise ValueError
    except (KeyError, TypeError, ValueError):
        return {"error": "Check your travel dates."}, 400

    codes = data.get("airlines", [])
    if not isinstance(codes, list) or len(codes)>20 or not all(
            isinstance(code,str) and re.fullmatch("[A-Z0-9]{2}", code) for code in codes):
        return {"error": "Invalid airline filter."}, 400
    minimum = data.get("minStops", 0)
    maximum = data.get("maxStops", 0 if data.get("nonstop") is True else None)
    if (type(minimum) is not int or minimum not in range(4)
            or (maximum is not None and (type(maximum) is not int or not minimum <= maximum <= 3))):
        return {"error": "Choose a valid minimum and maximum number of stops."}, 400
    args = SimpleNamespace(origin=origin, destination=dest, depart=depart, back=back,
                           airline=sorted(set(codes)) or None, nonstop=maximum == 0,
                           min_stops=minimum, max_stops=maximum,
                           standard=data.get("standard") is True)
    adults, children = data.get("adults", 1), data.get("children", 0)
    cabin = data.get("cabin", "economy")
    if (type(adults) is not int or type(children) is not int or adults < 1 or children < 0
            or adults + children > 9 or cabin not in ("economy", "premium-economy", "business", "first")):
        return {"error": "Choose a cabin and up to nine travelers including an adult."}, 400
    if adults != 1:
        args.adults = adults
    if children:
        args.children = children
    if cabin != "economy":
        args.cabin = cabin
    for flag in ("carry", "checked", "through"):
        if data.get(flag) is True:
            setattr(args, flag, True)
    query, key, url = track.prepare(args)
    try:
        if data.get("cache") is True:
            options, market, age = cache.lookup((g.uid,key), query, args, data.get("fresh") is True,
                                               data.get("preview") is True)
        else:
            options, market = flights.fetch(query, args)
            age = None
    except Exception:
        current_app.logger.exception("Google Flights lookup failed")
        return {"error": "Couldn’t load fares. Try Google Flights directly.", "url": url}, 502
    if not options:
        return {"error": "No fares returned for these dates and stops. Try nearby dates or widen your search.", "url": url}
    if data.get("preview") is True:
        return {"fares": options}
    lowest = {}
    for item in options:
        lowest.setdefault(item["airline"], item["price"])
    if g.uid and age is None:
        track.save(key, lowest, owner=g.uid)
    search_url = data.get("searchUrl")
    if g.uid and isinstance(search_url, str) and search_url.startswith("/results?"):
        from urllib.parse import parse_qsl, urlencode
        clean = "/results?" + urlencode([(k,v) for k,v in parse_qsl(search_url.partition("?")[2]) if k!="fresh"])
        with closing(watches.connect()) as db, db:
            label = origin + (" ↔ " if back else " → ") + dest
            dates = str(depart) + (" – " + str(back) if back else "")
            db.execute("INSERT OR REPLACE INTO recent_searches VALUES(?,?,?,?,?)",
                       (g.uid, clean, label, dates, str(depart)))
            db.execute("""DELETE FROM recent_searches WHERE user=? AND rowid NOT IN
                       (SELECT rowid FROM recent_searches WHERE user=? ORDER BY rowid DESC LIMIT 6)""",(g.uid,g.uid))
    token = uuid4().hex
    with cache_lock:
        recent[g.uid, token] = (monotonic(), args, options, market)
        if len(recent)>32:
            recent.popitem(last=False)
    return dict(url=url, cachedSeconds=age, fares=options, market=market, token=token,
                domestic=airports[origin]["country"]==airports[dest]["country"]=="US",
                us=airports[origin]["country"]=="US")


@api.route("/recent", methods=["GET","DELETE"])
def recent_searches():
    with closing(watches.connect()) as db, db:
        if request.method == "DELETE":
            db.execute("DELETE FROM recent_searches WHERE user=?", (g.uid,))
            return {"ok": True}
        return [dict(row) for row in db.execute(
            "SELECT url,label,dates,depart FROM recent_searches WHERE user=? ORDER BY rowid DESC", (g.uid,))]


@api.get("/history")
def history():
    return track.history(owner=g.uid)


@api.get("/watches")
def listing():
    return watches.listing(g.uid)


@api.post("/watches")
def watch():
    data = request.get_json()
    if not isinstance(data,dict) or not isinstance(data.get("token"), str):
        return {"error":"Invalid search."},400
    with cache_lock:
        cached = recent.get((g.uid, data["token"]))
    if not cached or monotonic()-cached[0]>1800:
        return {"error":"Please refresh this search before watching."},409
    _, args, options, market = cached
    search = "flight" not in data
    if "returnId" in data:
        if search or not args.back:
            return {"error": "Choose both flights."}, 400
        with cache_lock:
            returns = return_sets.get((g.uid, data["token"], data["flight"])) if isinstance(data["flight"], str) else None
        out = next((f for f in options if f["id"] == data["flight"]), None)
        inbound = next((f for f in returns or [] if f["id"] == data["returnId"]), None)
        if not out or not inbound:
            return {"error": "Refresh return options and try again."}, 409
        item = watches.pair(out, inbound)
    elif search:
        names = data.get("airlines", [])
        available = {f["airline"] for f in options}
        if not isinstance(names, list) or not all(isinstance(n, str) and n in available for n in names):
            return {"error": "Choose airlines from these results."}, 400
        args = SimpleNamespace(**vars(args), watch_airlines=sorted(set(names)))
        criteria = data.get("filters", {})
        if not filters.valid(criteria):
            return {"error": "Check your filter ranges."}, 400
        if criteria:
            args.filters = criteria
        item = watches.best_match(options, args.watch_airlines, criteria)
    else:
        item = next((f for f in options if f["id"] == data["flight"]), None)
    target = data.get("target")
    if not item or (target is not None and (type(target)!=int or not 0<target<10000000)):
        return {"error":"Invalid flight or target."},400
    watches.add(args, item, target, market, owner=g.uid, search=search)
    return {"ok":True}


@api.post("/watches/<int:key>/refresh")
def refresh_watch(key):
    return watches.refresh(key, g.uid)


@api.patch("/watches/<int:key>")
def update_target(key):
    data = request.get_json()
    if isinstance(data, dict) and "archived" in data:
        if type(data["archived"]) is not bool or len(data) != 1:
            return {"error": "Invalid archive setting."}, 400
        if not watches.archive(key, g.uid, data["archived"]):
            return {"error": "Watch not found or departure has passed."}, 404
        return {"ok": True}
    if not isinstance(data, dict) or "target" not in data:
        return {"error": "Specify a price target."}, 400
    target = data["target"]
    if target is not None and (type(target) is not int or not 0 < target < 10000000):
        return {"error": "Choose a positive whole-dollar target."}, 400
    with closing(watches.connect()) as db, db:
        changed = db.execute("UPDATE watches SET target=? WHERE id=? AND owner=?", (target, key, g.uid))
        if not changed.rowcount:
            return {"error": "Watch no longer exists."}, 404
    return {"ok": True}


@api.delete("/watches/<int:key>")
def stop(key):
    if not watches.remove(key, g.uid):
        return {"error":"Watch no longer exists."},404
    return {"ok":True}


def selected_flight():
    data = request.get_json()
    if not isinstance(data, dict) or not isinstance(data.get("token"), str):
        return {"error": "Invalid search."}, 400
    with cache_lock:
        cached = recent.get((g.uid, data["token"]))
    if not cached or monotonic() - cached[0] > 1800:
        return {"error": "Search expired."}, 410
    _, args, options, _ = cached
    item = next((f for f in options if f["id"] == data.get("flight")), None)
    if not item:
        return {"error": "Unknown flight."}, 404
    return (args, item), None


@api.post("/returns")
def return_options():
    selection, error = selected_flight()
    if error:
        return selection, error
    args, item = selection
    if not args.back or not item.get("segments"):
        return {"error": "Choose a round-trip outbound flight."}, 400
    try:
        key = (g.uid, request.get_json()["token"], item["id"])
        returns, _, _ = cache.lookup(key, track.make_query(args), args, outbound=item)
    except Exception:
        return {"error": "Couldn’t load return flights. Try again or continue on Google Flights."}, 502
    with cache_lock:
        return_sets[key] = returns
        if len(return_sets) > 64:
            return_sets.popitem(last=False)
    return {"returns": returns}, 200, {"Cache-Control": "no-store"}


@api.get("/nearby/<code>")
def nearby(code):
    from math import asin, cos, radians, sin, sqrt

    if code not in airports:
        return {"error": "Unknown airport."}, 400
    center = airports[code]
    lat = radians(center["lat"])
    choices = []
    for key, a in airports.items():
        if key == code or abs(center["lat"] - a["lat"]) > 1.5:
            continue
        other = radians(a["lat"])
        h = sin((lat-other)/2)**2 + cos(lat)*cos(other)*sin(radians(center["lon"]-a["lon"])/2)**2
        miles = round(7918 * asin(sqrt(min(1, h))))
        if miles <= 100:
            choices.append(dict(code=key, name=a["name"], miles=miles))
    return sorted(choices, key=lambda a: a["miles"])
