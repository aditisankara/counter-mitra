import { PushToTalkRecorder } from "../audio/recorder";
import { decide } from "../offline/decide";
import { earsReady, hear } from "../offline/ears";
import type { RecognitionAdapter, RecognitionController, RecognitionResult } from "./types";

/** What a sentence would be answered with, so two readings can be compared. */
export type ItemOf = (text: string) => string | null;

const QUIET = 0.01;

/** Understand a recording on the phone itself: no internet, no key. */
export async function hearOnDevice(samples: Float32Array, peak: number, itemOf: ItemOf): Promise<RecognitionResult> {
  const started = performance.now();
  // Nothing was said. A model asked to listen to silence makes something up.
  const heard = peak < QUIET || samples.length < 3200 ? null : await hear(samples);
  const choice = heard ? decide(heard, itemOf) : { text: "" };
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

  constructor(private readonly itemOf: ItemOf = () => null) {}

  async isAvailable(): Promise<boolean> {
    return earsReady();
  }

  create(): RecognitionController {
    const recorder = new PushToTalkRecorder();
    return {
      start: () => recorder.start(),
      stop: async () => {
        const rec = await recorder.stop();
        return hearOnDevice(rec.samples, rec.peak, this.itemOf);
      },
      cancel: () => void recorder.stop().catch(() => undefined),
    };
  }
}
