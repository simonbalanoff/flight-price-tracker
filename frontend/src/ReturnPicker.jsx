import { useState, useRef } from "react";
import { X, ArrowUpRight } from "lucide-react";

function day(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default function ReturnPicker({ trip, outbound, target, airlines }) {
  const dialog = useRef(null);
  const [fares, setFares] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  async function load() {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: trip.token, flight: outbound.id }),
        signal: AbortSignal.timeout(18000),
      });
      const data = await response.json();
      if (!response.ok) setError(data.error || "Couldn’t load return flights.");
      else setFares(data.returns);
    } catch {
      setError(
        "Couldn’t load return flights. Try again or check Google Flights.",
      );
    } finally {
      setLoading(false);
    }
  }
  const matches = fares?.filter(
    (f) => !airlines.length || airlines.includes(f.airline),
  );
  return (
    <>
      <button
        type="button"
        className="chooseReturn"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current.showModal();
          if (!fares) load();
        }}
      >
        Choose return →
      </button>
      <dialog
        ref={dialog}
        className="returnDialog"
        aria-label="Choose return flight"
      >
        <div className="dialogTitle">
          <h2>Choose your return</h2>
          <button aria-label="Close" onClick={() => dialog.current.close()}>
            <X size={20} />
          </button>
        </div>
        <div className="tripRecap">
          <b>
            {trip.origin} → {trip.destination}
          </b>
          <span>{day(trip.depart)}</span>
          <small>
            {outbound.numbers.join(" / ")} · {outbound.leave} –{" "}
            {outbound.arrive}
            {outbound.days > 0 ? " +" + outbound.days : ""}
          </small>
        </div>
        <b>
          {trip.destination} → {trip.origin} · {day(trip.back)}
        </b>
        <small>
          Prices include both flights. Select a return to open booking options.
        </small>
        {loading && <p role="status">Checking return fares…</p>}
        {error && <p role="alert">{error}</p>}
        {matches?.length > 0 && (
          <div className="returnList">
            {matches.map((f) => (
              <a key={f.id} href={f.itinerary} target="_blank" rel="noreferrer">
                <div>
                  <b>
                    {f.leave} → {f.arrive}
                    {f.days > 0 ? " +" + f.days : ""}
                  </b>
                  <small>
                    {f.airline} · {f.numbers.join(" / ")} ·{" "}
                    {f.via.length ? "Via " + f.via.join(", ") : "Nonstop"}
                  </small>
                </div>
                <div className="right">
                  <strong>${f.price}</strong>
                  <small>
                    {target >= f.price ? "Target met" : "Round trip"}
                  </small>
                </div>
                <ArrowUpRight size={16} />
              </a>
            ))}
          </div>
        )}
        {matches?.length === 0 && (
          <p>No return flights matched your filters.</p>
        )}
        {(error || matches?.length === 0) && (
          <div className="choices">
            <button onClick={load} disabled={loading}>
              Try again
            </button>
            <a href={outbound.itinerary} target="_blank" rel="noreferrer">
              Check Google Flights ↗
            </a>
          </div>
        )}
      </dialog>
    </>
  );
}
