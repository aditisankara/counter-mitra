import { useEffect, useState } from "react";
import { getSettings } from "../db/db";
import { makeAdapter } from "../recognition";

// Short, glanceable labels for the active engines.
const STT_LABEL: Record<string, string> = {
  sarvam: "Sarvam",
  "web-speech": "Web Speech",
  "wispr-rest": "Wispr",
  mock: "Mock",
};
// "cloud" engines get the accent dot; on-device get a muted dot.
const CLOUD = new Set(["sarvam", "wispr-rest"]);

/**
 * Tiny corner badge showing which engines are actually in play, so you can
 * confirm at a glance whether Sarvam or the browser is doing recognition.
 * STT reflects the resolved adapter (configured engine, or the Web Speech
 * fallback when it's unavailable). TTS is always the device voice.
 */
export default function EngineBadge() {
  const [stt, setStt] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await getSettings();
      const primary = makeAdapter(s.recognitionAdapter);
      const id = (await primary.isAvailable()) ? primary.id : "web-speech";
      if (!cancelled) setStt(id);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const ttsOk = typeof window !== "undefined" && "speechSynthesis" in window;

  return (
    <div className="engine-badge" title="Which engines are active">
      <span className="eb-item">
        <i className={`eb-dot ${stt && CLOUD.has(stt) ? "cloud" : "device"}`} />
        <span className="eb-k">STT</span>
        {stt ? STT_LABEL[stt] ?? stt : "…"}
      </span>
      <span className="eb-item">
        <i className="eb-dot device" />
        <span className="eb-k">TTS</span>
        {ttsOk ? "Device" : "—"}
      </span>
    </div>
  );
}
