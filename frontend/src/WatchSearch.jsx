import { useRef, useState } from "react";
import { Eye, EyeOff, Check, X, ChartNoAxesCombined } from "lucide-react";

export function stopSummary({ minStops: min, maxStops: max }) {
  if (max === 0) return "Nonstop";
  if (max === null) return min ? min + "+ stops" : "Any stops";
  return min === max
    ? min + (min === 1 ? " stop" : " stops")
    : min + "–" + max + " stops";
}

export function savedStops(t) {
  return {
    minStops: t.min_stops ?? 0,
    maxStops: t.nonstop ? 0 : (t.max_stops ?? null),
  };
}

export function searchUrl(w) {
  const t = w.trip;
  const q = new URLSearchParams({
    origin: t.origin,
    destination: t.destination,
    depart: t.depart,
  });
  if (t.back) q.set("back", t.back);
  if (w.target) q.set("target", w.target);
  for (const [key, value] of Object.entries(savedStops(t)))
    if (value !== null) q.set(key, value);
  for (const name of t.watch_airlines || []) q.append("show", name);
  return "/results?" + q;
}

function sameSearch(w, r, names) {
  const t = w.trip,
    stops = savedStops(t);
  return (
    w.search &&
    t.origin === r.origin &&
    t.destination === r.destination &&
    t.depart === r.depart &&
    (t.back || null) === (r.back || null) &&
    stops.minStops === r.minStops &&
    stops.maxStops === r.maxStops &&
    t.watch_airlines.length === names.length &&
    names.every((name) => t.watch_airlines.includes(name))
  );
}

export function SearchActions({
  result: r,
  rows,
  refresh,
  selected,
  onSelect,
  trends,
  onTrends,
}) {
  const dialog = useRef(null);
  const [names, setNames] = useState([]);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = rows?.find((w) => sameSearch(w, r, selected));
  const editing = rows?.find((w) => sameSearch(w, r, names));
  const available = [...new Set(r.fares.map((f) => f.airline))];
  const best = r.fares.find((f) => !names.length || names.includes(f.airline));
  function open() {
    setNames(selected);
    setAmount(saved ? (saved.target ?? "") : r.target || "");
    setError("");
    dialog.current.showModal();
  }
  function change(next) {
    setNames(next);
    const previous = rows?.find((w) => sameSearch(w, r, next));
    if (previous) setAmount(previous.target ?? "");
  }
  async function submit(remove) {
    setBusy(true);
    try {
      const res = remove
        ? await fetch("/api/watches/" + editing.id, { method: "DELETE" })
        : await fetch("/api/watches", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token: r.token,
              airlines: names,
              target: amount ? Number(amount) : null,
            }),
          });
      if (!res.ok) throw Error((await res.json()).error);
      await refresh();
      if (!remove) onSelect(names, Number(amount));
      dialog.current.close();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="actions">
        <button
          className="trendButton"
          aria-expanded={trends}
          onClick={onTrends}
        >
          <ChartNoAxesCombined size={17} />
          Trends
        </button>
        <button className="watchButton" disabled={!rows} onClick={open}>
          {saved ? <Check size={17} /> : <Eye size={17} />}
          {saved ? "Watching" : "Watch search"}
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="watch-heading"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(false);
          }}
        >
          <div className="dialogTitle">
            <h2 id="watch-heading">
              {editing ? "Manage watch" : "Watch this search"}
            </h2>
            <button
              type="button"
              aria-label="Close"
              disabled={busy}
              onClick={() => dialog.current.close()}
            >
              <X size={19} />
            </button>
          </div>
          <div className="tripRecap">
            <b>
              {r.origin} {r.back ? "↔" : "→"} {r.destination}
            </b>
            <span>{stopSummary(r)}</span>
            <small>
              {r.dateLabel} · {r.back ? "Round trip" : "One way"}
            </small>
          </div>
          <b>Airlines</b>
          <div className="choices">
            <button
              type="button"
              aria-pressed={!names.length}
              onClick={() => change([])}
            >
              All airlines
            </button>
            {[...new Set([...available, ...names])].map((name) => (
              <button
                type="button"
                key={name}
                aria-pressed={names.includes(name)}
                onClick={() =>
                  change(
                    names.includes(name)
                      ? names.filter((n) => n !== name)
                      : [...names, name],
                  )
                }
              >
                {names.includes(name) && <Check size={14} />}
                {name}
              </button>
            ))}
          </div>
          <label>
            Maximum price <span className="muted">· optional</span>
            <div className="field">
              $
              <input
                type="number"
                min="1"
                max="9999999"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Any price"
              />
            </div>
          </label>
          <div className="best">
            {best ? (
              <>
                <b>${best.price}</b> lowest now · {best.airline}
                {amount > 0 &&
                  (best.price <= amount
                    ? " · Within budget"
                    : " · Over budget")}
              </>
            ) : (
              "No current matches"
            )}
          </div>
          <small>
            Every 6 hours while the app server runs, we record the lowest fare
            and flag prices within your budget.
          </small>
          {error && <p role="alert">{error}</p>}
          <button className="watchButton" disabled={busy || !best}>
            {editing ? "Update price target" : "Start watching"}
          </button>
          {editing && (
            <button
              type="button"
              className="stopButton"
              disabled={busy}
              onClick={() => submit(true)}
            >
              <EyeOff size={16} />
              Stop watching
            </button>
          )}
        </form>
      </dialog>
    </>
  );
}
