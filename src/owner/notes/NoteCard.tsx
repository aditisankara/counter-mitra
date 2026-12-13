import { localizedName } from "../../counter/resolve";
import type { Item } from "../../db/types";
import { rupees } from "../../items/search";
import { amount, day, type Lang } from "./replies";

export interface NoteRow { item: Item; oldPrice?: number; newPrice?: number; stock?: number; cost?: number; daysAgo: number }

/** What was (or will be) written down, one block per item. */
export default function NoteCard({ rows, language }: { rows: NoteRow[]; language: Lang }) {
  return (
    <div className="notes">
      {rows.map((r) => (
        <div className="note" key={r.item.id}>
          <p className="note-item">{localizedName(r.item, language)}</p>
          {r.newPrice !== undefined && (
            <p className="note-price">
              {r.oldPrice !== undefined && r.oldPrice !== r.newPrice && <s>{rupees(r.oldPrice)}</s>}
              {rupees(r.newPrice)}<small>/{r.item.baseUnit}</small>
            </p>
          )}
          {r.stock !== undefined && (
            <p className="note-stock">
              +{amount(r.stock, r.item.baseUnit, language)} {day(r.daysAgo, language)}
              {r.cost !== undefined && <small>{` ${{ en: "bought at", hi: "खरीद", kn: "ಖರೀದಿ" }[language]} ${rupees(r.cost)}/${r.item.baseUnit}`}</small>}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
