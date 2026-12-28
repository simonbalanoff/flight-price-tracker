import Airport from "./Airport";
import { createContext, useContext, useRef, useState, useEffect } from "react";
import { UserRound, LogOut, X, Copy, UserPlus } from "lucide-react";
import "./account.css";

const channel = window.BroadcastChannel
  ? new BroadcastChannel("account-change")
  : null;
const Account = createContext(null);
export const useAccount = () => useContext(Account);
export async function send(path, body = {}, method = "POST") {
  const res = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Please try again.");
  return data;
}
function finish(logout = false) {
  channel?.postMessage("changed");
  if (logout) location.replace("/");
  else location.reload();
}

export function Accounts({ children }) {
  const [session, setSession] = useState(null);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState("closed");
  const dialog = useRef(null);
  useEffect(() => {
    fetch("/api/session")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setSession)
      .catch(() => setError(true));
    if (channel) channel.onmessage = () => location.replace("/");
    function restored(event) {
      if (event.persisted) location.reload();
    }
    window.addEventListener("pageshow", restored);
    return () => {
      if (channel) channel.onmessage = null;
      window.removeEventListener("pageshow", restored);
    };
  }, []);
  if (error)
    return (
      <main>
        <p role="alert">Couldn’t connect to Flight Tracker.</p>
        <button onClick={() => location.reload()}>Try again</button>
      </main>
    );
  if (!session) return <main role="status">Loading Flight Tracker…</main>;
  const { user, setup } = session;
  function open() {
    if (user) {
      location.assign("/profile");
      return;
    }
    setMode(setup ? "register" : "login");
    dialog.current.showModal();
  }
  return (
    <Account.Provider value={{ user, open }}>
      {children}
      <dialog
        className="account"
        ref={dialog}
        aria-labelledby="account-title"
        onClose={() => setMode("closed")}
      >
        {mode !== "closed" && (
          <AccountPanel
            key={mode}
            {...{ user, setup, mode, setMode }}
            close={() => dialog.current.close()}
          />
        )}
      </dialog>
    </Account.Provider>
  );
}
export function AccountButton() {
  const { user, open } = useAccount();
  return (
    <button
      className="accountButton"
      onClick={open}
      aria-label={user ? "Account settings" : "Sign in"}
      title={user?.email || "Sign in"}
    >
      {user ? (
        <span>{user.email[0].toUpperCase()}</span>
      ) : (
        <>
          <UserRound size={16} />
          Sign in
        </>
      )}
    </button>
  );
}
export function Profile({ airports }) {
  const { user, open } = useAccount();
  const [mode, setMode] = useState("settings");
  const [saved] = useState(() => sessionStorage.getItem("profileSaved"));
  useEffect(() => {
    sessionStorage.removeItem("profileSaved");
  }, []);
  if (!user)
    return (
      <section className="card emptyState">
        <h1>Profile</h1>
        <button onClick={open}>Sign in to manage your profile</button>
      </section>
    );
  return (
    <section className="profilePage">
      <a href="/">← Back to search</a>
      {saved && <p role="status">Preferences saved.</p>}
      <div className="card account">
        <AccountPanel key={mode} {...{ user, mode, setMode, airports }} />
      </div>
    </section>
  );
}
function AccountPanel({ user, setup, mode, setMode, close, airports }) {
  const [airport, setAirport] = useState(user?.origin || "");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const register = mode === "register";
  async function act(fn) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    act(async () => {
      if (mode === "settings") {
        fields.origin = airport.split(" · ")[0].trim().toUpperCase();
        fields.maxStops =
          fields.maxStops === "" ? null : Number(fields.maxStops);
        await send("preferences", fields, "PATCH");
        sessionStorage.setItem("profileSaved", "1");
        location.reload();
        return;
      } else await send(mode, fields);
      finish();
    });
  }
  const title = {
    register: setup ? "Set up your tracker" : "Create account",
    login: "Sign in",
    settings: "Your profile",
    password: "Change password",
  }[mode];
  return (
    <>
      <div className="dialogTitle">
        {user ? <h1>{title}</h1> : <h2 id="account-title">{title}</h2>}
        {close && (
          <button aria-label="Close" onClick={close}>
            <X size={18} />
          </button>
        )}
      </div>
      <small>
        {user?.email ||
          (setup
            ? "Use the local owner code to claim the existing watches and price history."
            : "Sign in to keep watches and preferences across devices.")}
      </small>
      <form onSubmit={submit}>
        {mode === "settings" ? (
          <>
            <Airport
              label="Home airport"
              value={airport}
              onChange={setAirport}
              airports={airports}
              required={false}
            />
            <label>
              Default max stops
              <select name="maxStops" defaultValue={user.maxStops ?? ""}>
                <option value="">Any</option>
                <option value="0">Nonstop</option>
                <option value="1">1 stop</option>
                <option value="2">2 stops</option>
                <option value="3">3 stops</option>
              </select>
            </label>
            <label>
              Default cabin
              <select name="cabin" defaultValue={user.cabin}>
                <option value="economy">Economy</option>
                <option value="premium-economy">Premium economy</option>
                <option value="business">Business</option>
                <option value="first">First</option>
              </select>
            </label>
            <label>
              Appearance
              <select
                name="theme"
                defaultValue={
                  document.documentElement.dataset.preference || user.theme
                }
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
          </>
        ) : (
          <>
            {register && (
              <>
                <label>
                  {setup ? "Owner code" : "Invitation code"}
                  <input
                    name="code"
                    required
                    autoComplete="off"
                    spellCheck="false"
                  />
                </label>
                {setup && (
                  <small>
                    Run this in the project folder for a 30-minute code.
                    <code>.venv/bin/python -m flask --app app owner-code</code>
                  </small>
                )}
              </>
            )}
            {user ? (
              <label>
                Current password
                <input
                  type="password"
                  required
                  name="current"
                  autoComplete="current-password"
                />
              </label>
            ) : (
              <label>
                Email
                <input
                  type="email"
                  required
                  autoComplete="username"
                  name="email"
                  maxLength={254}
                />
              </label>
            )}
            <label>
              {user ? "New password" : "Password"}
              <input
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={11}
                maxLength={256}
                name="password"
                required
              />
            </label>
            {mode !== "login" && (
              <small>
                Use at least 11 characters.
                {user ? " Other devices will be signed out." : ""}
              </small>
            )}
          </>
        )}
        <button className="watchButton" disabled={busy}>
          {busy ? "Saving…" : mode === "settings" ? "Save preferences" : title}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {mode === "settings" && user.owner && (
        <div className="invites">
          <button
            disabled={busy}
            onClick={() =>
              act(async () => {
                setCode((await send("invitations")).code);
                setCopied(false);
              })
            }
          >
            <UserPlus size={16} />
            Create invitation
          </button>
          {code && (
            <>
              <small>
                Share privately. This code works once within seven days.
              </small>
              <code>{code}</code>
              <button
                onClick={() =>
                  act(async () => {
                    await navigator.clipboard.writeText(code);
                    setCopied(true);
                  })
                }
              >
                <Copy size={14} />
                {copied ? "Copied" : "Copy code"}
              </button>
            </>
          )}
        </div>
      )}
      <div className="accountLinks">
        {user ? (
          <>
            <button
              onClick={() =>
                setMode(mode === "settings" ? "password" : "settings")
              }
            >
              {mode === "settings" ? "Change password" : "Back to account"}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await send("logout");
                  finish(true);
                })
              }
            >
              <LogOut size={15} />
              Sign out
            </button>
          </>
        ) : (
          <>
            {!setup && (
              <button onClick={() => setMode(register ? "login" : "register")}>
                {register
                  ? "Already registered? Sign in"
                  : "I have an invitation"}
              </button>
            )}
            <button onClick={close}>Continue as guest</button>
          </>
        )}
      </div>
    </>
  );
}
