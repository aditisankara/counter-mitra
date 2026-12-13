import { useEffect, useState, type FormEvent } from "react";
import PageHead from "../../components/PageHead";
import { db } from "../../db/db";
import type { BaseUnit, Item } from "../../db/types";
import { acceptPrices, addItem, deleteItem, editItem } from "../ownerData";
import VoiceUpdate from "./VoiceUpdate";

export const UNITS: BaseUnit[] = ["kg", "g", "litre", "piece", "bunch"];
const splitAliases = (text: string) => text.split(",").map((a) => a.trim()).filter(Boolean);
const validPrice = (text: string) => text.trim() !== "" && Number.isFinite(Number(text)) && Number(text) >= 0;

interface Draft { name: string; aliases: string; unit: BaseUnit; price: string; group: string }

function Fields({ draft, set }: { draft: Draft; set: (patch: Partial<Draft>) => void }) {
  return (
    <>
      <label className="field price-field">
        Price per {draft.unit}
        <span>₹<input type="number" inputMode="decimal" min="0" step="any" value={draft.price} onChange={(e) => set({ price: e.target.value })} /></span>
      </label>
      <label className="field">Name<input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label className="field">
        Also called
        <textarea rows={2} value={draft.aliases} onChange={(e) => set({ aliases: e.target.value })} />
        <small>Other names or spellings, separated by commas</small>
      </label>
      <label className="field">
        Sold by
        <select value={draft.unit} onChange={(e) => set({ unit: e.target.value as BaseUnit })}>
          {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </label>
      <label className="field">
        Group
        <input value={draft.group} placeholder="For example, oil" onChange={(e) => set({ group: e.target.value })} />
        <small>Items in a group are offered as a choice</small>
      </label>
    </>
  );
}

export function EditItemPage({ id, onBack, onSaved }: { id: number; onBack: () => void; onSaved: () => void }) {
  const [item, setItem] = useState<Item | null | undefined>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  useEffect(() => {
    void db.items.get(id).then((it) => {
      setItem(it);
      if (it) setDraft({ name: it.name, aliases: it.aliases.join(", "), unit: it.baseUnit, price: String(it.pricePerUnit), group: it.variantGroup ?? "" });
    });
  }, [id]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!item || !draft) return;
    // Send only what changed, so an untouched price adds no history entry.
    const patch: Parameters<typeof editItem>[1] = {};
    const aliases = splitAliases(draft.aliases);
    if (draft.name.trim() !== item.name) patch.name = draft.name.trim();
    if (aliases.join("\n") !== item.aliases.join("\n")) patch.aliases = aliases;
    if (draft.unit !== item.baseUnit) patch.baseUnit = draft.unit;
    if (Number(draft.price) !== item.pricePerUnit) patch.pricePerUnit = Number(draft.price);
    if ((draft.group.trim() || null) !== (item.variantGroup ?? null)) patch.variantGroup = draft.group.trim() || null;
    if (Object.keys(patch).length > 0) await editItem(id, patch);
    onSaved();
  };

  return (
    <div className="page">
      <PageHead title={item?.name ?? "Item"} onBack={onBack} />
      {item === undefined && <p className="muted">This item is no longer on your list.</p>}
      {item && draft && (
        <form onSubmit={(e) => void save(e)}>
          <Fields draft={draft} set={(patch) => setDraft({ ...draft, ...patch })} />
          {item.confirmed === false && (
            <div className="unchecked-box" data-testid="item-unchecked-box">
              <p><b aria-hidden="true">?</b>This price is an estimate. Helpers hear “not checked” until you change it or accept it.</p>
              <button
                type="button" className="secondary wide-btn" data-testid="item-accept-price"
                onClick={async () => { await acceptPrices([id]); onSaved(); }}
              >
                Accept ₹{item.pricePerUnit} as it is
              </button>
            </div>
          )}
          <button className="primary wide-btn" disabled={!draft.name.trim() || !validPrice(draft.price)}>Save</button>
          <button
            type="button" className="text-btn wide-btn"
            onClick={async () => {
              if (!confirm(`Delete “${item.name}”? This can’t be undone.`)) return;
              await deleteItem(id);
              onSaved();
            }}
          >
            Delete item
          </button>
        </form>
      )}
    </div>
  );
}

export function AddItemPage({ onBack, onSaved, onChange }: { onBack: () => void; onSaved: () => void; onChange: () => void }) {
  const [draft, setDraft] = useState<Draft>({ name: "", aliases: "", unit: "kg", price: "", group: "" });
  return (
    <div className="page">
      <PageHead title="Add item" onBack={onBack} />
      <details className="fold">
        <summary>Say it instead</summary>
        <VoiceUpdate onChange={onChange} />
      </details>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await addItem({
            name: draft.name.trim(), aliases: splitAliases(draft.aliases), baseUnit: draft.unit,
            pricePerUnit: Number(draft.price), variantGroup: draft.group.trim() || null,
          });
          onSaved();
        }}
      >
        <Fields draft={draft} set={(patch) => setDraft({ ...draft, ...patch })} />
        <button className="primary wide-btn" disabled={!draft.name.trim() || !validPrice(draft.price)}>Add item</button>
      </form>
    </div>
  );
}
