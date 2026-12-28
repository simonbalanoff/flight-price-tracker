import { useState } from "react";

export function departureLabel(depart) {
  const today = new Date();
  const days =
    (Date.parse(depart) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
    86400000;
  return days < 0
    ? "Departed"
    : days === 0
      ? "Today"
      : days === 1
        ? "Tomorrow"
        : days + " days away";
}

export function checkedAt(stamp) {
  if (!stamp) return "Not available";
  const date = new Date(stamp * 1000);
  const time = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  return date.toDateString() === new Date().toDateString()
    ? time
    : date.toLocaleDateString([], { month: "short", day: "numeric" }) +
        " " +
        time;
}

export function insights(prices) {
  const last = prices.at(-1),
    previous = prices.slice(0, -1);
  const notes = [];
  if (
    previous.length &&
    last === Math.min(...prices) &&
    Math.max(...previous) > last
  )
    notes.push("Lowest price seen");
  let streak = 0;
  for (let i = prices.length - 1; i > 0 && prices[i] > prices[i - 1]; i--)
    streak++;
  if (streak >= 3) notes.push("Up " + streak + " checks in a row");
  if (previous.length >= 5) {
    const diff = Math.round(
      last - previous.reduce((sum, p) => sum + p, 0) / previous.length,
    );
    if (diff)
      notes.push(
        "$" +
          Math.abs(diff) +
          (diff < 0 ? " below" : " above") +
          " your previous average",
      );
  }
  return notes;
}

export default function WatchHistory({ watch }) {
  const { prices, stamps = [] } = watch;
  const [cursor, setCursor] = useState(null);
  const last = prices.length - 1;
  const index = Math.min(cursor ?? last, last);
  const low = Math.min(...prices),
    high = Math.max(...prices);
  const x = (i) => (last ? (100 * i) / last : 50);
  const y = (i) =>
    high === low ? 50 : 92 - ((prices[i] - low) * 84) / (high - low);
  const points = prices.map((p, i) => x(i) + "," + y(i)).join(" ");
  const stamp = stamps[index] ?? (index === last ? watch.seen : null);
  const label = stamp
    ? new Date(stamp * 1000).toLocaleString([], {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Check " + (index + 1);
  const delta = prices[last] - prices[0];
  return (
    <section className="watchGraph">
      <div className="graphTitle">
        <b>Price history</b>
        <small>
          {prices.length} successful {last ? "checks" : "check"}
          {last > 0 &&
            " · " +
              (delta === 0
                ? "Unchanged"
                : (delta < 0 ? "−" : "+") + "$" + Math.abs(delta)) +
              " since start"}
        </small>
      </div>
      <div className="graphReadout">
        <strong>${prices[index]}</strong>
        <span>{label}</span>
      </div>
      {last > 0 && (
        <>
          <div
            className="watchPlot"
            onPointerLeave={(e) => {
              if (e.pointerType === "mouse") setCursor(null);
            }}
          >
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polygon
                points={"0,100 " + points + " 100,100"}
                fill="currentColor"
                opacity=".08"
              />
              <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                points={points}
              />
            </svg>
            <i style={{ left: x(index) + "%", top: y(index) + "%" }} />
            <input
              type="range"
              min="0"
              max={last}
              value={index}
              aria-label="Explore price history"
              aria-valuetext={"$" + prices[index] + " on " + label}
              onChange={(e) => setCursor(Number(e.target.value))}
              onPointerMove={(e) => {
                if (e.pointerType !== "mouse") return;
                const box = e.currentTarget.getBoundingClientRect();
                setCursor(
                  Math.max(
                    0,
                    Math.min(
                      last,
                      Math.round(((e.clientX - box.left) * last) / box.width),
                    ),
                  ),
                );
              }}
              onBlur={() => setCursor(null)}
            />
          </div>
          <div className="graphTitle">
            <small>Low ${low}</small>
            <small>
              Average $
              {Math.round(prices.reduce((a, b) => a + b, 0) / prices.length)}
            </small>
            <small>High ${high}</small>
          </div>
        </>
      )}
    </section>
  );
}
