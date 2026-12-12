import { useMemo } from "react";
import PageHead from "../components/PageHead";
import type { Item } from "../db/types";
import ItemSearchList from "../items/ItemSearchList";

/**
 * Offline fallback: every item in a searchable list. No recognition, no network —
 * works with no signal, in noise, or after repeated voice failures. Tapping an
 * item reads out its per-unit price.
 */
export default function TapGrid({ items, onTap, onBack }: {
  items: Item[];
  onTap: (item: Item) => void;
  onBack: () => void;
}) {
  const sorted = useMemo(() => [...items].sort((a, b) => a.name.localeCompare(b.name)), [items]);
  return (
    <div className="page">
      <PageHead title="Items" onBack={onBack} />
      <ItemSearchList items={sorted} onPick={onTap} />
    </div>
  );
}
