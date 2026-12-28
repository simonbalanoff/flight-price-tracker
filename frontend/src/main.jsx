import { navigate, followLink } from "./navigation";
import { Accounts, AccountButton, useAccount, Profile } from "./Account";
import { Recent, Theme, Skeleton } from "./HomeTools";
import SearchForm, { iso } from "./SearchForm";
import { flags } from "./insights";
import Watchlist from "./Dashboard";
import { Results } from "./Flights";
import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

import { RefreshCw, Plane, Search, Eye } from "lucide-react";
import { directory } from "./Airport";
import "react-day-picker/style.css";
import "./style.css";
import "./navigation.css";
import "./search.css";
import "./results.css";
import SearchHelp from "./SearchHelp";
import { NotificationProvider } from "./EmailSettings";
import "./polish.css";

const display = (d) =>
  d?.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
async function get(path) {
  const response = await fetch("/api/" + path);
  if (response.status === 401) location.reload();
  if (!response.ok) throw Error("Could not load " + path);
  return response.json();
}

if (location.hash === "#watching/notifications") {
  history.replaceState(null, "", "/profile?section=notifications");
}

function Router() {
  const { user } = useAccount();
  const [airportError, setAirportError] = useState(false);
  const [page, setPage] = useState(0);
  useEffect(() => {
    let previous = location.pathname + location.search;
    function sync(event) {
      const next = location.pathname + location.search;
      if (event.type === "appnavigate" || previous !== next)
        setPage((n) => n + 1);
      previous = next;
    }
    window.addEventListener("appnavigate", sync);
    window.addEventListener("popstate", sync);
    document.addEventListener("click", followLink);
    return () => {
      window.removeEventListener("appnavigate", sync);
      window.removeEventListener("popstate", sync);
      document.removeEventListener("click", followLink);
    };
  }, []);
  const [airports, setAirports] = useState([]);
  const [rows, setRows] = useState(undefined);
  const requestNumber = useRef(0);
  async function refresh() {
    if (!user) {
      setRows([]);
      return;
    }
    const id = ++requestNumber.current;
    try {
      const watches = await get("watches");
      if (id === requestNumber.current) setRows(watches);
    } catch {
      if (id === requestNumber.current) setRows(null);
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 60000);
    get("airports")
      .then(directory)
      .then(setAirports)
      .catch(() => setAirportError(true));
    return () => clearInterval(timer);
  }, []);
  return (
    <NotificationProvider>
      <App key={page} {...{ airports, airportError, rows, refresh }} />
    </NotificationProvider>
  );
}
const onWatchPage = () => location.hash === "#watching";

function App({ airports, airportError, rows, refresh }) {
  const [{ params, profilePage, resultsPage, parseDay, trip }] = useState(
    () => {
      const params = new URLSearchParams(location.search);
      const profilePage = location.pathname === "/profile";
      const resultsPage = location.pathname === "/results";
      const parseDay = (key) => {
        const value = params.get(key);
        if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
        const day = new Date(value + "T00:00:00");
        return iso(day) === value ? day : undefined;
      };
      const trip = {
        origin: params.get("origin") || "",
        destination: params.get("destination") || "",
        depart: iso(parseDay("depart")),
        back: iso(parseDay("back")),
        target: Number(params.get("target")) || 0,
        adults: Number(params.get("adults") || 1),
        children: Number(params.get("children") || 0),
        cabin: params.get("cabin") || "economy",
        airlines: [
          ...new Set(
            (params.get("codes") || "")
              .toUpperCase()
              .split(/[, ]+/)
              .filter(Boolean),
          ),
        ].sort(),
        ...Object.fromEntries(
          Object.keys(flags).map((k) => [k, params.get(k) === "1"]),
        ),
        minStops: Number(params.get("minStops") || 0),
        maxStops: params.has("maxStops")
          ? Number(params.get("maxStops"))
          : params.has("nonstop")
            ? 0
            : null,
      };

      return { params, profilePage, resultsPage, parseDay, trip };
    },
  );

  const { user, open } = useAccount();
  const defaults =
    !resultsPage && !params.has("origin") && user
      ? {
          ...trip,
          origin: user.origin,
          cabin: user.cabin,
          maxStops: user.maxStops,
        }
      : trip;

  const [watching, setWatching] = useState(!!user && onWatchPage());

  const heading = watching
    ? "Watching"
    : profilePage
      ? "My account"
      : resultsPage
        ? trip.origin + " to " + trip.destination
        : "Find a flight";
  useEffect(() => {
    document.title = heading + " | Flight Tracker";
  }, [heading]);
  const activeCount = rows?.filter((w) => w.status !== "ended").length || 0;
  useEffect(() => {
    function sync() {
      setWatching(!!user && onWatchPage());
    }
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const [toast, setToast] = useState(() =>
    location.pathname === "/" ? sessionStorage.getItem("searchError") : null,
  );
  const [fallbackUrl] = useState(() =>
    sessionStorage.getItem("searchFallback"),
  );
  useEffect(() => {
    if (!toast) return;
    sessionStorage.removeItem("searchError");
    sessionStorage.removeItem("searchFallback");
    const clear = () => setToast(null);
    const escape = (e) => {
      if (e.key === "Escape") clear();
    };
    window.addEventListener("input", clear, { once: true });
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("input", clear);
      window.removeEventListener("keydown", escape);
    };
  }, [toast]);
  const [result, setResult] = useState({});
  const [busy, setBusy] = useState(resultsPage);
  useEffect(() => {
    if (!resultsPage) return;
    const controller = new AbortController();
    function failed(message, url) {
      if (controller.signal.aborted) return;
      if (user && onWatchPage()) {
        history.replaceState(null, "", "/#watching");
        window.dispatchEvent(new Event("appnavigate"));
        return;
      }
      const query = new URLSearchParams(location.search);
      query.delete("fresh");
      query.delete("tab");
      if (url?.startsWith("https://www.google.com/travel/flights?"))
        sessionStorage.setItem("searchFallback", url);
      sessionStorage.setItem("searchError", message);
      navigate("/?" + query, true);
    }
    async function load() {
      try {
        const response = await fetch("/api/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(30000),
          ]),
          body: JSON.stringify({
            ...trip,
            cache: true,
            searchUrl: location.pathname + location.search,
            fresh: params.has("fresh"),
          }),
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !data.fares?.length)
          return failed(
            data.error || "No flights found. Try changing your search.",
            data.url,
          );
        if (params.has("fresh")) {
          params.delete("fresh");
          history.replaceState(null, "", "/results?" + params + location.hash);
        }

        setResult({
          ...trip,
          ...data,
          checkedAt: new Date(
            Date.now() - (data.cachedSeconds || 0) * 1000,
          ).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
          dateLabel: [display(parseDay("depart")), display(parseDay("back"))]
            .filter(Boolean)
            .join(" – "),
        });
      } catch {
        return failed("Search failed. Check your connection and try again.");
      }
      setBusy(false);
    }
    load();
    return () => controller.abort();
  }, []);
  return (
    <>
      <button
        className="skipContent"
        onClick={() => document.getElementById("content").focus()}
      >
        Skip to content
      </button>
      <header className="appHeader">
        <nav aria-label="Main">
          <a className="brand" href="/" aria-label="Flight Tracker home">
            <Plane size={21} />
            <span>Flight Tracker</span>
          </a>
          <div className="navLinks">
            <button
              aria-current={!watching && !profilePage ? "page" : undefined}
              onClick={() => {
                if (profilePage || (resultsPage && !watching)) {
                  navigate(resultsPage ? "/" + location.search : "/");
                  return;
                }
                history.replaceState(
                  null,
                  "",
                  location.pathname + location.search,
                );
                window.scrollTo(0, 0);
                setWatching(false);
              }}
            >
              <Search size={15} />
              Search
            </button>
            <button
              aria-current={watching ? "page" : undefined}
              onClick={() => {
                if (!user) {
                  open("watching");
                  return;
                }
                refresh();
                if (!watching)
                  history.pushState(
                    null,
                    "",
                    location.pathname + location.search + "#watching",
                  );
                window.scrollTo(0, 0);
                setWatching(true);
              }}
            >
              <Eye size={16} />
              Watching{" "}
              {activeCount > 0 && (
                <span className="watchCount">{activeCount}</span>
              )}
            </button>
          </div>
          <div className="navTools">
            <Theme />
            <AccountButton active={profilePage && !watching} />
          </div>
        </nav>
      </header>
      <main id="content" tabIndex={-1}>
        {toast && !watching && (
          <div className="searchToast" role="alert">
            <span>
              {toast}
              {fallbackUrl && (
                <a href={fallbackUrl} target="_blank" rel="noreferrer">
                  Open this search on Google Flights
                </a>
              )}
            </span>
            <button aria-label="Dismiss error" onClick={() => setToast(null)}>
              ×
            </button>
          </div>
        )}
        <div hidden={watching}>
          {profilePage && <Profile airports={airports} />}
          {!resultsPage && !profilePage && (
            <>
              <SearchHelp
                first={!params.has("origin") && (!user || rows?.length === 0)}
                canReset={params.has("origin")}
              />
              {user && <Recent key={user.id} />}
              <SearchForm trip={defaults} {...{ airports, airportError }} />
            </>
          )}
          {resultsPage && (
            <>
              <div className="toolbar">
                <a href={"/" + location.search}>← Back to search</a>
                {result.fares && (
                  <div className="fareRefresh">
                    <small>Checked {result.checkedAt}</small>
                    <button
                      title="Refresh fares"
                      onClick={() => {
                        const url = new URL(location.href);
                        url.searchParams.set("fresh", "1");
                        navigate(url, true);
                      }}
                    >
                      <RefreshCw size={14} />
                      Refresh
                    </button>
                  </div>
                )}
              </div>
              {busy ? (
                <Skeleton trip={trip} />
              ) : (
                <Results
                  rows={rows}
                  refresh={refresh}
                  result={result}
                  editor={(target) => (
                    <SearchForm
                      trip={{ ...trip, target }}
                      {...{ airports, airportError }}
                      editing
                    />
                  )}
                />
              )}
            </>
          )}
        </div>
        {watching && (
          <Watchlist airports={airports} rows={rows} refresh={refresh} />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <Accounts>
    <Router />
  </Accounts>,
);
