import { useEffect, useState, useSyncExternalStore } from "react";
import type { EngineKind } from "../components/EngineBadge";
import { earsSaved, watchEars, type EarsState } from "../offline/ears";
import { speechState, watchSpeech, type SpeechState } from "./engines";

/**
 * What is really doing the listening, for the STT/TTS label. `configured`: what was
 * set up. `fellBack`: the last question went to the phone although the API was expected.
 */
export function useListening(configured: EngineKind | null, fellBack: boolean): { stt: EngineKind | null; state: SpeechState } {
  const state = useSyncExternalStore(watchSpeech, speechState);
  const [ears, setEars] = useState<EarsState>("off");
  useEffect(() => watchEars(setEars), []);
  const stt: EngineKind | null =
    state === "offline" ? (ears === "ready" || earsSaved() ? "device" : "off")
      : configured === "api" && (state === "refused" || fellBack) ? "device" : configured;
  return { stt, state };
}
