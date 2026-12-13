import { summarize } from "./ledger.js";

export const defaults = { daily: false, time: "20:00", budget: false, push: false };
export function reminders(data, prefs, date, time) {
  const result = [],
    month = date.slice(0, 7);
  if (prefs.daily && time >= prefs.time)
    result.push({ id: date + "-daily", message: "Time to log today’s spending." });
  if (prefs.monthly && prefs.label?.trim()) {
    const last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate();
    const day = Math.min(last, Number(prefs.day || 1)),
      current = Number(date.slice(8));
    if (current > day || (current === day && time >= (prefs.monthlyTime || "20:00")))
      result.push({ id: month + "-monthly-" + (prefs.monthlyVersion || 0), message: prefs.label });
  }
  if (prefs.budget && data?.budgets[month]) {
    const percent = (summarize(data.rows, month).expense * 100) / data.budgets[month];
    const level = percent >= 100 ? 100 : percent >= 80 ? 80 : 0;
    if (level)
      result.push({
        id: month + "-" + level,
        message: "You’ve reached " + level + "% of this month’s budget.",
      });
  }
  return result;
}
const key = (owner) => "mn:alerts:" + (owner || "device");
export function preferences(owner) {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(key(owner)) || "{}") };
  } catch {
    return { ...defaults };
  }
}
export function persist(owner, value) {
  localStorage.setItem(key(owner), JSON.stringify(value));
}
export const publicKey = import.meta.env?.VITE_VAPID_PUBLIC_KEY;
export const supported = () =>
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;
export async function configurePush(store, prefs, previous, applicationServerKey = publicKey) {
  if (!prefs.push && !previous.push) return;
  if (!supported()) throw Error("Web Push is unavailable in this browser.");
  if (prefs.push) {
    if (!store.cloud || !applicationServerKey)
      throw Error("Web Push requires a configured cloud account.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted")
      throw Error(
        "Notifications are blocked. Allow them in browser settings or use in-app alerts."
      );
  }
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.pushManager)
    throw Error("Reload to finish setting up the app, then try again.");
  const manager = registration.pushManager;
  let sub = await manager.getSubscription();
  if (!prefs.push) {
    if (sub) {
      await store.setPush(sub.endpoint, null, prefs);
      await sub.unsubscribe();
    }
    return;
  }
  const created = !sub;
  if (!sub) sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey });
  try {
    await store.setPush(sub.endpoint, sub.toJSON().keys, prefs);
  } catch (e) {
    if (created) await sub.unsubscribe();
    throw e;
  }
}
export async function detachPush(account) {
  const prev = preferences(account.id);
  if (!prev.push) return;
  const next = { ...prev, push: false };
  try {
    await configurePush(account.store, next, prev);
  } catch {
    // Signing out must remain possible even when the server is offline.
    try {
      await (
        await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription()
      )?.unsubscribe();
    } catch {}
  }
  try {
    persist(account.id, next);
  } catch {}
}
