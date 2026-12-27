import unittest
from unittest.mock import patch

from app import app


class WebTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.trip = dict(origin="ORD", destination="DEN", depart="2099-02-12")

    @patch("backend.flights.fetch")
    def test_invalid_search_does_not_fetch(self, fetch):
        for changes in [dict(destination="ORD"), dict(back="2099-02-11"), dict(depart="")]:
            response = self.client.post("/api/search", json=self.trip | changes)
            self.assertEqual(response.status_code, 400)
        fetch.assert_not_called()

    @patch("track.save")
    @patch("backend.flights.fetch", return_value=([], None))
    def test_empty_results_preserve_history(self, fetch, save):
        response = self.client.post("/api/search", json=self.trip)
        self.assertIn("error", response.json)
        save.assert_not_called()

    @patch("backend.flights.fetch")
    def test_scheduler_tracks_only_matching_flights(self, fetch):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from backend import watches

        one = dict(id="UA1", price=180, airline="United")
        two = dict(id="UA2", price=150, airline="United")
        with TemporaryDirectory() as folder, patch("track.DATABASE", Path(folder) / "test.db"):
            fetch.return_value = ([one, two], None)
            result = self.client.post("/api/search", json=self.trip).json
            for flight in (one, two, one):
                response = self.client.post("/api/watches", json={
                    "token": result["token"], "flight": flight["id"], "target": 160})
                self.assertEqual(response.status_code, 200)
            watches.check_due()
            self.assertEqual(fetch.call_count, 1)
            fetch.return_value = ([dict(one, price=155)], None)
            with patch.object(watches, "INTERVAL", 0):
                watches.check_due()
            self.assertEqual(fetch.call_count, 2)
            missing, changed = self.client.get("/api/watches").json
            self.assertEqual(missing["status"], "missing")
            self.assertEqual(missing["prices"], [150])
            self.assertEqual(changed["prices"], [180, 155])
            self.client.delete(f"/api/watches/{missing['id']}")
            self.assertEqual(len(watches.listing()), 1)
