import unittest
from base64 import urlsafe_b64decode
from urllib.parse import parse_qs, urlsplit

from fast_flights import FlightQuery, create_query

from backend.links import itinerary


def segment(start, end, day, number):
    leg = [None] * 23
    leg[3], leg[6] = start, end
    leg[20] = [2027, 3, day]
    leg[22] = ["UA", number]
    return leg


class BookingLinks(unittest.TestCase):
    def test_overnight_connection_and_opaque_fare(self):
        q = create_query(flights=[FlightQuery("2027-03-13", "DEN", "LIS", max_stops=2)])
        legs = [segment("DEN", "IAD", 13, "1924"), segment("IAD", "LIS", 14, "942")]
        parsed = urlsplit(itinerary(q, legs, "demo+/"))
        self.assertEqual(parsed.path, "/travel/flights/booking")
        params = parse_qs(parsed.query)
        self.assertEqual(params["tfs"][0], (
            "CBwQAhpjEgoyMDI3LTAzLTEzIiAKA0RFThIKMjAyNy0wMy0xMxoDSUFEKgJVQTIEMTky"
            "NCIfCgNJQUQSCjIwMjctMDMtMTQaA0xJUyoCVUEyAzk0MigCagcIARIDREVOcgcIARID"
            "TElTQAFIAXABggELCP___________wGYAQI"))
        self.assertEqual(urlsafe_b64decode(params["tfu"][0]+"==="),
                         b"\x0a\x06demo+/\x12\x02\x08\x00\x22\x00")

    def test_return_requires_selection(self):
        q = create_query(flights=[FlightQuery("2027-03-13", "DEN", "IAD"),
                                  FlightQuery("2027-03-15", "IAD", "DEN")], trip="round-trip")
        link = urlsplit(itinerary(q, [segment("DEN", "IAD", 13, "1924")]))
        self.assertEqual(link.path, "/travel/flights/search")
        self.assertNotIn("tfu", parse_qs(link.query))
        self.assertIn(b"2027-03-15", urlsafe_b64decode(parse_qs(link.query)["tfs"][0]+"==="))

    def test_booking_pins_both_directions(self):
        from backend.links import selected_legs

        q = create_query(flights=[FlightQuery("2027-03-13", "DEN", "IAD"),
                                  FlightQuery("2027-03-15", "IAD", "DEN")], trip="round-trip")
        outbound = selected_legs([segment("DEN", "IAD", 13, "1924")])
        url = itinerary(q, [segment("IAD", "DEN", 15, "1787")], "combined", outbound=outbound)
        link = urlsplit(url)
        self.assertEqual(link.path, "/travel/flights/booking")
        params = parse_qs(link.query)
        data = urlsafe_b64decode(params["tfs"][0] + "===")
        self.assertIn(b"1924", data)
        self.assertIn(b"1787", data)
        self.assertTrue(data.endswith(b"\x98\x01\x01"))
        self.assertIn(b"combined", urlsafe_b64decode(params["tfu"][0] + "==="))
