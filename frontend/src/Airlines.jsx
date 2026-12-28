import { useState } from "react";
import { Plane } from "lucide-react";
import Choice from "./Choice";

const carriers = {
  UA: "United Airlines",
  AA: "American Airlines",
  DL: "Delta Air Lines",
  WN: "Southwest Airlines",
  AS: "Alaska Airlines",
  B6: "JetBlue",
  F9: "Frontier Airlines",
  NK: "Spirit Airlines",
  G4: "Allegiant Air",
  HA: "Hawaiian Airlines",
  SY: "Sun Country Airlines",
  MX: "Breeze Airways",
  XP: "Avelo Airlines",
  AC: "Air Canada",
  WS: "WestJet",
  PD: "Porter Airlines",
  AM: "Aeroméxico",
  Y4: "Volaris",
  VB: "Viva",
  CM: "Copa Airlines",
  AV: "Avianca",
  LA: "LATAM Airlines",
  AR: "Aerolíneas Argentinas",
  AD: "Azul",
  G3: "GOL",
  BA: "British Airways",
  VS: "Virgin Atlantic",
  EI: "Aer Lingus",
  FI: "Icelandair",
  AF: "Air France",
  KL: "KLM",
  LH: "Lufthansa",
  LX: "Swiss",
  OS: "Austrian Airlines",
  IB: "Iberia",
  TP: "TAP Air Portugal",
  UX: "Air Europa",
  AZ: "ITA Airways",
  SK: "SAS",
  AY: "Finnair",
  LO: "LOT Polish Airlines",
  SN: "Brussels Airlines",
  A3: "Aegean Airlines",
  FR: "Ryanair",
  U2: "easyJet",
  VY: "Vueling",
  W6: "Wizz Air",
  TK: "Turkish Airlines",
  EK: "Emirates",
  QR: "Qatar Airways",
  EY: "Etihad Airways",
  LY: "El Al",
  ET: "Ethiopian Airlines",
  MS: "EgyptAir",
  AT: "Royal Air Maroc",
  SA: "South African Airways",
  KE: "Korean Air",
  OZ: "Asiana Airlines",
  JL: "Japan Airlines",
  NH: "All Nippon Airways (ANA)",
  SQ: "Singapore Airlines",
  CX: "Cathay Pacific",
  BR: "EVA Air",
  CI: "China Airlines",
  CA: "Air China",
  MU: "China Eastern",
  CZ: "China Southern",
  AI: "Air India",
  "6E": "IndiGo",
  TG: "Thai Airways",
  VN: "Vietnam Airlines",
  PR: "Philippine Airlines",
  MH: "Malaysia Airlines",
  AK: "AirAsia",
  QF: "Qantas",
  NZ: "Air New Zealand",
  VA: "Virgin Australia",
  JQ: "Jetstar",
};
export default function Airlines({ initial }) {
  const [selected, setSelected] = useState(initial);
  const [query, setQuery] = useState("");
  const term = query.trim().toUpperCase();
  const codes = Array.from(
    new Set([...selected, ...Object.keys(carriers)]),
  ).filter(
    (code) =>
      code.includes(term) || carriers[code]?.toUpperCase().includes(term),
  );
  if (/^[A-Z0-9]{2}$/.test(term) && !codes.includes(term)) codes.push(term);
  const toggle = (code) =>
    setSelected((prev) =>
      prev.includes(code)
        ? prev.filter((c) => c !== code)
        : prev.length < 20
          ? [...prev, code]
          : prev,
    );
  return (
    <Choice
      icon={Plane}
      label={
        selected.length === 0
          ? "All airlines"
          : selected.length === 1
            ? carriers[selected[0]] || selected[0]
            : selected.length + " airlines"
      }
    >
      <input
        type="hidden"
        name="codes"
        value={[...selected].sort().join(",")}
      />
      <div className="airlineQuery">
        <input
          type="search"
          placeholder="Airline name or code"
          aria-label="Find an airline"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              const match = codes.includes(term) ? term : codes[0];
              if (match) {
                toggle(match);
                setQuery("");
              }
            }
          }}
        />
        <button
          type="button"
          onClick={() => {
            setSelected([]);
            setQuery("");
          }}
        >
          Reset
        </button>
      </div>
      <div className="carrierChoices">
        {codes.map((code) => (
          <label key={code}>
            <input
              type="checkbox"
              checked={selected.includes(code)}
              disabled={selected.length >= 20 && !selected.includes(code)}
              onChange={() => toggle(code)}
            />
            {carriers[code] || "Other airline"}
            <b>{code}</b>
          </label>
        ))}
      </div>
      {!codes.length && <small>Try the airline’s two-character code.</small>}
      {selected.length >= 20 && (
        <small>You can select up to 20 airlines.</small>
      )}
    </Choice>
  );
}
