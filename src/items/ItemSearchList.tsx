import { useMemo, useState } from "react";
import Icon from "../components/Icon";
import { unconfirmed } from "../db/confirmed";
import type { Item } from "../db/types";
import ItemPrice from "./ItemPrice";
import { localName, searchItems } from "./search";

/** Search box + plain list of items. Used by the counter and by owner mode. */
export default function ItemSearchList({ items, onPick, note }: { items: Item[]; onPick: (item: Item) => void; note?: (item: Item) => string | undefined }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => searchItems(items, query), [items, query]);
  return (
    <>
      <div className="search" role="search">
        <Icon name="search" />
        <input
          type="text" enterKeyHint="search" value={query} placeholder="Search items" aria-label="Search items"
          autoComplete="off" autoCorrect="off" spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button className="icon-btn" aria-label="Clear search" onClick={() => setQuery("")}><Icon name="close" /></button>
        )}
      </div>
      {query.trim() !== "" && (
        <p className="search-count" aria-live="polite">
          {shown.length === 0 ? `No items match “${query.trim()}”.` : `${shown.length} found`}
        </p>
      )}
      <div className="item-list">
        {shown.map((it) => (
          <button key={it.id} className="item-row" onClick={() => onPick(it)}>
            <span className="item-name">{it.name}{localName(it) && <small>{localName(it)}</small>}{note?.(it) && <small className="item-note">{note(it)}</small>}{unconfirmed(it) && <small className="item-unchecked">Price not checked</small>}</span>
            <ItemPrice item={it} />
          </button>
        ))}
      </div>
    </>
  );
}
