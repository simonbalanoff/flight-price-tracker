import { useEffect, useState } from "react";
import { Bell, CalendarDays } from "lucide-react";
import { matches } from "./filters";
import { advice, alertText, flags } from "./insights";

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
    </div>
  );
}

export function useAlerts(rows) {
  const [error, setError] = useState("");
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
    if (!rows || !enabled || localStorage.getItem("fareAlerts") !== "on")
      return;
    for (const w of rows) {
      if (w.status !== "ok") continue;
      const key = "alert-price-" + w.id;
      const message = alertText(w, Number(localStorage.getItem(key)) || null);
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
  }, [rows, enabled]);
  return (
    <div className="alertControl">
      <button onClick={toggle} aria-pressed={enabled}>
        <Bell size={15} /> Price alerts {enabled ? "on" : "off"}
      </button>
      <small>
        {error || "Drops and target crossings · Keep a tracker tab open."}
      </small>
    </div>
  );
}

function shift(iso, offset) {
  const date = new Date(iso + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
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
        const {
          origin,
          destination,
          airlines,
          minStops,
          maxStops,
          standard,
          carry,
          checked,
          through,
        } = trip;
        const response = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin,
            destination,
            airlines,
            minStops,
            maxStops,
            standard,
            carry,
            checked,
            through,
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
