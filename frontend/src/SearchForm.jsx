import Choice, { TripOptions } from "./Choice";
import { useRef, useState } from "react";
import { DayPicker } from "react-day-picker";
import {
  ArrowLeftRight,
  CalendarDays,
  ChevronDown,
  Search,
  Route,
  SlidersHorizontal,
} from "lucide-react";
import Airport from "./Airport";
import { Travelers } from "./HomeTools";
import { stopSummary } from "./WatchSearch";
import { flags } from "./insights";
import { navigate } from "./navigation";
import Airlines from "./Airlines";

export const iso = (d) =>
  d &&
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
const dateLabel = (day) =>
  day.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const asDate = (value) => (value ? new Date(value + "T00:00:00") : undefined);

function StopRange({ trip }) {
  const [min, setMin] = useState(trip.minStops);
  const [max, setMax] = useState(trip.maxStops ?? "");
  const choices = [0, 1, 2, 3].map((n) => (
    <option key={n} value={n}>
      {n}
    </option>
  ));
  return (
    <Choice
      icon={Route}
      label={stopSummary({ minStops: min, maxStops: max === "" ? null : max })}
    >
      <div className="stopFields">
        <label>
          Min stops
          <select
            name="minStops"
            value={min}
            onChange={(e) => {
              const n = Number(e.target.value);
              setMin(n);
              if (max !== "" && max < n) setMax(n);
            }}
          >
            {choices}
          </select>
        </label>
        <label>
          Max stops
          <select
            name="maxStops"
            value={max}
            onChange={(e) => {
              const n = e.target.value === "" ? "" : Number(e.target.value);
              setMax(n);
              if (n !== "" && n < min) setMin(n);
            }}
          >
            <option value="">Any</option>
            {choices}
          </select>
        </label>
      </div>
    </Choice>
  );
}

function Preferences({ trip }) {
  const [prefs, setPrefs] = useState(trip);
  const count = Object.keys(flags).filter((k) => prefs[k]).length;
  return (
    <Choice
      icon={SlidersHorizontal}
      label={"Fare preferences" + (count ? " (" + count + ")" : "")}
    >
      <div className="fareChecks">
        {Object.entries(flags).map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              value="1"
              name={key}
              checked={!!prefs[key]}
              onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>
      <small>Bag fees are estimates. Confirm fare rules before booking.</small>
    </Choice>
  );
}

export default function SearchForm({
  trip,
  airports,
  airportError,
  editing = false,
}) {
  const [route, setRoute] = useState([trip.origin || "", trip.destination]);
  const [round, setRound] = useState(!!trip.back);
  const [dates, setDates] = useState({
    from: trip.depart >= iso(new Date()) ? asDate(trip.depart) : undefined,
    to:
      trip.depart >= iso(new Date()) && trip.back >= trip.depart
        ? asDate(trip.back)
        : undefined,
  });
  const [expanded, expand] = useState(false);
  const [error, setError] = useState("");
  const dateButton = useRef(null);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const prompt = !dates.from
    ? "Select departure"
    : round && !dates.to
      ? "Select return"
      : "";
  function pick(day) {
    const completing = round && dates.from && !dates.to && day >= dates.from;
    setDates(completing ? { ...dates, to: day } : { from: day });
    setError("");
    if (!round || completing) {
      expand(false);
      dateButton.current.focus({ preventScroll: true });
    }
  }
  function submit(e) {
    e.preventDefault();
    const [origin, destination] = route.map((t) =>
      t.split(" · ")[0].trim().toUpperCase(),
    );
    const bad = [origin, destination].findIndex(
      (code) =>
        !/^[A-Z]{3}$/.test(code) ||
        (airports.length && !airports.some((a) => a.code === code)),
    );
    if (bad >= 0 || origin === destination) {
      e.currentTarget
        .querySelectorAll(".route input")
        [bad === 0 ? 0 : 1].focus();
      return setError(
        bad < 0
          ? "Choose two different airports."
          : "Select " +
              (bad === 0 ? "a departure" : "an arrival") +
              " airport from the list or enter a three-letter airport code.",
      );
    }
    if (
      !dates.from ||
      dates.from < today ||
      (round && (!dates.to || dates.to < dates.from))
    ) {
      expand(true);
      dateButton.current.focus();
      return setError(
        !dates.from || dates.from < today
          ? "Choose a departure date."
          : "Choose a return date.",
      );
    }
    const params = new URLSearchParams(location.search);
    const fields = new FormData(e.currentTarget);
    const query = new URLSearchParams({
      origin,
      destination,
      depart: iso(dates.from),
    });
    if (round && dates.to) query.set("back", iso(dates.to));
    if (origin === trip.origin && destination === trip.destination) {
      const replaced = new Set([
        "origin",
        "destination",
        "depart",
        "back",
        "target",
        "minStops",
        "maxStops",
        "nonstop",
        "tab",
        "fresh",
        "codes",
        "adults",
        "children",
        "cabin",
        ...Object.keys(flags),
      ]);
      for (const [k, v] of params)
        if (
          !replaced.has(k) &&
          !(k === "show" && fields.get("codes") !== trip.airlines.join(","))
        )
          query.append(k, v);
    }
    for (const [key, value] of fields) if (value) query.append(key, value);
    navigate("/results?" + query);
  }
  return (
    <form
      className="searchForm"
      onSubmit={submit}
      onChange={() => setError("")}
    >
      <fieldset className="card panel">
        <div className="controls">
          <div className="tabs">
            {["One way", "Round trip"].map((text, i) => (
              <button
                type="button"
                key={text}
                aria-pressed={round === !!i}
                onClick={() => {
                  if (round !== !!i) {
                    setRound(!!i);
                    setDates({ from: dates.from });
                    setError("");
                  }
                }}
              >
                {text}
              </button>
            ))}
          </div>
          <div className="route">
            {["From", "To"].map((label, i) => (
              <Airport
                key={label}
                label={label}
                airports={airports}
                value={route[i]}
                onChange={(text) => {
                  setRoute(route.map((old, j) => (i === j ? text : old)));
                  setError("");
                }}
              />
            ))}
            <button
              type="button"
              className="swap"
              aria-label="Swap airports"
              onClick={() => setRoute([...route].reverse())}
            >
              <ArrowLeftRight size={16} />
            </button>
          </div>
          {airportError && (
            <small>Autocomplete unavailable. Enter airport codes.</small>
          )}
          <TripOptions>
            <Travelers trip={trip} />
            <StopRange trip={trip} />
            <Airlines initial={trip.airlines} />
            <Preferences trip={trip} />
          </TripOptions>
          <label className="priceGoal">
            <span>
              Target price{" "}
              <small>Highlight fares at or below this amount.</small>
            </span>
            <span className="field">
              $
              <input
                type="number"
                name="target"
                min="1"
                max="9999999"
                placeholder="Optional"
                defaultValue={trip.target || ""}
              />
            </span>
          </label>
          <button
            ref={dateButton}
            type="button"
            className="dateToggle"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <CalendarDays size={17} />
            {dates.from
              ? dateLabel(dates.from) +
                (round
                  ? " – " + (dates.to ? dateLabel(dates.to) : "Select return")
                  : "")
              : "Select departure"}
            <ChevronDown size={16} />
          </button>
        </div>
        <div className={"calendar" + (expanded ? " expanded" : "")}>
          <div className="dateStatus" aria-live="polite">
            <CalendarDays size={16} />
            {prompt || (round ? "Round trip" : "One way")}
            {dates.from && (
              <span>
                {dateLabel(dates.from)}
                {dates.to && " – " + dateLabel(dates.to)}
              </span>
            )}
          </div>
          <DayPicker
            mode={round ? "range" : "single"}
            selected={round ? dates : dates.from}
            onSelect={(_, day) => pick(day)}
            disabled={{ before: today }}
            startMonth={today}
            defaultMonth={dates.from}
            captionLayout="dropdown-months"
            endMonth={
              new Date(
                Math.max(
                  today.getFullYear() + 3,
                  dates.from?.getFullYear() || 0,
                ),
                11,
              )
            }
          />
        </div>
        {error && (
          <div className="searchError" role="alert">
            {error}
          </div>
        )}
        <button className="primary">
          <Search size={18} />
          {editing ? "Update search" : "Search flights"}
        </button>
      </fieldset>
    </form>
  );
}
