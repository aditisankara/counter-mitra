import type { RecognitionAdapter } from "./types";
import { WisprRestAdapter } from "./wisprAdapter";
import { MockAdapter } from "./mockAdapter";

export type {
  RecognitionAdapter,
  RecognitionResult,
  TranscribeOptions,
} from "./types";
export { RecognitionError } from "./types";
export { WisprRestAdapter } from "./wisprAdapter";
export { MockAdapter } from "./mockAdapter";

/** Build the active adapter by id (from settings.recognitionAdapter). */
export function makeAdapter(id: string): RecognitionAdapter {
  switch (id) {
    case "mock":
      return new MockAdapter();
    case "wispr-rest":
    default:
      return new WisprRestAdapter();
  }
}
