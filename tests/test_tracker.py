"""Offline checks using temporary accounts and a simulated SMTP server."""
import os
import re
import time
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

import track
from app import app
from backend import accounts, alerts, cache, watches


def sign_up(client, email="owner@example.test", code=None):
    if code is None:
        with closing(watches.connect()) as db, db:
            assert not db.execute("SELECT 1 FROM users").fetchone()
            code = accounts.invite(db, True)
    result = client.post("/api/register", json=dict(code=code,email=email,password="test-only-password"))
    assert result.status_code == 200, result.json


class Accounts(TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, DATABASE_URL="", VERCEL=""))
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.enterContext(patch.object(track, "DATABASE", Path(folder.name)/"account.db"))
        self.owner, self.friend, self.guest = [app.test_client() for _ in range(3)]
        self.trip = dict(origin="ORD", destination="DEN", depart="2099-04-06",
                         searchUrl="/results?origin=ORD&destination=DEN&depart=2099-04-06")
        self.fares = ([dict(id="UA1", airline="United", price=165)], None)
        cache.entries.clear()

    def family(self):
        sign_up(self.owner)
        with patch("backend.alerts.config",return_value=True), patch("backend.alerts.deliver") as mail:
            self.owner.post("/api/invitations",json={"email":"friend@example.org"})
            code = mail.call_args.args[2].split("/account#")[1].split()[0]
        res = self.friend.post("/api/account-link",json=dict(token=code,password="test-only-password"))
        self.assertEqual(res.status_code,200)
        return code

    @patch("backend.flights.fetch")
    def test_signed_out_requests_cannot_search_or_access_user_data(self, fetch):
        fetch.return_value = self.fares
        result = self.guest.post("/api/search", json=self.trip)
        self.assertEqual(result.status_code,401)
        fetch.assert_not_called()
        for path in ("history","watches","alerts","recent","airports","nearby/ORD"):
            self.assertEqual(self.guest.get("/api/"+path).status_code,401)
        for path in ("watches","invitations","alerts","returns"):
            self.assertEqual(self.guest.post("/api/"+path,json={"token":"unknown"}).status_code,401)
        self.assertEqual(self.guest.delete("/api/watches/1").status_code,401)
        sign_up(self.owner)
        self.assertEqual(self.owner.get("/api/history").json,[])
        self.assertEqual(self.owner.get("/api/recent").json,[])

    @patch("backend.flights.fetch")
    def test_private_search_history_tokens_targets_and_alerts(self, fetch):
        self.family()
        fetch.return_value = self.fares
        token = self.owner.post("/api/search",json=self.trip).json["token"]
        self.assertEqual(len(self.owner.get("/api/history").json),1)
        self.assertEqual(self.friend.get("/api/history").json,[])
        self.assertEqual(self.friend.get("/api/recent").json,[])
        self.assertEqual(self.friend.post("/api/watches",json=dict(token=token)).status_code,409)
        self.owner.post("/api/watches",json=dict(token=token,target=140))
        row = self.owner.get("/api/watches").json[0]
        self.assertEqual(self.friend.get("/api/watches").json,[])
        url = "/api/watches/"+str(row["id"])
        self.assertEqual(self.friend.patch(url,json=dict(target=1)).status_code,404)
        self.assertEqual(self.friend.delete(url).status_code,404)
        token = self.friend.post("/api/search",json=self.trip).json["token"]
        self.friend.post("/api/watches",json=dict(token=token,target=120))
        self.assertEqual(self.owner.get("/api/watches").json,[row])
        self.assertEqual(self.friend.get("/api/watches").json[0]["target"],120)
        self.friend.post("/api/alerts",json=dict(hours=24, crossing=True, percent=13))
        self.assertIsNone(self.owner.get("/api/alerts").json["defaults"]["percent"])
        self.assertEqual(self.friend.get("/api/alerts").json["defaults"]["percent"],13)
        self.assertEqual(self.friend.post("/api/alerts",json=dict(watch=row["id"],hours=24,crossing=True)).status_code,404)
        fetch.return_value = ([dict(self.fares[0][0],price=130)],None)
        with patch.object(watches,"INTERVAL",0):
            watches.check_due()
        self.assertEqual(self.owner.get("/api/watches").json[0]["prices"],[165,130])
        self.friend.delete("/api/watches/"+str(self.friend.get("/api/watches").json[0]["id"]))
        self.assertEqual(self.owner.get("/api/watches").json[0]["prices"],[165,130])

    def test_invite_reuse_and_revocation(self):
        code=self.family()
        body=dict(password="test-only-password",token=code)
        self.assertEqual(self.guest.post("/api/account-link",json=body).status_code,400)
        self.assertEqual(self.friend.post("/api/invitations",json={}).status_code,403)
        self.assertNotEqual(app.test_cli_runner().invoke(args=["owner-code"]).exit_code,0)
        self.assertEqual(self.owner.post("/api/logout",json={},headers={"Sec-Fetch-Site":"cross-site"}).status_code,403)
        old=self.owner.get_cookie(accounts.COOKIE).value
        self.owner.post("/api/logout",json={})
        self.owner.set_cookie(accounts.COOKIE,old)
        self.assertEqual(self.owner.get("/api/watches").status_code,401)


class EmailUpdates(TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, DATABASE_URL="", VERCEL=""))
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.enterContext(patch.object(track, "DATABASE", Path(folder.name)/"mail.db"))
        self.enterContext(patch.object(alerts, "config", return_value=dict(
            host="mail.test",port=465,username="sender",password="fake",sender="sender@example.com")))
        self.mailbox=self.enterContext(patch("backend.alerts.smtplib.SMTP_SSL")).return_value
        self.messages=self.mailbox.send_message
        self.client=app.test_client()
        sign_up(self.client)
        self.fetch=self.enterContext(patch("backend.flights.fetch"))
        self.enterContext(patch.object(watches,"INTERVAL",0))
        self.item=dict(id="UA 112",airline="United",price=210)
        self.fetch.return_value=([self.item],None)
        token=self.client.post("/api/search",json=dict(origin="ORD", destination="DEN",depart="2099-03-01")).json["token"]
        self.client.post("/api/watches",json=dict(token=token,target=180))
        self.key=watches.listing(1)[0]["id"]

    def settings(self,**kwargs):
        params=dict(hours=0,crossing=True,percent=10)
        res=self.client.post("/api/alerts",json=params|kwargs)
        self.assertEqual(res.status_code,200)

    def verify(self):
        self.client.post("/api/alerts/verify",json={})
        msg=self.messages.call_args.args[0]
        self.assertEqual(msg["To"],"owner@example.test")
        code=re.search(r"\d{8}",msg.get_content()).group()
        self.assertEqual(self.client.post("/api/alerts/verify",json={"code":"wrong"}).status_code,400)
        self.assertTrue(self.client.post("/api/alerts/verify",json={"code":code}).json["verified"])
        self.assertEqual(self.client.post("/api/alerts/verify",json={"code":code}).status_code,400)
        self.messages.reset_mock()

    def check(self,price):
        self.fetch.return_value=([dict(self.item,price=price)] if price else [],None)
        watches.check_due()
        with closing(watches.connect()) as db:
            alerts.flush(db)

    def test_crossing_drops_and_pause(self):
        self.settings()
        self.check(170)
        self.messages.assert_not_called()
        self.verify()
        for price in (190,180,175,175,None,150):
            self.check(price)
        self.assertEqual(self.messages.call_count,2)
        self.assertIn("Target met",self.messages.call_args_list[0].args[0]["Subject"])
        self.assertIn("Down $25",self.messages.call_args.args[0]["Subject"])
        self.settings(pause=True)
        self.check(100)
        self.assertEqual(self.messages.call_count,2)

    def test_six_hour_schedule_skips_early_rechecks(self):
        self.verify()
        self.settings(hours=6)
        self.check(210)
        self.messages.assert_not_called()
        with patch("time.time", return_value=time.time()+21601):
            self.check(210)
            self.check(210)
        self.assertEqual(self.messages.call_count, 1)

    def test_schedule_overrides_and_cancellation(self):
        self.verify()
        self.settings(hours=24)
        self.settings(watch=self.key,hours=168)
        now=time.time()
        with patch("time.time",return_value=now+86401):
            self.check(210)
            self.messages.assert_not_called()
        with patch("time.time",return_value=now+7*86400+1):
            self.check(170)
            self.check(170)
            self.assertEqual(self.messages.call_count,1)
        self.settings(watch=self.key,inherit=True)
        self.messages.side_effect=OSError()
        with patch("time.time",return_value=now+7*86400+2),self.assertLogs(level="WARNING"):
            self.check(130)
        with closing(watches.connect()) as db:
            self.assertEqual(db.execute("SELECT tries FROM mail_queue").fetchone()[0],1)
            self.client.delete("/api/watches/"+str(self.key))
            self.assertEqual(db.execute("SELECT count(*) FROM mail_queue").fetchone()[0],0)


class FareLookup(TestCase):
    @patch("backend.flights.time.sleep")
    @patch("backend.flights.fetch_flights_html")
    def test_landing_page_retries_but_real_empty_results_do_not(self, fetch, sleep):
        from backend import flights
        empty = '<script class="ds:1">cb({data:[null,null,null,null],sideChannel:{}})</script>'
        fetch.side_effect = ["<html>Flights</html>", empty, empty]
        self.assertEqual(flights._fare_payload(None), [None] * 4)
        self.assertEqual(flights._fare_payload(None), [None] * 4)
        self.assertEqual(fetch.call_count, 3)
        sleep.assert_called_once()
