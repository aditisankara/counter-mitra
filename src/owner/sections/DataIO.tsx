import { useRef, useState } from "react";
import { db } from "../../db/db";
import type { LookupLog } from "../../db/types";
import { reseedItems } from "../../db/seed";
import { toCsv, downloadCsv } from "../../lab/csv";
import { downloadText } from "../download";
import { importBundle, loadExport, parseImport } from "../ownerData";

export default function DataIO({ onChange }: { onChange: () => void }) {
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const exportList = async () => {
    const bundle = await loadExport();
    downloadText(`counter-mitra-list-${Date.now()}.json`, JSON.stringify(bundle, null, 2));
  };

  const exportLookups = async () => {
    const logs = (await db.lookups.orderBy("at").toArray()) as LookupLog[];
    const rows = logs.map((l) => ({
      at: new Date(l.at).toISOString(),
      outcome: l.outcome,
      transcript: l.rawTranscript,
      kind: l.interpretation.kind,
      item_id: l.interpretation.matchedItemId ?? "",
      quantity: l.interpretation.quantity ?? "",
      unit: l.interpretation.unit ?? "",
      price: l.interpretation.price ?? "",
      confidence: l.confidence.toFixed(2),
      time_ms: l.timeTakenMs,
      retry: l.isRetry ? "yes" : "no",
      engine: l.adapter,
    }));
    const cols = ["at", "outcome", "transcript", "kind", "item_id", "quantity", "unit", "price", "confidence", "time_ms", "retry", "engine"];
    downloadCsv(`counter-mitra-lookups-${Date.now()}.csv`, toCsv(rows, cols));
  };

  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseImport(text);
      const res = await importBundle(parsed, mode);
      setMsg(`Imported: ${res.added} added, ${res.updated} updated.`);
      onChange();
    } catch (e) {
      setMsg(`Import failed: ${String(e instanceof Error ? e.message : e)}`);
    }
  };

  return (
    <div className="dataio">
      <section className="card">
        <h3>Export</h3>
        <div className="io-btns">
          <button className="secondary" onClick={() => void exportList()}>Export list (JSON)</button>
          <button onClick={() => void exportLookups()}>Export lookups (CSV)</button>
        </div>
        <p className="muted">The list export is also your backup. Keep it safe.</p>
      </section>

      <section className="card">
        <h3>Import list</h3>
        <label className="io-mode">
          <input type="radio" checked={mode === "merge"} onChange={() => setMode("merge")} /> Merge (update by name, keep others)
        </label>
        <label className="io-mode">
          <input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} /> Replace (wipe and load)
        </label>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); e.target.value = ""; }}
        />
        <button className="secondary" onClick={() => fileRef.current?.click()}>Choose file…</button>
        {msg && <p className={msg.startsWith("Import failed") ? "err" : "ok"}>{msg}</p>}
      </section>

      <section className="card">
        <h3>Reset item list</h3>
        <p className="muted">
          Replaces the item list with the latest built-in set (picks up new names
          and aliases). Prices go back to the seed values. Your PIN, logs and
          missing list are kept.
        </p>
        <button
          className="danger"
          onClick={async () => {
            if (!confirm("Reset the item list to the built-in set? Custom items and price edits will be lost.")) return;
            const n = await reseedItems();
            setMsg(`Reset — reseeded ${n} items.`);
            onChange();
          }}
        >
          Reset & reseed items
        </button>
      </section>
    </div>
  );
}
