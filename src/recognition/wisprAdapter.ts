import { PushToTalkRecorder } from "../audio/recorder";
import { paidHeaders } from "../speech/engines";
import {
  RecognitionError,
  type RecognitionAdapter,
  type RecognitionController,
  type RecognitionResult,
  type StartOptions,
} from "./types";

/**
 * AUDIO-mode adapter: record a 16kHz WAV and send it to our backend proxy, which
 * forwards to Wispr Flow with the server-side API key.
 *
 * NOTE: As of this build, Wispr Flow has no public transcription API available to
 * hackathon participants, so this adapter is NOT the default. It's kept intact
 * behind the swappable interface so it works immediately if enterprise API access
 * is granted — or it can be re-pointed at another STT provider's proxy.
 */
export class WisprRestAdapter implements RecognitionAdapter {
  readonly id = "wispr-rest";
  readonly label = "Wispr Flow (REST via proxy — needs API access)";
  readonly mode = "audio" as const;

  constructor(private readonly baseUrl = "") {}

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/health`);
      if (!res.ok) return false;
      const data = (await res.json()) as {
        engines?: { wispr?: { hasKey?: boolean } };
      };
      return Boolean(data.engines?.wispr?.hasKey);
    } catch {
      return false;
    }
  }

  create(): RecognitionController {
    return new WisprController(this.baseUrl);
  }
}

class WisprController implements RecognitionController {
  private recorder = new PushToTalkRecorder();
  private languages?: string[];

  constructor(private readonly baseUrl: string) {}

  async start(opts: StartOptions = {}): Promise<void> {
    this.languages = opts.languages;
    await this.recorder.start();
  }

  async stop(): Promise<RecognitionResult> {
    const rec = await this.recorder.stop();
    const started = performance.now();
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/api/wispr`, {
        method: "POST",
        headers: paidHeaders(),
        body: JSON.stringify({ audio: rec.base64, languages: this.languages }),
      });
    } catch (err) {
      throw new RecognitionError(
        `Network error reaching transcription proxy: ${String(err)}`,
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
      totalTimeMs?: number | null;
    };
    const text = (data.text ?? "").trim();
    return {
      transcript: text,
      alternatives: text ? [text] : [],
      detectedLanguage: data.detectedLanguage ?? null,
      elapsedMs,
      serverTimeMs: data.totalTimeMs ?? null,
      adapterId: "wispr-rest",
    };
  }

  cancel(): void {
    void this.recorder.stop().catch(() => undefined);
  }
}
