import { unconfirmed } from "../db/confirmed";
import type { Item } from "../db/types";
import { rupees } from "./search";

/** A price on a list. One the owner has not checked is dashed and marked "?". */
export default function ItemPrice({ item }: { item: Item }) {
  if (!unconfirmed(item)) return <span className="item-price">{rupees(item.pricePerUnit)}<small>/{item.baseUnit}</small></span>;
  return (
    <span className="item-price unchecked" aria-label={`${rupees(item.pricePerUnit)} per ${item.baseUnit}, not checked`}>
      {rupees(item.pricePerUnit)}<small>/{item.baseUnit}</small><b aria-hidden="true">?</b>
    </span>
  );
}
