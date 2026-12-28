import { ArrowUpRight, ChartNoAxesCombined } from "lucide-react";
import { duration } from "./filters";
import { CarrierMark, Pick, accent } from "./Controls";
import ReturnPicker from "./ReturnPicker";

export function RouteInsight({ market, price, onClick }) {
  if (
    !price ||
    !(market?.prices?.length >= 7) ||
    !Number.isFinite(market.median)
  )
    return null;
  const gap = price - market.median;
  return (
    <button type="button" className="routeInsight" onClick={onClick}>
      <ChartNoAxesCombined size={16} />
      <span>
        Lowest match ${price} is{" "}
        {gap ? "$" + Math.abs(gap) + (gap < 0 ? " below" : " above") : "at"} the
        route median of ${market.median} over {market.prices.length} tracked
        days.
      </span>
    </button>
  );
}

function Journey({ flight: f, origin, destination }) {
  return (
    <div className="fareJourney">
      <div>
        <b>{f.leave}</b>
        <span>{origin}</span>
      </div>
      <div className="path">
        <span>{duration(f.duration) || "Duration unavailable"}</span>
        <div className="trackLine" aria-hidden="true">
          {f.via.map((v, i) => (
            <i key={i} />
          ))}
        </div>
        <span>
          {f.via.length
            ? f.via
                .map(
                  (code, i) =>
                    code +
                    (f.layovers?.[i] != null
                      ? " (" + duration(f.layovers[i]) + ")"
                      : ""),
                )
                .join(", ")
            : "Nonstop"}
        </span>
      </div>
      <div>
        <b>
          {f.arrive}
          {!!f.days && (
            <sup>
              {f.days > 0 ? "+" : ""}
              {f.days}d
            </sup>
          )}
        </b>
        <span>{destination}</span>
      </div>
    </div>
  );
}

export default function ResultRow({
  flight: f,
  trip,
  target,
  list,
  rows,
  refresh,
  lowest,
}) {
  const starting = !!trip.back && !f.returnFlight;
  const delta = f.price - lowest;
  const met = target > 0 && target >= f.price;
  return (
    <article
      className={"option fareRow" + (met ? " meetsGoal" : "")}
      style={{ "--carrier": accent(f.code) }}
    >
      <Pick flight={f} list={list} />
      <div className="airlineIdentity">
        <CarrierMark code={f.code} />
        <div>
          <b>{f.airline}</b>
          <small>{f.numbers.join(" / ")}</small>
        </div>
      </div>
      <Journey flight={f} origin={trip.origin} destination={trip.destination} />
      <div className="fareAmount">
        {starting && trip.token ? (
          <ReturnPicker
            {...{ trip, target, list, rows, refresh }}
            outbound={f}
          />
        ) : (
          <strong>
            {starting ? "From " : ""}${f.price}
          </strong>
        )}
        {delta > 0 && <small>${delta} more</small>}
        {met && (
          <small className="goalTag">
            {starting ? "Starting fare in budget" : "Target met"}
          </small>
        )}
      </div>
      {f.itinerary && (
        <a
          className="fareLink"
          href={f.itinerary}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={
            "Google Flights for " +
            f.numbers.join(" / ") +
            " (opens in a new tab)"
          }
        >
          Google Flights <ArrowUpRight size={14} />
        </a>
      )}
    </article>
  );
}
