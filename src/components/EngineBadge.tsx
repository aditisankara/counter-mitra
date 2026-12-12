import { useEffect, useState } from "react";
import { getSettings } from "../db/db";
import { makeAdapter } from "../recognition";
import { fetchEngines } from "../speech/engines";

const STT_LABEL: Record<string, string> = {
  sarvam: "Sarvam",
  "web-speech": "Web Speech",
  "wispr-rest": "Wispr",
  mock: "Mock",
};

/**
 * One quiet line (in the counter's More sheet) showing which engines are actually in play. STT reflects the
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
      const engines = await fetchEngines();
      if (!cancelled) setTts(engines?.tts?.configured ? "Sarvam" : "Device");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <p className="engine-line">
      Voice: {stt ? STT_LABEL[stt] ?? stt : "…"} · Reply: {tts ?? "…"}
    </p>
  );
}
