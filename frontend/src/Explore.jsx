import { useEffect, useState, useRef } from "react";
import { CalendarDays, MapPin, Luggage, ArrowLeftRight } from "lucide-react";
import { matches, duration } from "./filters";
import { queryFields, shift } from "./insights";

async function preview(trip, changes, signal) {
  const response = await fetch("/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...queryFields(trip),
      ...changes,
      preview: true,
      cache: true,
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(22000)]),
  });
  if (!response.ok) throw Error("Lookup unavailable");
  return (await response.json()).fares || [];
}
function link(changes) {
  const params = new URLSearchParams(location.search);
  for (const [key, value] of Object.entries(changes))
    if (value) params.set(key, value);
    else params.delete(key);
  params.delete("tab");
  return "?" + params;
}
function lowest(fares, list) {
  return fares?.find(
    (f) =>
      matches(f, list.filters) &&
      (!list.names.length || list.names.includes(f.airline)),
  )?.price;
}
function label(fares, price) {
  if (price) return "$" + price;
  if (fares === null) return "Retry";
  return fares ? "No match" : "—";
}

export function Explore({ trip, list, today }) {
  const [panel, setPanel] = useState("");
  const [month, setMonth] = useState(trip.depart.slice(0, 7));
  const [results, setResults] = useState({ [trip.depart]: trip.fares || null });
  const [choices, setChoices] = useState({});
  const [route, setRoute] = useState({
    origin: trip.origin,
    destination: trip.destination,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (panel !== "Airports") return;
    for (const field of ["origin", "destination"]) {
      if (choices[field]) continue;
      fetch("/api/nearby/" + trip[field])
        .then((r) => r.json())
        .then((data) => {
          if (!Array.isArray(data)) throw Error();
          setChoices((prev) => ({ ...prev, [field]: data }));
        })
        .catch(() =>
          setError("Couldn’t load nearby airports. Reopen to retry."),
        );
    }
  }, [panel]);
  const first = month + "-01";
  const start = new Date(first + "T00:00:00Z");
  const days = Array.from(
    {
      length: new Date(
        Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
      ).getUTCDate(),
    },
    (_, i) => shift(first, i),
  );
  const dates = (depart) => ({
    depart,
    back:
      trip.back &&
      shift(
        trip.back,
        (Date.parse(depart) - Date.parse(trip.depart)) / 86400000,
      ),
  });
  const airports = Object.keys(results).filter((k) => k.includes("→"));
  const original = lowest(trip.fares, list);
  const prices = days.map((day) => lowest(results[day], list));
  const low = Math.min(...prices.filter(Boolean));
  const pending = days.filter((d) => d >= today && !results[d]);
  async function run(jobs) {
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    let failures = 0;
    for (const [key, changes] of jobs) {
      if (controller.signal.aborted) break;
      let fares = null;
      try {
        fares = await preview(trip, changes, controller.signal);
        failures = 0;
      } catch {
        if (controller.signal.aborted) break;
        failures++;
        setError("Some fares were unavailable. Try again later.");
      }
      setResults((prev) => ({ ...prev, [key]: fares }));
      if (failures >= 2) break;
      if (jobs.length > 1)
        await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    setBusy(false);
  }
  const toggle = (name) => {
    setPanel(panel === name ? "" : name);
    setError("");
  };
  const routeKey = route.origin + "→" + route.destination;
  return (
    <div className="explore">
      <div className="toolButtons">
        {[
          [CalendarDays, "Month"],
          [MapPin, "Airports"],
          [Luggage, "Fare details"],
        ].map(([Icon, name]) => (
          <button
            key={name}
            disabled={busy}
            aria-expanded={panel === name}
            onClick={() => toggle(name)}
          >
            <Icon size={15} />
            {name}
          </button>
        ))}
        {busy && <button onClick={() => active.current?.abort()}>Stop</button>}
      </div>
      {panel && (
        <div className="card explorer">
          {panel === "Month" && (
            <>
              <div className="toolButtons">
                <input
                  aria-label="Price calendar month"
                  type="month"
                  disabled={busy}
                  value={month}
                  min={today.slice(0, 7)}
                  onChange={(e) => {
                    if (/^\d{4}-\d{2}$/.test(e.target.value))
                      setMonth(e.target.value);
                  }}
                />
                <button
                  disabled={!pending.length || busy}
                  onClick={() => run(pending.map((d) => [d, dates(d)]))}
                >
                  {busy
                    ? "Checking…"
                    : pending.length
                      ? "Check " + pending.length + " dates"
                      : "Month checked"}
                </button>
                <small role="status">
                  {days.filter((d) => d >= today).length - pending.length}{" "}
                  checked {Number.isFinite(low) && " · Lowest $" + low}
                </small>
              </div>
              <small>
                One lookup per day · Current filters
                {trip.back ? " · Same trip length, starting prices" : ""}.
                Select a date to search.
              </small>
              <div className="fareGrid">
                {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                  <b key={d}>{d}</b>
                ))}
                {days.map((d, i) => (
                  <a
                    key={d}
                    style={
                      i === 0
                        ? { gridColumnStart: start.getUTCDay() + 1 }
                        : undefined
                    }
                    className={prices[i] === low ? "cheap" : ""}
                    aria-current={d === trip.depart ? "date" : undefined}
                    href={d >= today ? link(dates(d)) : undefined}
                  >
                    {i + 1}
                    <b>{d >= today ? label(results[d], prices[i]) : ""}</b>
                  </a>
                ))}
              </div>
            </>
          )}
          {panel === "Airports" && (
            <>
              <small>
                Within 100 miles of each airport · Some smaller airports have no
                scheduled service.
              </small>
              <div className="toolButtons">
                {["origin", "destination"].map((field) => (
                  <select
                    aria-label={"Alternate " + field}
                    key={field}
                    value={route[field]}
                    onChange={(e) =>
                      setRoute({ ...route, [field]: e.target.value })
                    }
                  >
                    <option>{trip[field]}</option>
                    {choices[field]?.map((a) => (
                      <option key={a.code} value={a.code}>
                        {a.code} · {a.miles} mi · {a.name}
                      </option>
                    ))}
                  </select>
                ))}
                <button
                  disabled={
                    busy ||
                    route.origin === route.destination ||
                    routeKey === trip.origin + "→" + trip.destination
                  }
                  onClick={() => run([[routeKey, route]])}
                >
                  Check fare
                </button>
              </div>
              <small>
                {trip.origin} → {trip.destination} ·{" "}
                {label(trip.fares, original)} · Current filters
              </small>
              {airports.map((key) => {
                const [origin, destination] = key.split("→");
                const price = lowest(results[key], list);
                return (
                  <a
                    className="alt"
                    key={key}
                    href={link({ origin, destination })}
                  >
                    {origin} → {destination} · {label(results[key], price)}{" "}
                    {price < original && " · Save $" + (original - price)} ↗
                  </a>
                );
              })}
            </>
          )}
          {panel === "Fare details" && (
            <>
              <b>
                USD · {trip.adults + trip.children}{" "}
                {trip.adults + trip.children === 1 ? "traveler" : "travelers"} ·{" "}
                {trip.cabin.replace("-", " ")}
              </b>
              <small>
                {trip.back ? "Starting round-trip fares" : "One-way fares"}.
                Seat selection, refunds and itemized fees are unverified.
                Confirm with the airline.
              </small>
              <button
                disabled={busy}
                onClick={() =>
                  run([
                    [
                      "bags",
                      { carry: !trip.carry && !trip.checked, checked: false },
                    ],
                  ])
                }
              >
                {trip.carry || trip.checked
                  ? "Compare without bag estimates"
                  : "Compare with a carry-on"}
              </button>
              {results.bags && (
                <BagTable
                  list={list}
                  fares={results.bags}
                  removing={trip.carry || trip.checked}
                />
              )}
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}

function BagTable({ list, fares, removing }) {
  const byId = new Map(fares.map((f) => [f.id, f.price]));
  const rows = list.visible.filter((f) => byId.has(f.id));
  return (
    <>
      <small>
        Same flights · Differences may include fare changes. A zero difference
        doesn’t confirm free bags.
      </small>
      {rows.length ? (
        <div className="scrollTable">
          <table>
            <thead>
              <tr>
                <th>Flights</th>
                <th>No bag estimate</th>
                <th>With bags</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id}>
                  <td>{f.numbers.join(", ")}</td>
                  <td>${removing ? byId.get(f.id) : f.price}</td>
                  <td>${removing ? f.price : byId.get(f.id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <small>No identical flights returned.</small>
      )}
    </>
  );
}

export function Comparison({ list }) {
  const [open, setOpen] = useState(false);
  const selected = list.fares.filter((f) => list.picked.includes(f.id));
  if (selected.length < 2) return null;
  const rows = [
    ["Price", (f) => "$" + f.price],
    ["Departure", (f) => f.leave],
    ["Arrival", (f) => f.arrive + (f.days ? " +" + f.days : "")],
    ["Duration", (f) => duration(f.duration)],
    ["Stops", (f) => f.via.join(", ") || "Nonstop"],
    ["Layovers", (f) => f.layovers?.map(duration).join(", ") || "—"],
  ];
  return (
    <div className="comparison">
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <ArrowLeftRight size={15} />
        {open
          ? "Hide comparison"
          : "Compare " + selected.length + " shortlisted flights"}
      </button>
      {open && (
        <div className="card scrollTable">
          <table>
            <thead>
              <tr>
                <th>Shortlist</th>
                {selected.map((f) => (
                  <th key={f.id}>
                    {f.airline}
                    <small>{f.numbers.join(" / ")}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, get]) => (
                <tr key={name}>
                  <th>{name}</th>
                  {selected.map((f) => (
                    <td key={f.id}>{get(f)}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <th>Booking</th>
                {selected.map((f) => (
                  <td key={f.id}>
                    <a target="_blank" rel="noreferrer" href={f.itinerary}>
                      Google Flights ↗
                    </a>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
