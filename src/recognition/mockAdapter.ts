import type {
  RecognitionAdapter,
  RecognitionController,
  RecognitionResult,
  StartOptions,
} from "./types";

/**
 * Deterministic adapter for development and tests (no mic, no network).
 * Returns transcripts from a queue; the last one repeats.
 */
export class MockAdapter implements RecognitionAdapter {
  readonly id = "mock";
  readonly label = "Mock (no mic / no network)";
  readonly mode = "live" as const;

  constructor(
    private readonly transcripts: string[] = ["paav kg cheeni"],
    private readonly latencyMs = 50,
  ) {}

  async isAvailable(): Promise<boolean> {
    return true;
  }

  create(): RecognitionController {
    return new MockController([...this.transcripts], this.latencyMs);
  }
}

class MockController implements RecognitionController {
  constructor(
    private queue: string[],
    private readonly latencyMs: number,
  ) {}

  async start(_opts?: StartOptions): Promise<void> {}

  async stop(): Promise<RecognitionResult> {
    const transcript = this.queue.length > 1 ? this.queue.shift()! : this.queue[0];
    return {
      transcript,
      alternatives: transcript ? [transcript] : [],
      detectedLanguage: "hi",
      elapsedMs: this.latencyMs,
      serverTimeMs: this.latencyMs,
      adapterId: "mock",
    };
  }

  cancel(): void {}
}
