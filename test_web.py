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

    @patch("backend.flights.fetch", return_value=([], None))
    def test_stop_range(self, fetch):
        for bounds in [dict(minStops=2, maxStops=1), dict(minStops=-1), dict(maxStops=True)]:
            response = self.client.post("/api/search", json=self.trip | bounds)
            self.assertEqual(response.status_code, 400)
        fetch.assert_not_called()
        self.client.post("/api/search", json=dict(self.trip, minStops=1, maxStops=2))
        query, args = fetch.call_args.args
        self.assertEqual(query.flight_data[0].max_stops, 2)
        from track import accepts_stops
        self.assertEqual([accepts_stops(args, n) for n in range(4)], [False, True, True, False])

    @patch("backend.flights.fetch")
    def test_search_watch_changes_flights_and_respects_airlines(self, fetch):
        from pathlib import Path
        from tempfile import TemporaryDirectory
        from backend import watches

        aa = dict(id="AA1", price=160, airline="American")
        ua = dict(id="UA1", price=195, airline="United")
        with TemporaryDirectory() as folder, patch("track.DATABASE", Path(folder) / "test.db"):
            fetch.return_value = ([aa, ua], None)
            result = self.client.post("/api/search", json=dict(self.trip, minStops=1, maxStops=2)).json
            body = dict(token=result["token"], target=180)
            for names in ([], ["United"], ["United"]):
                response = self.client.post("/api/watches", json=dict(body, airlines=names))
                self.assertEqual(response.status_code, 200)
            self.assertEqual(self.client.post("/api/watches", json=dict(body, airlines=["Unknown"])).status_code, 400)
            fetch.return_value = ([aa, dict(ua, id="UA2", price=170)], None)
            with patch.object(watches, "INTERVAL", 0):
                watches.check_due()
                united, all_airlines = watches.listing()
                self.assertTrue(united["search"])
                self.assertEqual(united["trip"]["min_stops"], 1)
                self.assertEqual(united["prices"], [195, 170])
                self.assertEqual(united["item"]["id"], "UA2")
                self.assertEqual(all_airlines["prices"], [160, 160])
                fetch.return_value = ([aa], None)
                watches.check_due()
                self.assertEqual(watches.listing()[0]["status"], "missing")

    @patch("track.save")
    @patch("backend.flights.fetch")
    def test_returns_require_selected_outbound_and_use_combined_price(self, fetch, save):
        out = dict(id="UA1", price=283, airline="United", segments=[["ORD", "2099-02-12", "DEN", "UA", "1"]])
        fetch.return_value = ([out], None)
        first = self.client.post("/api/search", json=self.trip).json
        body = {"token": first["token"], "flight": "UA1"}
        self.assertEqual(self.client.post("/api/returns", json=body).status_code, 400)
        result = self.client.post("/api/search", json=dict(self.trip, back="2099-02-16")).json
        body["token"] = result["token"]
        self.assertEqual(self.client.post("/api/returns", json=dict(body, flight="xx")).status_code, 404)
        fetch.return_value = ([dict(id="UA2", price=297)], None)
        response = self.client.post("/api/returns", json=body)
        self.assertEqual(response.json["returns"][0]["price"], 297)
        self.assertEqual(fetch.call_args.kwargs["outbound"], out)
