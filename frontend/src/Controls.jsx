import Comparison from "./Comparison";
import { useState } from "react";
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  ChevronDown,
  Check,
  Bookmark,
  X,
} from "lucide-react";
import {
  sorting,
  groups,
  duration,
  filtersFromURL,
  setFilters,
  matches,
  compare,
  filterLabels,
} from "./filters";

const colors = {
  UA: "#174cb0",
  AA: "#007589",
  DL: "#b31b42",
  WN: "#6242aa",
  F9: "#187044",
  B6: "#123773",
  AS: "#266f82",
};
export function accent(code) {
  return (
    colors[code] ||
    "hsl(" +
      ([...String(code)].reduce((v, c) => v * 37 + c.charCodeAt(0), 0) % 360) +
      " 55% 33%)"
  );
}
const toggle = (list, name) =>
  list.includes(name) ? list.filter((n) => n !== name) : [...list, name];

export function useList(fares, initial = null) {
  const [view, setView] = useState(() => {
    const p = new URLSearchParams(initial ? "" : location.search);
    return {
      names: initial?.names || [...new Set(p.getAll("show"))],
      filters: initial?.filters || filtersFromURL(p),
      sort:
        initial?.sort ||
        (Object.hasOwn(sorting, p.get("sort")) ? p.get("sort") : "price"),
      desc: initial?.desc ?? p.get("order") === "desc",
      picked: [],
      only: false,
    };
  });
  function change(patch) {
    const next = { ...view, ...patch };
    if (!next.picked.length) next.only = false;
    if (!initial) {
      const url = new URL(location.href),
        p = url.searchParams;
      setFilters(p, next.filters);
      p.delete("show");
      next.names.forEach((n) => p.append("show", n));
      if (next.sort === "price") p.delete("sort");
      else p.set("sort", next.sort);
      if (next.desc) p.set("order", "desc");
      else p.delete("order");
      history.replaceState(null, "", url);
    }
    setView(next);
  }
  const { filters, names, picked, only, sort, desc } = view;
  const eligible = fares.filter((f) => matches(f, filters));
  const filtered = eligible.filter(
    (f) => !names.length || names.includes(f.airline),
  );
  const visible = filtered
    .filter((f) => !only || picked.includes(f.id))
    .sort(compare(sort, desc));
  return {
    ...view,
    fares,
    eligible,
    filtered,
    visible,
    change,
    clear: () => change({ names: [], filters: {}, only: false }),
    pick: (id) => change({ picked: toggle(picked, id) }),
  };
}

export function CarrierMark({ code }) {
  const [failed, setFailed] = useState(false);
  if (!code) return null;
  if (failed || !/^[A-Z0-9]{2}$/.test(code))
    return (
      <span className="carrierCode" style={{ backgroundColor: accent(code) }}>
        {code}
      </span>
    );
  return (
    <img
      className="airlineLogo"
      alt=""
      width="32"
      height="32"
      loading="lazy"
      src={"/assets/airlines/" + code + ".png"}
      onError={() => setFailed(true)}
    />
  );
}

export function FlightInfo({ flight: f }) {
  return (
    <div className="flightInfo">
      <div className="flightTimes">
        <b>
          {f.leave} → {f.arrive}
          {f.days !== 0 && (
            <sup>
              {f.days > 0 ? "+" : ""}
              {f.days}d
            </sup>
          )}
        </b>
        {f.duration != null && <span>{duration(f.duration)}</span>}
      </div>
      <small>
        <CarrierMark key={f.code} code={f.code} />{" "}
        <b className="carrier">{f.airline}</b> · {f.numbers.join(" / ")} ·{" "}
        {f.via.length
          ? "Via " +
            f.via
              .map(
                (v, i) =>
                  v +
                  (f.layovers?.[i] != null
                    ? " (" + duration(f.layovers[i]) + ")"
                    : ""),
              )
              .join(", ")
          : "Nonstop"}
      </small>
    </div>
  );
}

export function Pick({ flight, list }) {
  const chosen = list.picked.includes(flight.id);
  return (
    <button
      type="button"
      aria-pressed={chosen}
      className="pick"
      aria-label={
        (chosen ? "Remove from shortlist " : "Shortlist ") +
        flight.numbers.join(" / ")
      }
      title={chosen ? "Remove from shortlist" : "Add to shortlist"}
      onClick={() => list.pick(flight.id)}
    >
      <Bookmark size={17} fill={chosen ? "currentColor" : "none"} />
    </button>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "number",
  placeholder = "Any",
  max = 9999999,
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value ?? ""}
        min={type === "number" ? 0 : undefined}
        max={type === "number" ? max : undefined}
        placeholder={placeholder}
        onChange={(e) =>
          onChange(
            e.target.value === ""
              ? undefined
              : type === "time"
                ? e.target.value
                : Math.min(
                    max,
                    Math.max(0, Math.floor(e.target.valueAsNumber)),
                  ),
          )
        }
      />
    </label>
  );
}
function Length({ label, value, onChange }) {
  const h = value == null ? undefined : Math.floor(value / 60),
    m = value == null ? undefined : value % 60;
  return (
    <div className="length" role="group" aria-label={label}>
      <b>{label}</b>
      <div>
        <Field
          label="Hours"
          value={h}
          max={167}
          placeholder="h"
          onChange={(v) =>
            onChange(v == null && !m ? undefined : (v || 0) * 60 + (m || 0))
          }
        />
        <Field
          label="Minutes"
          value={m}
          max={59}
          placeholder="min"
          onChange={(v) =>
            onChange(v == null && !h ? undefined : (h || 0) * 60 + (v || 0))
          }
        />
      </div>
    </div>
  );
}

export default function Controls({
  list,
  target,
  compact = false,
  starting = false,
}) {
  const [expanded, expand] = useState(false);
  const [panel, setPanel] = useState("");
  const {
    fares,
    filters: c,
    names,
    change,
    sort,
    desc,
    picked,
    only,
    visible,
  } = list;
  const airlines = [...new Set([...fares.map((f) => f.airline), ...names])];
  const via = [
    ...new Set([...fares.flatMap((f) => f.via), c.via].filter(Boolean)),
  ].sort();
  const stops = [
    ...new Set(
      [...fares.map((f) => f.via.length), c.stopCount].filter((v) => v != null),
    ),
  ].sort();
  function update(patch) {
    const filters = { ...c, ...patch };
    for (const key in filters)
      if (filters[key] == null || filters[key] === false) delete filters[key];
    change({ filters });
  }
  const field = (key) => ({
    value: c[key],
    onChange: (v) => update({ [key]: v }),
  });
  const invalid = c.minPrice > c.maxPrice || c.minDuration > c.maxDuration;
  const active = names.length || Object.keys(c).length || only;
  function preview(key) {
    const cmp = compare(key, false);
    const first = visible.reduce(
      (best, f) => (!best || cmp(f, best) < 0 ? f : best),
      null,
    );
    if (!first || (key !== "price" && first.duration == null)) return null;
    return (
      <small>
        <span>
          {starting ? "From " : ""}${first.price}
        </span>{" "}
        <span>{duration(first.duration)}</span>
      </small>
    );
  }
  const chips = [
    ...names.map((n) => ({
      label: n,
      remove: () => change({ names: toggle(names, n) }),
    })),
    ...Object.entries(c).map(([key, value]) => ({
      label: filterLabels({ [key]: value })[0],
      remove: () => update({ [key]: undefined }),
    })),
  ];
  return (
    <div
      className={"tools" + (compact ? " compact" : "")}
      onKeyDown={(e) => {
        if (e.key === "Escape" && panel) {
          e.preventDefault();
          setPanel("");
        }
      }}
    >
      {!compact && (
        <>
          <div className="quickSort">
            {[
              ["price", "Cheapest"],
              ["duration", "Fastest"],
              ["best", "Best"],
            ].map(([key, label]) => (
              <button
                type="button"
                key={key}
                aria-pressed={sort === key && !desc}
                onClick={() => change({ sort: key, desc: false })}
              >
                {label}
                {preview(key)}
              </button>
            ))}
            <button
              type="button"
              className="moreFilters"
              aria-expanded={expanded}
              onClick={() => {
                expand(!expanded);
                setPanel("");
              }}
            >
              Filters
              {active
                ? " (" +
                  (names.length + Object.keys(c).length + Number(only)) +
                  ")"
                : ""}
              <ChevronDown size={13} />
            </button>
          </div>
          {sort === "best" && (
            <small className="rankNote">
              Best ranks fares by price plus $20 per travel hour and $25 per
              stop. Prices shown are unchanged.
            </small>
          )}
        </>
      )}
      <div
        className={
          "toolBar" + (!compact && !expanded ? " collapsibleTools" : "")
        }
      >
        <div className="toolButtons">
          {["Airlines", ...Object.keys(groups)].map((name) => {
            const enabled =
              name === "Airlines"
                ? names.length > 0
                : groups[name].some((key) => c[key] != null);
            return (
              <button
                type="button"
                className={enabled ? "filtered" : ""}
                key={name}
                aria-label={name}
                aria-expanded={panel === name}
                onClick={() => setPanel(panel === name ? "" : name)}
              >
                {name}
                <ChevronDown size={13} />
              </button>
            );
          })}
        </div>
        <div className="sorter">
          <select
            aria-label="Sort by"
            value={sort}
            onChange={(e) => change({ sort: e.target.value })}
          >
            {Object.entries(sorting).map(([value, text]) => (
              <option value={value} key={value}>
                {text}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={desc ? "Sort ascending" : "Sort descending"}
            title={desc ? "Descending · reverse" : "Ascending · reverse"}
            onClick={() => change({ desc: !desc })}
          >
            {desc ? (
              <ArrowDownWideNarrow size={17} />
            ) : (
              <ArrowUpNarrowWide size={17} />
            )}
          </button>
        </div>
      </div>
      {panel && (
        <div className="filterBox">
          <div className="filterHead">
            <b>{panel}</b>
            <button
              type="button"
              onClick={() =>
                panel === "Airlines"
                  ? change({ names: [] })
                  : update(
                      Object.fromEntries(
                        groups[panel].map((k) => [k, undefined]),
                      ),
                    )
              }
            >
              Reset
            </button>
            <button
              type="button"
              aria-label="Close filters"
              onClick={() => setPanel("")}
            >
              <X size={16} />
            </button>
          </div>
          <div className="filterFields">
            {panel === "Airlines" && (
              <>
                {" "}
                <button
                  type="button"
                  aria-pressed={!names.length}
                  onClick={() => change({ names: [] })}
                >
                  All airlines
                </button>
                {airlines.map((n) => {
                  const fare = list.eligible.find((f) => f.airline === n);
                  return (
                    <button
                      type="button"
                      aria-pressed={names.includes(n)}
                      key={n}
                      style={{ "--accent": accent(fare?.code) }}
                      onClick={() => change({ names: toggle(names, n) })}
                    >
                      {names.includes(n) && <Check size={14} />}
                      {n}
                      {fare && <span>from ${fare.price}</span>}
                    </button>
                  );
                })}
              </>
            )}
            {panel === "Price" && (
              <>
                <Field label="Minimum ($)" {...field("minPrice")} />
                <Field label="Maximum ($)" {...field("maxPrice")} />
                {target > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      update({ minPrice: undefined, maxPrice: target })
                    }
                  >
                    Up to ${target} target
                  </button>
                )}
              </>
            )}
            {panel === "Travel time" && (
              <>
                <Length label="Minimum duration" {...field("minDuration")} />
                <Length label="Maximum duration" {...field("maxDuration")} />
                <button
                  type="button"
                  onClick={() => change({ sort: "duration", desc: false })}
                >
                  Shortest first
                </button>
              </>
            )}
            {panel === "Times" && (
              <>
                {["depart", "arrive"].map((key) => (
                  <div
                    className="timePair"
                    role="group"
                    aria-label={key === "depart" ? "Departure" : "Arrival"}
                    key={key}
                  >
                    <Field
                      label={key === "depart" ? "Depart from" : "Arrive from"}
                      type="time"
                      {...field(key + "From")}
                    />
                    <Field label="Until" type="time" {...field(key + "To")} />
                  </div>
                ))}
                <label className="sameDay">
                  <input
                    type="checkbox"
                    checked={!!c.sameDay}
                    onChange={(e) => update({ sameDay: e.target.checked })}
                  />
                  Same-day arrival
                </label>
              </>
            )}
            {panel === "Stops" && (
              <>
                <label>
                  Number of stops
                  <select
                    value={c.stopCount ?? ""}
                    onChange={(e) =>
                      update({
                        stopCount:
                          e.target.value === ""
                            ? undefined
                            : Number(e.target.value),
                      })
                    }
                  >
                    <option value="">Any shown</option>
                    {stops.map((n) => (
                      <option value={n} key={n}>
                        {n === 0 ? "Nonstop" : n}
                      </option>
                    ))}
                  </select>
                </label>
                {via.length > 0 && (
                  <>
                    <label>
                      Connect via
                      <select
                        value={c.via || ""}
                        onChange={(e) =>
                          update({ via: e.target.value || undefined })
                        }
                      >
                        <option value="">Any airport</option>
                        {via.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <Length label="Max per layover" {...field("maxLayover")} />
                  </>
                )}
              </>
            )}
          </div>
          {panel === "Times" && (
            <small>
              Local airport times. An earlier end time spans midnight.
            </small>
          )}
          {panel === "Travel time" && (
            <small>Hours and minutes, including connections.</small>
          )}
          {panel === "Stops" && (
            <small>
              Within your original stop limits. Nonstops always satisfy a
              layover limit.
            </small>
          )}
        </div>
      )}
      {chips.length > 0 && (
        <div className="filterChips">
          {chips.map(({ label, remove }, i) => (
            <button
              type="button"
              key={i}
              onClick={remove}
              aria-label={"Remove " + label}
            >
              {label}
              <X size={13} />
            </button>
          ))}
        </div>
      )}
      <div className="matchLine">
        <small role="status">
          {invalid
            ? "Minimum exceeds maximum"
            : visible.length +
              " of " +
              fares.length +
              " flights" +
              (starting
                ? " · Starting round-trip fares"
                : compact
                  ? " · Round-trip totals"
                  : "")}
        </small>
        {picked.length > 0 && (
          <button
            type="button"
            aria-pressed={only}
            onClick={() => change({ only: !only })}
          >
            <Bookmark size={13} />
            {only ? "Show all matches" : "Shortlist (" + picked.length + ")"}
          </button>
        )}
        <Comparison list={list} starting={starting} compact={compact} />
        {!!active && (
          <button type="button" onClick={list.clear}>
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
