import ReturnPicker from "./ReturnPicker";
import { useState } from "react";
import { ResultTabs, RouteHistory, BookingWindow } from "./Trends";
import { EyeOff } from "lucide-react";
import { airlineLink } from "./links";

import {
  SearchActions,
  sameSearch,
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

function Flight({ item: f, target, trip, airlines, watch }) {
  const link = airlineLink(f, trip);
  async function openBooking(event) {
    // Modified clicks and older watch entries still have a normal link.
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !trip.token ||
      trip.back ||
      f.code !== "UA"
    )
      return;
    const tab = window.open("about:blank", "_blank");
    if (!tab) return;
    event.preventDefault();
    tab.opener = null;
    tab.document.title = "Checking booking options";
    tab.document.body.style.cssText =
      "font:16px system-ui;color:#142842;padding:5vw";
    tab.document.body.textContent =
      "Checking United for " + f.numbers.join(" / ") + "… ";
    const fallback = tab.document.createElement("a");
    fallback.href = f.itinerary;
    fallback.textContent = "Open Google Flights now";
    fallback.rel = "noreferrer";
    tab.document.body.append(fallback);
    const controller = new AbortController();
    tab.addEventListener("pagehide", () => controller.abort(), { once: true });
    const timer = setTimeout(() => controller.abort("timeout"), 14000);
    let direct;
    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: trip.token, flight: f.id }),
        signal: controller.signal,
      });
      if (res.ok) direct = (await res.json()).direct;
    } catch {
      // Keep the original itinerary available if the backend is offline.
    } finally {
      clearTimeout(timer);
    }
    if (
      !tab.closed &&
      (!controller.signal.aborted || controller.signal.reason === "timeout")
    )
      tab.location.replace(direct || f.itinerary);
  }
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
          {trip.back && trip.token ? (
            <ReturnPicker
              trip={trip}
              outbound={f}
              target={target}
              airlines={airlines}
            />
          ) : trip.back && watch ? (
            <a href={searchUrl(watch)}>Choose flights →</a>
          ) : (
            f.itinerary && (
              <a
                target="_blank"
                rel="noreferrer"
                href={f.itinerary}
                onClick={openBooking}
              >
                Booking options ↗
              </a>
            )
          )}
          {link && (
            <a target="_blank" rel="noreferrer" href={link.href}>
              {link.label} ↗
            </a>
          )}
        </div>
      </div>
      <div className="right">
        <strong>
          {trip.back ? "From " : ""}${f.price}
        </strong>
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
  const saved = rows?.find((w) => sameSearch(w, r, selected));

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
        />
      </div>
      {!rows && <small>Watchlist unavailable. Refresh to try again.</small>}
      <ResultTabs active={tab} onChange={changeTab} count={options.length} />
      <div
        role="tabpanel"
        id="flights-panel"
        aria-labelledby="flights-tab"
        hidden={tab !== "flights"}
      >
        <div className="choices airlineFilters">
          <button aria-pressed={!selected.length} onClick={() => select([])}>
            All
          </button>
          {[...new Set(r.fares.map((f) => f.airline))].map((name) => (
            <button
              key={name}
              style={{
                "--carrier": accent(
                  r.fares.find((f) => f.airline === name).code,
                ),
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
          Local times ·{" "}
          {r.back
            ? "From prices for round trips · Choose a return for the total"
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
              <Flight item={f} target={target} trip={r} airlines={selected} />
            </div>
          ))}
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
                  {options.length
                    ? "$" + options[0].price + " lowest now"
                    : "No matching fares"}
                </b>
                <small>
                  {selected.join(", ") || "All airlines"} · {stopSummary(r)}{" "}
                  {target > 0 &&
                    options.length > 0 &&
                    (options[0].price <= target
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
            <Timing result={r} />
          </>
        )}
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
                    watch={w}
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
