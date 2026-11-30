import { useEffect, useState } from "react";
import { getSettings } from "../db/db";
import { makeAdapter } from "../recognition";

const STT_LABEL: Record<string, string> = {
  sarvam: "Sarvam",
  "web-speech": "Web Speech",
  "wispr-rest": "Wispr",
  mock: "Mock",
};
const CLOUD = new Set(["sarvam", "wispr-rest"]);

/**
 * Tiny corner badge showing which engines are actually in play. STT reflects the
 * resolved adapter (configured, or the Web Speech fallback). TTS shows "Sarvam"
 * when Sarvam TTS is configured (real regional voice), else the device voice.
 */
export default function EngineBadge() {
  const [stt, setStt] = useState<string | null>(null);
  const [tts, setTts] = useState<"Sarvam" | "Device" | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await getSettings();
      const primary = makeAdapter(s.recognitionAdapter);
      const id = (await primary.isAvailable()) ? primary.id : "web-speech";
      if (!cancelled) setStt(id);
      try {
        const res = await fetch("/api/health");
        const data = res.ok
          ? ((await res.json()) as { engines?: { tts?: { configured?: boolean } } })
          : null;
        if (!cancelled) setTts(data?.engines?.tts?.configured ? "Sarvam" : "Device");
      } catch {
        if (!cancelled) setTts("Device");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="engine-badge" title="Which engines are active">
      <span className="eb-item">
        <i className={`eb-dot ${stt && CLOUD.has(stt) ? "cloud" : "device"}`} />
        <span className="eb-k">STT</span>
        {stt ? STT_LABEL[stt] ?? stt : "…"}
      </span>
      <span className="eb-item">
        <i className={`eb-dot ${tts === "Sarvam" ? "cloud" : "device"}`} />
        <span className="eb-k">TTS</span>
        {tts ?? "…"}
      </span>
    </div>
  );
}
