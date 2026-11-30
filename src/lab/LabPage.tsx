import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "../db/db";
import type { LabClip } from "../db/types";
import { PushToTalkRecorder, isRecordingSupported } from "../audio/recorder";
import { WisprRestAdapter } from "../recognition/wisprAdapter";
import { RecognitionError } from "../recognition/types";
import { computeStats } from "./stats";
import { downloadCsv, toCsv } from "./csv";

const adapter = new WisprRestAdapter();

type Health = "checking" | "ready" | "no-key" | "down";

export default function LabPage() {
  const [clips, setClips] = useState<LabClip[]>([]);
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [forceLang, setForceLang] = useState<string>(""); // "" = autodetect
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<Health>("checking");
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<PushToTalkRecorder | null>(null);

  const refresh = useCallback(async () => {
    const all = await db.labClips.orderBy("recordedAt").reverse().toArray();
    setClips(all);
  }, []);

  useEffect(() => {
    refresh();
    (async () => {
      try {
        const res = await fetch("/api/health");
        if (!res.ok) return setHealth("down");
        const data = (await res.json()) as { hasKey?: boolean };
        setHealth(data.hasKey ? "ready" : "no-key");
      } catch {
        setHealth("down");
      }
    })();
  }, [refresh]);

  const startRec = useCallback(async () => {
    if (busy || recording) return;
    setError(null);
    if (!isRecordingSupported()) {
      setError("This browser can't capture audio (need getUserMedia + WebAudio).");
      return;
    }
    try {
      recorderRef.current = new PushToTalkRecorder();
      await recorderRef.current.start();
      setRecording(true);
    } catch (e) {
      setError(`Mic error: ${String(e)}`);
      recorderRef.current = null;
    }
  }, [busy, recording]);

  const stopRecAndRun = useCallback(async () => {
    if (!recording || !recorderRef.current) return;
    setRecording(false);
    setBusy(true);
    try {
      const rec = await recorderRef.current.stop();
      recorderRef.current = null;

      const clip: LabClip = {
        label: label.trim() || "(unlabelled)",
        note: note.trim() || undefined,
        transcript: null,
        detectedLanguage: null,
        elapsedMs: null,
        serverTimeMs: null,
        adapterId: adapter.id,
        judged: "unjudged",
        recordedAt: Date.now(),
        audio: rec.wav,
      };
      const id = (await db.labClips.add(clip)) as number;
      await refresh();

      // Run it through recognition (unless there's no key configured).
      if (health === "ready") {
        try {
          const result = await adapter.transcribe(rec, {
            languages: forceLang ? [forceLang] : undefined,
          });
          await db.labClips.update(id, {
            transcript: result.transcript,
            detectedLanguage: result.detectedLanguage,
            elapsedMs: Math.round(result.elapsedMs),
            serverTimeMs: result.serverTimeMs,
          });
        } catch (e) {
          const msg =
            e instanceof RecognitionError ? `${e.code}: ${e.message}` : String(e);
          setError(`Transcription failed — ${msg}`);
        }
      } else {
        setError(
          "Clip saved, but transcription is off (no API key). Add WISPRFLOW_API_KEY to .env and restart the server to run clips.",
        );
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  }, [recording, label, note, forceLang, health, refresh]);

  const rerun = useCallback(
    async (clip: LabClip) => {
      if (!clip.audio || clip.id == null || health !== "ready") return;
      setBusy(true);
      setError(null);
      try {
        const buf = await clip.audio.arrayBuffer();
        const base64 = arrayBufferToBase64(buf);
        const result = await adapter.transcribe(
          { wav: clip.audio, base64, durationMs: 0, peak: 1 },
          { languages: forceLang ? [forceLang] : undefined },
        );
        await db.labClips.update(clip.id, {
          transcript: result.transcript,
          detectedLanguage: result.detectedLanguage,
          elapsedMs: Math.round(result.elapsedMs),
          serverTimeMs: result.serverTimeMs,
          judged: "unjudged",
        });
        await refresh();
      } catch (e) {
        setError(`Re-run failed: ${String(e)}`);
      } finally {
        setBusy(false);
      }
    },
    [forceLang, health, refresh],
  );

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

  const exportCsv = useCallback(() => {
    const rows = clips.map((c) => ({
      label: c.label,
      transcript: c.transcript ?? "",
      detected_language: c.detectedLanguage ?? "",
      judged: c.judged,
      roundtrip_ms: c.elapsedMs ?? "",
      server_ms: c.serverTimeMs ?? "",
      under_1500ms: c.elapsedMs != null ? (c.elapsedMs < 1500 ? "yes" : "no") : "",
      note: c.note ?? "",
      recorded_at: new Date(c.recordedAt).toISOString(),
      adapter: c.adapterId,
    }));
    const columns = [
      "label", "transcript", "detected_language", "judged", "roundtrip_ms",
      "server_ms", "under_1500ms", "note", "recorded_at", "adapter",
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
        <HealthBadge health={health} />
      </header>

      <p className="lab-intro">
        Record real helpers saying real orders, send them through Wispr Flow, and
        measure accuracy + speed. Judge each transcript; export a spreadsheet.
        These transcripts become parser test cases (Milestone 2).
      </p>

      <section className="lab-record card">
        <label>
          What should the speaker say? (the correct answer)
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder='e.g. "quarter kg sugar" / "paav kg cheeni"'
          />
        </label>
        <label>
          Note (speaker, accent, noise, device) — optional
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Ramesh, loud fan, old Redmi"
          />
        </label>
        <label className="lang-row">
          Language hint
          <select value={forceLang} onChange={(e) => setForceLang(e.target.value)}>
            <option value="">Autodetect</option>
            <option value="hi">Force Hindi (hi)</option>
            <option value="en">Force English (en)</option>
            <option value="ta">Force Tamil (ta)</option>
            <option value="te">Force Telugu (te)</option>
            <option value="mr">Force Marathi (mr)</option>
            <option value="bn">Force Bengali (bn)</option>
          </select>
        </label>

        <button
          className={`talk-btn ${recording ? "rec" : ""}`}
          disabled={busy}
          onPointerDown={startRec}
          onPointerUp={stopRecAndRun}
          onPointerLeave={() => recording && stopRecAndRun()}
        >
          {recording ? "● Recording… release to run" : busy ? "Working…" : "Hold to record"}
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
        <button className="secondary" onClick={exportCsv} disabled={!clips.length}>
          Export CSV
        </button>
      </section>

      <section className="lab-list">
        {clips.length === 0 && <p className="muted">No clips yet. Hold the button above.</p>}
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
                <em className="muted">(empty transcript)</em>
              ) : (
                <span>“{c.transcript}”</span>
              )}
              {c.detectedLanguage && <span className="lang-tag">{c.detectedLanguage}</span>}
            </div>
            <div className="clip-meta muted">
              {c.elapsedMs != null && (
                <span className={c.elapsedMs < 1500 ? "ok" : "slow"}>
                  {c.elapsedMs} ms{c.elapsedMs >= 1500 ? " (slow)" : ""}
                </span>
              )}
              {c.serverTimeMs != null && <span> · server {c.serverTimeMs} ms</span>}
              {c.note && <span> · {c.note}</span>}
            </div>
            <div className="clip-actions">
              {c.audio && (
                <audio controls src={URL.createObjectURL(c.audio)} preload="none" />
              )}
              <button onClick={() => judge(c, "correct")}>✓ correct</button>
              <button onClick={() => judge(c, "partial")}>~ partial</button>
              <button onClick={() => judge(c, "wrong")}>✗ wrong</button>
              <button onClick={() => rerun(c)} disabled={busy || health !== "ready"}>
                re-run
              </button>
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

function HealthBadge({ health }: { health: Health }) {
  const map: Record<Health, { t: string; c: string }> = {
    checking: { t: "checking proxy…", c: "muted" },
    ready: { t: "Wispr ready", c: "ok" },
    "no-key": { t: "no API key — add to .env", c: "slow" },
    down: { t: "proxy down — run npm run server", c: "err" },
  };
  const m = map[health];
  return <span className={`health ${m.c}`}>{m.t}</span>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="stat-v">{value}</span>
      <span className="stat-l">{label}</span>
    </div>
  );
}

// Local copy to avoid importing browser-only recorder internals into this view.
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
