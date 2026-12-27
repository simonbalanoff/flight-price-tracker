import test from "node:test";
import assert from "node:assert/strict";
import { groups, watchOrder, change } from "./src/watchView.js";

const row = {
  trip: { depart: "2027-05-01" },
  checked: 5,
  status: "ok",
  prices: [210, 180],
  item: { price: 180 },
  target: 190,
};
test("Only current quotes count as drops and target matches", () => {
  assert.equal(groups["Target met"](row), true);
  assert.equal(groups["Price drops"](row), true);
  for (const status of ["ended", "missing", "failed"]) {
    const stale = { ...row, status };
    assert.equal(groups["Target met"](stale), false);
    assert.equal(groups["Price drops"](stale), false);
    assert.equal(groups["Needs attention"](stale), status !== "ended");
    assert.equal(groups.Archived(stale), status === "ended");
    assert.equal(groups.Active(stale), status !== "ended");
  }
});
test("Sort by change, placing unconfirmed and first observations after drops", () => {
  const fresh = { ...row, prices: [180] };
  const missing = {
    ...row,
    status: "missing",
    prices: [550, 110],
    item: { price: 110 },
  };
  const other = { ...row, prices: [185, 150], item: { price: 150 } };
  assert.equal(change(fresh), null);
  assert.deepEqual(
    [missing, row, fresh, other].sort(watchOrder("Biggest drop")),
    [other, row, fresh, missing],
  );
  assert.deepEqual([missing, row, other].sort(watchOrder("Lowest price")), [
    other,
    row,
    missing,
  ]);
});
