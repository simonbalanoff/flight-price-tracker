import Airport from "./Airport";
import { createContext, useContext, useRef, useState, useEffect } from "react";
import {
  UserRound,
  LogOut,
  X,
  UserPlus,
  Plane,
  Eye,
  EyeOff,
  Check,
} from "lucide-react";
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
  return location.pathname === "/account" ? (
    <EmailLink />
  ) : (
    <Session>{children}</Session>
  );
}
function Session({ children }) {
  const [session, setSession] = useState(null);
  const [error, setError] = useState(false);
  const [mode, setMode] = useState("closed");
  const dialog = useRef(null);
  const [email, setEmail] = useState("");
  useEffect(() => {
    if (mode !== "closed") dialog.current?.querySelector("input")?.focus();
  }, [mode]);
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
        className="account access"
        ref={dialog}
        aria-labelledby="account-title"
        onClose={() => {
          setMode("closed");
          setEmail("");
        }}
      >
        {mode !== "closed" && (
          <div className="accessBrand">
            <Plane size={19} />
            Flight Tracker
            <button aria-label="Close" onClick={() => dialog.current.close()}>
              <X size={18} />
            </button>
          </div>
        )}
        {mode !== "closed" && (
          <AccountPanel
            key={mode}
            {...{ user, setup, mode, setMode, email, setEmail }}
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
function PasswordField({ label, name = "password", current = false }) {
  const [shown, reveal] = useState(false);
  const id = "field-" + name;
  return (
    <div className="passwordField">
      <label htmlFor={id}>{label}</label>
      <div>
        <input
          id={id}
          name={name}
          type={shown ? "text" : "password"}
          required
          minLength={11}
          maxLength={256}
          autoComplete={current ? "current-password" : "new-password"}
          onInput={(e) => {
            const { password, confirm } = e.currentTarget.form.elements;
            if (confirm)
              confirm.setCustomValidity(
                confirm.value && password.value !== confirm.value
                  ? "Passwords don’t match."
                  : "",
              );
          }}
        />
        <button
          type="button"
          aria-label={(shown ? "Hide " : "Show ") + label.toLowerCase()}
          onClick={() => reveal(!shown)}
        >
          {shown ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}
function NewPassword() {
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState("");
  return (
    <div
      className="newPassword"
      onInput={(e) => {
        if (e.target.name === "password") setValue(e.target.value);
        else setConfirm(e.target.value);
      }}
    >
      <PasswordField label="New password" />
      <small className={value.length >= 11 ? "valid" : ""}>
        {value.length >= 11 && <Check size={14} />}At least 11 characters
      </small>
      <PasswordField label="Confirm password" name="confirm" />
      {confirm && (
        <small
          aria-live="polite"
          className={value === confirm ? "valid" : "mismatch"}
        >
          {value === confirm ? "Passwords match" : "Passwords don’t match yet"}
        </small>
      )}
    </div>
  );
}
function AccountPanel({
  user,
  setup,
  mode,
  setMode,
  close,
  airports,
  email,
  setEmail,
}) {
  const [airport, setAirport] = useState(user?.origin || "");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (mode === "forgot")
    return (
      <Recovery
        email={email}
        setEmail={setEmail}
        back={() => setMode("login")}
      />
    );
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
      </div>
      <small>
        {user?.email ||
          (setup
            ? "Use the local owner code to claim the existing watches and price history."
            : "Access your saved flights and email preferences.")}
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
              <PasswordField name="current" label="Current password" current />
            ) : (
              <label>
                Email
                <input
                  type="email"
                  required
                  autoComplete="username"
                  name="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  maxLength={254}
                />
              </label>
            )}
            {mode === "login" ? (
              <>
                <PasswordField label="Password" current />
                <button
                  className="forgotLink"
                  type="button"
                  onClick={() => setMode("forgot")}
                >
                  Forgot password?
                </button>
              </>
            ) : (
              <NewPassword />
            )}
            {user && <small>Other devices will be signed out.</small>}
          </>
        )}
        <button className="watchButton" disabled={busy}>
          {busy
            ? mode === "login"
              ? "Signing in…"
              : "Saving…"
            : mode === "settings"
              ? "Save preferences"
              : title}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {mode === "settings" && user.owner && <InviteForm />}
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
              <small>
                New here? Open your invitation email to create an account.
              </small>
            )}
            <button onClick={close}>Continue as guest</button>
          </>
        )}
      </div>
    </>
  );
}

function EmailLink() {
  const [token] = useState(
    () => location.hash.slice(1) || history.state?.accountToken,
  );
  const [recover, setRecover] = useState(false);
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (location.hash)
      history.replaceState({ accountToken: token }, "", "/account");
    document.documentElement.dataset.theme =
      localStorage.getItem("guest-theme") ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    if (!token) {
      setError("Open the link in your email to continue.");
      return;
    }
    send("account-link", { token })
      .then(setDetails)
      .catch((e) => setError(e.message));
  }, [token]);
  async function complete(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = fields.get("password");
    if (password !== fields.get("confirm")) {
      setError("Passwords don’t match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await send("account-link", { token, password });
      finish(true);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  const signup = details?.purpose === "invite";
  return (
    <main className="profilePage accessPage">
      <section className="card account access">
        <div className="accessBrand">
          <Plane size={19} />
          Flight Tracker
        </div>
        {recover ? (
          <Recovery
            email={email}
            setEmail={setEmail}
            back={() => setRecover(false)}
          />
        ) : (
          <>
            {details ? (
              <>
                <h1>
                  {signup ? "Create your account" : "Choose a new password"}
                </h1>
                <small>
                  {signup
                    ? "Set a password to start tracking flights."
                    : "Resetting your password signs out your other devices."}
                </small>
                <form onSubmit={complete}>
                  <label>
                    Email
                    <input
                      readOnly
                      type="email"
                      value={details.email}
                      autoComplete="username"
                      name="email"
                    />
                  </label>
                  <NewPassword />
                  <button className="watchButton" disabled={busy}>
                    {busy
                      ? "Saving…"
                      : signup
                        ? "Create account"
                        : "Reset password"}
                  </button>
                </form>
              </>
            ) : (
              !error && <p role="status">Checking your link…</p>
            )}
            {error && <p role="alert">{error}</p>}
            {error && !details && (
              <button className="forgotLink" onClick={() => setRecover(true)}>
                Request a new password reset link
              </button>
            )}
          </>
        )}
        <a href="/">Back to Flight Tracker</a>
      </section>
    </main>
  );
}

function Recovery({ back, email, setEmail }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    const email = new FormData(e.currentTarget).get("email");
    setBusy(true);
    setError("");
    try {
      await send("forgot-password", { email });
      setSent(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2 id="account-title">Reset your password</h2>
      {sent ? (
        <p role="status">
          If {email} has an account, check your inbox for a reset link. It
          expires in 30 minutes.
        </p>
      ) : (
        <form onSubmit={submit}>
          <label>
            Account email
            <input
              name="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              type="email"
              required
            />
          </label>
          <button disabled={busy} className="watchButton">
            {busy ? "Sending…" : "Email reset link"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      <button onClick={back}>
        {location.pathname === "/account" ? "Back" : "Back to sign in"}
      </button>
    </>
  );
}
function InviteForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function invite(event) {
    event.preventDefault();
    const form = event.currentTarget,
      email = new FormData(form).get("email").trim();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await send("invitations", { email });
      setNotice("Invitation sent to " + email + ".");
      form.reset();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="invites">
      <form onSubmit={invite}>
        <label>
          Invite someone by email
          <input
            type="email"
            name="email"
            required
            maxLength={254}
            placeholder="Email address"
          />
        </label>
        <small>
          The link expires in seven days. Resending replaces the previous link.
        </small>
        <button disabled={busy}>
          <UserPlus size={16} />
          {busy ? "Sending…" : "Send invitation"}
        </button>
        {error && <p role="alert">{error}</p>}
        {notice && <small role="status">{notice}</small>}
      </form>
    </div>
  );
}
