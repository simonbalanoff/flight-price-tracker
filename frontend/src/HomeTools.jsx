import Choice from "./Choice";
import { useLayoutEffect, useState, useEffect } from "react";
import { useAccount, send } from "./Account";
import { History, ChevronDown, Moon, Sun, Users } from "lucide-react";

export function Travelers({ trip }) {
  const [adults, setAdults] = useState(
    Number.isInteger(trip.adults) && trip.adults >= 1 && trip.adults <= 9
      ? trip.adults
      : 1,
  );
  const [children, setChildren] = useState(
    Number.isInteger(trip.children) &&
      trip.children >= 0 &&
      trip.children <= 9 - adults
      ? trip.children
      : 0,
  );
  const [cabin, setCabin] = useState(trip.cabin);
  const total = adults + children;
  return (
    <Choice
      icon={Users}
      label={
        total +
        (total === 1 ? " traveler" : " travelers") +
        " · " +
        cabin.replace("-", " ")
      }
    >
      <div className="travelers">
        <label>
          Adults
          <select
            name="adults"
            value={adults}
            onChange={(e) => {
              const a = Number(e.target.value);
              setAdults(a);
              setChildren(Math.min(children, 9 - a));
            }}
          >
            {Array.from({ length: 9 }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>
        <label>
          Children
          <select
            name="children"
            value={children}
            onChange={(e) => setChildren(Number(e.target.value))}
          >
            {Array.from({ length: Math.max(1, 9 - adults) }, (_, i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
        <label>
          Cabin
          <select
            name="cabin"
            value={cabin}
            onChange={(e) => setCabin(e.target.value)}
          >
            {["economy", "premium-economy", "business", "first"].map((c) => (
              <option key={c} value={c}>
                {c[0].toUpperCase() + c.slice(1).replace("-", " ")}
              </option>
            ))}
          </select>
        </label>
      </div>
    </Choice>
  );
}
export function Theme() {
  const { user, updateUser } = useAccount();
  const [guestTheme, setTheme] = useState(
    () => localStorage.getItem("guest-theme") || "system",
  );
  const theme = user?.theme || guestTheme;
  const [systemDark, setSystemDark] = useState(
    () => matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = (e) => setSystemDark(e.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const dark = theme === "dark" || (theme === "system" && systemDark);
  useLayoutEffect(() => {
    localStorage.setItem("last-theme", theme);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.preference = theme;
  }, [theme, dark]);
  return (
    <button
      aria-label={dark ? "Use light mode" : "Use dark mode"}
      onClick={async () => {
        const next = dark ? "light" : "dark";
        if (user) {
          try {
            await send("preferences", { theme: next }, "PATCH");
          } catch {
            window.alert("Couldn’t save your theme. Please try again.");
            return;
          }
        } else localStorage.setItem("guest-theme", next);
        if (user) updateUser({ theme: next });
        else setTheme(next);
      }}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}
function recentSummary(url) {
  const q = new URL(url, location.origin).searchParams;
  const count = Number(q.get("adults") || 1) + Number(q.get("children") || 0);
  const max = q.get("maxStops");
  return [
    count + (count === 1 ? " traveler" : " travelers"),
    (q.get("cabin") || "economy").replace("-", " "),
    q.get("codes")?.replaceAll(",", ", "),
    max === "0" ? "Nonstop" : max ? "Up to " + max + " stops" : "",
    ...q.getAll("show"),
    q.get("target") ? "$" + q.get("target") + " target" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric",
});
function recentDates(dates) {
  const [start, end] = dates.split(" – ").map(d => new Date(d + "T00:00:00"));
  if (!end) return shortDate.format(start);
  return shortDate.formatRange(start, end);
}

export function Recent() {
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState([]);
  useEffect(() => {
    fetch("/api/recent")
      .then((r) => (r.ok ? r.json() : []))
      .then(setRows)
      .catch(() => {});
  }, []);
  if (!rows.length) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return (
    <section className="recent" aria-labelledby="recent-title">
      <div className="recentHeading">
        <h2 id="recent-title"><History size={16} aria-hidden="true" />Recent searches</h2>
        <button
          aria-expanded={expanded}
          aria-controls="recent-list"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : rows.length > 2 ? `View all (${rows.length})` : "Details"}
          <ChevronDown size={15} aria-hidden="true" />
        </button>
      </div>
      <div id="recent-list" className={expanded ? "expanded" : ""}>
        {rows.map((r) => {
          const expired = new Date(r.depart + "T00:00:00") < now;
          const summary = recentSummary(r.url);
          return (
            <a
              key={r.url}
              href={expired ? r.url.replace("/results?", "/?") : r.url}
              aria-label={`${r.label}, ${r.dates}, ${summary}${expired ? ", choose new dates" : ""}`}
              title={summary}
            >
              <b>{r.label}</b>
              <small>{expired ? "Choose new dates" : recentDates(r.dates)}</small>
              {expanded && <small>{summary}</small>}
            </a>
          );
        })}
      </div>
      {expanded && (
        <button
          className="clearRecent"
          onClick={async () => {
            try {
              const res = await fetch("/api/recent", { method: "DELETE" });
              if (!res.ok) throw Error();
              setRows([]);
            } catch {
              setError("Couldn’t clear your recent searches. Try again.");
            }
          }}
        >
          Clear recent searches
        </button>
      )}
      {error && <small role="alert">{error}</small>}
    </section>
  );
}
export function Skeleton({ trip }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <section className="fareLoading">
      <h1>
        {trip.origin} {trip.back ? "↔" : "→"} {trip.destination}
      </h1>
      <p role="status">
        {slow
          ? "Still waiting for fares. You can return to search to change your trip."
          : "Checking fares…"}
      </p>
      <div className="placeholderSort" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="card" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <div className="ghostFlight" key={i}>
            <i />
            <i />
            <i />
            <i />
          </div>
        ))}
      </div>
    </section>
  );
}
