// Daily wholesale (APMC) prices from data.gov.in, in rupees per quintal. No Node
// or Worker specifics here: server/index.mjs and the Cloudflare Worker both use it.

/** "02/12/2026" or "2026-12-02" -> "2026-12-02", so dates sort and compare. */
export function isoDate(value) {
  const s = String(value ?? "").trim();
  const dayFirst = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(s);
  if (dayFirst) return `${dayFirst[3]}-${dayFirst[2].padStart(2, "0")}-${dayFirst[1].padStart(2, "0")}`;
  const iso = /^\d{4}-\d{2}-\d{2}/.exec(s);
  return iso ? iso[0] : null;
}

const positive = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);

/** `records` is the average per commodity; `markets` keeps one row per market. */
export function shapeFeed(rows) {
  const sums = new Map();
  const markets = [];
  let date = null;
  for (const r of rows) {
    const commodity = String(r.commodity ?? "").trim();
    const modal = positive(r.modal_price);
    if (!commodity || modal === null) continue;
    const cur = sums.get(commodity) ?? { total: 0, n: 0 };
    cur.total += modal;
    cur.n += 1;
    sums.set(commodity, cur);
    const day = isoDate(r.arrival_date);
    markets.push({
      market: String(r.market ?? "").trim(),
      district: String(r.district ?? "").trim(),
      commodity,
      variety: String(r.variety ?? "").trim(),
      modal,
      min: positive(r.min_price),
      max: positive(r.max_price),
      date: day,
    });
    if (day && (!date || day > date)) date = day;
  }
  const records = [...sums].map(([commodity, { total, n }]) => ({ commodity, modalPrice: Math.round(total / n) }));
  return { date, records, markets, count: rows.length };
}

/** @param {{ key: string, base: string, resource: string, fetchFn?: typeof fetch }} cfg */
export async function fetchFeed({ key, base, resource, fetchFn = fetch }, state, district) {
  const url = new URL(`${base.replace(/\/$/, "")}/${resource}`);
  url.searchParams.set("api-key", key);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "2000");
  url.searchParams.set("filters[state]", state);
  if (district) url.searchParams.set("filters[district]", district);
  const res = await fetchFn(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw Object.assign(new Error(detail.slice(0, 400) || `mandi feed ${res.status}`), { status: res.status });
  }
  const data = await res.json();
  return shapeFeed(Array.isArray(data.records) ? data.records : []);
}
