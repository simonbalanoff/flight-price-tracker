import { createContext, useContext, useState, useEffect } from "react";
import { useAccount, send } from "./Account";

import { Bell, CalendarClock, TrendingDown, Target } from "lucide-react";
const Notifications = createContext(null);
export function NotificationProvider({ children }) {
  const { user } = useAccount();
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!user) return;
    setError("");
    fetch("/api/alerts")
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setSettings)
      .catch(() => setError("Couldn’t load email settings."));
  }, [user?.id, attempt]);
  return (
    <Notifications.Provider
      value={{
        settings,
        setSettings,
        loadError: error,
        retry: () => retry((n) => n + 1),
      }}
    >
      {children}
    </Notifications.Provider>
  );
}
export function useNotificationStatus(watch) {
  const { settings, loadError } = useContext(Notifications);
  if (watch.status === "ended") return "Off";
  if (!settings) return loadError ? "Unknown" : "Loading";
  if (!settings.available) return "Unavailable";
  if (!settings.verified) return "Verify email";
  if (settings.paused) return "Paused";
  const rule = watch.mail || settings.defaults;
  if (rule?.hours || rule?.percent != null || (rule?.crossing && watch.target))
    return "On";
  if (rule?.crossing) return "Set a target";
  return "Off";
}

function describe(rule) {
  const labels = [
    { 6: "Every 6 hours", 24: "Daily", 168: "Weekly" }[rule.hours],
    rule.percent === 0
      ? "Any price drop"
      : rule.percent
        ? "Drops of " + rule.percent + "% or more"
        : null,
    rule.crossing && "Target reached",
  ].filter(Boolean);
  return labels.join(" · ") || "No default alerts selected.";
}

function muted(rule) {
  return rule && !rule.hours && !rule.crossing && rule.percent == null;
}

export default function EmailSettings({ watch, refresh }) {
  const { settings, setSettings, loadError, retry } = useContext(Notifications);
  const [choice, setChoice] = useState(null);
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
  if (!settings)
    return loadError ? (
      <div className="inlineError" role="alert">
        {loadError}
        <button type="button" onClick={retry}>
          Try again
        </button>
      </div>
    ) : (
      <small role="status">Loading notifications…</small>
    );
  const mode =
    choice ??
    (!watch?.mail ? "defaults" : muted(watch.mail) ? "mute" : "custom");
  const rule =
    watch?.mail && !muted(watch.mail) ? watch.mail : settings.defaults;
  async function save(values) {
    const next = await send("alerts", { ...values, watch: watch?.id || 0 });
    setSettings(next);
    await refresh?.();
    setChoice(null);
    setNotice("Saved");
  }
  function submit(e) {
    e.preventDefault();
    if (watch && mode === "defaults") return act(() => save({ inherit: true }));
    if (watch && mode === "mute")
      return act(() => save({ hours: 0, crossing: false, percent: null }));
    const data = new FormData(e.currentTarget);
    const percent = data.get("percent");
    if (
      watch &&
      !Number(data.get("hours")) &&
      !data.has("crossing") &&
      percent === ""
    ) {
      setError("Choose an alert or select Mute this watch.");
      return;
    }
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
        ...(!watch && { pause: !data.has("enabled") }),
      }),
    );
  }
  return (
    <section className="emailPrefs">
      {!watch && (
        <small className="mailScope">
          Turning email off pauses alerts for every watch. Tracking continues.
        </small>
      )}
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
        onChange={() => {
          setNotice("");
          setError("");
        }}
        onSubmit={submit}
        key={JSON.stringify([rule, watch?.mail, settings.paused])}
      >
        <fieldset disabled={busy}>
          {watch ? (
            <>
              <label className="mailRow mailMode">
                <Bell size={17} />
                Notifications
                <select
                  value={mode}
                  onChange={(e) => setChoice(e.target.value)}
                >
                  <option value="defaults">Use account defaults</option>
                  <option value="custom">Custom notifications</option>
                  <option value="mute">Mute this watch</option>
                </select>
              </label>
              {mode === "defaults" && (
                <small className="mailSummary">
                  {describe(settings.defaults)}
                </small>
              )}
              {mode === "mute" && (
                <small className="mailSummary">
                  Price tracking continues without emails.
                </small>
              )}
            </>
          ) : (
            <label className="mailRow">
              <Bell size={17} />
              Email notifications
              <input
                role="switch"
                type="checkbox"
                name="enabled"
                defaultChecked={!settings.paused}
              />
            </label>
          )}
          {(!watch || mode === "custom") && (
            <>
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
                {watch?.target
                  ? "At or below $" + watch.target
                  : watch
                    ? "Target reached (set a target first)"
                    : "Target reached"}
                <input
                  role="switch"
                  type="checkbox"
                  name="crossing"
                  defaultChecked={rule.crossing}
                />
              </label>
            </>
          )}
        </fieldset>
        <div className="mailButtons">
          <button className="watchButton" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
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
