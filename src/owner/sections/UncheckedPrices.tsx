import { useEffect, useState } from "react";
import type { Item } from "../../db/types";
import ItemSearchList from "../../items/ItemSearchList";
import { db } from "../../db/db";
import { acceptPrices } from "../ownerData";

/**
 * The starter estimates the owner has not checked yet. Change any one by tapping
 * it, or accept them all as they are in two taps.
 */
export default function UncheckedPrices({ onChange, onPick }: { onChange: () => void; onPick: (id: number) => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState<number | null>(null);

  const load = () => db.items.orderBy("name").filter((i) => i.confirmed === false).toArray().then(setItems);
  useEffect(() => { void load(); }, []);

  if (!items) return <p className="muted">Loading…</p>;
  if (items.length === 0) {
    return <p className="muted" data-testid="unchecked-none">{done ? `Done. ${done} prices are now yours.` : "Every price is checked."}</p>;
  }

  const acceptAll = async () => {
    const n = await acceptPrices(items.map((i) => i.id as number));
    setDone(n); setSure(false);
    onChange();
    await load();
  };

  return (
    <>
      <p className="muted">
        These came with the app. Helpers hear “not checked” after each one. Tap an item to change its price.
      </p>
      <div className="unchecked-box">
        {!sure ? (
          <button className="secondary wide-btn" data-testid="unchecked-accept-all" onClick={() => setSure(true)}>
            Accept all {items.length} as they are
          </button>
        ) : (
          <>
            <p data-testid="unchecked-accept-question">Are all {items.length} prices right for your shop?</p>
            <button className="primary wide-btn" data-testid="unchecked-accept-yes" onClick={() => void acceptAll()}>Yes, accept all {items.length}</button>
            <button className="text-btn wide-btn" data-testid="unchecked-accept-no" onClick={() => setSure(false)}>No, go back</button>
          </>
        )}
      </div>
      <ItemSearchList items={items} onPick={(it) => onPick(it.id as number)} />
    </>
  );
}
