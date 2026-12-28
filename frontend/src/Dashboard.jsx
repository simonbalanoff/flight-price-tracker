import { useState, useMemo } from "react";
import {
  Bell,
  ChevronDown,
  EyeOff,
  Search,
  ArrowRight,
  ArrowLeftRight,
  TrendingDown,
  Eye,
  CheckCircle2,
  AlertCircle,
  Archive,
} from "lucide-react";
import { Chart, Flight, Timing } from "./Flights";
import { Advice } from "./FareTools";
import { preferences } from "./insights";
import { filterLabels } from "./filters";
import { savedStops, stopSummary, searchUrl } from "./WatchSearch";
import { groups, watchOrder, change, confirmStop } from "./watchView";
import "./dashboard.css";
import EmailSettings, { NotificationProvider } from "./EmailSettings";

const icons = [Eye, TrendingDown, CheckCircle2, AlertCircle, Archive];
const status = {
  ended: "Archived",
  failed: "Check failed",
  missing: "No match",
};
const dollars = (n) =>
  n === null
    ? "First check"
    : n === 0
      ? "Unchanged"
      : (n > 0 ? "+" : "−") + "$" + Math.abs(n);
function dates(t) {
  const day = (iso) => new Date(iso + "T12:00:00");
  const format = (iso, year = true) =>
    day(iso).toLocaleDateString("en-US", {
      day: "numeric",
      month: "short",
      year: year ? "numeric" : undefined,
    });
  return t.back
    ? format(t.depart, t.depart.slice(0, 4) !== t.back.slice(0, 4)) +
        " – " +
        format(t.back)
    : format(t.depart);
}
function WatchCard({ w, refresh, airports }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const { trip: t, item, prices: p } = w;
  const active = w.status === "ok",
    archived = w.status === "ended";
  const delta = change(w);
  const hit = groups["Target met"](w);
  const Route = t.back ? ArrowLeftRight : ArrowRight;
  const description = w.search
    ? t.watch_airlines.join(", ") || t.airline?.join(", ") || "All airlines"
    : item.returnFlight
      ? "Exact round trip"
      : "Individual flight";
  async function update(target) {
    const removing = target === undefined;
    if (removing && !confirmStop(w)) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(
        "/api/watches/" + w.id,
        removing
          ? { method: "DELETE" }
          : {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ target }),
            },
      );
      if (!response.ok) throw Error();
      await refresh();
      setNotice(target ? "Target saved." : "Target cleared.");
    } catch {
      setNotice("Couldn’t save changes. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="card watch">
      <button
        className="watchSummary"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={"watch-" + w.id}
      >
        <span className="journey">
          <span className="codes">
            {t.origin}
            <Route size={18} />
            {t.destination}
          </span>
          <small>{dates(t)}</small>
          <small>
            {description} · {stopSummary(savedStops(t))}
          </small>
        </span>
        <span className="miniTrend">
          {p.length > 1 ? <Chart prices={p} /> : <small>First check</small>}
          <small>Low ${Math.min(...p)}</small>
        </span>
        <span className="watchTarget">
          {!active ? (
            <span className={archived ? "" : "attention"}>
              {status[w.status]}
            </span>
          ) : hit ? (
            <span className="positive">
              <CheckCircle2 size={14} /> Target met
            </span>
          ) : w.target ? (
            <span>${item.price - w.target} above target</span>
          ) : (
            <span>No target</span>
          )}
          <small>
            {active && w.target ? "Target $" + w.target : item.airline}
          </small>
        </span>
        <span className="quote">
          <strong>
            {!active ? (
              <small>Last seen</small>
            ) : t.back && !item.returnFlight ? (
              <small>From </small>
            ) : null}
            ${item.price}
          </strong>
          {active && (
            <small className={delta < 0 ? "positive" : ""}>
              {dollars(delta)}
              {delta ? " since last check" : ""}
            </small>
          )}
        </span>
        <ChevronDown size={17} aria-hidden="true" />
      </button>
      <div id={"watch-" + w.id} hidden={!open} className="watchDetail">
        {open && (
          <>
            <small>
              {[preferences(t), ...filterLabels(t.filters || {})]
                .filter(Boolean)
                .join(" · ")}
            </small>
            {!active && (
              <p>
                {archived
                  ? "Departure has passed. Tracking has ended."
                  : w.status === "missing"
                    ? "No matching fares in the latest search. The last available fare is shown."
                    : "The latest check failed. The server will retry after an hour."}
              </p>
            )}
            <Flight
              item={item}
              watch={w}
              trip={t}
              target={active ? w.target : null}
            />
            <div className="mobileHistory">
              <Chart prices={p} />
              <small>Lowest observed fare ${Math.min(...p)}</small>
            </div>
            <div className="watchHistory">
              <span>
                {p.length} successful {p.length === 1 ? "check" : "checks"} ·
                Last seen {new Date(w.seen * 1000).toLocaleString()}
              </span>
              {p.length > 1 && (
                <span>
                  Since start <b>{dollars(item.price - p[0])}</b>
                </span>
              )}
            </div>
            {active && (
              <Advice
                price={item.price}
                history={p.slice(0, -1)}
                depart={t.depart}
                target={w.target}
              />
            )}
            {!archived && (
              <form
                className="targetForm"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = new FormData(e.currentTarget).get("target");
                  update(value ? Number(value) : null);
                }}
              >
                <label>
                  Price target ($){" "}
                  <input
                    name="target"
                    key={w.target}
                    type="number"
                    min="1"
                    max="9999999"
                    defaultValue={w.target ?? ""}
                    placeholder="None"
                  />
                </label>
                <button disabled={busy}>Save target</button>
                {w.target && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => update(null)}
                  >
                    Clear
                  </button>
                )}
              </form>
            )}
            {!archived && (
              <details>
                <summary>Notifications{w.mail ? " (custom)" : ""}</summary>
                <EmailSettings watch={w} refresh={refresh} />
              </details>
            )}
            {notice && <small role="status">{notice}</small>}
            {(w.market || (!archived && t.back)) && (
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
              <a
                href={
                  archived
                    ? searchUrl(w).replace("/results?", "/?")
                    : searchUrl(w)
                }
              >
                {archived ? "Choose new dates" : "View results"} →
              </a>
              <button disabled={busy} onClick={() => update()}>
                <EyeOff size={15} />
                Stop watching
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  );
}
export default function Dashboard({ rows, refresh, airports }) {
  const [focus, setFocus] = useState("Active");
  const [sort, setSort] = useState("Departure");
  const [query, setQuery] = useState("");
  const [settings, setSettings] = useState(false);
  const cities = useMemo(
    () => new Map(airports.map((a) => [a.code, a.city])),
    [airports],
  );
  const visible = rows
    ?.filter(groups[focus])
    .filter((w) => {
      if (!query.trim()) return true;
      const text = [
        w.trip.origin,
        w.trip.destination,
        w.item.airline,
        ...w.item.numbers,
        ...(w.trip.watch_airlines || []),
        cities.get(w.trip.origin),
        cities.get(w.trip.destination),
        w.item.returnFlight?.airline,
      ]
        .join(" ")
        .toLowerCase();
      return query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((word) => text.includes(word));
    })
    .sort(watchOrder(sort));
  return (
    <NotificationProvider>
      <section className="dashboard">
        <div className="dashHeader">
          <div>
            <h1>Watching</h1>
            <small>Fares checked every 6 hours while the server runs</small>
          </div>
          <button
            aria-expanded={settings}
            onClick={() => setSettings(!settings)}
          >
            <Bell size={16} />
            Notifications
            <ChevronDown size={14} />
          </button>
        </div>
        {settings && (
          <div className="card alertSettings">
            <EmailSettings refresh={refresh} />
          </div>
        )}
        {rows === undefined ? (
          <p role="status">Loading watches…</p>
        ) : !rows ? (
          <div className="card emptyState">
            Watchlist unavailable.<button onClick={refresh}>Try again</button>
          </div>
        ) : !rows.length ? (
          <div className="card emptyState">
            <h2>Track your first trip</h2>
            <p>
              Choose Watch search on a results page to follow the lowest
              matching fare.
            </p>
            <a href="/">Find flights →</a>
          </div>
        ) : (
          <>
            <div className="dashTabs">
              {Object.entries(groups).map(([label, test], i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={label}
                    aria-pressed={focus === label}
                    onClick={() => setFocus(label)}
                  >
                    <Icon size={16} />
                    {label}
                    <b>{rows.filter(test).length}</b>
                  </button>
                );
              })}
            </div>
            <div className="dashTools">
              <label>
                <Search size={16} />
                <input
                  type="search"
                  aria-label="Search watches"
                  placeholder="Route, city or airline"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <select
                aria-label="Sort watches"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                {[
                  "Departure",
                  "Biggest drop",
                  "Lowest price",
                  "Recently checked",
                ].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>
            {visible.map((w) => (
              <WatchCard key={w.id} {...{ w, refresh, airports }} />
            ))}
            {!visible.length && (
              <div className="card emptyState">
                {query ? "No matching watches." : "No watches in this view."}
                <button
                  onClick={() => {
                    setQuery("");
                    setFocus(rows.some(groups.Active) ? "Active" : "Archived");
                  }}
                >
                  Show watches
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </NotificationProvider>
  );
}
