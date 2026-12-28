export const sorting = {
  price: "Price",
  best: "Best",
  duration: "Travel time",
  leave: "Departure",
  arrive: "Arrival",
  stops: "Stops",
  layover: "Longest layover",
  airline: "Airline",
};
export const groups = {
  Price: ["minPrice", "maxPrice"],
  "Travel time": ["minDuration", "maxDuration"],
  Times: ["departFrom", "departTo", "arriveFrom", "arriveTo", "sameDay"],
  Stops: ["stopCount", "maxLayover", "via"],
};
const keys = Object.values(groups).flat();
export function duration(minutes) {
  if (minutes == null) return "—";
  const hours = Math.floor(minutes / 60),
    rest = minutes % 60;
  return [hours && hours + "h", (rest || !hours) && rest + "m"]
    .filter(Boolean)
    .join(" ");
}
export function filtersFromURL(p) {
  const result = {};
  for (const key of keys) {
    const value = p.get(key);
    if (!value) continue;
    if (key === "sameDay") {
      if (value === "true") result[key] = true;
    } else if (key === "via") {
      if (/^[A-Z]{3}$/.test(value)) result[key] = value;
    } else if (key.endsWith("From") || key.endsWith("To")) {
      if (/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) result[key] = value;
    } else if (/^\d{1,7}$/.test(value)) result[key] = Number(value);
  }
  return result;
}
export function setFilters(p, filters) {
  for (const key of keys) {
    if (filters[key] != null) p.set(key, filters[key]);
    else p.delete(key);
  }
}
export function filterLabels(f) {
  const result = [];
  for (const [key, format] of [
    ["Price", (v) => "$" + v],
    ["Duration", duration],
  ]) {
    const a = f["min" + key],
      b = f["max" + key];
    if (a != null || b != null)
      result.push(
        a == null
          ? "≤ " + format(b)
          : b == null
            ? "≥ " + format(a)
            : format(a) + " – " + format(b),
      );
  }
  for (const [key, label] of [
    ["depart", "Depart"],
    ["arrive", "Arrive"],
  ]) {
    const a = f[key + "From"],
      b = f[key + "To"];
    if (a || b)
      result.push(label + " " + (a || "00:00") + "–" + (b || "23:59"));
  }
  if (f.sameDay) result.push("Same day");
  if (f.stopCount != null)
    result.push(
      f.stopCount === 0
        ? "Nonstop"
        : f.stopCount + (f.stopCount === 1 ? " stop" : " stops"),
    );
  if (f.via) result.push("Via " + f.via);
  if (f.maxLayover != null) result.push("Layovers ≤ " + duration(f.maxLayover));
  return result;
}
function inWindow(t, from = "00:00", to = "23:59") {
  return from <= to ? t >= from && t <= to : t >= from || t <= to;
}
function inRange(n, min, max) {
  return (
    (min == null || (n != null && n >= min)) &&
    (max == null || (n != null && n <= max))
  );
}
export function matches(f, c) {
  return (
    inRange(f.price, c.minPrice, c.maxPrice) &&
    inRange(f.duration, c.minDuration, c.maxDuration) &&
    inWindow(f.leave, c.departFrom, c.departTo) &&
    inWindow(f.arrive, c.arriveFrom, c.arriveTo) &&
    (!c.sameDay || f.days === 0) &&
    (c.stopCount == null || c.stopCount === f.via.length) &&
    (!c.via || f.via.includes(c.via)) &&
    (c.maxLayover == null ||
      f.layovers?.every((m) => m != null && m <= c.maxLayover))
  );
}
function value(f, key) {
  if (key === "best")
    return f.duration == null
      ? null
      : f.price + f.duration / 3 + 25 * f.via.length;
  if (key === "stops") return f.via.length;
  if (key === "arrive")
    return (
      (f.days + 2) * 1440 +
      Number(f.arrive.slice(0, 2)) * 60 +
      Number(f.arrive.slice(3))
    );
  if (key === "layover")
    return f.layovers?.includes(null)
      ? null
      : Math.max(0, ...(f.layovers || []));
  return f[key];
}
export function compare(key, desc) {
  return (a, b) => {
    const x = value(a, key),
      y = value(b, key);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    const difference = typeof x === "string" ? x.localeCompare(y) : x - y;
    return (
      difference * (desc ? -1 : 1) ||
      a.price - b.price ||
      a.leave.localeCompare(b.leave) ||
      a.id.localeCompare(b.id)
    );
  };
}
