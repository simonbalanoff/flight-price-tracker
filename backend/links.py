from base64 import urlsafe_b64encode
from urllib.parse import urlencode


def itinerary(query, legs):
    """Add the selected flight segments to the outbound Google Flights leg."""
    info = query.pb()
    for leg in legs:
        # The library's protobuf omits selected segments (field 4).
        # Each segment and its ASCII fields are shorter than 128 bytes.
        fields = {1: leg[3], 2: "%04d-%02d-%02d" % tuple(leg[20]),
                  3: leg[6], 5: leg[22][0], 6: str(leg[22][1])}
        segment = b"".join(bytes([n * 8 + 2, len(value)]) + value.encode("ascii")
                           for n, value in fields.items())
        info.data[0].MergeFromString(bytes([34, len(segment)]) + segment)
    params = query.params()
    params["tfs"] = urlsafe_b64encode(info.SerializeToString()).decode().rstrip("=")
    page = "booking" if len(info.data) == 1 else "search"
    return "https://www.google.com/travel/flights/" + page + "?" + urlencode(params)
