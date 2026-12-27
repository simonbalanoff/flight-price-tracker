export function change(w) {
  return w.prices.length > 1 ? w.item.price - w.prices.at(-2) : null;
}
export const groups = {
  Active: (w) => w.status !== "ended",
  "Price drops": (w) => w.status === "ok" && change(w) < 0,
  "Target met": (w) =>
    w.status === "ok" && w.target != null && w.item.price <= w.target,
  "Needs attention": (w) => ["failed", "missing"].includes(w.status),
  Archived: (w) => w.status === "ended",
};
export function watchOrder(order) {
  return (a, b) => {
    const date = a.trip.depart.localeCompare(b.trip.depart);
    if (order === "Departure") return date;
    if (order === "Recently checked") return b.checked - a.checked || date;
    const available = Number(b.status === "ok") - Number(a.status === "ok");
    if (order === "Lowest price")
      return available || a.item.price - b.item.price || date;
    return (
      available || (change(a) ?? Infinity) - (change(b) ?? Infinity) || date
    );
  };
}
export function confirmStop(w) {
  return window.confirm(
    "Stop watching " +
      w.trip.origin +
      " → " +
      w.trip.destination +
      " on " +
      w.trip.depart +
      "? This permanently deletes the saved price history for this watch.",
  );
}
