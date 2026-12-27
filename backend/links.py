"""Public Google Flights itinerary links for selected flights.

The ordinary search protobuf in fast-flights lacks selected legs and airport
types. Keep this small booking-page encoder separate from fare searches.
"""
from base64 import urlsafe_b64encode
from urllib.parse import urlencode


def varint(number):
    data = bytearray()
    while number >= 128:
        data.append(128 | (number & 127))
        number >>= 7
    data.append(number)
    return bytes(data)


def integer(field, value):
    return varint(field << 3) + varint(value)


def message(field, data):
    if isinstance(data, str):
        data = data.encode("utf8")
    return varint((field << 3) | 2) + varint(len(data)) + data


def selected_legs(legs):
    return [(leg[3], "%04d-%02d-%02d" % tuple(leg[20]), leg[6], leg[22][0], str(leg[22][1]))
            for leg in legs]


def direction(segment, legs):
    data = message(2, segment.date)
    for origin, day, destination, code, number in legs:
        selected = (message(1, origin) + message(2, day) + message(3, destination)
                    + message(5, code) + message(6, number))
        data += message(4, selected)
    if segment.HasField("max_stops"):
        data += integer(5, segment.max_stops)
    for field, airport in [(13, segment.from_airport), (14, segment.to_airport)]:
        data += message(field, integer(1, 1) + message(2, airport.airport))
    return message(3, data)


def encoded(data):
    return urlsafe_b64encode(data).decode().rstrip("=")


def itinerary(query, legs, fare_token=None, *, outbound=None):
    info = query.pb()
    one_way = len(info.data) == 1
    chosen = selected_legs(legs)
    complete = one_way or outbound is not None
    data = integer(1, 28) + integer(2, 2) + direction(info.data[0], outbound or chosen)
    if not one_way:
        data += direction(info.data[1], chosen if complete else [])
    data += b"".join(integer(8, p) for p in info.passengers)
    data += integer(9, info.seat) + integer(14, 1)
    if complete:
        data += message(16, integer(1, 2**64 - 1))
    data += integer(19, info.trip)
    # Keep the query's fare and baggage preferences on both selected-leg requests.
    for field in ("data", "seat", "trip", "passengers"):
        info.ClearField(field)
    data += info.SerializeToString()
    params = {"tfs": encoded(data)}
    # Preserve the fare reference as returned by Google, including any + or /.
    if isinstance(fare_token, str) and fare_token:
        params["tfu"] = encoded(message(1, fare_token) + message(2, integer(1, 0)) + message(4, b""))
    params.update(hl=query.language, curr=query.currency)
    page = "booking" if complete else "search"
    return "https://www.google.com/travel/flights/" + page + "?" + urlencode(params)
