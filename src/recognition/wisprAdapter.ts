import type { Recording } from "../audio/recorder";
import {
  RecognitionError,
  type RecognitionAdapter,
  type RecognitionResult,
  type TranscribeOptions,
} from "./types";

/**
 * Default adapter. Sends the WAV (base64) to our backend proxy, which forwards
 * it to Wispr Flow with the server-side API key. The browser never holds the key.
 *
 * `baseUrl` is "" in the app (Vite proxies /api to the backend). Overridable for
 * the lab page or tests.
 */
export class WisprRestAdapter implements RecognitionAdapter {
  readonly id = "wispr-rest";
  readonly label = "Wispr Flow (REST, via proxy)";

  constructor(private readonly baseUrl = "") {}

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/health`);
      if (!res.ok) return false;
      const data = (await res.json()) as { ok?: boolean; hasKey?: boolean };
      return Boolean(data.ok && data.hasKey);
    } catch {
      return false;
    }
  }

  async transcribe(
    recording: Recording,
    opts: TranscribeOptions = {},
  ): Promise<RecognitionResult> {
    const started = performance.now();
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/api/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audio: recording.base64,
          languages: opts.languages,
        }),
        signal: opts.signal,
      });
    } catch (err) {
      throw new RecognitionError(
        `Network error reaching transcription proxy: ${String(err)}`,
        "network",
      );
    }

    const elapsedMs = performance.now() - started;

    if (!res.ok) {
      let message = `Transcription failed (${res.status})`;
      let code = "server";
      try {
        const body = (await res.json()) as { error?: string; message?: string };
        if (body.message) message = body.message;
        if (body.error) code = body.error;
      } catch {
        /* ignore parse error */
      }
      throw new RecognitionError(message, code, res.status);
    }

    const data = (await res.json()) as {
      text?: string;
      detectedLanguage?: string | null;
      totalTimeMs?: number | null;
    };

    return {
      transcript: (data.text ?? "").trim(),
      detectedLanguage: data.detectedLanguage ?? null,
      elapsedMs,
      serverTimeMs: data.totalTimeMs ?? null,
      adapterId: this.id,
    };
  }
}
