import { useState, useEffect } from "react";
import { useAccount, send } from "./Account";

export default function EmailSettings({ watch, refresh }) {
  const { user } = useAccount();
  const [settings, setSettings] = useState(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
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
  if (!settings) return <small>{error || "Loading email settings…"}</small>;
  const rule = watch?.mail || settings.defaults;
  async function save(values) {
    const next = await send("alerts", { ...values, watch: watch?.id || 0 });
    setSettings(next);
    await refresh();
    setNotice("Email settings saved.");
  }
  function submit(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const percent = data.get("percent");
    act(() =>
      save({
        hours: Number(data.get("hours")),
        crossing: data.has("crossing"),
        percent: percent === "" ? null : Number(percent),
        ...(!watch && { pause: data.has("pause") }),
      }),
    );
  }
  return (
    <section className="emailPrefs">
      <b>{watch ? "Email for this watch" : "Email updates"}</b>
      <small>
        {user.email} · {settings.verified ? "Verified" : "Not verified"}
        {settings.paused ? " · All email paused" : ""}
      </small>
      {!settings.available ? (
        <p>
          {user.owner
            ? "Add your SMTP settings to mail.toml to enable sending. You can save preferences now."
            : "The owner hasn’t configured email yet. You can save preferences now."}
        </p>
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
              {sent ? "Resend code" : "Send verification code"}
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
        onSubmit={submit}
        key={JSON.stringify([rule, watch?.mail, settings.paused])}
      >
        <div className="mailFields">
          <label>
            Scheduled updates
            <select name="hours" defaultValue={rule.hours}>
              <option value="0">No scheduled email</option>
              <option value="6">Every fare check</option>
              <option value="24">Daily</option>
              <option value="168">Weekly</option>
            </select>
          </label>
          <label>
            Price drop (%)
            <input
              name="percent"
              type="number"
              min="0"
              max="100"
              placeholder="Off"
              defaultValue={rule.percent ?? ""}
            />
          </label>
        </div>
        <label>
          <input
            type="checkbox"
            name="crossing"
            defaultChecked={rule.crossing}
          />{" "}
          Email when the fare reaches or falls below{" "}
          {watch?.target ? "$" + watch.target : "the watch target"}
        </label>
        <small>
          Special alerts go out when a check finds a new target crossing or a
          qualifying drop since the previous successful check. Enter 0 for any
          drop or leave blank to disable drop alerts. Checks run every six
          hours.
        </small>
        {!watch && (
          <label>
            <input
              type="checkbox"
              name="pause"
              defaultChecked={settings.paused}
            />{" "}
            Pause all email, including custom watches
          </label>
        )}
        <div className="mailButtons">
          <button className="watchButton" disabled={busy}>
            Save {watch ? "watch" : "defaults"}
          </button>
          {watch?.mail && (
            <button
              disabled={busy}
              type="button"
              onClick={() => act(() => save({ inherit: true }))}
            >
              Use account defaults
            </button>
          )}
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <small role="status">{notice}</small>}
    </section>
  );
}
