import { createContext, useContext, useState, useEffect } from "react";
import { useAccount, send } from "./Account";

import { CalendarClock, TrendingDown, Target } from "lucide-react";
const Notifications = createContext(null);
export function NotificationProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/alerts")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setSettings)
      .catch(() => setError("Couldn’t load email settings."));
  }, []);
  return (
    <Notifications.Provider value={{ settings, setSettings, loadError: error }}>
      {children}
    </Notifications.Provider>
  );
}
export default function EmailSettings({ watch, refresh }) {
  const { user } = useAccount();
  const { settings, setSettings, loadError } = useContext(Notifications);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function act(task) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!settings) return <small>{loadError || "Loading notifications…"}</small>;
  const rule = watch?.mail || settings.defaults;
  async function save(values) {
    const next = await send("alerts", { ...values, watch: watch?.id || 0 });
    setSettings(next);
    await refresh();
    setNotice("Saved");
  }
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const percent = data.get("percent");
    act(() =>
      save({
        hours: Number(data.get("hours")),
        crossing: data.has("crossing"),
        percent:
          percent === "custom"
            ? Number(data.get("threshold"))
            : percent === ""
              ? null
              : Number(percent),
        ...(!watch && { pause: data.has("pause") }),
      }),
    );
  }
  return (
    <section className="emailPrefs">
      <div className="mailRecipient">
        <strong>{watch ? "This watch" : "Email notifications"}</strong>
        <small>{user.email}</small>
      </div>
      {watch && settings.paused && <p>All notifications are paused.</p>}
      {!settings.available ? (
        <p>Email delivery is unavailable.</p>
      ) : (
        !settings.verified && (
          <>
            <button
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await send("alerts/verify");
                  setSent(true);
                  setNotice(
                    "Check your inbox. The code expires in 10 minutes.",
                  );
                })
              }
            >
              {sent ? "Resend code" : "Verify email"}
            </button>
            {sent && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = new FormData(e.currentTarget).get("code");
                  act(async () => {
                    await send("alerts/verify", { code });
                    setSettings({ ...settings, verified: true });
                    setNotice("Email verified.");
                  });
                }}
              >
                <label>
                  Email code
                  <input
                    name="code"
                    required
                    inputMode="numeric"
                    pattern="[0-9]{8}"
                    autoComplete="one-time-code"
                  />
                </label>
                <button disabled={busy}>Verify</button>
              </form>
            )}
          </>
        )
      )}
      <form
        onChange={() => setNotice("")}
        onSubmit={submit}
        key={JSON.stringify([rule, watch?.mail, settings.paused])}
      >
        <fieldset disabled={busy}>
          <label className="mailRow">
            <CalendarClock size={17} />
            Scheduled updates
            <select name="hours" defaultValue={rule.hours}>
              <option value="0">Off</option>
              <option value="6">Every 6 hours</option>
              <option value="24">Daily</option>
              <option value="168">Weekly</option>
            </select>
          </label>
          <DropRule percent={rule.percent} />
          <label className="mailRow">
            <Target size={17} />
            {watch?.target ? "At or below $" + watch.target : "Target reached"}
            <input
              role="switch"
              type="checkbox"
              name="crossing"
              defaultChecked={rule.crossing}
            />
          </label>
          {!watch && (
            <label className="mailRow">
              Pause all notifications
              <input
                role="switch"
                type="checkbox"
                name="pause"
                defaultChecked={settings.paused}
              />
            </label>
          )}
        </fieldset>
        <div className="mailButtons">
          <button className="watchButton" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          {watch?.mail && (
            <button
              disabled={busy}
              type="button"
              onClick={() => act(() => save({ inherit: true }))}
            >
              Reset to defaults
            </button>
          )}
          {notice && <small role="status">{notice}</small>}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function DropRule({ percent }) {
  const choices = [0, 5, 10, 15, 20];
  const [value, setValue] = useState(
    percent == null
      ? ""
      : choices.includes(percent)
        ? String(percent)
        : "custom",
  );
  return (
    <>
      <label className="mailRow">
        <TrendingDown size={17} />
        Price drops
        <select
          name="percent"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="">Off</option>
          {choices.map((n) => (
            <option key={n} value={n}>
              {n ? n + "% or more" : "Any drop"}
            </option>
          ))}
          <option value="custom">Custom</option>
        </select>
      </label>
      {value === "custom" && (
        <label className="mailRow">
          Minimum drop (%)
          <input
            name="threshold"
            type="number"
            required
            min="1"
            max="100"
            defaultValue={percent || ""}
          />
        </label>
      )}
    </>
  );
}
