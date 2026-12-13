import { note } from "../diary/diary";
import { earsProblem, earsReady, earsSaved } from "../offline/ears";
import { looksOffline, speechServiceResting } from "../speech/engines";
import type { RecognitionAdapter } from "./types";
import { WebSpeechAdapter } from "./webSpeechAdapter";

/**
 * Who listens to the next question: the API when it can be reached, else the phone
 * itself, even if its model is still loading (it answers a moment later). The
 * browser's own speech service needs internet too, so it only fills in while the
 * model is still being downloaded.
 */
export function chooseEngine(configured: RecognitionAdapter, onDevice: RecognitionAdapter): RecognitionAdapter {
  const choice = choose(configured, onDevice);
  note("listening with", {
    engine: choice.id, configured: configured.id, online: navigator.onLine, serverGone: looksOffline(), apiRefused: speechServiceResting(),
    phoneModel: earsReady() ? "ready" : earsSaved() ? "loading" : "not ready", problem: earsProblem(),
  });
  return choice;
}

function choose(configured: RecognitionAdapter, onDevice: RecognitionAdapter): RecognitionAdapter {
  const internet = navigator.onLine && !looksOffline();
  const own = configured.mode === "audio";
  if (own && internet && !(configured.id === "sarvam" && speechServiceResting())) return configured;
  if (earsReady() || earsSaved() || !internet) return onDevice;
  return own ? new WebSpeechAdapter() : configured;
}
