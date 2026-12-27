export const flags = {
  standard: "Exclude basic economy",
  carry: "1 carry-on",
  checked: "1 checked bag",
  through: "Avoid self-transfers",
};

export function preferences(t) {
  return [
    ...(t.airline || t.airlines || []),
    ...Object.keys(flags)
      .filter((k) => t[k])
      .map((k) => flags[k]),
  ].join(" · ");
}

export function advice(price, target, depart, history, today = new Date()) {
  const days =
    (Date.parse(depart) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
    86400000;
  if (days < 0) return null;
  const sorted = [...history].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    (sorted[middle] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2;
  const context =
    history.length >= 5
      ? "Median $" + median + " across " + history.length + " previous checks."
      : "";
  if (target && price <= target)
    return ["Consider booking", "Within your $" + target + " target.", context];
  if (context && price <= median * 0.9)
    return [
      "Consider booking",
      "$" + (median - price) + " below your usual fare.",
      context,
    ];
  if (days <= 7)
    return ["Compare options now", "Departure is within a week.", context];
  if (!context)
    return [
      "Building a baseline",
      "Timing guidance starts after five previous checks.",
    ];
  if (days > 21 && price >= median * 1.1)
    return [
      "Consider waiting",
      "$" + (price - median) + " above your usual fare.",
      context,
    ];
  return ["Keep watching", "No strong reason to act on price alone.", context];
}

export function alertText(w, previous) {
  if (w.status !== "ok" || previous == null) return "";
  const price = w.item.price;
  if (price <= w.target && previous > w.target)
    return "Target met at $" + price;
  return price < previous
    ? "Down $" + (previous - price) + " to $" + price
    : "";
}
