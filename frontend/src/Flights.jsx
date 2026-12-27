import { useState } from "react";
import { Eye, EyeOff, Link2 } from "lucide-react";
import { airlineLink } from "./links";

export function Copy({ text, label }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text || location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 1800);
        } catch {
          window.prompt("Copy this link", text || location.href);
        }
      }}
    >
      <Link2 size={16} />
      {copied ? "Copied" : label}
    </button>
  );
}

const colors = {
  UA: "#174cb0",
  AA: "#007589",
  DL: "#b31b42",
  WN: "#6242aa",
  F9: "#187044",
  B6: "#123773",
  AS: "#266f82",
};
function accent(code) {
  return (
    colors[code] ||
    "hsl(" +
      ([...String(code)].reduce((v, c) => v * 37 + c.charCodeAt(0), 0) % 360) +
      " 55% 33%)"
  );
}

const carriers = { UA: "United", AA: "American", DL: "Delta", WN: "Southwest" };
export function Filters({ trip }) {
  return (
    <div className="filters">
      <div className="choices">
        <b>Airlines</b>
        {Object.entries(carriers).map(([code, name]) => (
          <label key={code} style={{ color: accent(code) }}>
            <input
              type="checkbox"
              name="airlines"
              defaultChecked={trip.airlines.includes(code)}
              value={code}
            />
            {name}
          </label>
        ))}
      </div>
      <small>Leave unchecked for all airlines.</small>
      <label>
        <input type="checkbox" name="standard" defaultChecked={trip.standard} />{" "}
        Exclude basic economy across airlines
      </label>
      <small>
        Seat choice may still cost extra. Check seat and refund rules before
        booking.
      </small>
    </div>
  );
}

function Chart({ prices }) {
  if (prices.length < 2) return null;
  const min = Math.min(...prices),
    span = Math.max(...prices) - min;
  return (
    <svg
      viewBox="0 0 320 54"
      className="chart"
      role="img"
      aria-label={
        "Prices from $" +
        prices[0] +
        " to $" +
        prices.at(-1) +
        ", lowest $" +
        min
      }
    >
      <polyline
        points={prices
          .map((p, i) =>
            [
              2 + (i * 316) / (prices.length - 1),
              span ? 49 - ((p - min) * 44) / span : 27,
            ].join(","),
          )
          .join(" ")}
        fill="none"
        stroke="#1766dc"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function Market({ market }) {
  if (!market) return null;
  const { prices, start, end, low, lead, trend, median } = market;
  return (
    <div>
      <b>Route prices · {prices.length} observations</b>
      <small>
        {start} – {end} · Across available flights and fares
      </small>
      <Chart prices={prices} />
      <div>
        Median ${median} · Low ${low} at {lead} days before departure
      </div>
      {trend !== null && (
        <small>
          Latest 7 observations vs. previous 7 · median{" "}
          {trend === 0
            ? "unchanged"
            : (trend > 0 ? "up" : "down") + " $" + Math.abs(trend)}
        </small>
      )}
    </div>
  );
}

function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
function Timing({ result: r }) {
  const length = (Date.parse(r.back) - Date.parse(r.depart)) / 86400000;
  const fits = r.depart >= todayISO() && r.us && length >= 4 && length <= 16;
  if (!fits && !r.market)
    return <small>No comparable route history available.</small>;
  const today = new Date();
  const days = Math.round(
    (Date.parse(r.depart) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      86400000,
  );
  return (
    <div className="card insight">
      <Market market={r.market} />
      {fits && (
        <div>
          <b>{days} days until departure</b>
          <small>
            {days < (r.domestic ? 23 : 49)
              ? "Past the historical low-price window"
              : r.domestic && days > 51
                ? "Before the historical low-price window"
                : "In the historical low-price window"}
          </small>
          <p>
            {r.domestic
              ? "U.S. domestic averages were lowest 23–51 days out, with a low at 39 days."
              : "International averages from the U.S. were lowest 49 or more days out."}
          </p>
          <small>
            Broad historical averages for 4–16 day round trips. Individual fares
            can move differently.
          </small>
          <a
            href="https://blog.google/products-and-platforms/products/search/holiday-travel-trends-2025/"
            target="_blank"
            rel="noreferrer"
          >
            Google Flights study · 2021–2025
          </a>
        </div>
      )}
    </div>
  );
}

function Flight({ item: f, target, trip }) {
  const link = airlineLink(f, trip);
  return (
    <div className="line" style={{ "--carrier": accent(f.code) }}>
      <div>
        <b>
          {f.leave} → {f.arrive}
          {f.days > 0 ? " +" + f.days : ""}
        </b>
        <small>
          <b className="carrier">{f.airline}</b> · {f.numbers.join(" / ")} ·{" "}
          {f.via.length ? "Via " + f.via.join(", ") : "Nonstop"}
        </small>
        <div className="links">
          {link && (
            <a
              title={"Find " + f.numbers.join(" / ") + " on " + f.airline}
              target="_blank"
              rel="noreferrer"
              href={link.href}
            >
              {link.label} ↗
            </a>
          )}
          {f.itinerary && (
            <a target="_blank" rel="noreferrer" href={f.itinerary}>
              Google itinerary ↗
            </a>
          )}
        </div>
      </div>
      <div className="right">
        <strong>${f.price}</strong>
        {target >= f.price && <small>Target met</small>}
      </div>
    </div>
  );
}
export function Results({ result: r, refresh, rows }) {
  const [selected, setSelected] = useState(
    new URLSearchParams(location.search).get("show") || "",
  );
  function select(name) {
    const url = new URL(location.href);
    if (name) url.searchParams.set("show", name);
    else url.searchParams.delete("show");
    history.replaceState(null, "", url);
    setSelected(name);
  }
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function toggle(f, existing) {
    setPending(true);
    try {
      const response = existing
        ? await fetch("/api/watches/" + existing.id, { method: "DELETE" })
        : await fetch("/api/watches", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              flight: f.id,
              token: r.token,
              target: r.target || null,
            }),
          });
      if (!response.ok) throw Error((await response.json()).error);
      await refresh();
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const matches = rows?.filter(
    ({ trip: t }) =>
      t.depart === r.depart &&
      (t.back || null) === (r.back || null) &&
      t.standard === r.standard,
  );
  const options = r.fares?.filter((f) => !selected || selected === f.airline);
  return (
    <section aria-live="polite">
      {r.error && <p>{r.error}</p>}
      {r.url && (
        <div className="toolbar">
          <a target="_blank" rel="noreferrer" href={r.url}>
            Google Flights ↗
          </a>
          <Copy text={r.url} label="Copy Google Flights link" />
        </div>
      )}
      {options && (
        <>
          <details>
            <summary>Route trends and booking timing</summary>
            <Timing result={r} />
          </details>
          <h2 className="count">{options.length} outbound options</h2>
          <small>
            Local times ·{" "}
            {r.back
              ? "Estimated round-trip fares. The return flight is not fixed."
              : "One-way fares."}{" "}
            Google may omit flights.
          </small>
          <div className="choices">
            {["", ...new Set(r.fares.map((f) => f.airline))].map((name) => (
              <button
                key={name}
                style={
                  name
                    ? {
                        "--carrier": accent(
                          r.fares.find((f) => f.airline === name).code,
                        ),
                      }
                    : {}
                }
                aria-pressed={selected === name}
                onClick={() => select(name)}
              >
                {name || "All"}
              </button>
            ))}
          </div>
          {error && <p>{error}</p>}
          <div className="card">
            {options.map((f) => {
              const existing = matches?.find((w) => w.item.id === f.id);
              const label =
                (existing ? "Stop watching " : "Watch ") +
                f.numbers.join(" / ");
              return (
                <div className="option" key={f.id}>
                  <Flight item={f} target={r.target} trip={r} />
                  <button
                    title={label}
                    aria-label={label}
                    aria-pressed={!!existing}
                    disabled={pending || !rows}
                    onClick={() => toggle(f, existing)}
                  >
                    {existing ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

export function Watchlist({ rows, refresh, airports }) {
  const [error, setError] = useState(false);
  async function remove(id) {
    try {
      const res = await fetch("/api/watches/" + id, { method: "DELETE" });
      if (!res.ok) throw Error();
      refresh();
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <section>
      <h1>Watching</h1>
      <p>
        Checks every 6 hours while the local server is running. Round trips
        track the outbound with an estimated total.
      </p>
      {error && <p>Could not stop tracking. Try again.</p>}
      {!rows
        ? "Watchlist unavailable."
        : !rows.length
          ? "Select the eye beside a flight to start tracking."
          : rows.map((w) => {
              const { trip: t, prices: p } = w,
                delta = p.at(-1) - p[0];
              return (
                <article className="card watch" key={w.id}>
                  <b>
                    {t.origin} → {t.destination} · {t.depart}
                    {t.back ? " – " + t.back : ""}
                  </b>
                  <small>
                    {t.standard
                      ? "Basic economy excluded"
                      : "All economy fares"}
                    {w.target ? " · Target $" + w.target : ""}
                  </small>
                  {w.status !== "ok" && (
                    <p>
                      {
                        {
                          ended: "Tracking ended",
                          missing: "Flight absent from latest results",
                          failed: "Latest check failed",
                        }[w.status]
                      }{" "}
                      · Last known fare below
                    </p>
                  )}
                  <Flight
                    item={w.item}
                    trip={t}
                    target={w.status === "ok" ? w.target : null}
                  />
                  <Chart prices={p} />
                  <b>
                    {p.length < 2
                      ? "First observation"
                      : (delta === 0
                          ? "Unchanged"
                          : (delta > 0 ? "Up" : "Down") +
                            " $" +
                            Math.abs(delta)) +
                        " since tracking began · Low $" +
                        Math.min(...p)}
                  </b>
                  <small>
                    {p.length} {p.length === 1 ? "fare check" : "fare checks"} ·
                    Last seen {new Date(w.seen * 1000).toLocaleString()}
                  </small>
                  {(w.market || (t.back && t.depart >= todayISO())) && (
                    <details>
                      <summary>Route trends and booking timing</summary>
                      <Timing
                        result={{
                          ...t,
                          market: w.market,
                          us:
                            airports.find((a) => a.code === t.origin)
                              ?.country === "US",
                          domestic:
                            airports.find((a) => a.code === t.destination)
                              ?.country === "US",
                        }}
                      />
                    </details>
                  )}
                  <div className="choices">
                    <a href={w.url} target="_blank" rel="noreferrer">
                      Google Flights ↗
                    </a>
                    <button onClick={() => remove(w.id)}>
                      <EyeOff size={17} /> Stop watching
                    </button>
                  </div>
                </article>
              );
            })}
    </section>
  );
}
