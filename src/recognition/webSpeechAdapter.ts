import {
  RecognitionError,
  type RecognitionAdapter,
  type RecognitionController,
  type RecognitionResult,
  type StartOptions,
} from "./types";
import { toBcp47 } from "./locale";

function getCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

/**
 * Default adapter: the browser's built-in speech recognition, with push-to-talk.
 * Free, no API key, no backend. Returns multiple alternatives. On Chrome/Android
 * it uses Google's engine (needs internet + mic permission); on some devices it
 * runs on-device. Availability/quality varies, which is exactly what the Lab
 * page is for.
 */
export class WebSpeechAdapter implements RecognitionAdapter {
  readonly id = "web-speech";
  readonly label = "Browser speech (Web Speech API)";
  readonly mode = "live" as const;

  async isAvailable(): Promise<boolean> {
    return getCtor() !== null;
  }

  create(): RecognitionController {
    return new WebSpeechController();
  }
}

class WebSpeechController implements RecognitionController {
  private rec: SpeechRecognition | null = null;
  private startedAt = 0;
  private settled = false;
  private result: RecognitionResult | null = null;
  private errorCode: string | null = null;
  private resolveFn: ((r: RecognitionResult) => void) | null = null;
  private rejectFn: ((e: unknown) => void) | null = null;

  async start(opts: StartOptions = {}): Promise<void> {
    const Ctor = getCtor();
    if (!Ctor) {
      throw new RecognitionError(
        "This browser has no Web Speech API. Use Chrome, or switch engines.",
        "unsupported",
      );
    }
    const rec = new Ctor();
    rec.lang = toBcp47(opts.languages?.[0]);
    rec.maxAlternatives = 5;
    rec.interimResults = false;
    rec.continuous = false;

    rec.onresult = (e: SpeechRecognitionEvent) => {
      const res = e.results[e.results.length - 1];
      const alts: string[] = [];
      for (let i = 0; i < res.length; i++) {
        const t = res[i].transcript.trim();
        if (t) alts.push(t);
      }
      this.result = {
        transcript: alts[0] ?? "",
        alternatives: alts,
        detectedLanguage: null,
        elapsedMs: Math.round(performance.now() - this.startedAt),
        serverTimeMs: null,
        adapterId: "web-speech",
      };
    };
    rec.onerror = (e: SpeechRecognitionErrorEvent) => {
      if (!this.result) this.errorCode = e.error || "error";
      this.finish();
    };
    rec.onend = () => this.finish();

    this.rec = rec;
    this.startedAt = performance.now();
    this.result = null;
    this.errorCode = null;
    this.settled = false;
    rec.start();
  }

  private finish(): void {
    if (this.settled) return;
    this.settled = true;
    if (!this.resolveFn) return; // stop() not called yet; settle on its call
    if (this.result) {
      this.resolveFn(this.result);
    } else if (this.errorCode && this.errorCode !== "no-speech") {
      this.rejectFn?.(
        new RecognitionError(
          `Speech recognition failed (${this.errorCode}).`,
          this.errorCode,
        ),
      );
    } else {
      // Silence / nothing heard -> empty result (caller shows "say it again").
      this.resolveFn({
        transcript: "",
        alternatives: [],
        detectedLanguage: null,
        elapsedMs: Math.round(performance.now() - this.startedAt),
        serverTimeMs: null,
        adapterId: "web-speech",
      });
    }
  }

  stop(): Promise<RecognitionResult> {
    return new Promise<RecognitionResult>((resolve, reject) => {
      this.resolveFn = resolve;
      this.rejectFn = reject;
      if (this.settled) {
        this.settled = false; // allow finish() to deliver now
        this.finish();
        return;
      }
      try {
        this.rec?.stop();
      } catch {
        this.finish();
      }
    });
  }

  cancel(): void {
    this.settled = true;
    try {
      this.rec?.abort();
    } catch {
      /* ignore */
    }
  }
}
