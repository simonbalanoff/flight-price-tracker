import { useEffect, useState } from "react";
import { Bell, CalendarDays } from "lucide-react";
import { matches } from "./filters";
import {
  advice,
  alertText,
  flags,
  queryFields,
  shift,
  movement,
} from "./insights";

export function Preferences({ trip }) {
  return (
    <details className="prefs">
      <summary>Fare preferences & airlines</summary>
      <div>
        {Object.entries(flags).map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              name={key}
              value="1"
              defaultChecked={trip[key]}
            />{" "}
            {label}
          </label>
        ))}
      </div>
      <small>
        Bag fees are estimates. Confirm seat selection and refund rules before
        booking.
      </small>
      <label>
        Airline codes (optional)
        <input
          name="codes"
          defaultValue={trip.airlines.join(", ")}
          placeholder="All airlines · e.g. UA, AA, DL, WN"
          pattern="[A-Za-z0-9]{2}([, ]+[A-Za-z0-9]{2})*"
          title="Use two-character airline codes separated by commas or spaces"
        />
      </label>
      <small>
        Try a specific airline if it’s missing from the broad search.
      </small>
    </details>
  );
}

export function Advice({ price, target, depart, history }) {
  const message = advice(price, target, depart, history);
  if (!message) return null;
  const [title, ...reason] = message;
  return (
    <div className="advice">
      <b>{title}</b> {reason.join(" ")}
      <small>{movement(history, price)}</small>
    </div>
  );
}

export function useAlerts(rows) {
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState(null);
  useEffect(() => {
    fetch("/api/alerts")
      .then((r) => r.json())
      .then(setPrefs)
      .catch(() => setError("Alert settings unavailable."));
  }, []);
  const [saving, setSaving] = useState(false);
  async function save(changes) {
    setSaving(true);
    try {
      const response = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...prefs, ...changes }),
      });
      if (!response.ok) throw Error();
      setPrefs(await response.json());
      setError("");
      if (changes.enabled) {
        localStorage.setItem("fareAlerts", "off");
        setEnabled(false);
      }
    } catch {
      setError("Could not save alerts. Try again.");
    } finally {
      setSaving(false);
    }
  }
  const [enabled, setEnabled] = useState(
    () => localStorage.getItem("fareAlerts") === "on",
  );
  async function toggle() {
    setError("");
    if (!enabled) {
      try {
        if (
          !window.Notification ||
          (await Notification.requestPermission()) !== "granted"
        )
          throw Error();
      } catch {
        setError(
          "Allow notifications in a supported desktop browser to receive alerts.",
        );
        return;
      }
    }
    if (!enabled) {
      for (const w of rows || [])
        localStorage.setItem("alert-price-" + w.id, w.item.price);
    }
    localStorage.setItem("fareAlerts", enabled ? "off" : "on");
    setEnabled(!enabled);
  }
  useEffect(() => {
    if (
      !prefs ||
      prefs.enabled ||
      !rows ||
      !enabled ||
      localStorage.getItem("fareAlerts") !== "on"
    )
      return;
    for (const w of rows) {
      if (w.status !== "ok") continue;
      const key = "alert-price-" + w.id;
      const message = alertText(
        w,
        Number(localStorage.getItem(key)) || null,
        prefs.percent,
      );
      if (message) {
        try {
          const n = new Notification(
            w.trip.origin + " → " + w.trip.destination + " · " + w.trip.depart,
            { body: message, tag: key },
          );
          n.onclick = () => window.focus();
        } catch {
          setError(
            "Unable to send notifications. Check your browser permissions.",
          );
          return;
        }
      }
      localStorage.setItem(key, w.item.price);
    }
  }, [rows, enabled, prefs]);
  return (
    <div className="alertControl">
      <div className="toolButtons">
        {prefs?.available && (
          <button
            disabled={saving}
            onClick={() => save({ enabled: !prefs.enabled })}
            aria-pressed={prefs.enabled}
          >
            Mac alerts {prefs.enabled ? "on" : "off"}
          </button>
        )}
        {!prefs?.enabled && (
          <button onClick={toggle} aria-pressed={enabled}>
            <Bell size={15} /> Price alerts {enabled ? "on" : "off"}
          </button>
        )}
        {prefs && (
          <label>
            Drop ≥{" "}
            <input
              type="number"
              min="0"
              max="100"
              key={prefs.percent}
              defaultValue={prefs.percent}
              onBlur={(e) => {
                if (e.target.value !== "" && e.target.validity.valid)
                  save({ percent: Number(e.target.value) });
                else e.target.value = prefs.percent;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.target.blur();
              }}
            />
            %
          </label>
        )}
      </div>
      <small>
        {error ||
          (prefs?.enabled
            ? "Mac alerts work while the server runs. Allow Script Editor notifications."
            : "Browser alerts need an open tab.")}{" "}
        Target crossings always qualify.
      </small>
    </div>
  );
}

export function Nearby({ trip, list, today }) {
  const [prices, setPrices] = useState({});
  const [busy, setBusy] = useState(false);
  const days = [-2, -1, 0, 1, 2]
    .map((offset) => ({
      depart: shift(trip.depart, offset),
      back: trip.back && shift(trip.back, offset),
    }))
    .filter((d) => d.depart >= today);
  async function load() {
    setPrices({});
    setBusy(true);
    for (const dates of days) {
      if (dates.depart === trip.depart) continue;
      let fares = null;
      try {
        const response = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...queryFields(trip),
            cache: true,
            ...dates,
            preview: true,
          }),
          signal: AbortSignal.timeout(20000),
        });
        if (response.ok) fares = (await response.json()).fares || [];
      } catch {
        /* Each date can fail independently. */
      }
      setPrices((prev) => ({ ...prev, [dates.depart]: fares }));
    }
    setBusy(false);
  }
  const options = days.map((d) => {
    const current = d.depart === trip.depart;
    const fares = current ? (trip.fares ?? null) : prices[d.depart];
    const best = fares?.find(
      (f) =>
        matches(f, list.filters) &&
        (!list.names.length || list.names.includes(f.airline)),
    );
    const q = new URLSearchParams(location.search);
    q.set("depart", d.depart);
    if (d.back) q.set("back", d.back);
    q.delete("tab");
    return {
      ...d,
      current,
      price: best?.price,
      url: "?" + q,
      label: fares === null ? "Unavailable" : fares ? "No match" : "Checking…",
    };
  });
  const low = Math.min(...options.map((d) => d.price ?? Infinity));
  const base = options.find((d) => d.current)?.price;
  const started = busy || Object.keys(prices).length > 0;
  const label = (iso) =>
    new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  return (
    <div className="nearby">
      <button onClick={load} disabled={busy}>
        <CalendarDays size={15} />
        {busy
          ? "Checking dates…"
          : started
            ? "Refresh nearby dates"
            : "Compare nearby dates"}
      </button>
      {started && (
        <>
          <small>
            Same filters
            {trip.back ? " · Same trip length · Starting round-trip fares" : ""}
            {base > low ? " · Save up to $" + (base - low) : ""}
          </small>
          <div className="dayStrip" aria-live="polite">
            {options.map((d) => (
              <a
                key={d.depart}
                href={d.url}
                aria-current={d.current ? "date" : undefined}
                className={d.price === low ? "lowest" : ""}
              >
                <span>
                  {label(d.depart)}
                  {d.back && " – " + label(d.back)}
                </span>
                <b>{d.price ? "$" + d.price : d.label}</b>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
