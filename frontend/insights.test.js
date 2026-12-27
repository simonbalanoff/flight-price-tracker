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
