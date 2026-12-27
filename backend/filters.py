"""Outbound criteria shared by watch creation and periodic checks."""
import re

LIMITS = {"minPrice": 9999999, "maxPrice": 9999999, "minDuration": 10080,
          "maxDuration": 10080, "maxLayover": 10080, "stopCount": 9}
TIMES = ("departFrom", "departTo", "arriveFrom", "arriveTo")


def valid(filters):
    if not isinstance(filters, dict):
        return False
    for key, value in filters.items():
        if key in LIMITS:
            if type(value) is not int or not 0 <= value <= LIMITS[key]:
                return False
        elif key in TIMES:
            if not isinstance(value, str) or not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", value):
                return False
        elif key == "sameDay":
            if value is not True:
                return False
        elif key == "via":
            if not isinstance(value, str) or not re.fullmatch("[A-Z]{3}", value):
                return False
        else:
            return False
    return all(filters.get("min"+k, 0) <= filters.get("max"+k, LIMITS["max"+k])
               for k in ("Price", "Duration"))


def matches(flight, filters):
    for name in ("price", "duration"):
        low, high = "min"+name.title(), "max"+name.title()
        if low in filters or high in filters:
            value = flight.get(name)
            if value is None or not filters.get(low, 0) <= value <= filters.get(high, float("inf")):
                return False
    for field, prefix in (("leave", "depart"), ("arrive", "arrive")):
        start = filters.get(prefix+"From", "00:00")
        end = filters.get(prefix+"To", "23:59")
        clock = flight.get(field, "")
        if prefix+"From" in filters or prefix+"To" in filters:
            if not (start <= clock <= end if start <= end else clock >= start or clock <= end):
                return False
    if "stopCount" in filters and len(flight["via"]) != filters["stopCount"]:
        return False
    if "via" in filters and filters["via"] not in flight["via"]:
        return False
    if "maxLayover" in filters:
        if any(m is None or m > filters["maxLayover"] for m in flight["layovers"]):
            return False
    return not filters.get("sameDay") or flight["days"] == 0
