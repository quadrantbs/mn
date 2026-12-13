import React, { useState, useEffect } from "react";
import { Bell, X } from "lucide-react";
import { Dialog } from "./dialogs";
import { today } from "./ledger";
import {
  reminders,
  preferences,
  persist,
  publicKey,
  supported,
  configurePush,
} from "./notifications";

export function Alerts({ data, account, store, proposal, clearProposal }) {
  const owner = account?.id;
  const [prefs, update] = useState(() => preferences(owner));
  const [draft, edit] = useState(null);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [now, tick] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => {
      tick(new Date());
      update(preferences(owner));
    };
    const timer = setInterval(() => tick(new Date()), 15000);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [owner]);
  useEffect(() => {
    if (!proposal) return;
    edit({ ...preferences(owner), ...proposal });
    warn("");
  }, [owner, proposal]);
  function dismiss() {
    edit(null);
    if (proposal) clearProposal();
  }
  function saveLocal(value) {
    persist(owner, value);
    update(value);
  }
  async function save(e) {
    e.preventDefault();
    wait(true);
    warn("");
    try {
      const next = { ...draft, push: draft.push && (draft.daily || draft.budget) };
      if (next.monthly && (!next.label?.trim() || !Number(next.day || 1)))
        throw Error("Check the reminder.");
      if (
        next.monthly &&
        ["monthly", "day", "label", "monthlyTime"].some((k) => prefs[k] !== next[k])
      )
        next.monthlyVersion = Date.now();
      await configurePush(store, next, prefs);
      saveLocal(next);
      dismiss();
    } catch (err) {
      warn(
        err.message?.startsWith("Notifications are blocked")
          ? err.message
          : "Could not save alerts. Check permissions and connectivity, then try again."
      );
    } finally {
      wait(false);
    }
  }
  const events = reminders(data, prefs, today(), now.toTimeString().slice(0, 5)).filter(
    (event) => !prefs.dismissed?.includes(event.id)
  );
  const change = (patch) => edit({ ...draft, ...patch });
  return (
    <>
      <button
        aria-label="Notifications"
        title="Notifications"
        className="alerts-trigger"
        onClick={() => {
          edit(prefs);
          warn("");
        }}
      >
        <Bell />
        {events.length > 0 && <b>{events.length}</b>}
      </button>
      {events.map((event) => (
        <div key={event.id} className="notice" role="status">
          <Bell />
          <span>{event.message}</span>
          <button
            aria-label="Dismiss alert"
            onClick={() => {
              const value = {
                ...prefs,
                dismissed: [...(prefs.dismissed || []).slice(-39), event.id],
              };
              try {
                saveLocal(value);
              } catch {
                update(value);
              }
            }}
          >
            <X />
          </button>
        </div>
      ))}
      {draft && (
        <Dialog title="Notifications" busy={busy} close={dismiss}>
          <form onSubmit={save} className="alerts-form">
            <p>Choose what to see in this ledger on this device.</p>
            <label className="inline">
              <input
                type="checkbox"
                checked={draft.daily}
                onChange={(e) => change({ daily: e.target.checked })}
              />
              Daily reminder
            </label>
            {draft.daily && (
              <label>
                Local time
                <input
                  type="time"
                  required
                  value={draft.time}
                  onChange={(e) => change({ time: e.target.value })}
                />
              </label>
            )}
            <label className="inline">
              <input
                type="checkbox"
                checked={draft.budget}
                onChange={(e) => change({ budget: e.target.checked })}
              />
              Budget alerts at 80% and 100%
            </label>
            <label className="inline">
              <input
                type="checkbox"
                checked={!!draft.monthly}
                onChange={(e) => change({ monthly: e.target.checked })}
              />
              Monthly reminder · In app only
            </label>
            {draft.monthly && (
              <>
                <label>
                  Reminder
                  <input
                    required
                    value={draft.label || ""}
                    onChange={(e) => change({ label: e.target.value })}
                    maxLength={100}
                  />
                </label>
                <div className="fields">
                  <label>
                    Day of month
                    <input
                      required
                      type="number"
                      min="1"
                      max="31"
                      value={draft.day ?? 1}
                      onChange={(e) => change({ day: e.target.value })}
                    />
                  </label>
                  <label>
                    Reminder time
                    <input
                      required
                      type="time"
                      value={draft.monthlyTime || "20:00"}
                      onChange={(e) => change({ monthlyTime: e.target.value })}
                    />
                  </label>
                </div>
                <small>
                  Replaces this device’s monthly reminder. Shorter months use the last day.
                </small>
              </>
            )}
            <div className="tip">
              <label className="inline">
                <input
                  type="checkbox"
                  checked={draft.push}
                  disabled={
                    !draft.push &&
                    (!owner || !publicKey || !supported() || !(draft.budget || draft.daily))
                  }
                  onChange={(e) => change({ push: e.target.checked })}
                />
                Web Push
              </label>
              <small>
                {!owner
                  ? "Sign in to receive alerts when the app is closed."
                  : !publicKey
                    ? "Push delivery is not configured here. In-app alerts still work."
                    : !supported()
                      ? "Use a browser with Web Push support."
                      : "Get alerts even when the app is closed. Your push provider receives an encrypted alert without amounts. Turn off to unsubscribe."}
              </small>
            </div>
            {error && <p role="alert">{error}</p>}
            <button disabled={busy} className="primary">
              Save notifications
            </button>
          </form>
        </Dialog>
      )}
    </>
  );
}
