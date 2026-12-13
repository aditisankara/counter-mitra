// Price alerts: once a day, compare each item's mandi rate with what it was when the
// owner last set their price, and tell them when it has risen enough.
//
// Only the change is ever used, always between the SAME mandi, commodity and variety:
// comparing different ones would show rises that never happened. Nothing here changes
// a price. Used by server/index.mjs and the Cloudflare Worker, which pass in a store
// ({ get, put, delete, list }) and the feed.

import { noticeFor, testNotice } from "./messages.mjs";
import { isPushService, pushKeys, wake } from "./push.mjs";
import { phoneNumber, sendWhatsapp } from "./whatsapp.mjs";

const FEED_FRESH_MS = 6 * 3600_000;
const TEST_EVERY_MS = 30_000;
const MAX_ITEMS = 400, MAX_PHONES = 5;

const has = (word, text) => new RegExp(`(^|[^a-z])${word}([^a-z]|$)`).test(text);
/** Same rule as src/mandi/commodities.ts. Returns the best matching word's place, or -1. */
function matchRank(item, commodity) {
  const c = commodity.toLowerCase().replace(/\s+/g, " ").trim();
  return item.not.some((w) => has(w, c)) ? -1 : item.match.findIndex((w) => has(w, c));
}

/** Round the way shops price: ₹43, ₹145, ₹1,230. */
export const shopRound = (n) => (n < 100 ? Math.round(n) : n < 500 ? Math.round(n / 5) * 5 : Math.round(n / 10) * 10);

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** The rate to compare against from now on: the owner's mandi, else district, else any. */
function choose(item, shop, rows) {
  const near = (r) => (shop.market && same(r.market, shop.market) ? 0 : shop.district && same(r.district, shop.district) ? 1 : 2);
  return rows
    .map((r) => ({ r, rank: matchRank(item, r.commodity) }))
    .filter((x) => x.rank >= 0 && x.r.date)
    .sort((a, b) => near(a.r) - near(b.r) || a.rank - b.rank || (a.r.date < b.r.date ? 1 : a.r.date > b.r.date ? -1 : 0)
      || a.r.market.localeCompare(b.r.market) || a.r.commodity.localeCompare(b.r.commodity) || a.r.variety.localeCompare(b.r.variety))[0]?.r ?? null;
}

/** Update a shop's items from today's rates. Returns the ids with something new to say. */
export function evaluate(shop, feed, now) {
  const fresh = [];
  for (const item of shop.items) {
    if (!item.base || item.base.at < item.since) {
      const r = choose(item, shop, feed.markets);
      item.base = r && { market: r.market, commodity: r.commodity, variety: r.variety, modal: r.modal, date: r.date, at: now };
      item.told = 0;
      item.alert = null;
      continue;
    }
    const b = item.base;
    const r = feed.markets
      .filter((x) => x.market === b.market && x.commodity === b.commodity && x.variety === b.variety && x.date && x.date > b.date)
      .sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    if (!r) continue; // that mandi has not reported since
    const pct = ((r.modal - b.modal) / b.modal) * 100;
    if (pct < shop.threshold) {
      item.alert = null;
      if (pct <= 0) item.told = 0;
      continue;
    }
    item.alert = {
      itemId: item.id, name: item.name, price: item.price, pct: Math.round(pct),
      suggested: shopRound(item.price * (1 + pct / 100)), market: b.market, since: b.date, date: r.date, commodity: b.commodity,
    };
    // Say it once, and again only if it rises by as much again.
    if (!item.told || pct >= item.told + shop.threshold) {
      item.told = pct;
      fresh.push(item.id);
    }
  }
  return fresh;
}

const alertsOf = (shop) => shop.items.map((i) => i.alert).filter(Boolean).sort((a, b) => b.pct - a.pct);

const clean = (v, max = 60) => String(v ?? "").trim().slice(0, max);
const words = (v) => (Array.isArray(v) ? v : []).slice(0, 8).map((w) => clean(w, 30).toLowerCase()).filter((w) => /^[a-z ]+$/.test(w));
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function createAlerts({ store, fetchFeed, whatsapp = null, contact, fetchFn = fetch, now = () => Date.now() }) {
  const keyOf = (id) => `shop:${id}`;

  /** Today's rates for a state, fetched at most every few hours. Null if unavailable. */
  async function feedFor(state, force = false) {
    if (!fetchFeed || !state) return null;
    const key = `feed:${state.toLowerCase()}`;
    const saved = await store.get(key);
    if (saved && !force && now() - saved.at < FEED_FRESH_MS) return saved.feed;
    try {
      const feed = await fetchFeed(state);
      if (feed.markets.length) await store.put(key, { at: now(), feed });
      return feed;
    } catch {
      return saved?.feed ?? null;
    }
  }

  const view = (shop, extra = {}) => ({
    alerts: alertsOf(shop),
    notice: shop.notice ?? null,
    checkedAt: shop.checkedAt ?? null,
    phones: shop.push.length,
    whatsapp: shop.whatsapp,
    whatsappReady: Boolean(whatsapp && shop.whatsapp && whatsapp.allowed.includes(shop.whatsapp)),
    feedReady: Boolean(fetchFeed),
    ...extra,
  });

  /** `notice.n` goes up with every message, so a phone can tell a new one. */
  async function tell(shop, text) {
    shop.notice = { ...text, at: now(), n: (shop.notice?.n ?? 0) + 1 };
    await store.put(keyOf(shop.id), shop); // saved first: a woken phone asks at once
    const result = { push: 0, whatsapp: null };
    if (shop.push.length) {
      const keys = await pushKeys(store);
      const sent = await Promise.all(shop.push.map((p) => wake(p, keys, { contact, now: now(), fetchFn })));
      result.push = sent.filter((s) => s === "sent").length;
      shop.push = shop.push.filter((_, i) => sent[i] !== "gone");
    }
    if (shop.whatsapp) {
      result.whatsapp = await sendWhatsapp(whatsapp, shop.whatsapp, text, fetchFn);
      shop.retryWhatsapp = !result.whatsapp.ok && result.whatsapp.reason === "failed";
    }
    await store.put(keyOf(shop.id), shop);
    return result;
  }

  async function sync(body) {
    const old = await store.get(keyOf(body.id));
    const oldItems = new Map((old?.items ?? []).map((i) => [i.id, i]));
    const shop = {
      ...(old ?? { createdAt: now() }),
      id: body.id,
      lang: ["en", "hi", "kn"].includes(body.lang) ? body.lang : "en",
      state: clean(body.state), district: clean(body.district), market: clean(body.market),
      threshold: Math.min(50, Math.max(1, Number(body.threshold) || 7)),
      push: old?.push ?? [],
      whatsapp: body.whatsapp === undefined ? old?.whatsapp ?? null : phoneNumber(body.whatsapp),
      items: (Array.isArray(body.items) ? body.items : []).slice(0, MAX_ITEMS).flatMap((i) => {
        const item = { id: Number(i?.id), name: clean(i?.name), price: Number(i?.price), since: Number(i?.since) || 0, match: words(i?.match), not: words(i?.not) };
        if (!Number.isInteger(item.id) || !item.name || !(item.price > 0) || !item.match.length) return [];
        const was = oldItems.get(item.id);
        return [{ ...item, base: was?.base ?? null, told: was?.told ?? 0, alert: was?.alert ?? null }];
      }),
    };
    // Another area is another series: start again from there.
    if (old && (old.state !== shop.state || old.district !== shop.district || old.market !== shop.market)) {
      for (const i of shop.items) { i.base = null; i.alert = null; }
    }
    if (typeof body.push === "string" && isPushService(body.push) && !shop.push.includes(body.push)) {
      shop.push = [...shop.push, body.push].slice(-MAX_PHONES);
    }
    if (typeof body.removePush === "string") shop.push = shop.push.filter((p) => p !== body.removePush);
    const feed = await feedFor(shop.state);
    if (feed) { evaluate(shop, feed, now()); shop.checkedAt = now(); }
    await store.put(keyOf(shop.id), shop);
    return view(shop);
  }

  async function test(shop) {
    if (shop.testedAt && now() - shop.testedAt < TEST_EVERY_MS) return { status: 429, body: { error: "too_soon" } };
    shop.testedAt = now();
    const sent = await tell(shop, testNotice(shop.lang));
    return { status: 200, body: view(shop, { sent }) };
  }

  return {
    /** Handles /api/alerts/<action>. Returns { status, body }. */
    async handle(action, body = {}) {
      if (action === "key") return { status: 200, body: { publicKey: (await pushKeys(store)).publicKey, whatsapp: Boolean(whatsapp), feed: Boolean(fetchFeed) } };
      // The id is a random secret the phone made up: knowing it is the permission.
      if (typeof body?.id !== "string" || !ID.test(body.id)) return { status: 400, body: { error: "bad_request" } };
      if (action === "sync") return { status: 200, body: await sync(body) };
      const shop = await store.get(keyOf(body.id));
      if (!shop) return { status: 404, body: { error: "not_found" } };
      if (action === "status") return { status: 200, body: view(shop) };
      if (action === "test") return test(shop);
      if (action === "off") {
        await store.delete(keyOf(body.id));
        return { status: 200, body: { ok: true } };
      }
      return { status: 404, body: { error: "not_found" } };
    },

    /** The daily check. */
    async run() {
      const done = { shops: 0, told: 0 };
      const feeds = new Map();
      for (const key of await store.list("shop:")) {
        const shop = await store.get(key);
        if (!shop?.state) continue;
        if (!feeds.has(shop.state)) feeds.set(shop.state, await feedFor(shop.state, true));
        const feed = feeds.get(shop.state);
        if (!feed) continue;
        done.shops++;
        const fresh = evaluate(shop, feed, now());
        shop.checkedAt = now();
        const news = fresh.length || (shop.retryWhatsapp && alertsOf(shop).length);
        if (news) {
          await tell(shop, noticeFor(fresh.length ? alertsOf(shop).filter((a) => fresh.includes(a.itemId)) : alertsOf(shop), shop.lang));
          done.told++;
        } else {
          await store.put(keyOf(shop.id), shop);
        }
      }
      return done;
    },
  };
}
