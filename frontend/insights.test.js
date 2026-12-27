import test from "node:test";
import assert from "node:assert/strict";
import { advice, alertText } from "./src/insights.js";

test("Booking guidance uses the median, target, sample size and lead time", () => {
  const today = new Date(2027, 0, 1);
  const message = (
    price,
    target,
    depart = "2027-03-01",
    history = [200, 190, 200, 180, 800],
  ) => advice(price, target, depart, history, today)[0];
  assert.equal(message(180), "Consider booking");
  assert.equal(message(230), "Consider waiting");
  assert.equal(message(230, 250), "Consider booking");
  assert.equal(message(230, null, "2027-01-04"), "Compare options now");
  assert.equal(message(230, null, "2027-03-01", [100]), "Building a baseline");
  assert.equal(message(201), "Keep watching");
});

test("Alert only on drops or crossing a target with current data", () => {
  const row = { status: "ok", item: { price: 170 }, target: 180 };
  assert.equal(alertText(row, 190), "Target met at $170");
  assert.equal(alertText(row, 175), "Down $5 to $170");
  for (const p of [null, 150, 170]) assert.equal(alertText(row, p), "");
  assert.equal(alertText({ ...row, status: "missing" }, 200), "");
});

import {
  movement,
  nextCheck,
  shift,
  preferences,
  queryFields,
} from "./src/insights.js";
test("Apply percentage thresholds but preserve target alerts", () => {
  const row = { status: "ok", item: { price: 180 } };
  assert.equal(alertText(row, 200, 11), "");
  assert.match(alertText(row, 200, 10), /Down/);
  assert.match(alertText({ ...row, target: 185 }, 200, 20), /Target/);
});
test("Only issue supported trend signals", () => {
  assert.equal(nextCheck([100, 101], 100), null);
  assert.equal(movement([200], 180), "");
  const history = Array.from({ length: 12 }, (_, i) => 200 + i);
  assert.equal(nextCheck(history, 205).direction, "rose");
  assert.match(movement(history, 212), /moderate trend confidence/);
  assert.match(
    movement([200, 130, 260, 200, 180], 240),
    /low trend confidence/,
  );
});
test("Flexible dates preserve trip settings across month boundaries", () => {
  assert.equal(shift("2028-02-28", 1), "2028-02-29");
  assert.equal(shift("2027-12-31", 1), "2028-01-01");
  const trip = {
    adults: 2,
    children: 1,
    cabin: "business",
    checked: true,
    airlines: ["AA"],
    token: "private",
  };
  const preview = queryFields(trip);
  assert.equal(preferences(preview), preferences(trip));
  assert.equal(preview.token, undefined);
  assert.notEqual(preferences(preview), preferences({ ...trip, children: 2 }));
});
