import { navigate } from "./navigation";
import EmailSettings from "./EmailSettings";
import Airport from "./Airport";
import { createContext, useContext, useRef, useState, useEffect } from "react";
import {
  Bell,
  KeyRound,
  SlidersHorizontal,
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
  const [intent, setIntent] = useState("");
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
  function open(reason) {
    if (user) {
      navigate("/profile");
      return;
    }
    setIntent(typeof reason === "string" ? reason : "");
    setMode(setup ? "register" : "login");
    dialog.current.showModal();
  }
  return (
    <Account.Provider
      value={{
        user,
        open,
        updateUser: (fields) =>
          setSession((prev) => ({
            ...prev,
            user: { ...prev.user, ...fields },
          })),
      }}
    >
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
            {...{ user, setup, mode, setMode, email, setEmail, intent }}
            close={() => dialog.current.close()}
          />
        )}
      </dialog>
    </Account.Provider>
  );
}
export function AccountButton({ active }) {
  const { user, open } = useAccount();
  return (
    <button
      className="accountButton"
      aria-current={active && user ? "page" : undefined}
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
  if (!user)
    return (
      <section className="card emptyState">
        <h1>Profile</h1>
        <button onClick={open}>Sign in to manage your profile</button>
      </section>
    );
  return (
    <section className="profileWorkspace account">
      <AccountPanel key={mode} {...{ user, mode, setMode, airports }} />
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
  intent,
}) {
  const { updateUser } = useAccount();
  const [saved, setSaved] = useState(false);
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
        updateUser(fields);
        setSaved(true);
        return;
      } else await send(mode, fields);
      if (intent === "watching") history.replaceState(null, "", "/#watching");
      if (intent === "watch")
        history.replaceState({ resumeWatch: true }, "", location.href);
      finish();
    });
  }
  const title = {
    register: setup ? "Set up your tracker" : "Create account",
    login: "Sign in",
    settings: "Your profile",
    password: "Change password",
  }[mode];
  const form = (
    <form onSubmit={submit} onChange={() => setSaved(false)}>
      {mode === "settings" ? (
        <>
          <Airport
            label="Home airport"
            value={airport}
            onChange={setAirport}
            airports={airports}
            required={false}
          />
          <div className="defaultPair">
            <label>
              Max stops
              <select name="maxStops" defaultValue={user.maxStops ?? ""}>
                <option value="">Any</option>
                <option value="0">Nonstop</option>
                <option value="1">1 stop</option>
                <option value="2">2 stops</option>
                <option value="3">3 stops</option>
              </select>
            </label>
            <label>
              Cabin
              <select name="cabin" defaultValue={user.cabin}>
                <option value="economy">Economy</option>
                <option value="premium-economy">Premium economy</option>
                <option value="business">Business</option>
                <option value="first">First</option>
              </select>
            </label>
          </div>
          <label>
            Appearance
            <select key={user.theme} name="theme" defaultValue={user.theme}>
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
            ? saved
              ? "Saved"
              : "Save preferences"
            : title}
      </button>
    </form>
  );
  const notifications =
    new URLSearchParams(location.search).get("section") === "notifications";
  const alert = error && <p role="alert">{error}</p>;
  if (user)
    return (
      <>
        <div className="profileHeading">
          <div className="profileAvatar">{user.email[0].toUpperCase()}</div>
          <div>
            <h1>My account</h1>
            <small>{user.email}</small>
          </div>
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
        </div>
        <div className="profileGrid">
          <section className="card">
            {mode === "settings" ? (
              <nav className="accountSections" aria-label="Account preferences">
                <a
                  href="/profile"
                  aria-current={!notifications ? "page" : undefined}
                >
                  <SlidersHorizontal size={16} />
                  Search defaults
                </a>
                <a
                  href="/profile?section=notifications"
                  aria-current={notifications ? "page" : undefined}
                >
                  <Bell size={16} />
                  Notifications
                </a>
              </nav>
            ) : (
              <h2>
                <KeyRound size={18} />
                {title}
              </h2>
            )}
            {mode === "settings" && notifications ? (
              <div className="dashboard accountMail">
                <EmailSettings />
              </div>
            ) : (
              form
            )}
            {alert}
          </section>
          <aside>
            <section className="card">
              <h2>
                <KeyRound size={18} />
                Account settings
              </h2>
              <button
                disabled={busy}
                onClick={() =>
                  setMode(mode === "settings" ? "password" : "settings")
                }
              >
                {mode === "settings"
                  ? "Change password"
                  : "Back to preferences"}
              </button>
            </section>
            {user.owner && (
              <section className="card">
                <h2>
                  <UserPlus size={18} />
                  Invite someone
                </h2>
                <InviteForm />
              </section>
            )}
          </aside>
        </div>
      </>
    );
  return (
    <>
      <div className="dialogTitle">
        <h2 id="account-title">{title}</h2>
      </div>
      <small>
        {setup
          ? "Use the local owner code to claim the existing watches and price history."
          : intent === "watch"
            ? "Sign in to watch this search. Your filters will be kept."
            : intent === "watching"
              ? "Sign in to see tracked fares and manage alerts."
              : "Access your watched trips and email preferences."}
      </small>
      {form}
      {alert}
      <div className="accountLinks">
        {!setup && (
          <small>
            New here? Open your invitation email to create an account.
          </small>
        )}
        <button onClick={close}>Continue as guest</button>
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
    document.title = "Account access | Flight Tracker";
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
              <>
                <small>
                  Joining for the first time? Ask the owner for a new
                  invitation.
                </small>
                <button className="forgotLink" onClick={() => setRecover(true)}>
                  Request a new password reset link
                </button>
              </>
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
          Email address
          <input
            type="email"
            name="email"
            required
            maxLength={254}
            placeholder="name@example.com"
          />
        </label>
        <small>
          The link expires in seven days. Resending replaces the previous link.
        </small>
        <button disabled={busy}>{busy ? "Sending…" : "Send invitation"}</button>
        {error && <p role="alert">{error}</p>}
        {notice && <small role="status">{notice}</small>}
      </form>
    </div>
  );
}
