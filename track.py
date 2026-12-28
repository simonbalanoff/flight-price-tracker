"""Check Google Flights once and compare with local fare history."""
import argparse
import re
import sqlite3
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

from fast_flights import FlightQuery, Passengers, create_query, get_flights


def stop_limits(args):
    # Older saved watches and the CLI use the nonstop flag.
    if getattr(args, "nonstop", False):
        return 0, 0
    return getattr(args, "min_stops", 0), getattr(args, "max_stops", None)


def accepts_stops(args, count):
    minimum, maximum = stop_limits(args)
    return count >= minimum and (maximum is None or count <= maximum)


def make_query(args):
    outbound = FlightQuery(args.depart.isoformat(), args.origin, args.destination)
    legs = [outbound]
    if args.back:
        legs.append(FlightQuery(args.back.isoformat(), args.destination, args.origin))
    for leg in legs:
        leg.airlines = args.airline
        _, maximum = stop_limits(args)
        if maximum is not None and maximum <= 2:
            leg.max_stops = maximum
    return create_query(flights=legs, trip="round-trip" if args.back else "one-way",
                        passengers=Passengers(adults=getattr(args, "adults", 1),
                                              children=getattr(args, "children", 0)),
                        seat=getattr(args, "cabin", "economy"),
                        currency="USD", language="en-US",
                        carry_on_bags=int(getattr(args, "carry", False)),
                        checked_bags=int(getattr(args, "checked", False)),
                        hide_separate_and_self_transfer=getattr(args, "through", False),
                        exclude_basic_economy=getattr(args, "standard", False))


def lowest(results, args):
    fares = {}
    for result in results:
        if not result.flights or not isinstance(result.price, int) or result.price <= 0:
            continue
        first, last = result.flights[0], result.flights[-1]
        if (first.from_airport.code != args.origin or last.to_airport.code != args.destination
                or date(*first.departure.date) != args.depart):
            continue
        if not accepts_stops(args, len(result.flights) - 1):
            continue
        if args.airline and result.type not in args.airline:
            continue
        name = " + ".join(result.airlines) or result.type
        fares[name] = min(fares.get(name, result.price), result.price)
    return fares


DATABASE = Path(__file__).with_name("fares.sqlite3")


def history(owner=1):
    if not DATABASE.exists():
        return []
    db = sqlite3.connect(DATABASE)
    try:
        db.row_factory = sqlite3.Row
        if not db.execute("SELECT 1 FROM sqlite_master WHERE name='fares'").fetchone():
            return []
        return [dict(row) for row in db.execute("""
            SELECT checked_utc, search, MIN(usd) AS price, COUNT(*) AS airlines
            FROM fares WHERE owner=? GROUP BY checked_utc, search ORDER BY checked_utc DESC LIMIT 50
        """, (owner,))]
    finally:
        db.close()


def record(db, search, fares, owner=1):
    from backend.schema import migrate
    migrate(db)
    changes = {}
    checked = datetime.now(timezone.utc).isoformat()
    with db:
        for name, price in fares.items():
            previous = db.execute(
                "SELECT usd FROM fares WHERE search=? AND airline=? AND owner=? ORDER BY rowid DESC LIMIT 1",
                (search, name, owner)).fetchone()
            changes[name] = price - previous[0] if previous else None
            db.execute("INSERT INTO fares VALUES (?, ?, ?, ?, ?)", (checked, search, name, price, owner))
    return changes


def prepare(args):
    query = make_query(args)
    minimum, maximum = stop_limits(args)
    stops = f"stops-{minimum}-{maximum if maximum is not None else 'any'}"
    if minimum == 0 and maximum in (0, None):
        stops = "nonstop" if maximum == 0 else "any-stops"
    search = (f"{args.origin}-{args.destination} {args.depart} {args.back or 'one-way'} "
              f"{stops} " + ",".join(args.airline or ["all"]))
    if getattr(args, "standard", False):
        search += " standard"
    for flag in ("carry", "checked", "through"):
        if getattr(args, flag, False):
            search += " " + flag
    for field, default in (("adults", 1), ("children", 0), ("cabin", "economy")):
        if getattr(args, field, default) != default:
            search += f" {field}={getattr(args, field)}"
    return query, search, "https://www.google.com/travel/flights?" + urlencode(query.params())


def save(search, fares, owner=1):
    db = sqlite3.connect(DATABASE)
    try:
        return record(db, search, fares, owner)
    finally:
        db.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", type=str.upper)
    parser.add_argument("destination", type=str.upper)
    parser.add_argument("depart", type=date.fromisoformat)
    parser.add_argument("--return-date", dest="back", type=date.fromisoformat)
    parser.add_argument("--airline", action="append", type=str.upper, help="Repeat for multiple codes")
    parser.add_argument("--nonstop", action="store_true")
    parser.add_argument("--target", type=int, help="Flag prices at or below this many USD")
    args = parser.parse_args()
    if args.origin == args.destination or not all(
            re.fullmatch("[A-Z]{3}", code) for code in (args.origin, args.destination)):
        parser.error("Use two distinct three-letter airport codes")
    if args.depart < date.today() or (args.back and args.back < args.depart):
        parser.error("Choose a departure today or later and a return on or after departure")
    if args.airline:
        args.airline = sorted(set(args.airline))
        if not all(re.fullmatch("[A-Z0-9]{2}", code) for code in args.airline):
            parser.error("Use two-character airline codes")

    query, search, url = prepare(args)
    print(search)
    print(url)
    try:
        fares = lowest(get_flights(query), args)
    except Exception as exc:
        parser.exit(1, f"Google Flights lookup failed ({type(exc).__name__}): {exc}\n")
    if not fares:
        parser.exit(1, "No matching fares returned. History unchanged. Check the link above.\n")

    changes = save(search, fares)
    for name, price in sorted(fares.items(), key=lambda item: item[1]):
        delta = changes[name]
        change = "first observation" if delta is None else f"{delta:+d} USD since last seen"
        flag = "  TARGET MET" if args.target is not None and price <= args.target else ""
        print(f"{name}  ${price}  ({change}){flag}")


if __name__ == "__main__":
    main()
