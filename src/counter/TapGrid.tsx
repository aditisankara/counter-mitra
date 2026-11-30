import type { Item } from "../db/types";

/**
 * Offline fallback: every item as a large button. No recognition, no network —
 * works with no signal, in noise, or after repeated voice failures. Tapping an
 * item reads out its per-unit price.
 */
export default function TapGrid({
  items,
  onTap,
  onBack,
}: {
  items: Item[];
  onTap: (item: Item) => void;
  onBack: () => void;
}) {
  const sorted = [...items].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div className="tapgrid">
      <div className="tapgrid-head">
        <button className="back" onClick={onBack}>
          ← Back
        </button>
        <span>Tap an item</span>
      </div>
      <div className="grid">
        {sorted.map((it) => (
          <button key={it.id} className="grid-item" onClick={() => onTap(it)}>
            <span className="gi-name">{it.name}</span>
            <span className="gi-price">₹{Math.round(it.pricePerUnit)}</span>
            <span className="gi-unit">/ {it.baseUnit}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
