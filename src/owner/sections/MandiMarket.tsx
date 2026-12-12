import { useEffect, useState } from "react";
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
    return { text: `Good time to stock up — ${Math.abs(t.currentVsMedianPct)}% below recent weeks`, cls: "buy-low" };
  }
  if (t.verdict === "high") {
    return { text: `Hold off — ${t.currentVsMedianPct}% above recent weeks`, cls: "buy-high" };
  }
  return { text: "Around its usual rate", cls: "buy-normal" };
}

/**
 * Owner-only "Market" panel: turns the cached wholesale (mandi) rates into plain
 * decisions — the supplier bargaining number today (cheapest-mandi and buy-timing
 * are added in later phases). Advisory only; it never changes a shop price.
 *
 * Re-reads whenever `refreshKey` changes (bumped by the mandi config/refresh in
 * MandiNudges), so pressing "Check mandi prices now" updates these too.
 */
export default function MandiMarket({ refreshKey }: { refreshKey: number }) {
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
    setSeeding(false);
    setLocalTick((t) => t + 1);
  };

  if (insights == null) return null; // nothing until the first read resolves

  const hasHistory = insights.some((it) => it.timing?.haveEnough);

  return (
    <div className="card">
      <h3>Your mandi numbers</h3>
      <p className="muted">
        Today's wholesale rate per kg, so you don't overpay a supplier. Wholesale is
        not your shelf price — it's a floor to bargain from.
      </p>

      {insights.length === 0 ? (
        <p className="muted">
          No mandi numbers yet. Set your state and press "Check mandi prices now"
          below. Only staples that trade in mandis appear here.
        </p>
      ) : (
        <ul className="market-list">
          {insights.map((it) => (
            <li key={it.itemId} className="market-row">
              <span className="market-item">{it.itemName}</span>
              {it.bargain ? (
                <span className="market-fig">
                  <strong>₹{it.bargain.perKg}/kg</strong>
                  <span className="muted">
                    {" "}
                    wholesale
                    {it.bargain.basis === "own"
                      ? ` · ${it.bargain.market}`
                      : " · area average"}
                  </span>
                </span>
              ) : (
                <span className="muted">—</span>
              )}
              {it.cheapest && it.cheapest.deltaVsOwnPerKg != null && it.cheapest.deltaVsOwnPerKg > 0 && (
                <span className="market-cheap">
                  ₹{it.cheapest.deltaVsOwnPerKg}/kg cheaper at {it.cheapest.market}
                </span>
              )}
              {it.timing && (() => {
                const lbl = timingLabel(it.timing);
                return lbl ? <span className={`market-buy ${lbl.cls}`}>{lbl.text}</span> : null;
              })()}
            </li>
          ))}
        </ul>
      )}

      {!hasHistory && (
        <div className="market-demo">
          <button className="secondary" onClick={loadDemoHistory} disabled={seeding}>
            {seeding ? "Loading…" : "Load 30-day sample history (demo)"}
          </button>
          <span className="muted">
            Demo data, so "good time to buy" works right away. Real history builds up
            on its own as you check prices daily.
          </span>
        </div>
      )}
    </div>
  );
}
