import { useEffect, useState, type ReactNode } from "react";
import { db } from "../../db/db";
import { rupees } from "../../items/search";
import {
  getMarketInsights,
  seedMandiHistoryIfEmpty,
  type MarketInsight,
} from "../../mandi/mandiData";
import type { BuyTiming } from "../../mandi/trend";

/** Plain-language buy-timing line, shown only once there's enough history. */
function timingLabel(t: BuyTiming): { text: string; cls: string } | null {
  if (!t.haveEnough) return null;
  if (t.verdict === "low") {
    return { text: `Stock up, ${Math.abs(t.currentVsMedianPct)}% below usual`, cls: "buy-low" };
  }
  if (t.verdict === "high") {
    return { text: `Wait, ${t.currentVsMedianPct}% above usual`, cls: "buy-high" };
  }
  return { text: "Usual rate", cls: "buy-normal" };
}

/**
 * Owner-only "Market" panel: turns the cached wholesale (mandi) rates into plain
 * decisions — the supplier bargaining number today (cheapest-mandi and buy-timing
 * are added in later phases). Advisory only; it never changes a shop price.
 *
 * Re-reads whenever `refreshKey` changes (bumped by the mandi config/refresh in
 * MandiNudges), so pressing "Check mandi prices now" updates these too.
 */
export default function MandiMarket({
  refreshKey,
  onReviewPrice,
}: {
  refreshKey: number;
  onReviewPrice: (itemId: number) => void;
}) {
  const [insights, setInsights] = useState<MarketInsight[] | null>(null);
  const [localTick, setLocalTick] = useState(0);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    let alive = true;
    void getMarketInsights().then((rows) => {
      if (alive) setInsights(rows);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey, localTick]);

  const loadDemoHistory = async () => {
    setSeeding(true);
    await seedMandiHistoryIfEmpty();
    await db.settings.update("singleton", { ownerDemoMode: true });
    setSeeding(false);
    setLocalTick((t) => t + 1);
  };

  if (insights == null) return null; // nothing until the first read resolves

  const hasHistory = insights.some((it) => it.timing?.haveEnough);

  const rates = insights.filter((it) => it.bargain);
  const cheaper = insights.filter((it) => (it.cheapest?.deltaVsOwnPerKg ?? 0) > 0);
  const timings = insights.flatMap((it) => {
    const label = it.timing ? timingLabel(it.timing) : null;
    return label ? [{ it, label }] : [];
  });
  const line = (it: MarketInsight, text: ReactNode, note?: string) => (
    <button key={it.itemId} className="market-row" onClick={() => onReviewPrice(it.itemId)}>
      <span>{it.itemName}{note && <small>{note}</small>}</span>
      <span>{text}</span>
    </button>
  );
  const empty = <p className="muted">Nothing yet. Choose your state in Mandi settings, then check prices.</p>;

  return (
    <>
      <details className="fold">
        <summary>Today’s mandi rates</summary>
        {rates.length === 0 ? empty : (
          <>
            <p className="muted">Wholesale rate, to bargain from. It is not your shelf price.</p>
            {rates.map((it) => line(it, `₹${it.bargain!.perKg}/kg`, it.bargain!.basis === "own" ? it.bargain!.market ?? undefined : "Area average"))}
          </>
        )}
      </details>
      <details className="fold">
        <summary>Cheaper markets nearby</summary>
        {cheaper.length === 0
          ? (insights.length === 0 ? empty : <p className="muted">No nearby market is cheaper than yours right now.</p>)
          : cheaper.map((it) => line(it, `${rupees(it.cheapest!.deltaVsOwnPerKg!)}/kg less`, it.cheapest!.market))}
      </details>
      <details className="fold">
        <summary>Good time to buy</summary>
        {timings.some(({ it }) => it.timingSource === "demo") && (
          <p className="muted">Sample history for demonstration—not a live buying recommendation.</p>
        )}
        {timings.map(({ it, label }) => line(it, <span className={label.cls}>{label.text}</span>))}
        {!hasHistory && (
          <>
            <p className="muted">This needs a few weeks of daily rates. You can try it with sample data.</p>
            <button onClick={() => void loadDemoHistory()} disabled={seeding}>
              {seeding ? "Loading…" : "Load 30 days of sample data"}
            </button>
          </>
        )}
      </details>
    </>
  );
}
