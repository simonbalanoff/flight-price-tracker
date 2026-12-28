import { useRef } from "react";
import { createPortal } from "react-dom";
import { ArrowLeftRight, Check, X } from "lucide-react";
import { duration } from "./filters";

function connectionTime(f) {
  if (!f.via.length) return 0;
  if (f.layovers?.length !== f.via.length || f.layovers.some((n) => n == null))
    return null;
  return f.layovers.reduce((sum, n) => sum + n, 0);
}
export default function Comparison({ list, starting, compact }) {
  const dialog = useRef(null);
  const selected = list.fares.filter((f) => list.picked.includes(f.id));
  if (selected.length < 2)
    return (
      <small className="compareHint">
        {selected.length
          ? "Bookmark one more to compare"
          : "Bookmark flights to compare"}
      </small>
    );
  const rows = [
    [
      starting ? "Starting fare" : compact ? "Trip total" : "Price",
      (f) => "$" + f.price,
      (f) => f.price,
    ],
    ["Departure", (f) => f.leave],
    [
      "Arrival",
      (f) =>
        f.arrive + (f.days ? (f.days > 0 ? " +" : " ") + f.days + "d" : ""),
    ],
    ["Duration", (f) => duration(f.duration) || "—", (f) => f.duration],
    ["Stops", (f) => f.via.join(", ") || "Nonstop", (f) => f.via.length],
    [
      "Layovers",
      (f) =>
        !f.via.length
          ? "None"
          : f.layovers?.map((n) => duration(n) || "Unknown").join(", ") ||
            "Unknown",
      connectionTime,
    ],
  ];
  return (
    <>
      <button
        type="button"
        className="compareAction"
        aria-haspopup="dialog"
        onClick={() => dialog.current.showModal()}
      >
        <ArrowLeftRight size={15} /> Compare ({selected.length})
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="compareDialog"
          aria-label="Compare shortlisted flights"
        >
          <div className="dialogTitle">
            <h2>Compare flights</h2>
            <button
              type="button"
              aria-label="Close comparison"
              onClick={() => dialog.current.close()}
            >
              <X size={18} />
            </button>
          </div>
          <small>
            {starting
              ? "Choose a return to see the round-trip total. "
              : compact
                ? "Fares include both flights. "
                : ""}
            Highlights show the lowest fare, shortest travel and connection
            times, and fewest stops.
          </small>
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
                {rows.map(([name, get, score]) => {
                  const values = score ? selected.map(score) : [];
                  const low =
                    values.every(Number.isFinite) && new Set(values).size > 1
                      ? Math.min(...values)
                      : null;
                  return (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      {selected.map((f, i) => {
                        const win = low !== null && low === values[i];
                        return (
                          <td key={f.id} className={win ? "wins" : undefined}>
                            {win && <Check size={14} aria-label="Best" />}{" "}
                            {get(f)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                <tr>
                  <th scope="row">Booking</th>
                  {selected.map((f) => (
                    <td key={f.id}>
                      {f.itinerary ? (
                        <a target="_blank" rel="noreferrer" href={f.itinerary}>
                          Google Flights ↗
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
