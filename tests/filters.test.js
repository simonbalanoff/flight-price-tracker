import test from "node:test";
import assert from "node:assert/strict";
import {
  matches,
  compare,
  filtersFromURL,
  setFilters,
  sorting,
  duration,
} from "../frontend/src/filters.js";
const direct = {
  airline: "United",
  id: "1",
  price: 260,
  duration: 150,
  leave: "08:00",
  arrive: "10:30",
  days: 0,
  via: [],
  layovers: [],
};
const connection = {
  airline: "American",
  id: "2",
  price: 180,
  duration: 355,
  leave: "22:50",
  arrive: "04:45",
  days: 1,
  via: ["DEN"],
  layovers: [90],
};
test("every sort can be reversed including next day arrivals", () => {
  for (const key in sorting) {
    const dir = ["airline", "price"].includes(key) ? -1 : 1;
    assert.equal(Math.sign(compare(key, false)(direct, connection)), -dir, key);
    assert.equal(Math.sign(compare(key, true)(direct, connection)), dir, key);
  }
});
test("combines inclusive limits, overnight times and layover airport", () => {
  const filters = {
    maxPrice: 180,
    minDuration: 350,
    maxDuration: 355,
    departFrom: "21:00",
    departTo: "01:00",
    arriveTo: "05:00",
    stopCount: 1,
    maxLayover: 90,
    via: "DEN",
  };
  assert.ok(matches(connection, filters));
  assert.ok(!matches(direct, filters));
  for (const patch of [
    { maxLayover: 89 },
    { sameDay: true },
    { via: "ORD" },
    { maxPrice: 179 },
    { maxDuration: 354 },
    { stopCount: 0 },
  ])
    assert.ok(!matches(connection, { ...filters, ...patch }));
  assert.equal(duration(355), "5h 55m");
});
test("URL preserves zero stops, same day, window and price, and clears old filters", () => {
  const q = new URLSearchParams("minPrice=49&via=DEN&show=United");
  const filters = {
    stopCount: 0,
    sameDay: true,
    maxPrice: 250,
    departFrom: "06:15",
  };
  setFilters(q, filters);
  assert.deepEqual(filtersFromURL(q), filters);
  assert.equal(q.get("show"), "United");
});
test("unknown duration sorts last and does not pass duration limit", () => {
  const missing = { ...direct, duration: null };
  for (const desc of [true, false])
    assert.ok(compare("duration", desc)(missing, direct) > 0);
  assert.ok(!matches(missing, { maxDuration: 300 }));
});
