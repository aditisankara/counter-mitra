import { describe, expect, it } from "vitest";
import { createAlerts, shopRound } from "./core.mjs";
import { isoDate, shapeFeed } from "./feed.mjs";
import { isPushService, pushKeys, wake } from "./push.mjs";
import { phoneNumber, sendWhatsapp, whatsappFrom } from "./whatsapp.mjs";

const memory = () => {
  const m = new Map();
  return {
    m, get: async (k) => structuredClone(m.get(k) ?? null), put: async (k, v) => void m.set(k, structuredClone(v)),
    delete: async (k) => void m.delete(k), list: async (p) => [...m.keys()].filter((k) => k.startsWith(p)),
  };
};
const ID = "0b9c2f0a-1111-4222-8333-444455556666";
const PHONE = "https://web.push.apple.com/abc";
const row = (market, commodity, modal, date, district = "Shivamogga") => ({ market, commodity, modal_price: modal, arrival_date: date, district, variety: "Other" });
const onion = { id: 1, name: "Onion", price: 40, since: 0, match: ["onion"], not: ["green"] };
const WA = whatsappFrom({ TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_WHATSAPP_FROM: "whatsapp:+14155238886", TWILIO_WHATSAPP_TO: "whatsapp:+919876543210" });

/** A shop with settable rates and time, and a record of everything sent. */
function setup({ whatsapp = null, reply = () => new Response("{}", { status: 201 }) } = {}) {
  const t = { day: Date.parse("2026-12-01T14:00:00Z"), rows: [], calls: [] };
  const store = memory();
  t.alerts = createAlerts({
    store, whatsapp, contact: "https://example.com", now: () => t.day,
    fetchFeed: async () => shapeFeed(t.rows),
    fetchFn: async (url, init) => { t.calls.push({ url: String(url), init }); return reply(String(url)); },
  });
  t.store = store;
  t.sync = async (extra = {}) => (await t.alerts.handle("sync", { id: ID, state: "Karnataka", district: "Shivamogga", threshold: 7, items: [onion], ...extra })).body;
  t.next = async (rows) => { t.day += 86400_000; t.rows = rows; return t.alerts.run(); };
  return t;
}

describe("the feed", () => {
  it("reads day-first dates", () => {
    expect([isoDate("02/12/2026"), isoDate("2-12-2026"), isoDate("2026-12-02"), isoDate("soon")]).toEqual(["2026-12-02", "2026-12-02", "2026-12-02", null]);
  });
  it("knows 2 December is after 30 November", () => {
    expect(shapeFeed([row("A", "Onion", 1000, "30/11/2026"), row("A", "Onion", 1100, "02/12/2026")]).date).toBe("2026-12-02");
  });
  it("summarises only a commodity's latest date and exposes the basis", () => {
    const feed = shapeFeed([
      row("A", "Onion", 1000, "01/12/2026"),
      row("A", "Onion", 2000, "02/12/2026"),
      row("B", "Onion", 2400, "02/12/2026"),
    ]);
    expect(feed.records[0]).toMatchObject({ commodity: "Onion", modalPrice: 2200, date: "2026-12-02", observationCount: 2, basis: "latest-date area average" });
  });
});

describe("the daily check", () => {
  it("tells the owner once when the same mandi has risen enough", async () => {
    const t = setup();
    t.rows = [row("Shivamogga", "Onion", 2000, "01/12/2026")];
    await t.sync({ push: PHONE });
    expect(await t.next([row("Shivamogga", "Onion", 2100, "02/12/2026")])).toEqual({ shops: 1, told: 0 }); // 5%
    expect((await t.next([row("Shivamogga", "Onion", 2300, "03/12/2026")])).told).toBe(1);
    expect(t.calls.map((c) => c.url)).toEqual([PHONE]);
    const { body } = await t.alerts.handle("status", { id: ID });
    expect(body.notice).toMatchObject({ n: 1, title: "Onion: mandi rate up 15%" });
    expect(body.alerts[0]).toMatchObject({ price: 40, suggested: 46, market: "Shivamogga", since: "2026-12-01", date: "2026-12-03" });
    expect((await t.next([row("Shivamogga", "Onion", 2320, "04/12/2026")])).told).toBe(0);
    expect((await t.next([row("Shivamogga", "Onion", 2500, "05/12/2026")])).told).toBe(1); // another 10%
  });

  it("never compares one mandi or commodity with another", async () => {
    const t = setup();
    t.rows = [row("Shivamogga", "Onion", 2000, "01/12/2026"), row("Kolar", "Onion", 5000, "01/12/2026", "Kolar")];
    await t.sync();
    expect((await t.next([row("Kolar", "Onion", 6000, "02/12/2026", "Kolar"), row("Shivamogga", "Onion Green", 9000, "02/12/2026")])).told).toBe(0);
  });

  it("uses the owner's own mandi when it reports", async () => {
    const t = setup();
    t.rows = [row("Bhadravathi", "Onion", 1000, "01/12/2026"), row("Sagara", "Onion", 2000, "01/12/2026")];
    await t.sync({ market: "sagara" });
    await t.next([row("Bhadravathi", "Onion", 2000, "02/12/2026"), row("Sagara", "Onion", 2200, "02/12/2026")]);
    expect((await t.alerts.handle("status", { id: ID })).body.alerts).toMatchObject([{ market: "Sagara", pct: 10 }]);
  });

  it("starts again when the owner sets a new price", async () => {
    const t = setup();
    t.rows = [row("Shivamogga", "Onion", 2000, "01/12/2026")];
    await t.sync();
    await t.next([row("Shivamogga", "Onion", 2400, "02/12/2026")]);
    t.day += 1000;
    const after = await t.sync({ items: [{ ...onion, price: 48, since: t.day }] });
    expect(after.alerts).toEqual([]);
    expect((await t.next([row("Shivamogga", "Onion", 2410, "03/12/2026")])).told).toBe(0);
  });

  it("puts several rises in one message", async () => {
    const t = setup();
    const items = [onion, { ...onion, id: 2, name: "Potato", price: 30, match: ["potato"] }];
    t.rows = [row("Shivamogga", "Onion", 2000, "01/12/2026"), row("Shivamogga", "Potato", 1000, "01/12/2026")];
    await t.sync({ items });
    await t.next([row("Shivamogga", "Onion", 2200, "02/12/2026"), row("Shivamogga", "Potato", 1200, "02/12/2026")]);
    const { notice } = (await t.alerts.handle("status", { id: ID })).body;
    expect(notice.title).toBe("2 mandi rates have gone up");
    expect(notice.body.split("\n")).toEqual(["Potato: up 20%, ₹30 → about ₹36", "Onion: up 10%, ₹40 → about ₹44"]);
  });

  it("carries on when the feed is down", async () => {
    const t = setup();
    t.rows = [row("Shivamogga", "Onion", 2000, "01/12/2026")];
    await t.sync();
    expect((await t.next([])).told).toBe(0);
    expect((await t.next([row("Shivamogga", "Onion", 2300, "03/12/2026")])).told).toBe(1);
  });

  it("forgets a phone that has turned notifications off", async () => {
    const t = setup({ reply: () => new Response("", { status: 410 }) });
    await t.sync({ push: PHONE });
    await t.alerts.handle("test", { id: ID });
    expect((await t.alerts.handle("status", { id: ID })).body.phones).toBe(0);
  });
});

describe("who can use it", () => {
  it("needs the shop's secret id", async () => {
    const t = setup();
    expect((await t.alerts.handle("status", { id: "1" })).status).toBe(400);
    expect((await t.alerts.handle("status", { id: ID })).status).toBe(404);
  });
  it("calls only real push services", async () => {
    for (const bad of ["http://web.push.apple.com/a", "https://evil.com/", "https://push.apple.com.evil.com/", "https://localhost/", "https://fcm.googleapis.com:8080/", "x"]) expect([bad, isPushService(bad)]).toEqual([bad, false]);
    for (const good of [PHONE, "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x"]) expect(isPushService(good)).toBe(true);
    const t = setup();
    expect((await t.sync({ push: "https://evil.com/" })).phones).toBe(0);
  });
  it("limits test messages", async () => {
    const t = setup();
    await t.sync();
    expect((await t.alerts.handle("test", { id: ID })).status).toBe(200);
    expect((await t.alerts.handle("test", { id: ID })).status).toBe(429);
  });
  it("deletes everything when turned off", async () => {
    const t = setup();
    await t.sync();
    await t.alerts.handle("off", { id: ID });
    expect(await t.store.list("shop:")).toEqual([]);
  });
});

describe("push", () => {
  it("signs with a key the push service can check", async () => {
    const keys = await pushKeys(memory());
    let headers;
    expect(await wake(PHONE, keys, { contact: "https://example.com", now: 1e12, fetchFn: async (_u, i) => { headers = i.headers; return new Response(null, { status: 201 }); } })).toBe("sent");
    const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(headers.Authorization);
    const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const [h, b, sig] = jwt.split(".");
    const pub = await crypto.subtle.importKey("raw", bytes(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, bytes(sig), new TextEncoder().encode(`${h}.${b}`))).toBe(true);
    expect(JSON.parse(atob(b))).toEqual({ aud: "https://web.push.apple.com", exp: 1e9 + 43200, sub: "https://example.com" });
  });
});

describe("WhatsApp", () => {
  it("reads Indian numbers the way people write them", () => {
    expect(["98765 43210", "+91 98765-43210", "whatsapp:+919876543210", "12345", ""].map(phoneNumber)).toEqual(["+919876543210", "+919876543210", "+919876543210", null, null]);
  });
  it("is off until it is set up", () => expect(whatsappFrom({ TWILIO_ACCOUNT_SID: "AC1" })).toBeNull());
  it("never messages a number the server was not given", async () => {
    let calls = 0;
    expect(await sendWhatsapp(WA, "+911234567890", { title: "t", body: "b" }, async () => { calls++; })).toEqual({ ok: false, reason: "number-not-allowed" });
    expect(calls).toBe(0);
  });
  it("sends one message for a rise", async () => {
    const t = setup({ whatsapp: WA });
    t.rows = [row("Shivamogga", "Onion", 2000, "01/12/2026")];
    expect((await t.sync({ whatsapp: "98765 43210" })).whatsappReady).toBe(true);
    await t.next([row("Shivamogga", "Onion", 2300, "02/12/2026")]);
    await t.next([row("Shivamogga", "Onion", 2300, "03/12/2026")]);
    expect(t.calls).toHaveLength(1);
    const form = new URLSearchParams(t.calls[0].init.body);
    expect([form.get("To"), form.get("Body")]).toEqual(["whatsapp:+919876543210", expect.stringMatching(/^\*Onion: mandi rate up 15%\*\n/)]);
  });
  it("uses the approved template when there is one, on one line", async () => {
    let form;
    await sendWhatsapp({ ...WA, template: "HX1" }, "+919876543210", { title: "T", body: "a\nb" }, async (_u, i) => { form = new URLSearchParams(i.body); return new Response("{}"); });
    expect([form.get("ContentSid"), JSON.parse(form.get("ContentVariables")), form.get("Body")]).toEqual(["HX1", { 1: "T", 2: "a b" }, null]);
  });
  it("tries again the next day after a failure", async () => {
    let down = true;
    const t = setup({ whatsapp: WA, reply: () => new Response("{}", { status: down ? 500 : 201 }) });
    t.rows = [row("Shivamogga", "Onion", 2000, "01/12/2026")];
    await t.sync({ whatsapp: "9876543210" });
    await t.next([row("Shivamogga", "Onion", 2300, "02/12/2026")]);
    down = false;
    expect((await t.next([row("Shivamogga", "Onion", 2300, "03/12/2026")])).told).toBe(1);
    expect((await t.next([row("Shivamogga", "Onion", 2300, "04/12/2026")])).told).toBe(0);
  });
  it("says when the phone has not joined the Sandbox", async () => {
    const r = await sendWhatsapp(WA, "+919876543210", { title: "t", body: "b" }, async () => new Response('{"code":63016}', { status: 400 }));
    expect(r.reason).toBe("not-joined");
  });
});

it("rounds prices like a shop", () => expect([43.4, 147.2, 1234].map(shopRound)).toEqual([43, 145, 1230]));
