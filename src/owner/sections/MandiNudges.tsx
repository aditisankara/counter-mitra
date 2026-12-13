import { useCallback, useEffect, useState } from "react";
import { db, getSettings } from "../../db/db";
import type { Settings } from "../../db/types";
import { DEFAULT_MANDI_THRESHOLD_PCT } from "../../mandi/commodities";
import {
  dismissNudge,
  getNudges,
  maybeRefreshMandi,
} from "../../mandi/mandiData";
import type { Nudge } from "../../mandi/nudge";
import { shareLink } from "../../alerts/alerts";
import { rupees } from "../../items/search";
import MandiMarket from "./MandiMarket";

const shortDate = (d: string) => {
  const t = new Date(`${d}T00:00:00`);
  return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

interface Config {
  state: string;
  district: string;
  market: string;
  threshold: number;
  lastFetchAt: number | null;
}

/**
 * Owner-only: shows price-review nudges when an item's wholesale (mandi) rate has
 * risen since the owner last set its retail price, plus the one-time area setup.
 * It never changes a price — it only points the owner at items worth reviewing.
 */
export default function MandiNudges({
  onChange,
  onReviewPrice,
}: {
  onChange: () => void;
  onReviewPrice: (itemId: number) => void;
}) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [nudges, setNudges] = useState<Nudge[]>([]);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [tick, setTick] = useState(0); // bumped on reload so MandiMarket re-reads

  const reload = useCallback(async () => {
    const s = await getSettings();
    setCfg({
      state: s.mandiState ?? "",
      district: s.mandiDistrict ?? "",
      market: s.mandiMarket ?? "",
      threshold: s.mandiThresholdPct ?? DEFAULT_MANDI_THRESHOLD_PCT,
      lastFetchAt: s.mandiLastFetchAt ?? null,
    });
    setNudges(await getNudges());
    const any = await db.mandiPrices.orderBy("fetchedAt").last();
    setAsOf(any?.date ?? null);
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const saveField = async (patch: Partial<Settings>) => {
    await db.settings.update("singleton", patch);
    onChange();
    await reload();
  };

  const refresh = async () => {
    setBusy(true);
    setMsg(null);
    const r = await maybeRefreshMandi({ force: true });
    setBusy(false);
    if (r.ran) {
      setMsg("Updated from today's mandi feed.");
    } else if (r.reason === "no-state") {
      setMsg("Set your state first.");
    } else {
      setMsg("Couldn't reach the mandi feed. Check the backend has a data.gov.in key, and your connection.");
    }
    await reload();
  };

  const dismiss = async (nudge: Nudge) => {
    if (nudge.simulated) {
      await db.settings.update("singleton", { simulatedPriceAlertDismissedAt: Date.now() });
    } else {
      await dismissNudge(nudge.itemId);
    }
    onChange();
    await reload();
  };

  if (!cfg) return <p className="muted">Loading…</p>;

  return (
    <>
      {nudges.length === 0 ? (
        <p className="muted intro">
          Nothing to review. An item shows up here when its mandi rate rises by {cfg.threshold}% or
          more after you set its price.
        </p>
      ) : (
        nudges.map((n) => (
          <section key={n.itemId} className="entry">
            <h2>{n.itemName}</h2>
            {n.simulated && <p className="muted"><strong>Simulated price-increase alert</strong> · Demo data, not a live mandi reading.</p>}
            <p>
              {n.market ? `${n.market} mandi` : "Mandi"} rate is up about {n.pctUp}%
              {n.baselineDate ? ` since ${shortDate(n.baselineDate)}` : ""}. Your price is {rupees(n.retailPrice)}
              {n.suggested ? `; with the same rise, about ${rupees(n.suggested)}` : ""}.
            </p>
            <div className="actions left">
              <button className="primary" onClick={() => onReviewPrice(n.itemId)}>Change price</button>
              <button onClick={() => void dismiss(n)}>Dismiss</button>
              <a className="share" href={shareLink(n)} target="_blank" rel="noreferrer">Send on WhatsApp</a>
            </div>
          </section>
        ))
      )}

      <h2 className="group">Before you buy</h2>
      <MandiMarket refreshKey={tick} onReviewPrice={onReviewPrice} />
      <details className="fold" open={!cfg.state || undefined}>
        <summary>Mandi settings</summary>
        <p className="muted">
          Flags items whose wholesale (mandi) rate has risen since you last set the
          price. It only suggests a review — your price never changes on its own.
          Needs internet and a free data.gov.in key on the backend.
        </p>

        <label className="field">
          State
          <input
            type="text"
            value={cfg.state}
            placeholder="e.g. Karnataka"
            onChange={(e) => setCfg({ ...cfg, state: e.target.value })}
            onBlur={(e) => saveField({ mandiState: e.target.value.trim() })}
          />
        </label>
        <label className="field">
          District <span className="muted">(optional)</span>
          <input
            type="text"
            value={cfg.district}
            placeholder="e.g. Bangalore"
            onChange={(e) => setCfg({ ...cfg, district: e.target.value })}
            onBlur={(e) => saveField({ mandiDistrict: e.target.value.trim() })}
          />
        </label>
        <label className="field">
          Your mandi <span className="muted">(optional)</span>
          <input
            type="text"
            value={cfg.market}
            placeholder="e.g. KR Market"
            onChange={(e) => setCfg({ ...cfg, market: e.target.value })}
            onBlur={(e) => saveField({ mandiMarket: e.target.value.trim() })}
          />
        </label>
        <label className="field">
          Nudge me when the rate rises by
          <select
            value={cfg.threshold}
            onChange={(e) => {
              const v = Number(e.target.value);
              setCfg({ ...cfg, threshold: v });
              void saveField({ mandiThresholdPct: v });
            }}
          >
            {[5, 7, 10, 15].map((p) => (
              <option key={p} value={p}>{p}% or more</option>
            ))}
          </select>
        </label>

        <button className="primary wide-btn" onClick={refresh} disabled={busy}>
          {busy ? "Checking…" : "Check mandi prices now"}
        </button>
        {msg && <p className="muted">{msg}</p>}
        <p className="muted">
          {asOf ? `Mandi data as of ${asOf}.` : "No mandi data yet."}
          {cfg.lastFetchAt
            ? ` Last checked ${new Date(cfg.lastFetchAt).toLocaleString()}.`
            : ""}
        </p>
      </details>
    </>
  );
}
