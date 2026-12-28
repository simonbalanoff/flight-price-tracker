"""Adapter for the two outbound groups in Google Flights' embedded data."""
import json
import logging
import time
from .links import itinerary, selected_legs, encoded, integer, message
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
    response = client.get(url, params={**query.params(), "gl": "US"})
    if response.status_code in (500, 502, 503, 504):
        raise IncompleteResponse(f"HTTP {response.status_code}")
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
    if (type(amount) is not int or amount <= 0 or first[3] != args.origin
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
    page = LexborHTMLParser(html)
    reason = "missing search script"
    title = page.css_first("title")
    if title and "verifying" in title.text().lower():
        reason = "verification page"
    shapes = []
    for script in page.css('script[class^="ds:"]'):
        data = script.text().partition("data:")[2].lstrip()
        try:
            payload, _ = json.JSONDecoder().raw_decode(data)
        except ValueError:
            reason = "invalid search JSON"
            continue
        size = len(payload) if isinstance(payload, list) else -1
        shapes.append((size, len(data)))
        if size < 4:
            continue
        for group in payload[2:4]:
            if not isinstance(group, list) or not group or not isinstance(group[0], list):
                continue
            for row in group[0]:
                try:
                    leg = row[0][2][0]
                    if isinstance(leg, list) and len(leg) >= 23 and isinstance(leg[20], list):
                        return payload
                except (IndexError, TypeError, KeyError):
                    continue
    if shapes:
        reason = f"no flight rows ({len(html)} chars, script fields and sizes {shapes[:10]})"
    raise IncompleteResponse(reason)


def _airport_query(query):
    info = query.pb()
    for segment in info.data:
        for airport in (segment.from_airport, segment.to_airport):
            airport.MergeFromString(integer(1, 1))
    data = integer(1, 28) + integer(2, 2) + info.SerializeToString()
    data += integer(14, 1) + message(16, integer(1, 2**64 - 1))
    return SimpleNamespace(params=lambda: dict(query.params(), tfs=encoded(data), hl="en"))


def _lookup(query, args, outbound):
    criteria = args
    request = query
    if outbound:
        request = ReturnQuery(outbound["itinerary"])
        criteria = SimpleNamespace(**{**vars(args), "origin": args.destination,
                                      "destination": args.origin, "depart": args.back})
    attempts = ((request, URL), (request, URL + "/search")) if outbound else (
        (_airport_query(query), URL), (query, URL + "/search"), (query, URL))
    empty = None
    for index, (search, url) in enumerate(attempts):
        try:
            payload = _parse_payload(fetch_flights_html(search, url))
            result = _options(payload, criteria, query, args, outbound)
            if result[0]:
                return result
            empty = result
            reason = "no matching fares"
        except Exception as exc:
            if isinstance(exc, IncompleteResponse):
                reason = str(exc)
            elif isinstance(exc, (TimeoutError, ConnectionResetError)) or any(
                    word in str(exc).lower() for word in
                    ("timeout", "timed out", "connection reset", "temporarily unavailable")):
                reason = "transport failure"
            else:
                raise
        logging.getLogger(__name__).warning("Flights attempt %d on %s: %s", index + 1, url, reason)
        if index + 1 < len(attempts):
            time.sleep(0.4)
    if empty is not None:
        return empty
    raise IncompleteResponse(reason)


def _options(payload, criteria, query, args, outbound):
    found = {}
    malformed = 0
    for group in payload[2:4]:
        if not group:
            continue
        if not isinstance(group, list) or not isinstance(group[0], list):
            malformed += 1
            continue
        for row in group[0]:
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
        raise IncompleteResponse("Unreadable fare data")
    return sorted(found.values(), key=lambda f: f["price"]), None if outbound else insights(payload, args)
