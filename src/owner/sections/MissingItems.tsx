import { useCallback, useEffect, useState } from "react";
import { db } from "../../db/db";
import type { BaseUnit, Item, MissingItem } from "../../db/types";
import { addMissingAsAlias, addMissingAsItem } from "../ownerData";

const UNITS: BaseUnit[] = ["kg", "g", "litre", "piece"];

export default function MissingItems({ onChange }: { onChange: () => void }) {
  const [missing, setMissing] = useState<MissingItem[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    const [m, it] = await Promise.all([
      db.missing.orderBy("count").reverse().toArray(),
      db.items.orderBy("name").toArray(),
    ]);
    setMissing(m);
    setItems(it);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const after = useCallback(async () => { await refresh(); onChange(); }, [refresh, onChange]);

  if (missing.length === 0) {
    return <p className="muted">No missing items yet. Items helpers asked for but that aren’t in the list show up here.</p>;
  }

  return (
    <div className="missing">
      {missing.map((m) => (
        <div className="miss-row" key={m.id}>
          <div className="miss-head">
            <span className="miss-q">“{m.lastRawTranscript}”</span>
            <span className="miss-count">asked {m.count}×</span>
          </div>
          {openId === m.id ? (
            <AddForm
              missing={m}
              items={items}
              onDone={() => { setOpenId(null); void after(); }}
            />
          ) : (
            <div className="miss-actions">
              <button className="secondary" onClick={() => setOpenId(m.id ?? null)}>+ New item</button>
              <button onClick={() => setOpenId(m.id ?? null)}>Alias of…</button>
              <button className="danger" onClick={async () => { await db.missing.delete(m.id as number); await after(); }}>Ignore</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function AddForm({ missing, items, onDone }: { missing: MissingItem; items: Item[]; onDone: () => void }) {
  const [mode, setMode] = useState<"item" | "alias">("item");
  const [name, setName] = useState(missing.lastRawTranscript);
  const [unit, setUnit] = useState<BaseUnit>("kg");
  const [price, setPrice] = useState("");
  const [targetId, setTargetId] = useState<number | "">("");

  return (
    <div className="miss-form">
      <div className="miss-tabs">
        <button className={mode === "item" ? "active" : ""} onClick={() => setMode("item")}>New item</button>
        <button className={mode === "alias" ? "active" : ""} onClick={() => setMode("alias")}>Alias of existing</button>
      </div>

      {mode === "item" ? (
        <>
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div className="erow-edit-row">
            <label>Unit
              <select value={unit} onChange={(e) => setUnit(e.target.value as BaseUnit)}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
            <label>Price ₹
              <input type="number" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
          </div>
          <div className="erow-actions">
            <button className="secondary" disabled={!name.trim() || price === ""} onClick={async () => {
              await addMissingAsItem(missing.id as number, {
                name: name.trim(), baseUnit: unit, pricePerUnit: Number(price), extraAliases: [],
              });
              onDone();
            }}>Add item</button>
            <button onClick={onDone}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <label>Add “{missing.lastRawTranscript}” as an alias of:
            <select value={targetId} onChange={(e) => setTargetId(e.target.value ? Number(e.target.value) : "")}>
              <option value="">Choose item…</option>
              {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
            </select>
          </label>
          <div className="erow-actions">
            <button className="secondary" disabled={targetId === ""} onClick={async () => {
              await addMissingAsAlias(missing.id as number, Number(targetId));
              onDone();
            }}>Add alias</button>
            <button onClick={onDone}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}
