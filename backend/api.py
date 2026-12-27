from datetime import date
from uuid import uuid4
from time import monotonic
from collections import OrderedDict
from threading import Lock
import re

from . import flights, watches, filters

from types import SimpleNamespace

import airportsdata
from flask import Blueprint, request, current_app

import track

recent = OrderedDict()
return_sets = OrderedDict()
cache_lock = Lock()
api = Blueprint("api", __name__)
airports = airportsdata.load("IATA")


@api.get("/airports")
def directory():
    return [[code, a["city"], a["name"], a["country"]] for code, a in airports.items()]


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
    for flag in ("carry", "checked", "through"):
        if data.get(flag) is True:
            setattr(args, flag, True)
    query, key, url = track.prepare(args)
    try:
        options, market = flights.fetch(query, args)
    except Exception:
        current_app.logger.exception("Google Flights lookup failed")
        return {"error": "Couldn’t load fares. Try Google Flights directly.", "url": url}, 502
    if not options:
        return {"error": "No matching fares returned.", "url": url}
    if data.get("preview") is True:
        return {"fares": options}
    lowest = {}
    for item in options:
        lowest.setdefault(item["airline"], item["price"])
    track.save(key, lowest)
    token = uuid4().hex
    with cache_lock:
        recent[token] = (monotonic(), args, options, market)
        if len(recent)>32:
            recent.popitem(last=False)
    return dict(url=url, fares=options, market=market, token=token,
                domestic=airports[origin]["country"]==airports[dest]["country"]=="US",
                us=airports[origin]["country"]=="US")


@api.get("/history")
def history():
    return track.history()


@api.get("/watches")
def listing():
    return watches.listing()


@api.post("/watches")
def watch():
    data = request.get_json()
    if not isinstance(data,dict) or not isinstance(data.get("token"), str):
        return {"error":"Invalid search."},400
    with cache_lock:
        cached = recent.get(data["token"])
    if not cached or monotonic()-cached[0]>1800:
        return {"error":"Please refresh this search before watching."},409
    _, args, options, market = cached
    search = "flight" not in data
    if "returnId" in data:
        if search or not args.back:
            return {"error": "Choose both flights."}, 400
        with cache_lock:
            returns = return_sets.get((data["token"], data["flight"])) if isinstance(data["flight"], str) else None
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
    watches.add(args, item, target, market, search=search)
    return {"ok":True}


@api.delete("/watches/<int:key>")
def stop(key):
    watches.remove(key)
    return {"ok":True}


def selected_flight():
    data = request.get_json()
    if not isinstance(data, dict) or not isinstance(data.get("token"), str):
        return {"error": "Invalid search."}, 400
    with cache_lock:
        cached = recent.get(data["token"])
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
        returns, _ = flights.fetch(track.make_query(args), args, outbound=item)
    except Exception:
        return {"error": "Couldn’t load return flights. Try again or continue on Google Flights."}, 502
    with cache_lock:
        return_sets[request.get_json()["token"], item["id"]] = returns
        if len(return_sets) > 64:
            return_sets.popitem(last=False)
    return {"returns": returns}, 200, {"Cache-Control": "no-store"}


@api.post("/booking")
def booking_link():
    from . import booking
    selection, error = selected_flight()
    if error:
        return selection, error
    args, item = selection
    direct = None
    if not args.back:
        try:
            direct = booking.resolve(item)
        except Exception:
            # Do not log transient airline URLs or prevent the normal booking link.
            current_app.logger.warning("Booking lookup unavailable")
    return {"direct": direct if booking.united_destination(direct) else None}, 200, {
        "Cache-Control": "no-store"
    }
