import { useEffect, useState } from "react";
import { db } from "../../db/db";
import type { PriceChange } from "../../db/types";
import { rupees } from "../../items/search";

function historyDate(value: number): string {
  const date = new Date(value);
  return Number.isFinite(value) && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString()
    : "Date unavailable";
}

export default function PriceHistory() {
  const [rows, setRows] = useState<Array<PriceChange & { name: string }>>([]);

  useEffect(() => {
    (async () => {
      const [history, items] = await Promise.all([
        db.priceHistory.orderBy("changedAt").reverse().limit(80).toArray(),
        db.items.toArray(),
      ]);
      const names = new Map(items.filter((i) => i.id != null).map((i) => [i.id as number, i.name]));
      setRows(history.map((h) => ({ ...h, name: names.get(h.itemId) ?? `#${h.itemId}` })));
    })();
  }, []);

  if (rows.length === 0) return <p className="muted">No price changes yet.</p>;

  return (
    <div className="history">
      {rows.map((r) => (
        <div className="hist-row" key={r.id}>
          <span className="hist-name">{r.name}</span>
          <span className="hist-change">
            {r.oldPrice == null ? "new" : rupees(r.oldPrice)} → <strong>{rupees(r.newPrice)}</strong>
          </span>
          <span className="hist-meta muted">
            {historyDate(r.changedAt)} · {r.source.replace("owner-", "")}
          </span>
        </div>
      ))}
    </div>
  );
}
