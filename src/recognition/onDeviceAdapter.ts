import { PushToTalkRecorder } from "../audio/recorder";
import { note } from "../diary/diary";
import { decide, decideForOwner } from "../offline/decide";
import { earsReady, hear } from "../offline/ears";
import type { RecognitionAdapter, RecognitionController, RecognitionResult } from "./types";

/** What a sentence would be answered with, so two readings can be compared. */
export type ItemOf = (text: string) => string | null;

const QUIET = 0.01;

/** Understand a recording on the phone itself: no internet, no key. */
export async function hearOnDevice(samples: Float32Array, peak: number, itemOf: ItemOf, who: "helper" | "owner" = "helper"): Promise<RecognitionResult> {
  const started = performance.now();
  // Nothing was said. A model asked to listen to silence makes something up.
  const heard = peak < QUIET || samples.length < 3200 ? null : await hear(samples, who);
  const choice = !heard ? { text: "" } : who === "owner" ? decideForOwner(heard, itemOf) : decide(heard, itemOf);
  note("phone model heard", {
    who, ms: performance.now() - started, seconds: samples.length / 16000, loudest: peak, free: heard?.free,
    best: heard?.fitted.slice(0, 3).map((f) => `${f.text} (${f.gap.toFixed(1)})`).join(" | "), chose: choice.text, unsure: Boolean(choice.maybe),
  });
  return {
    transcript: choice.text,
    alternatives: choice.text ? [choice.text] : [],
    maybe: choice.maybe,
    sure: !choice.maybe && itemOf(choice.text) !== null,
    detectedLanguage: heard?.language ?? null,
    elapsedMs: Math.round(performance.now() - started),
    serverTimeMs: null,
    adapterId: "on-device",
  };
}

/** AUDIO mode, but the recording never leaves the phone. */
export class OnDeviceAdapter implements RecognitionAdapter {
  readonly id = "on-device";
  readonly label = "On this phone (no internet needed)";
  readonly mode = "audio" as const;

  constructor(private readonly itemOf: ItemOf = () => null, private readonly who: "helper" | "owner" = "helper") {}

  async isAvailable(): Promise<boolean> {
    return earsReady();
  }

  create(): RecognitionController {
    const recorder = new PushToTalkRecorder();
    return {
      start: () => recorder.start(),
      untilQuiet: () => recorder.untilQuiet(),
      stop: async () => {
        const rec = await recorder.stop();
        note("recorded", { seconds: rec.samples.length / 16000, loudest: rec.peak });
        return hearOnDevice(rec.samples, rec.peak, this.itemOf, this.who);
      },
      cancel: () => void recorder.stop().catch(() => undefined),
    };
  }
}
