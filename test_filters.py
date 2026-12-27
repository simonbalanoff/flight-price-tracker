import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory

from app import app
from backend import filters, watches

FLIGHT = dict(id="UA1", price=190, airline="United", duration=330, leave="22:45",
              arrive="04:15", days=1, via=["DEN"], layovers=[80])
CRITERIA = dict(minPrice=120, maxPrice=200, maxDuration=330, via="DEN", stopCount=1,
                maxLayover=80, departFrom="22:00", departTo="02:00", arriveTo="06:00")


class FilterTests(unittest.TestCase):
    def test_limits(self):
        self.assertTrue(filters.valid(CRITERIA))
        self.assertTrue(filters.matches(FLIGHT, CRITERIA))
        for bad in ({"unknown":1}, {"stopCount":False}, {"departFrom":"25:00"},
                    {"minPrice":220,"maxPrice":100}, {"maxDuration":-1}):
            self.assertFalse(filters.valid(bad))
        for changed in (dict(maxLayover=79),dict(sameDay=True),dict(stopCount=0),
                        dict(maxDuration=329),dict(maxPrice=189),dict(departTo="22:20")):
            self.assertFalse(filters.matches(FLIGHT, CRITERIA | changed))

    @patch("backend.flights.fetch")
    def test_rechecks_share_request_but_keep_filters(self, fetch):
        with TemporaryDirectory() as tmp, patch("track.DATABASE", Path(tmp)/"test.db"):
            client = app.test_client()
            fetch.return_value = ([dict(FLIGHT, id="UA0", price=90), FLIGHT], None)
            result = client.post("/api/search", json=dict(origin="ORD", destination="LAX", depart="2099-03-01")).json
            for criteria in ({}, CRITERIA):
                response = client.post("/api/watches", json=dict(token=result["token"], filters=criteria))
                self.assertEqual(response.status_code, 200)
            fetch.return_value = ([dict(FLIGHT, price=250)], None)
            with patch.object(watches,"INTERVAL",0):
                watches.check_due()
            specific, general = watches.listing()
            self.assertEqual(specific["prices"], [190])
            self.assertEqual(specific["status"], "missing")
            self.assertEqual(general["prices"], [90,250])
            self.assertEqual(fetch.call_count,2)
