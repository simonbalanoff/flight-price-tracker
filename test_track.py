import sqlite3
import unittest
from datetime import date
from types import SimpleNamespace as Object

from track import lowest, record


class TrackerTests(unittest.TestCase):
    def test_history_is_per_search_and_airline(self):
        db = sqlite3.connect(":memory:")
        self.addCleanup(db.close)
        self.assertEqual(record(db, "a", {"United": 200}), {"United": None})
        record(db, "b", {"United": 100})
        self.assertEqual(record(db, "a", {"United": 180, "Delta": 250}),
                         {"United": -20, "Delta": None})

    def test_lowest_matching_nonstop(self):
        args = Object(origin="ORD", destination="DEN", depart=date(2027, 2, 12),
                      nonstop=True, airline=["UA"])
        leg = Object(from_airport=Object(code="ORD"), to_airport=Object(code="DEN"),
                     departure=Object(date=(2027, 2, 12)))

        def fare(price, code="UA", segments=1):
            return Object(price=price, type=code, airlines=[code], flights=[leg] * segments)

        results = [fare(220), fare(180), fare(0), fare(100, "AA"), fare(80, segments=2)]
        self.assertEqual(lowest(results, args), {"UA": 180})
