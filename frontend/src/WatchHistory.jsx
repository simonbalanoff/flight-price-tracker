import { CheckSquare, Square } from "lucide-react";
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

const day = 86400000;
const dateLabel = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});
const timeLabel = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

function routeHistory(market) {
  if (
    !market?.prices?.length ||
    (!market.dates && (!market.start || !market.end))
  )
    return [];
  const { prices, dates, start, end } = market;
  const step =
    (Date.parse(end) - Date.parse(start)) / Math.max(1, prices.length - 1);
  return prices.map((price, i) => {
    // Older snapshots stored only the date bounds. Preserve calendar dates in local time.
    const iso =
      dates?.[i] ??
      new Date(Date.parse(start) + Math.round((i * step) / day) * day)
        .toISOString()
        .slice(0, 10);
    return {
      price,
      time: Date.parse(iso + "T00:00:00"),
      route: true,
      estimated: !dates && step !== day && i > 0 && i < prices.length - 1,
    };
  });
}

function when(point) {
  return (
    (point.estimated ? "Approx. " : "") +
    dateLabel.format(point.time) +
    (point.route ? "" : " · " + timeLabel.format(point.time))
  );
}

export default function WatchHistory({ watch }) {
  const [shown, setShown] = useState({ watch: true, route: true });
  const [period, setPeriod] = useState(0);
  const [pinned, setPinned] = useState(false);
  const [cursor, setCursor] = useState(null);
  const tracked = watch.prices.map((price, i) => ({
    price,
    time: (watch.stamps?.[i] ?? watch.seen) * 1000,
  }));
  const route = routeHistory(watch.market);
  const series = [{ name: "Your watch", key: "watch", data: tracked }];
  if (route.length) series.push({ name: "Route", key: "route", data: route });
  const enabled = series.filter((s) => shown[s.key]);
  const empty = enabled.length === 0;
  const latest = Math.max(...enabled.map((s) => s.data.at(-1).time));
  const earliest = Math.min(...enabled.map((s) => s.data[0].time));
  const periods = [7, 30].filter((n) => latest - earliest > n * day);
  const span = periods.includes(period) ? period : 0;
  const from = span ? latest - span * day : earliest;
  const visible = enabled
    .map((s) => ({ ...s, data: s.data.filter((p) => p.time >= from) }))
    .filter((s) => s.data.length);
  const points = visible.flatMap((s) => s.data).sort((a, b) => a.time - b.time);
  function reset() {
    setPinned(false);
    setCursor(null);
  }
  const last = points.length - 1;
  const index = Math.min(cursor ?? last, last);
  const focus = points[index];
  const firstTime = points[0]?.time ?? 0,
    endTime = points[last]?.time ?? 0;
  const fares = points.map((p) => p.price);
  const floor = Math.min(...fares),
    ceiling = Math.max(...fares);
  const target = shown.watch && watch.target > 0 ? watch.target : null;
  // A distant goal should not flatten small changes in actual fares.
  const padding = Math.max(10, (ceiling - floor) * 0.4);
  const showTarget =
    target && target >= floor - padding && target <= ceiling + padding;
  const low = showTarget ? Math.min(floor, target) : floor;
  const high = showTarget ? Math.max(ceiling, target) : ceiling;
  const x = (p) =>
    endTime === firstTime
      ? 50
      : (100 * (p.time - firstTime)) / (endTime - firstTime);
  const y = (p) =>
    high === low ? 50 : 90 - (80 * (p.price - low)) / (high - low);
  const delta = watch.prices.at(-1) - watch.prices[0];
  const sameDay =
    new Date(firstTime).toDateString() === new Date(endTime).toDateString();
  const axis = sameDay ? timeLabel : dateLabel;

  function nearest(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const pos = (100 * (e.clientX - box.left)) / box.width;
    const height = (100 * (e.clientY - box.top)) / box.height;
    let best = Infinity,
      found = 0;
    points.forEach((p, i) => {
      const distance =
        (Math.abs(x(p) - pos) * box.width) / 100 +
        Math.abs(y(p) - height) * 0.05;
      if (distance < best) {
        best = distance;
        found = i;
      }
    });
    return found;
  }
  function onKey(e) {
    if (e.key === "Escape") {
      reset();
      return;
    }
    const moves = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      Home: 0,
      End: last,
      PageUp: index + 10,
      PageDown: index - 10,
    };
    if (!Object.hasOwn(moves, e.key)) return;
    e.preventDefault();
    setCursor(Math.max(0, Math.min(last, moves[e.key])));
    setPinned(true);
  }
  const selected = visible.map((s) => {
    if (s.data.includes(focus)) return focus;
    // Compare only observations from the selected calendar day.
    return s.data
      .filter(
        (p) =>
          new Date(p.time).toDateString() ===
          new Date(focus.time).toDateString(),
      )
      .sort(
        (a, b) => Math.abs(a.time - focus.time) - Math.abs(b.time - focus.time),
      )[0];
  });
  const description = visible
    .map(
      (s, i) =>
        s.name +
        ", " +
        (selected[i]
          ? "$" + selected[i].price + " on " + when(selected[i])
          : "no check that day"),
    )
    .join(". ");
  return (
    <section className="watchGraph" aria-label="Price history">
      <div className="graphTitle">
        <b>Price history</b>
        <small>
          {tracked.length === 1
            ? "First check"
            : delta === 0
              ? "Unchanged since first check"
              : "$" +
                Math.abs(delta) +
                (delta < 0 ? " lower" : " higher") +
                " since first check"}
        </small>
      </div>
      <div className="historyKeys">
        {series.map((s) => {
          const active = enabled.includes(s);
          const Icon = active ? CheckSquare : Square;
          const values = s.data.map((p) => p.price);
          const average = Math.round(
            values.reduce((a, b) => a + b, 0) / values.length,
          );
          const point =
            cursor !== null && active
              ? selected[visible.findIndex((v) => v.key === s.key)]
              : s.data.at(-1);
          return (
            <button
              key={s.key}
              className={s.key === "route" ? "routeKey" : ""}
              title={(active ? "Hide " : "Show ") + s.name.toLowerCase()}
              aria-pressed={active}
              onClick={() => {
                setShown((prev) => ({ ...prev, [s.key]: !prev[s.key] }));
                reset();
              }}
            >
              <span>
                <i />
                {s.name}
                <Icon size={15} aria-hidden="true" />
              </span>
              <strong>{point ? "$" + point.price : "—"}</strong>
              <small>{point ? when(point) : "No price that day"}</small>
              {values.length > 1 && (
                <small className="historyStats">
                  Low ${Math.min(...values)} ·{" "}
                  {s.key === "route" && watch.market.median
                    ? "Median $" + Math.round(watch.market.median)
                    : "Avg $" + average}
                </small>
              )}
            </button>
          );
        })}
      </div>
      {empty ? (
        <small className="historyHint" role="status">
          Select a price above to show its history.
        </small>
      ) : (
        <>
          <div className="historyControls">
            {periods.length > 0 && (
              <div role="group" aria-label="Chart range">
                {[...periods, 0].map((n) => (
                  <button
                    key={n}
                    aria-pressed={span === n}
                    onClick={() => {
                      setPeriod(n);
                      reset();
                    }}
                  >
                    {n ? n + " days" : "All"}
                  </button>
                ))}
              </div>
            )}
            {pinned ? (
              <button className="resumeChart" onClick={reset}>
                Back to latest
              </button>
            ) : (
              <small>
                {target && (!showTarget || !last)
                  ? "Target $" + target
                  : points.length + (last ? " prices" : " price")}
              </small>
            )}
          </div>
          {last === 0 && span > 0 && (
            <small>
              Only one price in this range. Select All to see earlier prices.
            </small>
          )}
          {last > 0 && (
            <>
              <div className="watchPlot">
                {showTarget && (
                  <span
                    className="targetGuide"
                    style={{ top: y({ price: target }) + "%" }}
                    aria-hidden="true"
                  />
                )}
                {[...visible].reverse().map((s) => (
                  <svg
                    key={s.key}
                    className={s.key === "route" ? "routeKey" : ""}
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <polyline
                      points={s.data.map((p) => x(p) + "," + y(p)).join(" ")}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeDasharray={s.key === "route" ? "6 4" : undefined}
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                ))}
                {visible.map((s, i) => {
                  const p = cursor === null ? s.data.at(-1) : selected[i];
                  if (!p) return null;
                  return (
                    <i
                      key={s.key}
                      className={s.key === "route" ? "routeKey" : ""}
                      style={{ left: x(p) + "%", top: y(p) + "%" }}
                    />
                  );
                })}
                <span
                  className="axisPrice"
                  style={{ top: y({ price: high }) + "%" }}
                >
                  ${high}
                </span>
                {high !== low && (
                  <span className="axisPrice" style={{ top: "90%" }}>
                    ${low}
                  </span>
                )}
                {cursor !== null && (
                  <span
                    className="historyGuide"
                    style={{ left: x(focus) + "%" }}
                  />
                )}
                <div
                  className="historySlider"
                  role="slider"
                  tabIndex={0}
                  aria-valuemin={0}
                  aria-valuemax={last}
                  aria-valuenow={index}
                  aria-label="Explore prices by date"
                  aria-valuetext={description}
                  aria-description="Use the arrow keys to move between prices. Press Escape to return to the latest prices."
                  onKeyDown={onKey}
                  onPointerMove={(e) => {
                    if (!pinned || e.buttons) setCursor(nearest(e));
                  }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerUp={(e) => {
                    setCursor(nearest(e));
                    setPinned(true);
                  }}
                  onPointerCancel={reset}
                  onPointerLeave={(e) => {
                    if (!pinned && e.pointerType === "mouse") reset();
                  }}
                />
              </div>
              <div className="graphTitle historyAxis">
                <small>{axis.format(firstTime)}</small>
                {endTime - firstTime > 2 * day && (
                  <small>{axis.format((firstTime + endTime) / 2)}</small>
                )}
                <small>{axis.format(endTime)}</small>
              </div>
              <div
                className="historyLegend"
                role="group"
                aria-label="Chart legend"
              >
                {visible.map((s) => (
                  <span
                    key={s.key}
                    className={s.key === "route" ? "routeKey" : ""}
                  >
                    {s.name}
                  </span>
                ))}
                {showTarget && (
                  <span className="targetKey">Target ${target}</span>
                )}
              </div>
            </>
          )}
          <small className="historyHint">
            {route.length
              ? "Your watch follows your filters. Google Flights route prices may include other options."
              : tracked.length === 1
                ? "Your next matching fare will start the chart."
                : "Showing your watch only. Google Flights has no route history for these dates."}
            {last > 0 && " Select a point to pin its price."}
            {route.some((p) => p.estimated) &&
              " Some older route dates are approximate."}
          </small>
        </>
      )}
    </section>
  );
}
