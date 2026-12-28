import { useState, useMemo } from "react";
import {
  Bell,
  ChevronDown,
  Trash2,
  RefreshCw,
  ArchiveRestore,
  Pencil,
  BellOff,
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
import WatchHistory, {
  checkedAt,
  departureLabel,
  insights,
} from "./WatchHistory";
import { CarrierMark } from "./Controls";
import { send } from "./Account";
import { preferences } from "./insights";
import { filterLabels } from "./filters";
import { savedStops, stopSummary, searchUrl } from "./WatchSearch";
import { groups, watchOrder, change, confirmStop } from "./watchView";
import "./dashboard.css";
import EmailSettings, {

  useNotificationStatus,
} from "./EmailSettings";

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
function WatchCard({ w, refresh, airports, cities, report }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const { trip: t, item, prices: p } = w;
  const active = w.status === "ok",
    archived = w.status === "ended";
  const delta = change(w),
    hit = groups["Target met"](w);
  const Route = t.back ? ArrowLeftRight : ArrowRight;
  const mail = useNotificationStatus(w);
  const notes = active ? insights(p) : [];
  const path = "watches/" + w.id;
  const label = t.origin + " to " + t.destination;
  const description = w.search
    ? t.watch_airlines.join(", ") || t.airline?.join(", ") || "All airlines"
    : item.returnFlight
      ? "Exact round trip"
      : "Individual flight";
  async function act(action, body) {
    if (action === "delete" && !confirmStop(w)) return;
    setBusy(action);
    setNotice("");
    try {
      if (action === "refresh") {
        const result = await send(path + "/refresh");
        setNotice(
          result.status === "ok"
            ? "Fare checked."
            : result.status === "missing"
              ? "No matching fare found."
              : "Check failed. The last known fare is shown.",
        );
      } else if (action === "delete") {
        await send(path, {}, "DELETE");
        report(label + " deleted.");
      } else {
        await send(path, body, "PATCH");
        if (action === "target") {
          setEditing(false);
          setNotice(body.target ? "Target saved." : "Target cleared.");
        } else report(label + (body.archived ? " archived." : " restored."));
      }
      await refresh();
    } catch (error) {
      setNotice(error.message || "Couldn’t save changes.");
    } finally {
      setBusy("");
    }
  }
  const next =
    w.nextCheck && w.nextCheck * 1000 <= Date.now()
      ? "Due now"
      : checkedAt(w.nextCheck);
  return (
    <article className="card watch">
      <button
        className="watchSummary"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={"watch-" + w.id}
      >
        <span className="watchRoute">
          <span className="codes">
            {t.origin}
            <Route size={17} />
            {t.destination}
          </span>
          <small>
            {cities.get(t.origin) || t.origin} {t.back ? "↔" : "→"}{" "}
            {cities.get(t.destination) || t.destination}
          </small>
          <small>
            {dates(t)} ·{" "}
            <span style={{ whiteSpace: "nowrap" }}>
              {departureLabel(t.depart)}
            </span>
          </small>
          <span className="watchCarrier">
            <CarrierMark code={item.code} key={item.code} />
            {item.airline} · {stopSummary(savedStops(t))}
          </span>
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
              <CheckCircle2 size={14} />
              {t.back && !item.returnFlight
                ? "Starting fare in budget"
                : "Target met"}
            </span>
          ) : w.target ? (
            <span>${item.price - w.target} above target</span>
          ) : (
            <span>No target</span>
          )}
          {w.target && <small>Target ${w.target}</small>}
          {notes.length > 0 && (
            <small className="watchInsight">{notes[0]}</small>
          )}
        </span>
        <span className="quote">
          <strong>
            {!active ? (
              <small title={checkedAt(w.seen)}>Last seen</small>
            ) : t.back && !item.returnFlight ? (
              <small>From</small>
            ) : null}
            ${item.price}
          </strong>
          {active && (
            <small
              className={delta < 0 ? "positive" : delta > 0 ? "negative" : ""}
            >
              {dollars(delta)}
              {delta ? " since last check" : ""}
            </small>
          )}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <div className="watchActions">
        <small>
          Checked {checkedAt(w.checked)}
          {!archived && w.nextCheck ? " · Next " + next : ""}
        </small>
        <div>
          {!archived && (
            <>
              <button
                aria-label={"Notifications for " + label + ", " + mail}
                title={"Notifications " + mail}
                aria-expanded={mailOpen}
                onClick={() => {
                  setMailOpen(!mailOpen);
                  setEditing(false);
                }}
              >
                {mail === "On" ? <Bell size={15} /> : <BellOff size={15} />}
                <span>
                  {["On", "Off", "Paused"].includes(mail)
                    ? "Email " + mail.toLowerCase()
                    : mail}
                </span>
              </button>
              <button
                aria-expanded={editing}
                onClick={() => {
                  setEditing(!editing);
                  setMailOpen(false);
                }}
              >
                <Pencil size={14} />
                Target
              </button>
              <button
                title="Refresh fare"
                aria-label={"Refresh fare for " + label}
                disabled={!!busy}
                onClick={() => act("refresh")}
              >
                <RefreshCw
                  className={busy === "refresh" ? "checkingFare" : ""}
                  size={15}
                />
              </button>
            </>
          )}
          {(!archived || w.departed === false) && (
            <button
              disabled={!!busy}
              title={archived ? "Restore" : "Archive"}
              aria-label={(archived ? "Restore " : "Archive ") + label}
              onClick={() => act("archive", { archived: !archived })}
            >
              {archived ? (
                <>
                  <ArchiveRestore size={15} />
                  Restore
                </>
              ) : (
                <Archive size={15} />
              )}
            </button>
          )}
          <a
            href={
              w.departed
                ? searchUrl(w).replace("/results?", "/?")
                : searchUrl(w)
            }
          >
            {w.departed ? "New dates" : "View flights"}
            <ArrowRight size={14} />
          </a>
        </div>
      </div>
      {notice && (
        <small className="watchNotice" role="status">
          {notice}
        </small>
      )}
      {editing && !archived && (
        <form
          className="targetForm"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("target");
            act("target", { target: value ? Number(value) : null });
          }}
        >
          <label>
            Target ($)
            <input
              autoFocus
              name="target"
              type="number"
              min="1"
              max="9999999"
              defaultValue={w.target ?? ""}
              placeholder="None"
            />
          </label>
          <button disabled={!!busy}>Save</button>
          {w.target && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => act("target", { target: null })}
            >
              Clear
            </button>
          )}
          <button type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
      {mailOpen && !archived && (
        <div className="watchMail">
          <EmailSettings watch={w} refresh={refresh} />
        </div>
      )}
      <div id={"watch-" + w.id} hidden={!open} className="watchDetail">
        {open && (
          <>
            <b>{description}</b>
            <small>
              {[preferences(t), ...filterLabels(t.filters || {})]
                .filter(Boolean)
                .join(" · ")}
            </small>
            {!active && (
              <p>
                {archived
                  ? w.departed
                    ? "Departure has passed. Tracking has ended."
                    : "Tracking and emails are paused. Restore this watch to resume."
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
            <WatchHistory watch={w} />
            {notes.length > 1 && (
              <p className="watchNotes">{notes.slice(1).join(" · ")}</p>
            )}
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
            <button
              className="deleteWatch"
              disabled={!!busy}
              onClick={() => act("delete")}
            >
              <Trash2 size={14} />
              Delete watch and history
            </button>
          </>
        )}
      </div>
    </article>
  );
}
export default function Dashboard({ rows, refresh, airports }) {
  const [message, report] = useState("");
  const [focus, setFocus] = useState("Active");
  const [sort, setSort] = useState("Departure");
  const [query, setQuery] = useState("");
  const [settings, setSettings] = useState(location.hash==="#watching/notifications");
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
        ...(w.trip.airline || []),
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

      <section className="dashboard">
        <div className="dashHeader">
          <div>
            <h1>Watching</h1>
            <small>Checks every 6 hours while the server runs</small>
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
        {message && (
          <div className="dashboardMessage" role="status">
            {message}
            <button onClick={() => report("")} aria-label="Dismiss">
              ×
            </button>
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
              Search for a flight, then choose <b>Watch search</b> to track the lowest matching price. Set up email alerts under <b>Notifications</b>.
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
              <WatchCard
                key={w.id}
                {...{ w, refresh, airports, cities, report }}
              />
            ))}
            {!visible.length && (
              <div className="card emptyState">
                {query ? "No watches match this search." : {"Price drops":"No fares dropped at the last check.","Target met":"No fares are at or below your targets.","Needs attention":"All active watches are up to date.",Archived:"No archived watches. Archive a watch to pause checks and keep its history.",Active:"Your watches are archived."}[focus]}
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

  );
}
