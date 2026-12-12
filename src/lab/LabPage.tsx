import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { db, getSettings } from "../db/db";
import type { LabClip } from "../db/types";
import { universalPack } from "../lang";
import { buildMatchIndex, parse, type ParseContext, type ParseResult } from "../parser";
import {
  RecognitionError,
  listAdapters,
  makeAdapter,
  type RecognitionController,
} from "../recognition";
import { computeStats } from "./stats";
import { downloadCsv, toCsv } from "./csv";

const ADAPTERS = listAdapters();

export default function LabPage() {
  const [clips, setClips] = useState<LabClip[]>([]);
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [engineId, setEngineId] = useState(ADAPTERS[0].id);
  const [forceLang, setForceLang] = useState("hi"); // ISO code; "" = engine default
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  const adapter = useMemo(() => makeAdapter(engineId), [engineId]);
  const controllerRef = useRef<RecognitionController | null>(null);
  const [parseCtx, setParseCtx] = useState<ParseContext | null>(null);

  useEffect(() => {
    (async () => {
      const items = await db.items.toArray();
      const s = await getSettings();
      const pack = universalPack();
      setParseCtx({
        pack,
        index: buildMatchIndex(items, pack),
        threshold: s.confidenceThreshold,
      });
    })();
  }, []);

  const refresh = useCallback(async () => {
    setClips(await db.labClips.orderBy("recordedAt").reverse().toArray());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // On first load, auto-select the first engine that's actually usable, so the
  // app works without any API key (lands on browser Web Speech when Sarvam's
  // proxy/key isn't set). After that the user controls the picker.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const a of ADAPTERS) {
        try {
          if (await a.isAvailable()) {
            if (!cancelled) setEngineId(a.id);
            return;
          }
        } catch {
          /* try next */
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let ok = true;
    setAvailable(null);
    adapter.isAvailable().then((v) => ok && setAvailable(v));
    return () => {
      ok = false;
    };
  }, [adapter]);

  const startRec = useCallback(async () => {
    if (busy || recording) return;
    setError(null);
    try {
      const controller = adapter.create();
      controllerRef.current = controller;
      await controller.start({ languages: forceLang ? [forceLang] : undefined });
      setRecording(true);
    } catch (e) {
      controllerRef.current = null;
      setError(describe(e));
    }
  }, [adapter, busy, recording, forceLang]);

  const stopRecAndRun = useCallback(async () => {
    if (!recording || !controllerRef.current) return;
    setRecording(false);
    setBusy(true);
    const controller = controllerRef.current;
    controllerRef.current = null;
    try {
      const result = await controller.stop();
      const clip: LabClip = {
        label: label.trim() || "(unlabelled)",
        note: note.trim() || undefined,
        transcript: result.transcript,
        alternatives: result.alternatives,
        detectedLanguage: result.detectedLanguage,
        elapsedMs: Math.round(result.elapsedMs),
        serverTimeMs: result.serverTimeMs,
        adapterId: result.adapterId,
        judged: "unjudged",
        recordedAt: Date.now(),
      };
      await db.labClips.add(clip);
      if (result.transcript === "") {
        setError("Nothing heard — on the counter this would say “say it again”.");
      }
    } catch (e) {
      setError(describe(e));
      await db.labClips.add({
        label: label.trim() || "(unlabelled)",
        note: `ERROR: ${describe(e)}`,
        transcript: null,
        detectedLanguage: null,
        elapsedMs: null,
        serverTimeMs: null,
        adapterId: engineId,
        judged: "unjudged",
        recordedAt: Date.now(),
      });
    } finally {
      setBusy(false);
      await refresh();
    }
  }, [recording, label, note, engineId, refresh]);

  const judge = useCallback(
    async (clip: LabClip, judged: LabClip["judged"]) => {
      if (clip.id == null) return;
      await db.labClips.update(clip.id, { judged });
      await refresh();
    },
    [refresh],
  );

  const remove = useCallback(
    async (clip: LabClip) => {
      if (clip.id == null) return;
      await db.labClips.delete(clip.id);
      await refresh();
    },
    [refresh],
  );

  const clearAll = useCallback(async () => {
    if (!clips.length) return;
    if (!confirm(`Delete all ${clips.length} lab clips? This can't be undone.`)) return;
    await db.labClips.clear();
    await refresh();
  }, [clips.length, refresh]);

  const exportCsv = useCallback(() => {
    const rows = clips.map((c) => ({
      label: c.label,
      transcript: c.transcript ?? "",
      alternatives: (c.alternatives ?? []).slice(1).join(" | "),
      detected_language: c.detectedLanguage ?? "",
      judged: c.judged,
      roundtrip_ms: c.elapsedMs ?? "",
      under_1500ms: c.elapsedMs != null ? (c.elapsedMs < 1500 ? "yes" : "no") : "",
      engine: c.adapterId,
      note: c.note ?? "",
      recorded_at: new Date(c.recordedAt).toISOString(),
    }));
    const columns = [
      "label", "transcript", "alternatives", "detected_language", "judged",
      "roundtrip_ms", "under_1500ms", "engine", "note", "recorded_at",
    ];
    downloadCsv(`counter-mitra-lab-${Date.now()}.csv`, toCsv(rows, columns));
  }, [clips]);

  const stats = computeStats(clips);
  const pct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
  const ms = (v: number | null) => (v == null ? "—" : `${v} ms`);

  return (
    <div className="lab">
      <header className="lab-head">
        <h1>Counter Mitra — Lab</h1>
        <AvailBadge mode={adapter.mode} available={available} />
      </header>

      <p className="lab-intro">
        Record real helpers saying real orders, run them through a speech engine,
        and measure accuracy + speed. Judge each transcript; export a spreadsheet.
        These transcripts can become parser test cases. Compare engines
        with the picker below.
      </p>

      <section className="lab-record card">
        <div className="pickers">
          <label>
            Engine
            <select value={engineId} onChange={(e) => setEngineId(e.target.value)}>
              {ADAPTERS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Language
            <select value={forceLang} onChange={(e) => setForceLang(e.target.value)}>
              <option value="hi">Hindi (hi-IN)</option>
              <option value="en">English (en-IN)</option>
              <option value="ta">Tamil (ta-IN)</option>
              <option value="te">Telugu (te-IN)</option>
              <option value="mr">Marathi (mr-IN)</option>
              <option value="bn">Bengali (bn-IN)</option>
              <option value="kn">Kannada (kn-IN)</option>
              <option value="">Engine default</option>
            </select>
          </label>
        </div>

        <label className="full">
          What should the speaker say? (the correct answer)
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder='e.g. "quarter kg sugar" / "paav kg cheeni"'
          />
        </label>
        <label className="full">
          Note (speaker, accent, noise, device) — optional
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Ramesh, loud fan, old Redmi"
          />
        </label>

        <button
          className={`talk-btn ${recording ? "rec" : ""}`}
          disabled={busy || available === false}
          onPointerDown={startRec}
          onPointerUp={stopRecAndRun}
          onPointerLeave={() => recording && stopRecAndRun()}
        >
          {available === false
            ? "Engine unavailable in this browser"
            : recording
              ? "● Listening… release to finish"
              : busy
                ? "Working…"
                : "Hold to record"}
        </button>
        {error && <p className="err">{error}</p>}
      </section>

      <section className="lab-stats card">
        <Stat label="Clips" value={String(stats.total)} />
        <Stat label="Judged" value={String(stats.judged)} />
        <Stat label="Accuracy" value={pct(stats.accuracy)} />
        <Stat label="Median latency" value={ms(stats.medianLatencyMs)} />
        <Stat label="p90 latency" value={ms(stats.p90LatencyMs)} />
        <Stat label="Under 1.5s" value={pct(stats.under1500Rate)} />
        <div className="stats-actions">
          <button className="secondary" onClick={exportCsv} disabled={!clips.length}>
            Export CSV
          </button>
          <button className="danger" onClick={clearAll} disabled={!clips.length}>
            Clear
          </button>
        </div>
      </section>

      <section className="lab-list">
        {clips.length === 0 && (
          <p className="muted">No clips yet. Hold the button above and speak.</p>
        )}
        {clips.map((c) => (
          <div className="clip card" key={c.id}>
            <div className="clip-top">
              <strong>{c.label}</strong>
              <span className={`pill ${c.judged}`}>{c.judged}</span>
            </div>
            <div className="clip-transcript">
              {c.transcript === null ? (
                <em className="muted">not transcribed</em>
              ) : c.transcript === "" ? (
                <em className="muted">(nothing heard)</em>
              ) : (
                <span>“{c.transcript}”</span>
              )}
              {c.detectedLanguage && <span className="lang-tag">{c.detectedLanguage}</span>}
            </div>
            {c.alternatives && c.alternatives.length > 1 && (
              <div className="alts muted">
                also heard: {c.alternatives.slice(1).map((a) => `“${a}”`).join(", ")}
              </div>
            )}
            {c.transcript && parseCtx && (
              <div className="parse-preview">
                parser → {fmtParse(parse(c.transcript, parseCtx))}
              </div>
            )}
            <div className="clip-meta muted">
              <span>{c.adapterId}</span>
              {c.elapsedMs != null && (
                <span className={c.elapsedMs < 1500 ? "ok" : "slow"}>
                  {" · "}
                  {c.elapsedMs} ms{c.elapsedMs >= 1500 ? " (slow)" : ""}
                </span>
              )}
              {c.note && <span> · {c.note}</span>}
            </div>
            <div className="clip-actions">
              <button onClick={() => judge(c, "correct")}>✓ correct</button>
              <button onClick={() => judge(c, "partial")}>~ partial</button>
              <button onClick={() => judge(c, "wrong")}>✗ wrong</button>
              <button className="danger" onClick={() => remove(c)}>
                delete
              </button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

function AvailBadge({
  mode,
  available,
}: {
  mode: "live" | "audio";
  available: boolean | null;
}) {
  if (available === null) return <span className="health muted">checking…</span>;
  if (available) return <span className="health ok">ready · {mode}</span>;
  return (
    <span className="health slow">
      {mode === "audio" ? "proxy/key not ready" : "not supported here"}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="stat-v">{value}</span>
      <span className="stat-l">{label}</span>
    </div>
  );
}

function describe(e: unknown): string {
  if (e instanceof RecognitionError) return `${e.code}: ${e.message}`;
  return String(e);
}

/** One-line summary of what the parser made of a transcript (lab preview). */
function fmtParse(p: ParseResult): string {
  const qty =
    p.quantity != null ? ` · ${p.quantity}${p.unit ? ` ${p.unit}` : ""}` : "";
  switch (p.kind) {
    case "confirm":
      return "confirm ✓";
    case "cancel":
      return "cancel ✗";
    case "update":
      return `update · ${p.matched?.name ?? "?"} → ₹${p.price}`;
    case "lookup":
      if (p.multiple)
        return `lookup · ${p.certain ? "which?" : "did you mean?"} ${p.candidates.map((c) => c.name).join(" / ")}${qty}`;
      return `lookup · ${p.matched?.name ?? "?"}${p.certain ? "" : "?"}${qty} (${Math.round(p.confidence * 100)}%)`;
    default:
      return p.itemText ? `unknown · “${p.itemText}” not in list` : "unknown";
  }
}
