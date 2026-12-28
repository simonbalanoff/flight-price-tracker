"""Adapter for the two outbound groups in Google Flights' embedded data."""
import json
import time
from .links import itinerary, selected_legs
from types import SimpleNamespace
from urllib.parse import parse_qsl, urlsplit
from fast_flights.querying import Query
from track import accepts_stops, make_query
from datetime import date, datetime, timedelta, timezone
from statistics import median

from fast_flights.fetcher import URL
from primp import Client
from selectolax.lexbor import LexborHTMLParser


def fetch_flights_html(query, url):
    # Bound provider waits so a stalled lookup cannot block the watch scheduler.
    client = Client(impersonate="chrome_145", impersonate_os="macos", referer=True,
                    cookie_store=True, timeout=8, connect_timeout=5)
    response = client.get(url, params=query.params())
    if response.status_code != 200:
        raise RuntimeError(f"Flight provider returned HTTP {response.status_code}")
    if response.text and ("unusual traffic" in response.text.lower() or "/sorry/" in str(response.url)):
        raise RuntimeError("Provider traffic restriction")
    return response.text


def clock(parts):
    hour, minute = (parts + [0, 0])[:2]
    return f"{hour or 0:02}:{minute or 0:02}"


def option(row, args):
    flight = row[0]
    legs = flight[2]
    first, last = legs[0], legs[-1]
    amount = row[1][0][1]
    if (not isinstance(amount, int) or amount <= 0 or first[3] != args.origin
            or last[6] != args.destination or date(*first[20]) != args.depart
            or not accepts_stops(args, len(legs) - 1)
            or (args.airline and flight[0] not in args.airline)):
        return None
    numbers = [f"{leg[22][0]} {leg[22][1]}" for leg in legs]
    key = "|".join(f"{leg[3]}-{leg[6]}-{date(*leg[20])}-{number}"
                   for leg, number in zip(legs, numbers))
    duration = flight[9] if len(flight) > 9 else None
    if type(duration) is not int or duration <= 0:
        duration = first[11] if len(legs) == 1 else None
    waits = flight[13] if len(flight) > 13 and isinstance(flight[13], list) else []
    layovers = []
    for i in range(len(legs) - 1):
        wait = waits[i] if i < len(waits) else None
        minutes = wait[0] if isinstance(wait, list) and wait else None
        layovers.append(minutes if type(minutes) is int and minutes >= 0 else None)
    return dict(duration=duration, layovers=layovers, id=key, airline=" + ".join(flight[1]), code=flight[0], price=amount,
                numbers=numbers, leave=clock(first[8]), arrive=clock(last[10]),
                days=(date(*last[21]) - args.depart).days, via=[leg[6] for leg in legs[:-1]])


def insights(payload, args):
    # This series is route-level, never a history for an individual flight.
    try:
        points = payload[5][10][0]
        daily = {datetime.fromtimestamp(t / 1000, timezone.utc).date(): price
                 for t, price in points if isinstance(price, int) and price > 0}
    except (IndexError, TypeError, ValueError, OverflowError, OSError):
        return None
    if len(daily) < 2:
        return None
    dates = sorted(daily)
    prices = [daily[d] for d in dates]
    low = min(prices)
    return dict(prices=prices, dates=[d.isoformat() for d in dates],
                start=dates[0].isoformat(), end=dates[-1].isoformat(),
                low=low, median=median(prices),
                lead=(args.depart - dates[prices.index(low)]).days,
                trend=median(prices[-7:])-median(prices[-14:-7]) if len(prices)>=14 else None)


class ReturnQuery(Query):
    """Send the selected outbound and its fare reference through the normal search."""
    def __init__(self, url):
        self.selection = dict(parse_qsl(urlsplit(url).query))

    def params(self):
        return self.selection


def fetch(query, args, *, outbound=None, recover=True):
    options, market = _lookup(query, args, outbound)
    if outbound or not recover or not args.airline or len(args.airline) < 2:
        return options, market
    # A combined query can omit an explicitly requested carrier. Try one narrower
    # query without replacing usable results or multiplying requests per airline.
    missing = sorted(set(args.airline) - {f["code"] for f in options})
    if missing and options:
        narrower = SimpleNamespace(**{**vars(args), "airline": missing})
        try:
            extra, _ = _lookup(make_query(narrower), narrower, None)
        except Exception:
            return options, market
        by_id = {f["id"]: f for f in options}
        for f in extra:
            if f["id"] not in by_id or f["price"] < by_id[f["id"]]["price"]:
                by_id[f["id"]] = f
        options = sorted(by_id.values(), key=lambda f: f["price"])
    return options, market


class IncompleteResponse(ValueError):
    """The provider returned a landing page or stub instead of search data."""


def _parse_payload(html):
    script = LexborHTMLParser(html).css_first(r"script.ds\:1")
    data = script.text().partition("data:")[2].rsplit(",", 1)[0] if script else ""
    if not data:
        raise IncompleteResponse("Missing flights data")
    payload = json.loads(data.removesuffix("errorHasStatus: true").rstrip(","))
    if not isinstance(payload, list) or len(payload) < 4:
        raise IncompleteResponse("Incomplete flight data")
    return payload


def _fare_payload(query):
    # The generic Flights URL sometimes returns the homepage. Selected outbound
    # queries work best on that URL, so try it first for the return leg.
    urls = (URL + "/search", URL)
    if isinstance(query, ReturnQuery):
        urls = urls[::-1]
    for attempt, url in enumerate(urls):
        try:
            return _parse_payload(fetch_flights_html(query, url))
        except Exception as exc:
            transient = isinstance(exc, (IncompleteResponse, TimeoutError, ConnectionResetError)) or any(
                word in str(exc).lower() for word in
                ("timeout", "timed out", "connection reset", "temporarily unavailable"))
            if attempt or not transient:
                raise
            time.sleep(0.6)


def _lookup(query, args, outbound):
    criteria = args
    request = query
    if outbound:
        request = ReturnQuery(outbound["itinerary"])
        criteria = SimpleNamespace(**{**vars(args), "origin": args.destination,
                                      "destination": args.origin, "depart": args.back})
    payload = _fare_payload(request)
    found = {}
    malformed = 0
    for group in payload[2:4]:
        for row in (group and group[0]) or []:
            try:
                item = option(row, criteria)
            except (TypeError, IndexError, ValueError, KeyError):
                malformed += 1
                continue
            if item and (item["id"] not in found or item["price"] < found[item["id"]]["price"]):
                if outbound:
                    arrived = args.depart + timedelta(days=outbound["days"])
                    if args.back < arrived or (args.back == arrived and item["leave"] <= outbound["arrive"]):
                        continue
                legs = row[0][2]
                if args.back and not outbound:
                    item["segments"] = selected_legs(legs)
                item["itinerary"] = itinerary(
                    query, legs, row[1][1] if len(row[1]) > 1 else None,
                    outbound=outbound["segments"] if outbound else None)
                found[item["id"]] = item
    if malformed and not found:
        raise ValueError("Unreadable fare data")
    return sorted(found.values(), key=lambda f: f["price"]), None if outbound else insights(payload, args)
