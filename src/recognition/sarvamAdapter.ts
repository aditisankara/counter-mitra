import { PushToTalkRecorder } from "../audio/recorder";
import { fetchEngines } from "../speech/engines";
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
    return Boolean((await fetchEngines(this.baseUrl))?.sarvam?.hasKey);
  }

  create(): RecognitionController {
    return new SarvamController(this.baseUrl, this.sttMode);
  }
}

/** Cleared if the speech service refuses this browser's compressed format. */
let smallWorks = true;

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
    const rec = await this.recorder.stop({ compact: true });
    // Sarvam wants a BCP-47 code, or "unknown" to autodetect.
    const language = this.languages?.[0]
      ? toBcp47(this.languages[0])
      : "unknown";

    const started = performance.now();
    const send = async (audio: string, mime: string): Promise<Response> => {
      try {
        return await fetch(`${this.baseUrl}/api/sarvam`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audio, mime, language, mode: this.sttMode }),
        });
      } catch (err) {
        throw new RecognitionError(`Network error reaching the Sarvam proxy: ${String(err)}`, "network");
      }
    };
    const plain = () => send(rec.base64, "audio/wav");

    // Upload size decides how long this takes on a phone, so send the small copy.
    // If this browser's format does not work, resend plain and stop trying it.
    let res = rec.small && smallWorks ? await send(rec.small.base64, rec.small.mime) : await plain();
    if (rec.small && smallWorks) {
      const refused = res.status >= 400 && res.status < 500 && res.status !== 429;
      // There was clearly sound, yet nothing was understood: rule out the format.
      const deaf = res.ok && rec.peak > 0.1 && !((await res.clone().json()) as { text?: string }).text?.trim();
      if (refused || deaf) {
        res = await plain();
        if (res.ok && ((await res.clone().json()) as { text?: string }).text?.trim()) smallWorks = false;
      }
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
