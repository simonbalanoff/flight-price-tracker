import { useAccount } from "./Account";
import { confirmStop } from "./watchView";
import { preferences, flags } from "./insights";
import { matches, setFilters, filterLabels } from "./filters";
import { useRef, useState } from "react";
import { Eye, EyeOff, Check, X } from "lucide-react";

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
  for (const key of Object.keys(flags)) if (t[key]) q.set(key, "1");
  for (const key of ["adults", "children", "cabin"])
    if (t[key]) q.set(key, t[key]);
  if (t.airline?.length) q.set("codes", t.airline.join(","));
  if (t.back) q.set("back", t.back);
  if (w.target) q.set("target", w.target);
  for (const [key, value] of Object.entries(savedStops(t)))
    if (value !== null) q.set(key, value);
  for (const name of t.watch_airlines || []) q.append("show", name);
  setFilters(q, t.filters || {});
  return "/results?" + q;
}

export function sameSearch(w, r, names) {
  const t = w.trip,
    stops = savedStops(t);
  return (
    w.search &&
    preferences(t) === preferences(r) &&
    JSON.stringify(Object.entries(t.filters || {}).sort()) ===
      JSON.stringify(Object.entries(r.filters || {}).sort()) &&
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
}) {
  const { user, open: signIn } = useAccount();
  const dialog = useRef(null);
  const [names, setNames] = useState([]);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saved = rows?.find((w) => sameSearch(w, r, selected));
  const editing = rows?.find((w) => sameSearch(w, r, names));
  const available = [...new Set(r.fares.map((f) => f.airline))];
  const best = r.fares.find(
    (f) =>
      matches(f, r.filters) && (!names.length || names.includes(f.airline)),
  );
  function open() {
    if (!user) {
      signIn();
      return;
    }
    setNames(selected);
    setAmount(saved ? (saved.target ?? "") : r.target || "");
    setError("");
    dialog.current.showModal();
  }
  function change(next) {
    setNames(next);
    const previous = rows?.find((w) => sameSearch(w, r, next));
    setAmount(previous ? (previous.target ?? "") : r.target || "");
  }
  async function submit(remove) {
    if (remove && !confirmStop(editing)) return;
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
              filters: r.filters,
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
            <small>{preferences(r)}</small>
            <small>
              {r.dateLabel} · {r.back ? "Round trip" : "One way"}
            </small>
            {Object.keys(r.filters).length > 0 && (
              <small>{filterLabels(r.filters).join(" · ")}</small>
            )}
          </div>
          <b>Airlines</b>
          <div className="choices">
            <button
              type="button"
              aria-pressed={!names.length}
              onClick={() => change([])}
            >
              {r.airlines?.length ? "All selected airlines" : "All airlines"}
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
            Target price <span className="muted">· optional</span>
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
            Checks the lowest matching fare every 6 hours while the server runs.
            {r.back &&
              "This tracks starting prices. Choose a return to watch an exact round trip. "}
            Your target flags deals. Shortlisted flights and sorting only affect
            this view.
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
