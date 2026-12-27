"""Public Google Flights itinerary links for one adult in economy.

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


def direction(segment, legs):
    data = message(2, segment.date)
    for leg in legs:
        code, number = leg[22][:2]
        selected = (message(1, leg[3]) + message(2, "%04d-%02d-%02d" % tuple(leg[20]))
                    + message(3, leg[6]) + message(5, code) + message(6, str(number)))
        data += message(4, selected)
    if segment.HasField("max_stops"):
        data += integer(5, segment.max_stops)
    for field, airport in [(13, segment.from_airport), (14, segment.to_airport)]:
        data += message(field, integer(1, 1) + message(2, airport.airport))
    return message(3, data)


def encoded(data):
    return urlsafe_b64encode(data).decode().rstrip("=")


def itinerary(query, legs, fare_token=None):
    info = query.pb()
    one_way = len(info.data) == 1
    data = integer(1, 28) + integer(2, 2) + direction(info.data[0], legs)
    if not one_way:
        data += direction(info.data[1], [])
    data += integer(8, 1) + integer(9, info.seat) + integer(14, 1)
    if one_way:
        data += message(16, integer(1, 2**64 - 1))
    data += integer(19, info.trip)
    params = {"tfs": encoded(data)}
    # Preserve the fare reference as returned by Google, including any + or /.
    if isinstance(fare_token, str) and fare_token:
        params["tfu"] = encoded(message(1, fare_token) + message(2, integer(1, 0)) + message(4, b""))
    params.update(hl=query.language, curr=query.currency)
    page = "booking" if one_way else "search"
    return "https://www.google.com/travel/flights/" + page + "?" + urlencode(params)
