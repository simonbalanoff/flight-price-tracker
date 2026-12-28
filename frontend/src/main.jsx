import { Accounts, AccountButton, useAccount, Profile } from "./Account";
import { Travelers, Recent, Theme, Skeleton } from "./HomeTools";
import { Preferences } from "./FareTools";
import { flags } from "./insights";
import Watchlist from "./Dashboard";
import { Results } from "./Flights";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { DayPicker } from "react-day-picker";
import {
  RefreshCw,
  Plane,
  ArrowLeftRight,
  Search,
  Eye,
  CalendarDays,
} from "lucide-react";
import Airport, { directory } from "./Airport";
import "react-day-picker/style.css";
import "./style.css";

const iso = (d) =>
  d &&
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const display = (d) =>
  d?.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
async function get(path) {
  const response = await fetch("/api/" + path);
  if (!response.ok) throw Error("Could not load " + path);
  return response.json();
}

const params = new URLSearchParams(location.search);
const profilePage = location.pathname === "/profile";
const resultsPage = location.pathname === "/results";
const parseDay = (key) => {
  const value = params.get(key);
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const day = new Date(value + "T00:00:00");
  return iso(day) === value ? day : undefined;
};
const trip = {
  origin: params.get("origin") || "",
  destination: params.get("destination") || "",
  depart: iso(parseDay("depart")),
  back: iso(parseDay("back")),
  target: Number(params.get("target")) || 0,
  adults: Number(params.get("adults") || 1),
  children: Number(params.get("children") || 0),
  cabin: params.get("cabin") || "economy",
  airlines: [
    ...new Set(
      (params.get("codes") || "").toUpperCase().split(/[, ]+/).filter(Boolean),
    ),
  ].sort(),
  ...Object.fromEntries(
    Object.keys(flags).map((k) => [k, params.get(k) === "1"]),
  ),
  minStops: Number(params.get("minStops") || 0),
  maxStops: params.has("maxStops")
    ? Number(params.get("maxStops"))
    : params.has("nonstop")
      ? 0
      : null,
};

function StopRange({ maximum }) {
  const [min, setMin] = useState(trip.minStops);
  const [max, setMax] = useState(maximum ?? "");
  const options = [0, 1, 2, 3].map((n) => (
    <option key={n} value={n}>
      {n}
    </option>
  ));
  return (
    <>
      <label>
        Min stops
        <select
          name="minStops"
          value={min}
          onChange={(e) => {
            const next = Number(e.target.value);
            setMin(next);
            if (max !== "" && next > max) setMax(next);
          }}
        >
          {options}
        </select>
      </label>
      <label>
        Max stops
        <select
          name="maxStops"
          value={max}
          onChange={(e) => {
            const next = e.target.value === "" ? "" : Number(e.target.value);
            setMax(next);
            if (next !== "" && next < min) setMin(next);
          }}
        >
          <option value="">Any</option>
          {options}
        </select>
      </label>
    </>
  );
}

function App() {
  const { user, open } = useAccount();
  const defaults =
    !resultsPage && !params.has("origin") && user
      ? {
          ...trip,
          origin: user.origin,
          cabin: user.cabin,
          maxStops: user.maxStops,
        }
      : trip;

  const [watching, setWatching] = useState(
    !!user && location.hash === "#watching",
  );

  const [rows, setRows] = useState(undefined);

  const activeCount = rows?.filter((w) => w.status !== "ended").length || 0;
  useEffect(() => {
    function sync() {
      setWatching(!!user && location.hash === "#watching");
    }
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const [airports, setAirports] = useState([]);
  const [route, setRoute] = useState([defaults.origin, trip.destination]);
  const [round, setRound] = useState(!!trip.back);
  const [dates, setDates] = useState({
    from: parseDay("depart"),
    to: parseDay("back"),
  });
  const [toast, setToast] = useState(() =>
    location.pathname === "/" ? sessionStorage.getItem("searchError") : null,
  );
  useEffect(() => {
    if (toast) sessionStorage.removeItem("searchError");
  }, [toast]);
  const [result, setResult] = useState({});
  const [busy, setBusy] = useState(resultsPage);
  const requestNumber = useRef(0);
  async function refresh() {
    if (!user) {
      setRows([]);
      return;
    }
    const id = ++requestNumber.current;
    try {
      const watches = await get("watches");
      if (id === requestNumber.current) setRows(watches);
    } catch {
      if (id === requestNumber.current) setRows(null);
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 60000);
    get("airports")
      .then(directory)
      .then(setAirports)
      .catch(
        () =>
          !resultsPage &&
          setResult({
            error: "Autocomplete unavailable. Enter airport codes.",
          }),
      );
    return () => clearInterval(timer);
  }, []);
  function pick(day) {
    setResult({});
    setDates(
      round && dates.from && !dates.to && day >= dates.from
        ? { ...dates, to: day }
        : { from: day },
    );
  }
  async function submit(e) {
    e.preventDefault();
    if (!dates.from || (round && !dates.to)) {
      setResult({
        error: "Select a " + (!dates.from ? "departure" : "return") + " date.",
      });
      return;
    }
    const fields = new FormData(e.currentTarget);
    const [origin, destination] = route.map((text) =>
      text.split(" · ")[0].trim().toUpperCase(),
    );
    const query = new URLSearchParams({
      origin,
      destination,
      depart: iso(dates.from),
    });
    if (dates.to) query.set("back", iso(dates.to));
    if (origin === trip.origin && destination === trip.destination) {
      for (const [key, value] of params) {
        if (
          ![
            "origin",
            "destination",
            "depart",
            "back",
            "target",
            "minStops",
            "maxStops",
            "nonstop",
            "tab",
            "codes",
            "adults",
            "children",
            "cabin",
            ...Object.keys(flags),
          ].includes(key)
        )
          query.append(key, value);
      }
    }
    for (const [key, value] of fields) if (value) query.append(key, value);
    location.assign("/results?" + query);
  }
  useEffect(() => {
    if (!resultsPage) return;
    function failed(message) {
      const query = new URLSearchParams(location.search);
      query.delete("fresh");
      query.delete("tab");
      sessionStorage.setItem("searchError", message);
      location.replace("/?" + query);
    }
    async function load() {
      try {
        const response = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            ...trip,
            cache: true,
            searchUrl: location.pathname + location.search,
            fresh: params.has("fresh"),
          }),
        });
        const data = await response.json();
        if (!response.ok || !data.fares?.length)
          return failed(
            data.error || "No flights found. Try changing your search.",
          );
        if (params.has("fresh")) {
          params.delete("fresh");
          history.replaceState(null, "", "/results?" + params + location.hash);
        }

        setResult({
          ...trip,
          ...data,
          checkedAt: new Date(
            Date.now() - (data.cachedSeconds || 0) * 1000,
          ).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
          dateLabel: [display(parseDay("depart")), display(parseDay("back"))]
            .filter(Boolean)
            .join(" – "),
        });
      } catch {
        return failed("Search failed. Check your connection and try again.");
      }
      setBusy(false);
    }
    load();
  }, []);
  return (
    <>
      <header>
        <nav aria-label="Main">
          <a className="brand" href="/">
            <Plane size={19} />
            Flight Tracker
          </a>
          <div className="navLinks">
            <Theme />
            <button
              aria-pressed={!watching && !profilePage}
              onClick={() => {
                if (profilePage) {
                  location.assign("/");
                  return;
                }
                history.replaceState(
                  null,
                  "",
                  location.pathname + location.search,
                );
                setWatching(false);
              }}
            >
              <Search size={15} />
              {resultsPage ? "Results" : "Search"}
            </button>
            <button
              aria-pressed={watching}
              onClick={() => {
                if (!user) {
                  open();
                  return;
                }
                refresh();
                if (!watching)
                  history.pushState(
                    null,
                    "",
                    location.pathname + location.search + "#watching",
                  );
                setWatching(true);
              }}
            >
              <Eye size={16} />
              Watching{" "}
              {activeCount > 0 && (
                <span className="watchCount">{activeCount}</span>
              )}
            </button>
            <AccountButton />
          </div>
        </nav>
      </header>
      <main>
        {toast && !watching && (
          <div className="searchToast" role="alert">
            <span>{toast}</span>
            <button aria-label="Dismiss error" onClick={() => setToast(null)}>
              ×
            </button>
          </div>
        )}
        <div hidden={watching}>
          {profilePage && <Profile airports={airports} />}
          {!resultsPage && !profilePage && (
            <>
              <h1>Find a flight</h1>
              <form onSubmit={submit} onChange={() => setResult({})}>
                <fieldset className="card panel" disabled={busy}>
                  <div className="controls">
                    <div className="tabs">
                      {["One way", "Round trip"].map((text, i) => (
                        <button
                          type="button"
                          key={text}
                          aria-pressed={round === !!i}
                          onClick={() => {
                            if (round !== !!i) {
                              setRound(!!i);
                              setDates({ from: dates.from });
                              setResult({});
                            }
                          }}
                        >
                          {text}
                        </button>
                      ))}
                    </div>
                    <div className="route">
                      {["From", "To"].map((label, i) => (
                        <Airport
                          key={label}
                          label={label}
                          airports={airports}
                          value={route[i]}
                          onChange={(text) => {
                            setRoute(
                              route.map((old, j) => (i === j ? text : old)),
                            );
                            setResult({});
                          }}
                        />
                      ))}
                      <button
                        className="swap"
                        type="button"
                        aria-label="Swap airports"
                        onClick={() => {
                          setRoute([...route].reverse());
                          setResult({});
                        }}
                      >
                        <ArrowLeftRight size={16} />
                      </button>
                    </div>
                    <div className="extras">
                      <label>
                        Target price{" "}
                        <div className="field">
                          $
                          <input
                            type="number"
                            min="1"
                            name="target"
                            max="9999999"
                            defaultValue={trip.target || ""}
                            placeholder="Optional"
                          />
                        </div>
                      </label>
                      <StopRange maximum={defaults.maxStops} />
                    </div>
                    <Travelers trip={defaults} />
                    <Preferences trip={trip} />
                    <div className="summary" aria-live="polite">
                      <CalendarDays size={18} />
                      {display(dates.from) || "Select departure"}
                      {round &&
                        dates.from &&
                        " – " + (display(dates.to) || "Select return")}
                    </div>
                  </div>
                  <div className="calendar">
                    <DayPicker
                      mode={round ? "range" : "single"}
                      selected={round ? dates : dates.from}
                      onSelect={(_, day) => pick(day)}
                      disabled={{
                        before: new Date(new Date().setHours(0, 0, 0, 0)),
                      }}
                      startMonth={new Date()}
                      defaultMonth={dates.from}
                    />
                  </div>

                  <button className="primary">
                    <Search size={19} />
                    {busy ? "Checking fares…" : "Search flights"}
                  </button>
                </fieldset>
              </form>
              {user && <Recent />}
              {result.error && <p role="alert">{result.error}</p>}
            </>
          )}
          {resultsPage && (
            <>
              <div className="toolbar">
                <a href={"/" + location.search}>← Back to search</a>
                {result.fares && (
                  <div className="fareRefresh">
                    <small>
                      {result.cachedSeconds == null ? "Checked" : "Cached"}{" "}
                      {result.checkedAt}
                    </small>
                    <button
                      title="Refresh fares"
                      onClick={() => {
                        const url = new URL(location.href);
                        url.searchParams.set("fresh", "1");
                        location.replace(url);
                      }}
                    >
                      <RefreshCw size={14} />
                      Refresh
                    </button>
                  </div>
                )}
              </div>
              {busy ? (
                <Skeleton />
              ) : (
                <Results rows={rows} refresh={refresh} result={result} />
              )}
            </>
          )}
        </div>
        {watching && (
          <Watchlist airports={airports} rows={rows} refresh={refresh} />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <Accounts>
    <App />
  </Accounts>,
);
