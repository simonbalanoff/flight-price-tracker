import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import track
from app import app
from backend import flights, watches


class WatchFeatures(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.enterContext(patch.object(track, "DATABASE", Path(folder.name) / "test.db"))
        self.client = app.test_client()
        self.trip = dict(origin="ORD", destination="DEN", depart="2099-02-12",
                         back="2099-02-16", carry=True, standard=True, checked=True, through=True)
        self.out = dict(id="UA1", price=230, airline="United", segments=[["UA1"]])
        self.back = dict(id="UA2", price=295, airline="United", itinerary="selected")

    @patch("backend.flights.fetch")
    def test_pair_requires_valid_returns_and_never_records_outbound_estimate(self, fetch):
        fetch.return_value = ([self.out], None)
        search = self.client.post("/api/search", json=self.trip).json
        query = fetch.call_args.args[0].pb()
        self.assertTrue(query.exclude_basic_economy)
        self.assertTrue(query.hide_separate_and_self_transfer)
        self.assertEqual((query.baggage.checked_bags, query.baggage.carry_on_bags), (1, 1))
        body = dict(token=search["token"], flight="UA1", returnId="UA2", target=280)
        self.assertEqual(self.client.post("/api/watches", json=body).status_code, 409)
        fetch.return_value = ([self.back], None)
        self.client.post("/api/returns", json=body)
        self.assertEqual(self.client.post("/api/watches", json=body).status_code, 200)
        self.assertEqual(watches.listing()[0]["prices"], [295])
        with patch.object(watches, "INTERVAL", 0):
            fetch.side_effect = [([self.out], None), ([], None)]
            watches.check_due()
            self.assertEqual(watches.listing()[0]["status"], "missing")
            fetch.side_effect = [([self.out], None), TimeoutError()]
            with self.assertLogs(level="ERROR"):
                watches.check_due()
            self.assertEqual(watches.listing()[0]["status"], "failed")
            fetch.side_effect = [([self.out], None), ([dict(self.back, price=270)], None)]
            watches.check_due()
        row = watches.listing()[0]
        self.assertEqual(row["prices"], [295, 270])
        self.assertEqual(row["status"], "ok")
        self.assertEqual(row["item"]["itinerary"], "selected")

    @patch("track.save")
    @patch("backend.flights.fetch")
    def test_preview_has_no_history_or_token(self, fetch, save):
        fetch.return_value = ([self.out], None)
        response = self.client.post("/api/search", json=dict(self.trip, preview=True))
        self.assertEqual(response.json, {"fares": [self.out]})
        save.assert_not_called()

    @patch("backend.flights.time.sleep")
    @patch("backend.flights.fetch_flights_html")
    def test_retry_only_transient_network_errors(self, fetch, sleep):
        fetch.side_effect = [TimeoutError("timed out"), "<html></html>"]
        with self.assertRaisesRegex(ValueError, "Missing flights data"):
            flights.fetch(None, None)
        self.assertEqual(fetch.call_count, 2)
        sleep.assert_called_once()
