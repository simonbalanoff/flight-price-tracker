import { Explore, Comparison } from "./Explore";
import { Advice, Nearby } from "./FareTools";
import { preferences } from "./insights";
import Controls, { useList, FlightInfo, Pick, accent } from "./Controls";
import { filterLabels } from "./filters";
import ReturnPicker from "./ReturnPicker";
import { useState } from "react";
import { ResultTabs, RouteHistory, BookingWindow } from "./Trends";
import { ArrowUpRight, EyeOff } from "lucide-react";

import {
  SearchActions,
  sameSearch,
  stopSummary,
  savedStops,
  searchUrl,
} from "./WatchSearch";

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
function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
function Timing({ result: r }) {
  return (
    <>
      <RouteHistory market={r.market} />
      <BookingWindow result={r} />
    </>
  );
}

function Flight({ item: f, target, trip, list, watch, rows, refresh }) {
  const googleUrl = f.itinerary || watch?.url;
  return (
    <div className="line" style={{ "--carrier": accent(f.code) }}>
      <div>
        {f.returnFlight && <small>Outbound · {trip.depart}</small>}
        <FlightInfo flight={f} />
        {f.returnFlight && (
          <>
            <small>Return · {trip.back}</small>
            <FlightInfo flight={f.returnFlight} />
          </>
        )}
        {googleUrl && (
          <div className="links">
            <a
              href={googleUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={
                "Google Flights for " +
                f.numbers.join(" / ") +
                " (opens in a new tab)"
              }
            >
              Google Flights <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
      <div className="right">
        {trip.back && trip.token ? (
          <ReturnPicker
            rows={rows}
            refresh={refresh}
            trip={trip}
            outbound={f}
            target={target}
            list={list}
          />
        ) : (
          <strong>
            {trip.back && !f.returnFlight ? "From " : ""}${f.price}
          </strong>
        )}
        {target >= f.price && <small>Target met</small>}
      </div>
    </div>
  );
}
export function Results({ result: r, refresh, rows }) {
  const list = useList(r.fares || []);
  const { names: selected, filters, visible: options } = list;
  const cheapest = list.filtered[0];
  const search = { ...r, filters };
  const [target, setTarget] = useState(r.target);
  const [tab, setTab] = useState(() =>
    new URLSearchParams(location.search).get("tab") === "trends"
      ? "trends"
      : "flights",
  );
  function changeTab(next) {
    const url = new URL(location.href);
    if (next === "trends") url.searchParams.set("tab", next);
    else url.searchParams.delete("tab");
    history.replaceState(null, "", url);
    setTab(next);
  }
  const saved = rows?.find((w) => sameSearch(w, search, selected));

  function select(names, budget = target) {
    const url = new URL(location.href);
    if (budget) url.searchParams.set("target", budget);
    else url.searchParams.delete("target");
    history.replaceState(null, "", url);
    setTarget(budget);
    list.change({ names });
  }
  if (!r.fares)
    return (
      <section>
        <p role="alert">{r.error}</p>
        <div className="choices">
          <button onClick={() => location.reload()}>Try again</button>
          {r.url && (
            <a href={r.url} target="_blank" rel="noreferrer">
              Check Google Flights ↗
            </a>
          )}
        </div>
        {r.depart && r.url && (
          <>
            <Nearby trip={r} list={list} today={todayISO()} />
            <Explore trip={r} list={list} today={todayISO()} />
          </>
        )}
      </section>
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
            {preferences(r) && " · " + preferences(r)}
            {target > 0 && " · Target $" + target}
          </div>
        </div>
        <SearchActions
          result={{ ...search, target }}
          rows={rows}
          refresh={refresh}
          selected={selected}
          onSelect={select}
        />
      </div>
      <div className="fresh">
        <small>
          {r.cachedSeconds != null
            ? "Cached · " +
              Math.floor(r.cachedSeconds / 60) +
              " min old at load"
            : "Fresh lookup"}{" "}
          · Coverage varies by airline.
        </small>
        <button
          onClick={() => {
            const url = new URL(location.href);
            url.searchParams.set("fresh", "1");
            location.assign(url);
          }}
        >
          Refresh fares
        </button>
      </div>
      {!rows && <small>Watchlist unavailable. Refresh to try again.</small>}
      <ResultTabs active={tab} onChange={changeTab} count={options.length} />
      <div
        role="tabpanel"
        id="flights-panel"
        aria-labelledby="flights-tab"
        hidden={tab !== "flights"}
      >
        <Nearby trip={r} list={list} today={todayISO()} />
        <Explore trip={r} list={list} today={todayISO()} />
        <Controls list={list} target={target} />
        <Comparison list={list} />
        {!options.length ? (
          <div className="card emptyState">
            <b>No matching flights</b>
            <small>
              Try widening the time or price range, or clear the filters.
            </small>
          </div>
        ) : (
          <div className="card flightList">
            {options.map((f) => (
              <div className="option" key={f.id}>
                <Pick flight={f} list={list} />
                <Flight
                  rows={rows}
                  refresh={refresh}
                  item={f}
                  target={target}
                  trip={r}
                  list={list}
                />
              </div>
            ))}
          </div>
        )}
        <small className="resultCount">
          Local times ·{" "}
          {r.back
            ? "Starting round-trip fares. Choose a return for the total."
            : "One-way fares."}
        </small>
      </div>
      <div
        role="tabpanel"
        id="trends-panel"
        aria-labelledby="trends-tab"
        hidden={tab !== "trends"}
      >
        {tab === "trends" && (
          <>
            <div className="card currentFare">
              <div>
                <b>
                  {cheapest
                    ? "$" + cheapest.price + " lowest now"
                    : "No matching fares"}
                </b>
                <small>
                  {[
                    selected.join(", ") || "All airlines",
                    stopSummary(r),
                    ...filterLabels(filters),
                  ].join(" · ")}{" "}
                  {target > 0 &&
                    cheapest &&
                    (cheapest.price <= target
                      ? " · Within budget"
                      : " · Over budget")}
                </small>
              </div>
              {saved && (
                <div className="watchStats">
                  <small>
                    {saved.prices.length} saved{" "}
                    {saved.prices.length === 1 ? "check" : "checks"} · Low $
                    {Math.min(...saved.prices)}
                  </small>
                  <Chart prices={saved.prices} />
                </div>
              )}
            </div>
            {cheapest && (
              <Advice
                price={cheapest.price}
                target={target || saved?.target}
                history={saved?.prices || []}
                depart={r.depart}
              />
            )}
            <Timing result={r} />
          </>
        )}
      </div>
    </section>
  );
}

export function Watchlist({ rows, refresh, airports, alerts }) {
  const [error, setError] = useState(false);
  const [focus, setFocus] = useState("Active");
  const groups = {
    Active: (w) => w.status !== "ended",
    "Price drops": (w) => w.status === "ok" && w.item.price < w.prices.at(-2),
    "Target met": (w) => w.status === "ok" && w.item.price <= w.target,
    "Needs attention": (w) => ["missing", "failed"].includes(w.status),
    Archived: (w) => w.status === "ended",
  };
  const visible = rows
    ?.filter(groups[focus])
    .sort((a, b) => a.trip.depart.localeCompare(b.trip.depart));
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
      <div className="dashboardTitle">
        <div>
          <h1>Watching</h1>
          <small>Checked every 6 hours while the server runs</small>
        </div>
        {alerts}
      </div>
      {!!rows?.length && (
        <div className="watchGroups">
          {Object.entries(groups).map(([label, test]) => (
            <button
              key={label}
              aria-pressed={focus === label}
              onClick={() => setFocus(label)}
            >
              {label} <b>{rows.filter(test).length}</b>
            </button>
          ))}
        </div>
      )}
      {error && <p>Could not stop tracking. Try again.</p>}
      {!rows ? (
        "Watchlist unavailable."
      ) : !rows.length ? (
        "Select Watch search on a results page to track the lowest matching fare."
      ) : !visible.length ? (
        <p>No watches in this view.</p>
      ) : (
        visible.map((w) => {
          const { trip: t, prices: p } = w,
            delta = p.at(-1) - p.at(-2);
          return (
            <article className="card watch" key={w.id}>
              <b>
                {t.origin} {t.back ? "↔" : "→"} {t.destination} · {t.depart}
                {t.back ? " – " + t.back : ""}
              </b>
              <small>
                {w.search
                  ? t.watch_airlines.join(", ") ||
                    (t.airline?.length ? "Selected airlines" : "All airlines")
                  : w.item.returnFlight
                    ? "Exact round trip"
                    : "Individual flight"}
                {preferences(t) && " · " + preferences(t)} ·{" "}
                {stopSummary(savedStops(t))}
                {t.filters && " · " + filterLabels(t.filters).join(" · ")}
                {w.target ? " · Target $" + w.target : ""}
              </small>
              {w.status !== "ok" && (
                <p>
                  {
                    {
                      ended: "Archived after departure",
                      missing: "No matching fares in latest results",
                      failed: "Latest check failed",
                    }[w.status]
                  }{" "}
                  · Last known fare below
                </p>
              )}
              <Flight
                item={w.item}
                watch={w}
                trip={t}
                target={w.status === "ok" ? w.target : null}
              />
              <div className="watchMetrics">
                <div>
                  <small>Last change</small>
                  <b className={delta < 0 ? "saving" : ""}>
                    {p.length < 2
                      ? "—"
                      : delta === 0
                        ? "Flat"
                        : (delta < 0 ? "−" : "+") + "$" + Math.abs(delta)}
                  </b>
                </div>
                <div>
                  <small>Lowest</small>
                  <b>${Math.min(...p)}</b>
                </div>
                <div>
                  <small>Since start</small>
                  <b>
                    {p.length < 2
                      ? "—"
                      : p[0] === w.item.price
                        ? "Flat"
                        : (p[0] > w.item.price ? "−" : "+") +
                          "$" +
                          Math.abs(p[0] - w.item.price)}
                  </b>
                </div>
                <Chart prices={p} />
              </div>
              {w.status === "ok" && (
                <Advice
                  price={w.item.price}
                  history={p.slice(0, -1)}
                  depart={t.depart}
                  target={w.target}
                />
              )}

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
                        airports.find((a) => a.code === t.origin)?.country ===
                        "US",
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
        })
      )}
    </section>
  );
}
