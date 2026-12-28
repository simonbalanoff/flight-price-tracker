import { useState, useId } from "react";
import {
  CalendarDays,
  ChartNoAxesCombined,
  Plane,
  Compass,
} from "lucide-react";

export function ResultTabs({ active, onChange, count }) {
  const tabs = [
    ["flights", "Flights", Plane],
    ["explore", "Explore", Compass],
    ["trends", "Trends", ChartNoAxesCombined],
  ];
  function move(event) {
    const key = event.key;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
    event.preventDefault();
    const index = tabs.findIndex(([id]) => id === active);
    const next =
      key === "Home"
        ? tabs[0][0]
        : key === "End"
          ? tabs.at(-1)[0]
          : tabs[
              (index + (key === "ArrowLeft" ? -1 : 1) + tabs.length) %
                tabs.length
            ][0];
    onChange(next);
    document.getElementById(next + "-tab").focus();
  }
  return (
    <div
      className="resultTabs"
      role="tablist"
      aria-label="Search results"
      onKeyDown={move}
    >
      {tabs.map(([id, label, Icon]) => (
        <button
          key={id}
          role="tab"
          id={id + "-tab"}
          aria-controls={id + "-panel"}
          aria-selected={active === id}
          tabIndex={active === id ? 0 : -1}
          onClick={() => onChange(id)}
        >
          <Icon size={17} />
          {label}
          {id === "flights" && <span aria-hidden="true">{count}</span>}
        </button>
      ))}
    </div>
  );
}

const shortDate = (ms) =>
  new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

function FareGraph({ prices, start, end }) {
  const fill = useId();
  const [hover, setHover] = useState(null);
  const last = prices.length - 1;
  const low = Math.min(...prices),
    high = Math.max(...prices);
  const day = 86400000;
  const daily = Date.parse(end) - Date.parse(start) === last * day;
  const label = (i) =>
    daily ? shortDate(Date.parse(start) + i * day) : "Check " + (i + 1);
  const x = (i) => (i / last) * 100;
  const y = (p) => (high === low ? 50 : 8 + ((high - p) / (high - low)) * 84);
  const path = prices
    .map((p, i) => (i ? "L" : "M") + x(i) + " " + y(p))
    .join(" ");
  const index = hover ?? last;
  function inspect(e) {
    const box = e.currentTarget.getBoundingClientRect();
    setHover(
      Math.max(
        0,
        Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last)),
      ),
    );
  }
  return (
    <div className="plot">
      <div className="plotAxis">
        <span>${high}</span>
        {low !== high && <span>${low}</span>}
      </div>
      <div className="plotBody">
        <div
          className="plotArea"
          onPointerMove={inspect}
          onPointerDown={inspect}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setHover(null);
          }}
          onBlur={() => setHover(null)}
        >
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#2878ea" stopOpacity=".19" />
                <stop offset="1" stopColor="#2878ea" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[8, 50, 92].map((h) => (
              <path
                key={h}
                d={"M0 " + h + " H100"}
                vectorEffect="non-scaling-stroke"
                stroke="var(--ui-edge)"
                strokeDasharray="4 4"
              />
            ))}
            <path d={path + " L100 100 L0 100 Z"} fill={"url(#" + fill + ")"} />
            <path
              d={path}
              fill="none"
              stroke="var(--ui-link)"
              strokeWidth="2.25"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span
            className="point"
            style={{ left: x(index) + "%", top: y(prices[index]) + "%" }}
          />
          {hover !== null && (
            <span
              className="plotHint"
              style={{
                left: "clamp(60px," + x(index) + "%,100% - 60px)",
                top: y(prices[index]) + "%",
                transform:
                  y(prices[index]) < 30
                    ? "translate(-50%,12px)"
                    : "translate(-50%,calc(-100% - 12px))",
              }}
            >
              {label(index)} · ${prices[index]}
            </span>
          )}
          <input
            type="range"
            min="0"
            max={last}
            value={index}
            aria-label="Inspect route fares"
            aria-valuetext={label(index) + " $" + prices[index]}
            onFocus={() => setHover(index)}
            onChange={(e) => setHover(Number(e.target.value))}
          />
        </div>
        <div className="plotDates">
          <span>{shortDate(Date.parse(start))}</span>
          {daily && last > 3 && <span>{label(Math.floor(last / 2))}</span>}
          <span>{shortDate(Date.parse(end))}</span>
        </div>
      </div>
    </div>
  );
}

export function RouteHistory({ market, watching }) {
  if (!market)
    return (
      <div className="card noHistory">
        <b>Route history unavailable</b>
        <small>
          {watching
            ? "Your own price history is available in Watching."
            : "Watch this search to collect prices over time."}
        </small>
      </div>
    );
  const { prices, median, low, trend, lead } = market;
  return (
    <div className="card historyPanel">
      <div className="historyHead">
        <b>Route price history</b>
        <small>{prices.length} observations · All airlines</small>
      </div>
      <div className="metrics">
        <div>
          <small>Latest</small>
          <strong>${prices.at(-1)}</strong>
        </div>
        <div>
          <small>Median</small>
          <strong>${median}</strong>
        </div>
        <div>
          <small>Lowest</small>
          <strong>${low}</strong>
        </div>
      </div>
      <FareGraph {...market} />
      <small className="historyNote">
        Last recorded {shortDate(Date.parse(market.end))}. The low was {lead}{" "}
        days before departure.
        {trend !== null &&
          " The median of the last 7 observations " +
            (trend === 0
              ? "was unchanged"
              : "was $" +
                Math.abs(trend) +
                (trend > 0 ? " higher" : " lower")) +
            " compared with the previous 7."}
      </small>
    </div>
  );
}

export function BookingWindow({ result: r }) {
  const length = (Date.parse(r.back) - Date.parse(r.depart)) / 86400000;
  const now = new Date();
  const days = Math.round(
    (Date.parse(r.depart) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      86400000,
  );
  if (!r.us || !(length >= 4 && length <= 16) || days < 0) return null;
  const timing =
    days < (r.domestic ? 23 : 49)
      ? "Past"
      : r.domestic && days > 51
        ? "Before"
        : "Within";
  return (
    <div className="card bookingWindow">
      <CalendarDays size={19} />
      <div>
        <b>{timing} the historical low-price window</b>
        <small>
          {days} days to departure ·{" "}
          {r.domestic
            ? "U.S. domestic averages were lowest 23–51 days out."
            : "International averages from the U.S. were lowest 49 or more days out."}
        </small>
        <a
          href="https://blog.google/products-and-platforms/products/search/holiday-travel-trends-2025/"
          target="_blank"
          rel="noreferrer"
        >
          Google Flights study · 4–16 day trips ↗
        </a>
      </div>
    </div>
  );
}
