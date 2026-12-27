import { useState } from "react";
import { EyeOff } from "lucide-react";
import { airlineLink } from "./links";

import {
  SearchActions,
  stopSummary,
  savedStops,
  searchUrl,
} from "./WatchSearch";

const colors = {
  UA: "#174cb0",
  AA: "#007589",
  DL: "#b31b42",
  WN: "#6242aa",
  F9: "#187044",
  B6: "#123773",
  AS: "#266f82",
};
function accent(code) {
  return (
    colors[code] ||
    "hsl(" +
      ([...String(code)].reduce((v, c) => v * 37 + c.charCodeAt(0), 0) % 360) +
      " 55% 33%)"
  );
}

function Chart({ prices }) {
  if (prices.length < 2) return null;
  const min = Math.min(...prices),
    span = Math.max(...prices) - min;
  return (
    <svg
      viewBox="0 0 320 54"
      className="chart"
      role="img"
      aria-label={
        "Prices from $" +
        prices[0] +
        " to $" +
        prices.at(-1) +
        ", lowest $" +
        min
      }
    >
      <polyline
        points={prices
          .map((p, i) =>
            [
              2 + (i * 316) / (prices.length - 1),
              span ? 49 - ((p - min) * 44) / span : 27,
            ].join(","),
          )
          .join(" ")}
        fill="none"
        stroke="#1766dc"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function Market({ market }) {
  if (!market) return null;
  const { prices, start, end, low, lead, trend, median } = market;
  return (
    <div>
      <b>Route prices · {prices.length} observations</b>
      <small>
        {start} – {end} · Across available flights and fares
      </small>
      <Chart prices={prices} />
      <div>
        Median ${median} · Low ${low} at {lead} days before departure
      </div>
      {trend !== null && (
        <small>
          Latest 7 observations vs. previous 7 · median{" "}
          {trend === 0
            ? "unchanged"
            : (trend > 0 ? "up" : "down") + " $" + Math.abs(trend)}
        </small>
      )}
    </div>
  );
}

function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
function Timing({ result: r }) {
  const length = (Date.parse(r.back) - Date.parse(r.depart)) / 86400000;
  const fits = r.depart >= todayISO() && r.us && length >= 4 && length <= 16;
  if (!fits && !r.market)
    return <small>No comparable route history available.</small>;
  const today = new Date();
  const days = Math.round(
    (Date.parse(r.depart) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86400000,
  );
  return (
    <div className="card insight">
      <Market market={r.market} />
      {fits && (
        <div>
          <b>{days} days until departure</b>
          <small>
            {days < (r.domestic ? 23 : 49)
              ? "Past the historical low-price window"
              : r.domestic && days > 51
                ? "Before the historical low-price window"
                : "In the historical low-price window"}
          </small>
          <p>
            {r.domestic
              ? "U.S. domestic averages were lowest 23–51 days out, with a low at 39 days."
              : "International averages from the U.S. were lowest 49 or more days out."}
          </p>
          <small>
            Broad historical averages for 4–16 day round trips. Individual fares
            can move differently.
          </small>
          <a
            href="https://blog.google/products-and-platforms/products/search/holiday-travel-trends-2025/"
            target="_blank"
            rel="noreferrer"
          >
            Google Flights study · 2021–2025
          </a>
        </div>
      )}
    </div>
  );
}

function Flight({ item: f, target, trip }) {
  const link = airlineLink(f, trip);
  return (
    <div className="line" style={{ "--carrier": accent(f.code) }}>
      <div>
        <b>
          {f.leave} → {f.arrive}
          {f.days > 0 ? " +" + f.days : ""}
        </b>
        <small>
          <b className="carrier">{f.airline}</b> · {f.numbers.join(" / ")} ·{" "}
          {f.via.length ? "Via " + f.via.join(", ") : "Nonstop"}
        </small>
        <div className="links">
          {link && (
            <a
              title={"Find " + f.numbers.join(" / ") + " on " + f.airline}
              target="_blank"
              rel="noreferrer"
              href={link.href}
            >
              {link.label} ↗
            </a>
          )}
          {f.itinerary && (
            <a target="_blank" rel="noreferrer" href={f.itinerary}>
              Google itinerary ↗
            </a>
          )}
        </div>
      </div>
      <div className="right">
        <strong>${f.price}</strong>
        {target >= f.price && <small>Target met</small>}
      </div>
    </div>
  );
}
export function Results({ result: r, refresh, rows }) {
  const [selected, setSelected] = useState(() =>
    new URLSearchParams(location.search).getAll("show"),
  );
  const [target, setTarget] = useState(r.target);
  const [trends, setTrends] = useState(false);
  function select(names, budget = target) {
    const url = new URL(location.href);
    url.searchParams.delete("show");
    for (const name of names) url.searchParams.append("show", name);
    if (budget) url.searchParams.set("target", budget);
    else url.searchParams.delete("target");
    history.replaceState(null, "", url);
    setTarget(budget);
    setSelected(names);
  }
  if (!r.fares) return <p role="alert">{r.error}</p>;
  const options = r.fares.filter(
    (f) => !selected.length || selected.includes(f.airline),
  );
  return (
    <section>
      <div className="resultsHeading">
        <div>
          <h1 className="routeTitle">
            {r.origin} {r.back ? "↔" : "→"} {r.destination}
          </h1>
          <div className="caption">
            {r.dateLabel} · {stopSummary(r)}
            {target > 0 && " · Max $" + target}
          </div>
        </div>
        <SearchActions
          result={{ ...r, target }}
          rows={rows}
          refresh={refresh}
          selected={selected}
          onSelect={select}
          trends={trends}
          onTrends={() => setTrends(!trends)}
        />
      </div>
      {!rows && <small>Watchlist unavailable. Refresh to try again.</small>}
      {trends && <Timing result={r} />}
      <div className="choices airlineFilters">
        <button aria-pressed={!selected.length} onClick={() => select([])}>
          All
        </button>
        {[...new Set(r.fares.map((f) => f.airline))].map((name) => (
          <button
            key={name}
            style={{
              "--carrier": accent(r.fares.find((f) => f.airline === name).code),
            }}
            aria-pressed={selected.includes(name)}
            onClick={() =>
              select(
                selected.includes(name)
                  ? selected.filter((x) => x !== name)
                  : [...selected, name],
              )
            }
          >
            {name}
          </button>
        ))}
      </div>
      <small className="resultCount">
        {options.length} outbound {options.length === 1 ? "option" : "options"}{" "}
        · Local times ·{" "}
        {r.back
          ? "Estimated round-trip total, return not fixed"
          : "One-way fares"}
      </small>
      {!options.length && (
        <p>
          No current fares for {selected.join(", ")}. Select All to see other
          airlines.
        </p>
      )}
      <div className="card">
        {options.map((f) => (
          <div className="option" key={f.id}>
            <Flight item={f} target={target} trip={r} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Watchlist({ rows, refresh, airports }) {
  const [error, setError] = useState(false);
  async function remove(id) {
    try {
      const res = await fetch("/api/watches/" + id, { method: "DELETE" });
      if (!res.ok) throw Error();
      refresh();
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <section>
      <h1>Watching</h1>
      <p>
        Lowest matching fares · Checked every 6 hours while the server runs.
      </p>
      {error && <p>Could not stop tracking. Try again.</p>}
      {!rows
        ? "Watchlist unavailable."
        : !rows.length
          ? "Select Watch search on a results page to track the lowest matching fare."
          : rows.map((w) => {
              const { trip: t, prices: p } = w,
                delta = p.at(-1) - p[0];
              return (
                <article className="card watch" key={w.id}>
                  <b>
                    {t.origin} {t.back ? "↔" : "→"} {t.destination} · {t.depart}
                    {t.back ? " – " + t.back : ""}
                  </b>
                  <small>
                    {w.search
                      ? t.watch_airlines.join(", ") || "All airlines"
                      : "Individual flight"}{" "}
                    · {stopSummary(savedStops(t))}
                    {w.target ? " · Max $" + w.target : " · Any price"}
                  </small>
                  {w.status !== "ok" && (
                    <p>
                      {
                        {
                          ended: "Tracking ended",
                          missing: "No matching fares in latest results",
                          failed: "Latest check failed",
                        }[w.status]
                      }{" "}
                      · Last known fare below
                    </p>
                  )}
                  <Flight
                    item={w.item}
                    trip={t}
                    target={w.status === "ok" ? w.target : null}
                  />
                  <Chart prices={p} />
                  <b>
                    {p.length < 2
                      ? "First observation"
                      : (delta === 0
                          ? "Unchanged"
                          : (delta > 0 ? "Up" : "Down") +
                            " $" +
                            Math.abs(delta)) +
                        " since tracking began · Low $" +
                        Math.min(...p)}
                  </b>
                  <small>
                    {p.length} {p.length === 1 ? "fare check" : "fare checks"} ·
                    Last seen {new Date(w.seen * 1000).toLocaleString()}
                  </small>
                  {(w.market || (t.back && t.depart >= todayISO())) && (
                    <details>
                      <summary>Route trends and booking timing</summary>
                      <Timing
                        result={{
                          ...t,
                          market: w.market,
                          us:
                            airports.find((a) => a.code === t.origin)
                              ?.country === "US",
                          domestic:
                            airports.find((a) => a.code === t.destination)
                              ?.country === "US",
                        }}
                      />
                    </details>
                  )}
                  <div className="choices">
                    <a href={searchUrl(w)}>View results →</a>
                    <button onClick={() => remove(w.id)}>
                      <EyeOff size={17} /> Stop watching
                    </button>
                  </div>
                </article>
              );
            })}
    </section>
  );
}
