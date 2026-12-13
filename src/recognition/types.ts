export interface RecognitionResult {
  /** Best guess — equals alternatives[0] when alternatives exist. */
  transcript: string;
  /** All hypotheses, best-first. Browser speech returns several; the parser
   *  can try each against the item list (the brief's "use all alternatives"). */
  alternatives: string[];
  /** Set when the engine is not sure: sentences to offer as a question, no price. */
  maybe?: string[];
  /** The on-device engine found one item and has no doubt about it. */
  sure?: boolean;
  /** Language the engine reports, if any (Web Speech doesn't; Wispr does). */
  detectedLanguage: string | null;
  /** Press -> result latency measured in the browser (ms). <1.5s budget. */
  elapsedMs: number;
  /** Engine-reported inference time (ms), if available. */
  serverTimeMs: number | null;
  adapterId: string;
}

export interface StartOptions {
  /**
   * Language hints. Web Speech uses the first (as BCP-47, e.g. "hi-IN");
   * audio engines may pass the whole list. Empty = engine default/autodetect.
   */
  languages?: string[];
  /** Autodetect engines: use this one if what comes back is in some other language's letters. */
  expect?: string;
  signal?: AbortSignal;
}

/**
 * Drives one push-to-talk capture. The UI calls start() on button-press and
 * stop() on release; stop() resolves with the transcript. This shape fits both
 * LIVE engines (browser transcribes while you hold) and AUDIO engines (record,
 * then send a clip).
 */
export interface RecognitionController {
  start(opts?: StartOptions): Promise<void>;
  stop(): Promise<RecognitionResult>;
  /** Engines that record: resolves once the person has finished talking. */
  untilQuiet?(): Promise<void>;
  /** Abort with no result (pointer-cancel, navigation away). */
  cancel(): void;
}

export interface RecognitionAdapter {
  readonly id: string;
  readonly label: string;
  /**
   * "live"  — browser transcribes during capture (Web Speech): no key, no backend.
   * "audio" — record a clip and send it to an engine (Wispr/other STT): needs a proxy.
   */
  readonly mode: "live" | "audio";
  /** Is this engine usable in this browser/environment right now? */
  isAvailable(): Promise<boolean>;
  /** Make a fresh controller for one capture. */
  create(): RecognitionController;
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
