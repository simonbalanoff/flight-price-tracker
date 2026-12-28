import { createContext, useContext, useId, useState } from "react";
import { ChevronDown } from "lucide-react";

const Options = createContext(null);
export function TripOptions({ children }) {
  const [open, setOpen] = useState(null);
  return (
    <Options.Provider value={{ open, setOpen }}>
      <div
        className="tripOptions"
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.preventDefault();
            document.getElementById(open).focus();
            setOpen(null);
          }
        }}
      >
        {children}
      </div>
    </Options.Provider>
  );
}
export default function Choice({ icon: Icon, label, children }) {
  const id = useId();
  const { open, setOpen } = useContext(Options);
  const expanded = open === id;
  return (
    <>
      <button
        type="button"
        className="searchChoice"
        id={id}
        aria-expanded={expanded}
        aria-controls={id + "-body"}
        onClick={() => setOpen(expanded ? null : id)}
      >
        <Icon size={16} />
        <span>{label}</span>
        <ChevronDown size={15} />
      </button>
      <div className="choiceBody" id={id + "-body"} hidden={!expanded}>
        {children}
        <button
          className="doneChoice"
          type="button"
          onClick={() => {
            document.getElementById(id).focus();
            setOpen(null);
          }}
        >
          Done
        </button>
      </div>
    </>
  );
}
