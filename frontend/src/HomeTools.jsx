import { useState, useEffect } from "react";
import { Moon, Sun } from "lucide-react";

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
  return (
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
        <select name="cabin" defaultValue={trip.cabin}>
          {["economy", "premium-economy", "business", "first"].map((c) => (
            <option key={c} value={c}>
              {c[0].toUpperCase() + c.slice(1).replace("-", " ")}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
export function Theme() {
  const [dark, setDark] = useState(() =>
    localStorage.theme
      ? localStorage.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  return (
    <button
      aria-label={dark ? "Use light mode" : "Use dark mode"}
      onClick={() => {
        localStorage.theme = dark ? "light" : "dark";
        setDark(!dark);
      }}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}
function historyRows() {
  try {
    return JSON.parse(localStorage.getItem("lastRoutes") || "[]").filter((r) =>
      r.url.startsWith("/results?"),
    );
  } catch {
    return [];
  }
}
export function remember(t) {
  const url = location.pathname + location.search;
  try {
    localStorage.setItem(
      "lastRoutes",
      JSON.stringify(
        [
          {
            url,
            label: t.origin + (t.back ? " ↔ " : " → ") + t.destination,
            dates: [t.depart, t.back].filter(Boolean).join(" – "),
            depart: t.depart,
          },
          ...historyRows().filter((r) => r.url !== url),
        ].slice(0, 6),
      ),
    );
  } catch {
    /* optional storage */
  }
}
export function Recent() {
  const [rows, setRows] = useState(historyRows);
  if (!rows.length) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return (
    <section className="recent">
      <div className="fresh">
        <b>Recent searches</b>
        <button
          onClick={() => {
            localStorage.removeItem("lastRoutes");
            setRows([]);
          }}
        >
          Clear
        </button>
      </div>
      <div>
        {rows.map((r) => (
          <a
            className="card"
            key={r.url}
            href={
              new Date(r.depart + "T00:00:00") < now
                ? r.url.replace("/results?", "/?")
                : r.url
            }
          >
            <b>{r.label}</b>
            <small>{r.dates}</small>
          </a>
        ))}
      </div>
    </section>
  );
}
export function Skeleton() {
  return (
    <section role="status">
      <p>Checking fares…</p>
      {[1, 2, 3, 4].map((i) => (
        <div className="card skeleton" key={i} />
      ))}
    </section>
  );
}
