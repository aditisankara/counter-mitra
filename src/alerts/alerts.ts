// Price alerts on this phone: what to tell our server (which checks mandi rates every
// evening, app open or not) and how it reaches the owner.

import { db, getSettings } from "../db/db";
import { localizedName } from "../counter/resolve";
import { commodityForItem, DEFAULT_MANDI_THRESHOLD_PCT } from "../mandi/commodities";
import type { Nudge } from "../mandi/nudge";

export interface ServerAlert {
  itemId: number; name: string; price: number; pct: number; suggested: number;
  market: string; since: string; date: string;
}
export interface AlertsView {
  alerts: ServerAlert[];
  checkedAt: number | null;
  phones: number;
  whatsapp: string | null;
  /** The server can send to that number. */
  whatsappReady: boolean;
  /** The server has a key for mandi rates. */
  feedReady: boolean;
  sent?: { push: number; whatsapp: { ok: boolean; reason?: string } | null };
}

interface Saved { id: string; phone: boolean; whatsapp: string; view: AlertsView | null; dismissed: Record<number, number> }
const KEY = "price-alerts";
/** Where the service worker finds the id when a push arrives (public/sw.js). */
const ID_CACHE = "counter-mitra-alerts", ID_URL = "/alerts-id";

export function savedAlerts(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
  } catch {
    return null;
  }
}
const keep = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage off */ } };
const isOn = (s: Saved) => s.phone || Boolean(s.whatsapp);

async function call<T>(action: string, body: object): Promise<T> {
  const res = await fetch(`/api/alerts/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(res.status === 429 ? "too-soon" : "server");
  return (await res.json()) as T;
}

/** Tell the server the current prices and area. Does nothing while alerts are off. */
export async function syncAlerts(extra: { push?: string; removePush?: string; whatsapp?: string } = {}): Promise<AlertsView | null> {
  const s = savedAlerts();
  if (!s || (!isOn(s) && !extra.removePush)) return null;
  const [items, set] = await Promise.all([db.items.toArray(), getSettings()]);
  const lang = set.ownerLanguage ?? set.tourLanguage ?? "en";
  const view = await call<AlertsView>("sync", {
    id: s.id, lang, ...extra,
    state: set.mandiState ?? "", district: set.mandiDistrict ?? "", market: set.mandiMarket ?? "",
    threshold: set.mandiThresholdPct ?? DEFAULT_MANDI_THRESHOLD_PCT,
    items: items.flatMap((i) => {
      const map = commodityForItem(i.name);
      return map && i.id != null
        ? [{ id: i.id, name: localizedName(i, lang), price: i.pricePerUnit, since: Math.max(i.updatedAt, s.dismissed[i.id] ?? 0), match: map.match, not: map.not ?? [] }]
        : [];
    }),
  });
  const latest = savedAlerts(); // gone if alerts were turned off meanwhile
  if (latest?.id === s.id) keep({ ...latest, view });
  return view;
}

/** What the server found, for the owner's review list. Null while alerts are off. */
export function serverNudges(): Nudge[] | null {
  const s = savedAlerts();
  if (!s || !isOn(s) || !s.view?.checkedAt) return null;
  return s.view.alerts.filter((a) => !((s.dismissed[a.itemId] ?? 0) > s.view!.checkedAt!)).map((a) => ({
    itemId: a.itemId, itemName: a.name, retailPrice: a.price, pctUp: a.pct,
    baselineDate: a.since, currentDate: a.date, suggested: a.suggested, market: a.market,
  }));
}

export function dismissAlert(itemId: number, now: number): void {
  const s = savedAlerts();
  if (!s) return;
  keep({ ...s, dismissed: { ...s.dismissed, [itemId]: now } });
  void syncAlerts().catch(() => undefined);
}

// ── Notifications on this phone ─────────────────────────────────────────────

/** The iPhone app (counter-mitra-ios) asks iOS itself, and checks in the background. */
type NativeNotify = (action: "on" | "off" | "check", id: string) => Promise<boolean>;
const native = () => (window as { counterMitraNotify?: NativeNotify }).counterMitraNotify;

export type PhoneSupport = "native" | "push" | "needs-home-screen" | "none";
export function phoneSupport(): PhoneSupport {
  if (native()) return "native";
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return "push";
  return /iP(hone|ad|od)/.test(navigator.userAgent) ? "needs-home-screen" : "none";
}

async function start(): Promise<Saved> {
  const s = savedAlerts() ?? { id: crypto.randomUUID(), phone: false, whatsapp: "", view: null, dismissed: {} };
  keep(s);
  await (await caches.open(ID_CACHE)).put(ID_URL, new Response(s.id)).catch(() => undefined);
  return s;
}

const registration = async () => (await navigator.serviceWorker.getRegistration()) ?? null;

/** Ask for permission and turn notifications on. Throws "blocked", "server" or "no-app". */
export async function turnOnPhone(): Promise<AlertsView | null> {
  const s = await start();
  const app = native();
  if (app) {
    if (!(await app("on", s.id))) throw new Error("blocked");
    keep({ ...s, phone: true });
    return syncAlerts();
  }
  if ((await Notification.requestPermission()) !== "granted") throw new Error("blocked");
  const reg = await registration();
  if (!reg) throw new Error("no-app");
  const res = await fetch("/api/alerts/key");
  if (!res.ok) throw new Error("server");
  const { publicKey } = (await res.json()) as { publicKey: string };
  const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  const same = sub?.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey).join() === key.join();
  if (sub && !same) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  keep({ ...s, phone: true });
  return syncAlerts({ push: sub.endpoint });
}

export async function turnOffPhone(): Promise<AlertsView | null> {
  const s = savedAlerts();
  if (!s) return null;
  await native()?.("off", s.id);
  const sub = native() ? null : await (await registration())?.pushManager.getSubscription();
  await sub?.unsubscribe();
  keep({ ...s, phone: false });
  return finish(sub ? { removePush: sub.endpoint } : {});
}

/** An empty number turns WhatsApp off. */
export async function setWhatsapp(number: string): Promise<AlertsView | null> {
  const s = await start();
  keep({ ...s, whatsapp: number.trim() });
  return finish({ whatsapp: number.trim() });
}

/** With nothing left on, the server should not keep anything about this shop. */
async function finish(extra: Parameters<typeof syncAlerts>[0]): Promise<AlertsView | null> {
  const s = savedAlerts();
  if (!s || isOn(s)) return syncAlerts(extra);
  await call("off", { id: s.id }).catch(() => undefined);
  localStorage.removeItem(KEY);
  await caches.delete(ID_CACHE);
  return null;
}

export async function sendTest(): Promise<AlertsView> {
  const s = savedAlerts();
  if (!s) throw new Error("server");
  await syncAlerts();
  const view = await call<AlertsView>("test", { id: s.id });
  if (s.phone) await native()?.("check", s.id); // no need to wait for iOS this time
  return view;
}

/** Opens WhatsApp with the message ready: needs no account, and the owner presses send. */
export function shareLink(n: Nudge): string {
  const price = n.suggested ? ` ₹${n.retailPrice} → about ₹${n.suggested}?` : ` Now ₹${n.retailPrice}.`;
  return `https://wa.me/?text=${encodeURIComponent(`${n.itemName}: ${n.market ? `${n.market} ` : ""}mandi rate up ${n.pctUp}%.${price}`)}`;
}
