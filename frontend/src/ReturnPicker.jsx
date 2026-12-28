import { useAccount } from "./Account";
import { confirmStop } from "./watchView";

import { createPortal } from "react-dom";
import Controls, { useList, FlightInfo, Pick, accent } from "./Controls";
import { useState, useRef } from "react";
import { preferences } from "./insights";
import { Eye, EyeOff, X, ArrowUpRight, ChevronDown } from "lucide-react";

function day(iso) {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default function ReturnPicker({
  trip,
  outbound,
  target,
  list,
  rows,
  refresh,
}) {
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
  const [opened, setOpened] = useState(false);
  return (
    <>
      <button
        type="button"
        className="chooseReturn"
        aria-haspopup="dialog"
        onClick={() => {
          setOpened(true);
          dialog.current.showModal();
          if (!fares) load();
        }}
      >
        <strong>From ${outbound.price}</strong>
        <span>
          Choose return <ChevronDown size={12} aria-hidden="true" />
        </span>
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          onClose={() => setOpened(false)}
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
            Prices include both flights. Select a return to open Google Flights.
          </small>
          {loading && <p role="status">Checking return fares…</p>}
          {error && <p role="alert">{error}</p>}
          {opened && fares?.length > 0 && (
            <Returns
              {...{ rows, refresh, trip, outbound }}
              fares={fares}
              target={target}
              parent={list}
            />
          )}
          {fares?.length === 0 && (
            <p>No returns matched your original search.</p>
          )}
          {(error || fares?.length === 0) && (
            <div className="choices">
              <button onClick={load} disabled={loading}>
                Try again
              </button>
              <a href={outbound.itinerary} target="_blank" rel="noreferrer">
                Check Google Flights ↗
              </a>
            </div>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}

function Returns({ fares, target, parent, rows, refresh, trip, outbound }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { user, open } = useAccount();
  async function toggle(f, saved) {
    if (!user) {
      open();
      return;
    }
    if (saved && !confirmStop(saved)) return;
    setBusy(true);
    setError("");
    try {
      const res = saved
        ? await fetch("/api/watches/" + saved.id, { method: "DELETE" })
        : await fetch("/api/watches", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              token: trip.token,
              flight: outbound.id,
              returnId: f.id,
              target: target || null,
            }),
          });
      if (!res.ok)
        throw Error((await res.json()).error || "Could not change watch.");
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const { minPrice, maxPrice } = parent.filters;
  const list = useList(fares, {
    names: parent.names,
    filters: Object.fromEntries(
      Object.entries({ minPrice, maxPrice }).filter(([, v]) => v != null),
    ),
    sort: parent.sort,
    desc: parent.desc,
  });
  const lowest = Math.min(...list.visible.map((f) => f.price));
  return (
    <>
      <small>
        Use the eye to watch an exact round trip
        {target ? " · Target $" + target : ""}.
      </small>
      {error && <p role="alert">{error}</p>}
      <Controls list={list} target={target} compact />

      {list.visible.length === 0 ? (
        <p>No matching returns. Clear filters to see all options.</p>
      ) : (
        <div className="returnList">
          {list.visible.map((f) => {
            const saved = rows?.find(
              (w) =>
                w.status !== "ended" &&
                w.item.id === outbound.id + "~" + f.id &&
                preferences(w.trip) === preferences(trip) &&
                (w.trip.min_stops ?? 0) === trip.minStops &&
                (w.trip.max_stops ?? null) === trip.maxStops,
            );
            const label = saved
              ? "Stop watching round trip"
              : "Watch round trip";
            return (
              <div
                key={f.id}
                className="returnOption"
                style={{ "--carrier": accent(f.code) }}
              >
                <Pick flight={f} list={list} />
                <a href={f.itinerary} target="_blank" rel="noreferrer">
                  <FlightInfo flight={f} />
                  <div
                    className={
                      "right" + (target >= f.price ? " meetsGoal" : "")
                    }
                  >
                    <strong>${f.price}</strong>
                    {f.price > lowest && (
                      <small>${f.price - lowest} more</small>
                    )}
                    <small>
                      Round-trip total{target >= f.price ? " · Target met" : ""}
                    </small>
                  </div>
                  <ArrowUpRight size={16} />
                </a>
                <button
                  className="pairWatch"
                  aria-pressed={!!saved}
                  disabled={!rows || busy}
                  aria-label={label + " " + f.numbers.join(" / ")}
                  title={label}
                  onClick={() => toggle(f, saved)}
                >
                  {saved ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
