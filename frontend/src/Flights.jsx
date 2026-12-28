import { Explore } from "./Explore";
import { Advice, Nearby } from "./FareTools";
import { preferences } from "./insights";
import Controls, { useList, FlightInfo, accent } from "./Controls";
import { filterLabels } from "./filters";
import ResultRow, { RouteInsight } from "./ResultRow";

import { useState } from "react";
import { ResultTabs, RouteHistory, BookingWindow } from "./Trends";
import { ArrowUpRight, Pencil } from "lucide-react";

import { SearchActions, sameSearch, stopSummary } from "./WatchSearch";

export function Chart({ prices }) {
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
export function Timing({ result: r }) {
  return (
    <>
      <RouteHistory market={r.market} watching={r.watching} />
      <BookingWindow result={r} />
    </>
  );
}

export function Flight({ item: f, target, trip, watch }) {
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
        <strong>
          {trip.back && !f.returnFlight ? "From " : ""}${f.price}
        </strong>
        {target >= f.price && (
          <small className="goalTag">
            {trip.back && !f.returnFlight
              ? "From fare meets target"
              : "Target met"}
          </small>
        )}
      </div>
    </div>
  );
}
export function Results({ result: r, refresh, rows, editor }) {
  const [editing, setEditing] = useState(false);
  const list = useList(r.fares || []);
  const { names: selected, filters, visible: options } = list;
  const cheapest = list.filtered[0];
  const lowest = options.length
    ? Math.min(...options.map((f) => f.price))
    : null;
  const search = { ...r, filters };
  const [budget, setTarget] = useState(r.target);
  const [tab, setTab] = useState(() => {
    const initial = new URLSearchParams(location.search).get("tab");
    return ["trends", "explore"].includes(initial) ? initial : "flights";
  });
  function changeTab(next) {
    const url = new URL(location.href);
    if (next !== "flights") url.searchParams.set("tab", next);
    else url.searchParams.delete("tab");
    history.replaceState(null, "", url);
    setTab(next);
  }
  const saved = rows?.find((w) => sameSearch(w, search, selected));

  const target = saved ? (saved.target ?? 0) : budget;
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
            <button
              type="button"
              className="editRoute"
              aria-label={
                "Edit search from " + r.origin + " to " + r.destination
              }
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              {r.origin} {r.back ? "↔" : "→"} {r.destination}
              <Pencil size={16} />
            </button>
          </h1>
          <div className="caption">
            <button
              type="button"
              className="editDates"
              aria-label={"Edit dates, " + r.dateLabel}
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              {r.dateLabel}
            </button>{" "}
            · {stopSummary(r)}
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
      {editing && (
        <div className="editTrip">
          <button type="button" onClick={() => setEditing(false)}>
            Cancel edits
          </button>
          {editor(target)}
        </div>
      )}
      {rows === null && (
        <div role="alert" className="inlineError">
          Watchlist unavailable. <button onClick={refresh}>Try again</button>
        </div>
      )}
      <ResultTabs active={tab} onChange={changeTab} count={options.length} />
      <div
        role="tabpanel"
        id="flights-panel"
        aria-labelledby="flights-tab"
        hidden={tab !== "flights"}
      >
        <RouteInsight
          market={r.market}
          price={lowest}
          onClick={() => changeTab("trends")}
        />
        <Controls list={list} target={target} starting={!!r.back} />
        {!options.length ? (
          <div className="card emptyState">
            <b>No matching flights</b>
            <small>Try a wider time or price range.</small>
            <button className="clearMatches" onClick={list.clear}>
              Show all flights
            </button>
          </div>
        ) : (
          <div className="card flightList">
            {options.map((f) => (
              <ResultRow
                key={f.id}
                trip={r}
                flight={f}
                {...{ rows, refresh, target, list, lowest }}
              />
            ))}
          </div>
        )}
        <small className="resultCount">
          Local times · Coverage varies by airline ·{" "}
          {r.back
            ? "Starting round-trip fares. Choose a return for the total."
            : "One-way fares."}
        </small>
      </div>
      <div
        role="tabpanel"
        id="explore-panel"
        aria-labelledby="explore-tab"
        hidden={tab !== "explore"}
      >
        <h2>Explore alternatives</h2>
        <small>
          Comparisons use your current filters.
          {r.back &&
            " Date changes keep the same trip length and show starting prices."}
        </small>
        <div className="exploreTools">
          <Nearby trip={r} list={list} today={todayISO()} />
          <Explore trip={r} list={list} today={todayISO()} />
        </div>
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
                    ? (r.back ? "From " : "") +
                      "$" +
                      cheapest.price +
                      " for your filters"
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
            {cheapest && !saved && !target && r.market && (
              <div className="advice">
                <b>Watch search</b> tracks your filters. The chart below covers
                the whole route.
              </div>
            )}
            {cheapest && (saved || target > 0) && (
              <Advice
                price={cheapest.price}
                target={target || saved?.target}
                history={saved?.prices || []}
                depart={r.depart}
              />
            )}
            <Timing result={{ ...r, watching: !!saved }} />
          </>
        )}
      </div>
    </section>
  );
}
