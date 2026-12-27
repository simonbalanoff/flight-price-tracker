import os
import unittest
from unittest.mock import patch

from app import app
from backend import booking

DIRECT = "https://www.united.com/en/us/uatravel?type=ext&encodedParameters=test"
ITEM = dict(code="UA", id="item", numbers=["UA 1924", "UA 942"], price=500,
            airline="United", itinerary="https://www.google.com/travel/flights/booking?tfs=demo")


class BookingTest(unittest.TestCase):
    def test_destination(self):
        self.assertTrue(booking.united_destination(DIRECT))
        for bad in ("http://www.united.com/en/us/uatravel?encodedParameters=test",
                    DIRECT.replace(".com/", ".com.example.org/"),
                    DIRECT.replace(".com/", ".com@other.example/"),
                    DIRECT.replace("uatravel", "search"), DIRECT.split("?")[0]):
            self.assertFalse(booking.united_destination(bad))

    @patch("track.save")
    @patch("backend.flights.fetch", return_value=([ITEM], None))
    @patch("backend.booking.resolve")
    def test_revalidate_backend_url_and_skip_roundtrips(self, resolve, fetch, save):
        client = app.test_client()
        trip = dict(origin="DEN", destination="LIS", depart="2099-03-13")
        def request(**params):
            token = client.post("/api/search", json=dict(trip, **params)).json["token"]
            return client.post("/api/booking", json=dict(token=token, flight="item"))

        resolve.return_value = DIRECT
        res = request()
        self.assertEqual(res.json["direct"], DIRECT)
        self.assertTrue(res.cache_control.no_store)
        self.assertIsNone(request(back="2099-03-15").json["direct"])
        resolve.assert_called_once_with(ITEM)
        resolve.return_value = "https://other.example/"
        self.assertIsNone(request().json["direct"])
        self.assertEqual(client.post("/api/booking", json={"token":"unknown"}).status_code, 410)

    @unittest.skipUnless(os.getenv("TEST_CHROME"), "optional offline Chrome test")
    def test_simulated_seller(self):
        from playwright.sync_api import sync_playwright
        with sync_playwright() as driver:
            browser = driver.chromium.launch(channel="chrome")
            context = browser.new_context()
            card = f'<div>Book with United <button onclick="location.href=\'{DIRECT}\'">Continue</button></div>'
            content = "UA 1924, UA 942" + card
            def mocked_page():
                p = browser.new_page()
                p.route("**/*", lambda route: route.fulfill(content_type="text/html", body=content))
                return p
            page = mocked_page()
            for html in [content.replace("942", "943"), content+card, content.replace("United", "Delta")]:
                page.set_content(html)
                self.assertIsNone(booking.offer(page, ITEM["numbers"]))
            page.close()
            real_new_page = context.new_page
            def create():
                p = real_new_page()
                p.route(ITEM["itinerary"], lambda route: route.fulfill(content_type="text/html", body=content))
                return p
            with patch.object(context, "new_page", create):
                self.assertEqual(booking.resolve_page(context, ITEM), DIRECT)
            browser.close()
