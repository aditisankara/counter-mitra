import { useCallback, useState } from "react";
import { getSettings } from "../db/db";
import { getPack } from "../lang";
import { makeAdapter } from "../recognition";
import { Speaker } from "../speech/speak";

type Status = "idle" | "running" | "pass" | "fail";
interface Check {
  mic: Status;
  recognition: Status;
  speech: Status;
}

/** Tests the three things voice lookup needs: mic, recognition, speech output. */
export default function SetupCheck({ onBack }: { onBack: () => void }) {
  const [check, setCheck] = useState<Check>({
    mic: "idle", recognition: "idle", speech: "idle",
  });
  const [notes, setNotes] = useState<Record<string, string>>({});

  const run = useCallback(async () => {
    setCheck({ mic: "running", recognition: "running", speech: "running" });
    const newNotes: Record<string, string> = {};

    // Mic
    let mic: Status = "fail";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      mic = "pass";
    } catch (e) {
      newNotes.mic = String(e);
    }
    setCheck((c) => ({ ...c, mic }));

    // Recognition engine availability
    const settings = await getSettings();
    const adapter = makeAdapter(settings.recognitionAdapter);
    let recognition: Status = (await adapter.isAvailable()) ? "pass" : "fail";
    if (recognition === "fail") {
      const fallback = makeAdapter("web-speech");
      if (await fallback.isAvailable()) {
        recognition = "pass";
        newNotes.recognition = `Using fallback: ${fallback.label}`;
      } else {
        newNotes.recognition = `${adapter.label} unavailable; no browser speech either`;
      }
    } else {
      newNotes.recognition = adapter.label;
    }
    setCheck((c) => ({ ...c, recognition }));

    // Speech output
    const speaker = new Speaker({ locales: getPack(settings.langPackId).ttsLocales });
    let speech: Status = "fail";
    if (speaker.isAvailable()) {
      await speaker.speak("Counter Mitra ready.");
      speech = "pass";
    } else {
      newNotes.speech = "No speech synthesis in this browser";
    }
    setCheck((c) => ({ ...c, speech }));
    setNotes(newNotes);
  }, []);

  const row = (label: string, status: Status, note?: string) => (
    <div className={`check-row ${status}`}>
      <span className="check-icon">
        {status === "pass" ? "✓" : status === "fail" ? "✗" : status === "running" ? "…" : "•"}
      </span>
      <span className="check-label">{label}</span>
      {note && <span className="check-note muted">{note}</span>}
    </div>
  );

  return (
    <div className="setup">
      <div className="tapgrid-head">
        <button className="back" onClick={onBack}>← Back</button>
        <span>Setup check</span>
      </div>
      <p className="muted">Test the microphone, speech engine, and speaker.</p>
      {row("Microphone", check.mic, notes.mic)}
      {row("Recognition engine", check.recognition, notes.recognition)}
      {row("Speaker (text-to-speech)", check.speech, notes.speech)}
      <button className="secondary big-action" onClick={run}>
        Run checks
      </button>
    </div>
  );
}
