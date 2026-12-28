import { useState, useEffect } from "react";
import { useAccount, send } from "./Account";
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
  const { user } = useAccount();
  const [theme, setTheme] = useState(
    user?.theme || localStorage.getItem("guest-theme") || "system",
  );
  const dark =
    theme === "dark" ||
    (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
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
        setTheme(next);
      }}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}
export function Recent() {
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
    <section className="recent">
      <div className="fresh">
        <b>Recent searches</b>
        <button
          onClick={async () => {
            const res = await fetch("/api/recent", { method: "DELETE" });
            if (res.ok) setRows([]);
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
