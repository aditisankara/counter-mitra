import { useEffect, useState, type ReactNode } from "react";
import { getMarketInsights, type MarketInsight } from "../../mandi/mandiData";

/**
 * Owner-only "Market" panel: turns the cached wholesale (mandi) rates into plain
 * decisions — the supplier bargaining number today. Advisory only; it never
 * changes a shop price.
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

  useEffect(() => {
    let alive = true;
    void getMarketInsights().then((rows) => {
      if (alive) setInsights(rows);
    });
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (insights == null) return null; // nothing until the first read resolves

  const rates = insights.filter((it) => it.bargain);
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
    </>
  );
}
