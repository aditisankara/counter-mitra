import { PushToTalkRecorder } from "../audio/recorder";
import { toBcp47 } from "./locale";
import {
  RecognitionError,
  type RecognitionAdapter,
  type RecognitionController,
  type RecognitionResult,
  type StartOptions,
} from "./types";

/**
 * Primary adapter: Sarvam AI speech-to-text (India-tuned, strong on regional
 * languages + Hinglish code-mixing). AUDIO mode — records a 16kHz WAV and sends
 * it to our backend proxy (/api/sarvam), which attaches the api-subscription-key.
 *
 * `mode`:
 *   "transcribe" (default) — output in the spoken language's script
 *   "codemix"              — mixed Hindi/Latin, closer to how helpers speak
 */
export class SarvamAdapter implements RecognitionAdapter {
  readonly id = "sarvam";
  readonly label = "Sarvam AI (Indian STT, via proxy)";
  readonly mode = "audio" as const;

  constructor(
    private readonly baseUrl = "",
    private readonly sttMode: "transcribe" | "codemix" = "transcribe",
  ) {}

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/health`);
      if (!res.ok) return false;
      const data = (await res.json()) as {
        engines?: { sarvam?: { hasKey?: boolean } };
      };
      return Boolean(data.engines?.sarvam?.hasKey);
    } catch {
      return false;
    }
  }

  create(): RecognitionController {
    return new SarvamController(this.baseUrl, this.sttMode);
  }
}

class SarvamController implements RecognitionController {
  private recorder = new PushToTalkRecorder();
  private languages?: string[];

  constructor(
    private readonly baseUrl: string,
    private readonly sttMode: string,
  ) {}

  async start(opts: StartOptions = {}): Promise<void> {
    this.languages = opts.languages;
    await this.recorder.start();
  }

  async stop(): Promise<RecognitionResult> {
    const rec = await this.recorder.stop();
    // Sarvam wants a BCP-47 code, or "unknown" to autodetect.
    const language = this.languages?.[0]
      ? toBcp47(this.languages[0])
      : "unknown";

    const started = performance.now();
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/api/sarvam`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: rec.base64, language, mode: this.sttMode }),
      });
    } catch (err) {
      throw new RecognitionError(
        `Network error reaching the Sarvam proxy: ${String(err)}`,
        "network",
      );
    }
    const elapsedMs = Math.round(performance.now() - started);

    if (!res.ok) {
      let message = `Transcription failed (${res.status})`;
      let code = "server";
      try {
        const body = (await res.json()) as { error?: string; message?: string };
        if (body.message) message = body.message;
        if (body.error) code = body.error;
      } catch {
        /* ignore */
      }
      throw new RecognitionError(message, code, res.status);
    }

    const data = (await res.json()) as {
      text?: string;
      detectedLanguage?: string | null;
    };
    const text = (data.text ?? "").trim();
    return {
      transcript: text,
      alternatives: text ? [text] : [], // Sarvam REST returns no alternatives
      detectedLanguage: data.detectedLanguage ?? null,
      elapsedMs,
      serverTimeMs: null,
      adapterId: "sarvam",
    };
  }

  cancel(): void {
    void this.recorder.stop().catch(() => undefined);
  }
}
