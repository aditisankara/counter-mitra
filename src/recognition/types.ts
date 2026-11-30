import type { Recording } from "../audio/recorder";

export interface RecognitionResult {
  transcript: string;
  detectedLanguage: string | null;
  /** Round-trip time measured in the browser (ms). The <1.5s budget lives here. */
  elapsedMs: number;
  /** Wispr's own reported inference time (ms), if available. */
  serverTimeMs: number | null;
  adapterId: string;
}

export interface TranscribeOptions {
  /** ISO 639-1 hints. Single entry forces that language. */
  languages?: string[];
  signal?: AbortSignal;
}

/**
 * Swappable recognition backend. The default is Wispr Flow REST; a different
 * engine (or a local test double) can implement the same interface.
 */
export interface RecognitionAdapter {
  readonly id: string;
  readonly label: string;
  /** Does this adapter look usable right now? (For the setup check.) */
  isAvailable(): Promise<boolean>;
  /** Transcribe a push-to-talk recording. */
  transcribe(
    recording: Recording,
    opts?: TranscribeOptions,
  ): Promise<RecognitionResult>;
}

export class RecognitionError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "RecognitionError";
  }
}
