import type { RecognitionAdapter } from "./types";
import { SarvamAdapter } from "./sarvamAdapter";
import { WebSpeechAdapter } from "./webSpeechAdapter";
import { WisprRestAdapter } from "./wisprAdapter";
import { MockAdapter } from "./mockAdapter";
import { OnDeviceAdapter } from "./onDeviceAdapter";

export type {
  RecognitionAdapter,
  RecognitionController,
  RecognitionResult,
  StartOptions,
} from "./types";
export { RecognitionError } from "./types";
export { SarvamAdapter } from "./sarvamAdapter";
export { WebSpeechAdapter } from "./webSpeechAdapter";
export { WisprRestAdapter } from "./wisprAdapter";
export { OnDeviceAdapter, hearOnDevice, type ItemOf } from "./onDeviceAdapter";
export { chooseEngine } from "./choose";
export { Press } from "./press";
export { MockAdapter } from "./mockAdapter";
export { toBcp47 } from "./locale";

/**
 * Default recognition engine: Sarvam AI (India-tuned). Needs a key in the proxy.
 * The counter screen falls back to "web-speech" (no key) when Sarvam is unavailable.
 */
export const DEFAULT_ADAPTER_ID = "sarvam";
export const FALLBACK_ADAPTER_ID = "web-speech";

/** Build an adapter by id (from settings.recognitionAdapter). */
export function makeAdapter(id: string): RecognitionAdapter {
  switch (id) {
    case "sarvam":
      return new SarvamAdapter();
    case "wispr-rest":
      return new WisprRestAdapter();
    case "on-device":
      return new OnDeviceAdapter();
    case "mock":
      return new MockAdapter();
    case "web-speech":
      return new WebSpeechAdapter();
    default:
      return new SarvamAdapter();
  }
}

/** Adapters offered in the Lab's engine picker, in display order. */
export function listAdapters(): RecognitionAdapter[] {
  return [
    new SarvamAdapter(),
    new WebSpeechAdapter(),
    new WisprRestAdapter(),
    new MockAdapter(),
  ];
}
