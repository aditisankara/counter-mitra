import { useCallback, useEffect, useState } from "react";
import { db } from "../../db/db";
import type { Restock } from "../../db/types";
import { rupees } from "../../items/search";
import { amount } from "../notes/replies";
import { byMonth, type MonthTotal } from "../notes/store";

const shortDate = (at: number) => new Date(at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Everything the owner said came in: totals by month, then each note. */
export default function Stock({ onChange }: { onChange: () => void }) {
  const [rows, setRows] = useState<Restock[] | null>(null);
  const [totals, setTotals] = useState<MonthTotal[]>([]);
  const load = useCallback(async () => {
    const all = await db.restocks.orderBy("at").reverse().toArray();
    setRows(all);
    setTotals(byMonth(all, Date.now()));
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!rows) return <p className="muted">Loading…</p>;
  if (!rows.length) {
    return <p className="muted intro">Nothing noted yet. On the owner page, hold the button and say something like “I restocked 50 kg of sugar today”.</p>;
  }
  return (
    <>
      {totals.length > 0 && (
        <>
          <h2 className="group">By month</h2>
          <div className="rows">
            {totals.map((t) => (
              <div className="hist-row" key={t.name}>
                <span>{t.name}</span>
                <strong>{amount(t.thisMonth, t.unit as Restock["baseUnit"], "en")}</strong>
                <span className="hist-meta muted">This month so far. Last month: {amount(t.lastMonth, t.unit as Restock["baseUnit"], "en")}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <h2 className="group">All notes</h2>
      {rows.map((r) => (
        <div className="hist-row" key={r.id}>
          <span>{r.itemName}</span>
          <strong>{amount(r.quantity, r.baseUnit, "en")}</strong>
          <span className="hist-meta muted">
            {shortDate(r.at)} · selling at {rupees(r.priceThen)}{r.cost != null && ` · bought at ${rupees(r.cost)}`}
            <button
              className="text-btn quiet" aria-label={`Delete the note for ${r.itemName}, ${shortDate(r.at)}`}
              onClick={async () => {
                if (!confirm(`Delete this note: ${amount(r.quantity, r.baseUnit, "en")} of ${r.itemName}?`)) return;
                await db.restocks.delete(r.id as number);
                await load();
                onChange();
              }}
            >
              Delete
            </button>
          </span>
        </div>
      ))}
    </>
  );
}
