import type { Recording } from "../audio/recorder";
import type {
  RecognitionAdapter,
  RecognitionResult,
  TranscribeOptions,
} from "./types";

/**
 * Deterministic adapter for development and tests (no API key, no network).
 * Returns transcripts from a queue, or echoes a fixed string.
 */
export class MockAdapter implements RecognitionAdapter {
  readonly id = "mock";
  readonly label = "Mock (no network)";
  private queue: string[];

  constructor(
    transcripts: string[] = ["paav kg cheeni"],
    private readonly fixedLatencyMs = 50,
  ) {
    this.queue = [...transcripts];
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async transcribe(
    _recording: Recording,
    _opts?: TranscribeOptions,
  ): Promise<RecognitionResult> {
    const transcript = this.queue.length > 1 ? this.queue.shift()! : this.queue[0];
    return {
      transcript,
      detectedLanguage: "hi",
      elapsedMs: this.fixedLatencyMs,
      serverTimeMs: this.fixedLatencyMs,
      adapterId: this.id,
    };
  }
}
