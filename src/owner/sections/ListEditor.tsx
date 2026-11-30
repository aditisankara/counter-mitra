import { useCallback, useEffect, useState } from "react";
import { db } from "../../db/db";
import type { BaseUnit, Item } from "../../db/types";
import { addItem, deleteItem, editItem } from "../ownerData";

const UNITS: BaseUnit[] = ["kg", "g", "litre", "piece"];

export default function ListEditor({ onChange }: { onChange: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [editId, setEditId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    setItems(await db.items.orderBy("name").toArray());
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const after = useCallback(async () => {
    await refresh();
    onChange();
  }, [refresh, onChange]);

  return (
    <div className="editor">
      <AddItem onAdd={after} />
      <div className="editor-list">
        {items.map((it) =>
          editId === it.id ? (
            <EditRow key={it.id} item={it} onDone={() => { setEditId(null); void after(); }} />
          ) : (
            <PriceRow key={it.id} item={it} onEdit={() => setEditId(it.id ?? null)} onSaved={after} />
          ),
        )}
      </div>
    </div>
  );
}

function PriceRow({ item, onEdit, onSaved }: { item: Item; onEdit: () => void; onSaved: () => void }) {
  const [price, setPrice] = useState(String(item.pricePerUnit));
  const dirty = Number(price) !== item.pricePerUnit && price !== "";
  return (
    <div className="erow">
      <div className="erow-main">
        <span className="erow-name">{item.name}</span>
        <span className="erow-aliases muted">{item.aliases.slice(0, 4).join(", ")}</span>
      </div>
      <div className="erow-price">
        <span>₹</span>
        <input
          type="number"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <span className="muted">/{item.baseUnit}</span>
      </div>
      <div className="erow-actions">
        {dirty && (
          <button
            className="secondary"
            onClick={async () => {
              await editItem(item.id as number, { pricePerUnit: Number(price) });
              onSaved();
            }}
          >
            Save
          </button>
        )}
        <button onClick={onEdit}>✎</button>
      </div>
    </div>
  );
}

function EditRow({ item, onDone }: { item: Item; onDone: () => void }) {
  const [name, setName] = useState(item.name);
  const [aliases, setAliases] = useState(item.aliases.join(", "));
  const [unit, setUnit] = useState<BaseUnit>(item.baseUnit);
  const [group, setGroup] = useState(item.variantGroup ?? "");

  return (
    <div className="erow erow-edit">
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Aliases (comma separated)
        <input value={aliases} onChange={(e) => setAliases(e.target.value)} />
      </label>
      <div className="erow-edit-row">
        <label>Unit
          <select value={unit} onChange={(e) => setUnit(e.target.value as BaseUnit)}>
            {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label>Variant group
          <input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="e.g. oil" />
        </label>
      </div>
      <div className="erow-actions">
        <button className="secondary" onClick={async () => {
          await editItem(item.id as number, {
            name: name.trim(),
            aliases: aliases.split(",").map((a) => a.trim()).filter(Boolean),
            baseUnit: unit,
            variantGroup: group.trim() || null,
          });
          onDone();
        }}>Save</button>
        <button className="danger" onClick={async () => {
          if (confirm(`Delete "${item.name}"?`)) { await deleteItem(item.id as number); onDone(); }
        }}>Delete</button>
        <button onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

function AddItem({ onAdd }: { onAdd: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [aliases, setAliases] = useState("");
  const [unit, setUnit] = useState<BaseUnit>("kg");
  const [price, setPrice] = useState("");

  const canAdd = name.trim() && price !== "" && Number(price) >= 0;

  if (!open) {
    return <button className="secondary add-toggle" onClick={() => setOpen(true)}>+ Add item</button>;
  }
  return (
    <div className="erow erow-edit">
      <label>Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Aliases (comma separated)
        <input value={aliases} onChange={(e) => setAliases(e.target.value)} />
      </label>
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
        <button className="secondary" disabled={!canAdd} onClick={async () => {
          await addItem({
            name: name.trim(),
            aliases: aliases.split(",").map((a) => a.trim()).filter(Boolean),
            baseUnit: unit,
            pricePerUnit: Number(price),
          });
          setName(""); setAliases(""); setPrice(""); setOpen(false);
          onAdd();
        }}>Add</button>
        <button onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </div>
  );
}
