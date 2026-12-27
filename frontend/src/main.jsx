import { Copy, Filters, Results, Watchlist } from "./Flights";
import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { DayPicker } from "react-day-picker";
import { Plane, ArrowLeftRight, Search, Eye, CalendarDays } from "lucide-react";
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
  airlines: params.getAll("airlines"),
  standard: params.has("standard"),
  nonstop: params.has("nonstop"),
};

function App() {
  const [watching, setWatching] = useState(false);
  const [rows, setRows] = useState(null);
  const [airports, setAirports] = useState([]);
  const [route, setRoute] = useState([trip.origin, trip.destination]);
  const [round, setRound] = useState(!!trip.back);
  const [dates, setDates] = useState({
    from: parseDay("depart"),
    to: parseDay("back"),
  });
  const [result, setResult] = useState({});
  const [busy, setBusy] = useState(resultsPage);
  const refresh = () =>
    get("watches")
      .then(setRows)
      .catch(() => setRows(null));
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
    for (const [key, value] of fields) if (value) query.append(key, value);
    location.assign("/results?" + query);
  }
  useEffect(() => {
    if (!resultsPage) return;
    async function load() {
      try {
        const response = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(trip),
        });
        const data = await response.json();
        setResult({ ...trip, ...data });
      } catch {
        setResult({
          error: "Search failed. Check the local server and try again.",
        });
      } finally {
        setBusy(false);
      }
    }
    load();
  }, []);
  return (
    <>
      <header>
        <nav>
          <b>
            <Plane size={23} />
            Flight Tracker
          </b>
          <button
            onClick={() => {
              if (!watching) refresh();
              setWatching(!watching);
            }}
          >
            {watching ? (
              <>
                <Search />
                {resultsPage ? "Results" : "Search"}
              </>
            ) : (
              <>
                <Eye />
                Watching {rows?.length || ""}
              </>
            )}
          </button>
        </nav>
      </header>
      <main>
        <div hidden={watching}>
          {!resultsPage && (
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
                            defaultValue={trip.target || ""}
                            placeholder="Optional"
                          />
                        </div>
                      </label>
                      <label className="check">
                        <input
                          type="checkbox"
                          name="nonstop"
                          defaultChecked={trip.nonstop}
                        />
                        Nonstop only
                      </label>
                    </div>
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
                      fixedWeeks
                    />
                  </div>
                  <Filters trip={trip} />
                  <button className="primary">
                    <Search size={19} />
                    {busy ? "Checking fares…" : "Search flights"}
                  </button>
                </fieldset>
              </form>
              {result.error && <p role="alert">{result.error}</p>}
            </>
          )}
          {resultsPage && (
            <>
              <div className="toolbar">
                <a href={"/" + location.search}>← Back to search</a>
                <Copy label="Copy app link" />
              </div>
              <h1 className="routeTitle">
                {trip.origin} {trip.back ? "↔" : "→"} {trip.destination}
              </h1>
              <div className="caption">
                {display(parseDay("depart"))}
                {trip.back && " – " + display(parseDay("back"))} ·{" "}
                {trip.nonstop ? "Nonstop" : "Any stops"}
                {trip.standard && " · No basic economy"}
                {trip.target > 0 && " · Target $" + trip.target}
              </div>
              {busy ? (
                <p role="status">Checking fares…</p>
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
createRoot(document.getElementById("root")).render(<App />);
