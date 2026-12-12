import { useCallback, useEffect, useState } from "react";
import { db } from "../../db/db";
import type { BaseUnit, Item, MissingItem } from "../../db/types";
import { addMissingAsAlias, addMissingAsItem } from "../ownerData";
import { UNITS } from "./ItemPages";

type Mode = "item" | "alias";

/** Just the item ("rajma") when it is plainly part of what was said ("2 kilo rajma"). */
const itemName = (m: MissingItem) =>
  m.lastRawTranscript.toLocaleLowerCase().includes(m.normalizedQuery) ? m.normalizedQuery : m.lastRawTranscript;

export default function MissingItems({ onChange }: { onChange: () => void }) {
  const [missing, setMissing] = useState<MissingItem[] | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<{ id: number; mode: Mode } | null>(null);

  const refresh = useCallback(async () => {
    const [m, it] = await Promise.all([
      db.missing.orderBy("count").reverse().toArray(),
      db.items.orderBy("name").toArray(),
    ]);
    setMissing(m);
    setItems(it);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const after = useCallback(async () => { setOpen(null); await refresh(); onChange(); }, [refresh, onChange]);

  if (!missing) return null;
  if (missing.length === 0) {
    return <p className="muted intro">Nothing here. When someone asks for an item you don’t list, it shows up on this page.</p>;
  }

  return (
    <>
      <p className="muted intro">People asked for these at the counter.</p>
      {missing.map((m) => {
        const id = m.id as number;
        return (
          <section className="entry" key={id}>
            <div className="entry-head">
              <h2>{itemName(m)}</h2>
              <span className="muted">{m.count === 1 ? "once" : `${m.count} times`}</span>
            </div>
            {open?.id === id ? (
              open.mode === "item"
                ? <NewItemForm missing={m} onDone={after} onCancel={() => setOpen(null)} />
                : <AliasForm missing={m} items={items} onDone={after} onCancel={() => setOpen(null)} />
            ) : (
              <div className="actions left">
                <button className="primary" onClick={() => setOpen({ id, mode: "item" })}>Add item</button>
                <button onClick={() => setOpen({ id, mode: "alias" })}>Same as…</button>
                <button className="text-btn quiet" onClick={async () => { await db.missing.delete(id); await after(); }}>Ignore</button>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

interface FormProps { missing: MissingItem; onDone: () => Promise<void>; onCancel: () => void }

function NewItemForm({ missing, onDone, onCancel }: FormProps) {
  const [name, setName] = useState(itemName(missing));
  const [unit, setUnit] = useState<BaseUnit>("kg");
  const [price, setPrice] = useState("");
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      await addMissingAsItem(missing.id as number, { name: name.trim(), baseUnit: unit, pricePerUnit: Number(price), extraAliases: [] });
      await onDone();
    }}>
      <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="field-pair">
        <label className="field">Price ₹<input autoFocus type="number" inputMode="decimal" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className="field">Sold by
          <select value={unit} onChange={(e) => setUnit(e.target.value as BaseUnit)}>
            {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
      </div>
      <div className="actions left">
        <button className="primary" disabled={!name.trim() || price === "" || !(Number(price) >= 0)}>Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function AliasForm({ missing, items, onDone, onCancel }: FormProps & { items: Item[] }) {
  const [targetId, setTargetId] = useState<number | "">("");
  return (
    <form onSubmit={async (e) => {
      e.preventDefault();
      await addMissingAsAlias(missing.id as number, Number(targetId));
      await onDone();
    }}>
      <label className="field">This is another name for
        <select value={targetId} onChange={(e) => setTargetId(e.target.value ? Number(e.target.value) : "")}>
          <option value="">Choose an item</option>
          {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
        </select>
      </label>
      <div className="actions left">
        <button className="primary" disabled={targetId === ""}>Save</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
