import unittest
from base64 import urlsafe_b64decode
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import urlsplit, parse_qs

from app import app
from backend import alerts, cache, flights, watches
from backend.links import itinerary
from test_links import segment


class LocalFeatures(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch("track.DATABASE", Path(temp.name)/"test.db"))
        cache.entries.clear()
        self.addCleanup(cache.entries.clear)
        self.client = app.test_client()
        self.trip = dict(origin="ORD", destination="DEN", depart="2099-03-13", cache=True)
        self.item = dict(id="UA1", code="UA", airline="United", price=200)

    def search(self, **kwargs):
        return self.client.post("/api/search", json=self.trip | kwargs)

    @patch("track.save")
    @patch("backend.flights.fetch")
    def test_cache_does_not_repeat_observations_or_cross_cabins(self, fetch, save):
        fetch.return_value = ([self.item], None)
        self.assertIsNone(self.search().json["cachedSeconds"])
        self.assertIsNotNone(self.search().json["cachedSeconds"])
        save.assert_called_once()
        self.search(cabin="first")
        self.search(children=1)
        self.search(fresh=True)
        with patch.object(cache, "TTL", 0):
            self.search()
        self.assertEqual(fetch.call_count, 5)

    @patch("backend.flights.fetch")
    def test_empty_not_cached(self, fetch):
        fetch.side_effect = [([], None), ([self.item], None)]
        self.assertIn("error", self.search().json)
        self.assertIn("fares", self.search().json)

    @patch("backend.flights.fetch")
    def test_passenger_validation_and_links(self, fetch):
        for invalid in (dict(adults=0), dict(children=-1), dict(adults=True), dict(cabin="bad"),
                        dict(adults=7, children=3)):
            self.assertEqual(self.search(**invalid).status_code, 400)
        fetch.assert_not_called()
        fetch.return_value = ([self.item], None)
        self.search(adults=2, children=1, cabin="business")
        query = fetch.call_args.args[0]
        self.assertEqual(query.get_seat_type(), "business")
        link = itinerary(query, [segment("ORD","DEN",13,"1")])
        data = urlsafe_b64decode(parse_qs(urlsplit(link).query)["tfs"][0]+"===")
        self.assertIn(bytes([64,1,64,1,64,2,72,3]), data)

    @patch("backend.flights._lookup")
    def test_missing_airline_recovery(self, lookup):
        lookup.side_effect = [([self.item], None),
                              ([dict(self.item, code="AA", id="AA2", price=150)], None)]
        result = self.search(airlines=["UA","AA"])
        self.assertEqual([i["code"] for i in result.json["fares"]], ["AA","UA"])
        self.assertEqual(lookup.call_args.args[1].airline, ["AA"])

    @patch("backend.alerts.AVAILABLE", True)
    @patch("backend.alerts.notify")
    @patch("backend.flights.fetch")
    def test_background_alerts_and_threshold(self, fetch, notify):
        self.assertFalse(self.client.get("/api/alerts").json["enabled"])
        for value in (-1, True, 101):
            response = self.client.post("/api/alerts",json=dict(enabled=True,percent=value))
            self.assertEqual(response.status_code,400)
        self.client.post("/api/alerts",json=dict(enabled=True,percent=10))
        fetch.return_value = ([self.item], None)
        self.client.post("/api/watches",json=dict(token=self.search().json["token"],target=185))
        with patch.object(watches,"INTERVAL",0):
            for price in [190,185,185,160]:
                fetch.return_value = ([dict(self.item,price=price)], None)
                watches.check_due()
        self.assertEqual(notify.call_count,2)
        self.assertIn("Target met",notify.call_args_list[0].args[1])
        self.assertIn("Down $25",notify.call_args.args[1])

    def test_nearby(self):
        choices=self.client.get("/api/nearby/ORD").json
        self.assertTrue(any(a["code"]=="MDW" for a in choices))
        self.assertTrue(all(a["miles"]<=100 and a["code"]!="ORD" for a in choices))
        self.assertEqual(self.client.get("/api/nearby/ZZZZ").status_code,400)

    @patch("backend.flights.fetch")
    def test_editing_a_target_preserves_history_and_filters(self, fetch):
        fetch.return_value = ([self.item], None)
        token = self.search().json["token"]
        self.client.post("/api/watches", json=dict(token=token, target=205, filters={"maxPrice": 220}))
        before = watches.listing()[0]
        path = "/api/watches/" + str(before["id"])
        for invalid in [{}, {"target": False}, {"target": -5}, {"target": 3.14}]:
            self.assertEqual(self.client.patch(path, json=invalid).status_code, 400)
        for value in [150, None]:
            self.assertEqual(self.client.patch(path, json={"target": value}).status_code, 200)
            self.assertEqual(watches.listing(), [dict(before, target=value)])
        fetch.assert_called_once()
        self.client.delete(path)
        self.assertEqual(self.client.patch(path, json={"target": 125}).status_code, 404)

    def test_private_api_responses_are_not_cached(self):
        response = self.client.get("/api/watches")
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertIn("frame-ancestors 'none'", response.headers["Content-Security-Policy"])
        self.assertEqual(response.headers["Referrer-Policy"], "no-referrer")
