export const flags = {
  standard: "Exclude basic economy",
  carry: "1 carry-on",
  checked: "1 checked bag",
  through: "Avoid self-transfers",
};

export function preferences(t) {
  return [
    ...(t.adults > 1 || t.children
      ? [
          (t.adults || 1) + ((t.adults || 1) === 1 ? " adult" : " adults"),
          (t.children || 0) + (t.children === 1 ? " child" : " children"),
        ]
      : []),
    ...(t.cabin && t.cabin !== "economy" ? [t.cabin.replace("-", " ")] : []),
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
      "Price comparisons need five previous checks.",
    ];
  const outlook = nextCheck(history, price);
  if (outlook?.direction === "rose" && outlook.share >= 0.65)
    return [
      "Compare options now",
      "Similar fares usually rose at the next check.",
      context,
    ];
  if (days > 21 && price * 10 >= median * 11)
    return [
      "Consider waiting",
      "$" + (price - median) + " above your usual fare.",
      context,
    ];
  return ["Keep watching", "No strong reason to act on price alone.", context];
}

export function alertText(w, previous, percent = 0) {
  if (w.status !== "ok" || previous == null) return "";
  const price = w.item.price;
  if (price <= w.target && previous > w.target)
    return "Target met at $" + price;
  return price < previous && (previous - price) * 100 >= previous * percent
    ? "Down $" + (previous - price) + " to $" + price
    : "";
}

export function shift(iso, offset) {
  const date = new Date(iso + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function queryFields(t) {
  const keys = [
    "origin",
    "destination",
    "depart",
    "back",
    "airlines",
    "minStops",
    "maxStops",
    "cabin",
    "adults",
    "children",
    ...Object.keys(flags),
  ];
  return Object.fromEntries(keys.map((k) => [k, t[k]]));
}

// Describe recent successful checks, in observation order. Never extrapolate dates.
export function movement(history, price) {
  if (history.length < 5) return "";
  const sample = [...history.slice(-13), price];
  const changes = sample.slice(1).map((p, i) => (p - sample[i]) / sample[i]);
  const mean = changes.reduce((a, b) => a + b, 0) / changes.length;
  const volatility = Math.sqrt(
    changes.reduce((a, v) => a + (v - mean) ** 2, 0) / changes.length,
  );
  const net = price / sample[0] - 1;
  const agreement =
    changes.filter((v) => Math.sign(v) === Math.sign(net)).length /
    changes.length;
  const confidence =
    changes.length >= 10 && agreement >= 0.6 && volatility < 0.05
      ? "Moderate"
      : "Low";
  const outlook = nextCheck(history, price);
  const context = outlook
    ? " · After similar prices, fares " +
      outlook.direction +
      " in " +
      outlook.count +
      " of " +
      outlook.total +
      " following checks."
    : "";
  return (
    (Math.abs(net) < 0.01
      ? "Flat"
      : (net > 0 ? "Up " : "Down ") + Math.round(Math.abs(net) * 100) + "%") +
    " over " +
    sample.length +
    " checks · Volatility " +
    (volatility * 100).toFixed(1) +
    "% · " +
    confidence.toLowerCase() +
    " trend confidence" +
    context
  );
}

export function nextCheck(history, price) {
  const counts = { rose: 0, fell: 0, "held steady": 0 };
  for (let i = 0; i + 1 < history.length; i++) {
    if (Math.abs(history[i] - price) > price * 0.05) continue;
    const delta = history[i + 1] - history[i];
    counts[delta > 0 ? "rose" : delta < 0 ? "fell" : "held steady"]++;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total < 8) return null;
  const [direction, count] = Object.entries(counts).sort(
    (a, b) => b[1] - a[1],
  )[0];
  return count > total / 2
    ? { direction, count, total, share: count / total }
    : null;
}
