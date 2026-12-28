import { useState, useId, useEffect } from "react";
import { MapPin } from "lucide-react";

function flag(country) {
  return /^[A-Z]{2}$/.test(country)
    ? String.fromCodePoint(...[...country].map((c) => 127397 + c.charCodeAt(0)))
    : "";
}

const normalize = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .toLowerCase();
export function directory(rows) {
  return rows
    .map(([code, city, name, country]) => ({
      code,
      city,
      name,
      country,
      terms: [code, city, name].map(normalize),
    }))
    .sort(
      (a, b) =>
        Number(b.terms[2].includes("international")) -
        Number(a.terms[2].includes("international")),
    );
}
function suggestions(airports, value) {
  const term = normalize(value.split(" · ")[0].trim());
  if (!term) return [];
  const groups = [[], [], [], [], []];
  for (const a of airports) {
    const [code, city, name] = a.terms;
    const rank =
      code === term
        ? 0
        : city === term
          ? 1
          : code.startsWith(term)
            ? 2
            : city.startsWith(term)
              ? 3
              : name.includes(term) || city.includes(term)
                ? 4
                : -1;
    if (rank >= 0) groups[rank].push(a);
  }
  return groups.flat().slice(0, 6);
}

export default function Airport({
  airports,
  label,
  value,
  onChange,
  required = true,
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected =
    !open &&
    value.length === 3 &&
    airports.find((a) => a.code === value.toUpperCase());
  const options = open ? suggestions(airports, value) : [];
  useEffect(() => {
    if (open && options[active])
      document
        .getElementById(options[active].code + id)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, open, value]);
  function select(a) {
    onChange(a.code + " · " + (a.city || a.name));
    setOpen(false);
  }
  function keyDown(e) {
    if (e.key === "Escape") setOpen(false);
    if (e.key === "ArrowDown" && !open && value) {
      e.preventDefault();
      setActive(0);
      setOpen(true);
      return;
    }
    if (!options.length) return;
    if (e.key === "Enter") {
      e.preventDefault();
      select(options[active] || options[0]);
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      setActive(
        (active + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
          options.length,
      );
    }
  }
  return (
    <div className="airport">
      <label htmlFor={id}>{label}</label>
      <div className="field">
        <MapPin size={18} />
        <input
          id={id}
          autoComplete="off"
          spellCheck={false}
          placeholder="City or airport"
          role="combobox"
          aria-autocomplete="list"
          aria-controls={id + "list"}
          aria-expanded={!!options.length}
          aria-activedescendant={
            options[active] ? options[active].code + id : undefined
          }
          required={required}
          value={selected?.city ? selected.code + " · " + selected.city : value}
          onBlur={() => setOpen(false)}
          onFocus={(e) => {
            e.target.select();
            if (value && value.length !== 3 && !value.includes(" · "))
              setOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={keyDown}
        />
      </div>
      {open &&
        airports.length > 0 &&
        value.trim().length > 0 &&
        !options.length && (
          <div className="options airportMiss" role="status">
            No matches. Try a city or airport code.
          </div>
        )}
      {!!options.length && (
        <div className="options" role="listbox" id={id + "list"}>
          {options.map((a, i) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              id={a.code + id}
              aria-selected={active === i}
              key={a.code}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(a)}
            >
              <span aria-hidden="true">{flag(a.country)}</span> <b>{a.code}</b>{" "}
              {a.city}, {a.country}
              <small>{a.name}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
