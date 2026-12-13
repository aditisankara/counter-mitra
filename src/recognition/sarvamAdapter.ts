import { PushToTalkRecorder, type Recording } from "../audio/recorder";
import { note } from "../diary/diary";
import { earsReady, earsSaved } from "../offline/ears";
import { fetchEngines, noteServer, paidHeaders, retryAfterOf, speechServiceResting } from "../speech/engines";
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
    /** Understands the same recording on the phone if Sarvam cannot be reached. Null = not ready. */
    private readonly backup?: (samples: Float32Array, peak: number) => Promise<RecognitionResult> | null,
  ) {}

  async isAvailable(): Promise<boolean> {
    return Boolean((await fetchEngines(this.baseUrl))?.sarvam?.hasKey);
  }

  create(): RecognitionController {
    return new SarvamController(this.baseUrl, this.sttMode, this.backup);
  }
}

/** Any Indian script except Devanagari and Kannada. */
const OTHER_LETTERS = /[\u0980-\u0c7f\u0d00-\u0dff\u0600-\u06ff]/;

/** Sarvam usually takes about a second. */
const HELP_AFTER_MS = 1400;
const BACKUP_AFTER_MS = 5000;

/** Cleared if the speech service refuses this browser's compressed format. */
let smallWorks = true;

class SarvamController implements RecognitionController {
  private recorder = new PushToTalkRecorder();
  private languages?: string[];
  private expect?: string;

  constructor(
    private readonly baseUrl: string,
    private readonly sttMode: string,
    private readonly backup?: (samples: Float32Array, peak: number) => Promise<RecognitionResult> | null,
  ) {}

  async start(opts: StartOptions = {}): Promise<void> {
    this.languages = opts.languages;
    this.expect = opts.expect;
    await this.recorder.start();
  }

  untilQuiet(): Promise<void> {
    return this.recorder.untilQuiet();
  }

  async stop(): Promise<RecognitionResult> {
    const rec = await this.recorder.stop({ compact: true });
    note("recorded", { seconds: rec.samples.length / 16000, loudest: rec.peak, small: rec.small?.mime ?? "none" });
    const answer = this.ask(rec);
    if (!this.backup || !(earsReady() || earsSaved())) return answer.catch((e: unknown) => this.phoneInstead(e, rec));

    // On a slow line the phone works it out too, and whichever knows first is the
    // answer. If the phone is not sure, its best try is kept for when Sarvam fails.
    const inTime = await Promise.race([
      answer.then(() => true, () => false),
      new Promise<false>((r) => setTimeout(() => r(false), HELP_AFTER_MS)),
    ]);
    if (inTime) return answer;
    note("phone model helps", { why: "api slow or failed" });
    const local = this.backup(rec.samples, rec.peak)?.catch(() => null) ?? Promise.resolve(null);
    return new Promise((yes, no) => {
      void local.then((l) => { if (l?.sure) yes(l); });
      answer.then(yes, (e) => void local.then((l) => (l ? yes(l) : no(e))));
    });
  }

  /** Too many calls today, or too long to send: the phone works it out, if it can. */
  private async phoneInstead(e: unknown, rec: Recording): Promise<RecognitionResult> {
    const status = e instanceof RecognitionError ? e.status : undefined;
    if ((status === 429 || status === 413) && this.backup) {
      const local = await this.backup(rec.samples, rec.peak)?.catch(() => null);
      if (local) return local;
    }
    throw e;
  }

  private async ask(rec: Recording): Promise<RecognitionResult> {
    // Sarvam wants a BCP-47 code, or "unknown" to autodetect.
    const language = this.languages?.[0]
      ? toBcp47(this.languages[0])
      : "unknown";

    const started = performance.now();
    const send = async (audio: string, mime: string, lang = language): Promise<Response> => {
      const t = performance.now();
      try {
        const res = await fetch(`${this.baseUrl}/api/sarvam`, {
          method: "POST",
          headers: paidHeaders(),
          body: JSON.stringify({ audio, mime, language: lang, mode: this.sttMode }),
          // With a backup ready there is no reason to wait long on a bad line.
          signal: this.backup && earsReady() ? AbortSignal.timeout(BACKUP_AFTER_MS) : undefined,
        });
        noteServer(true, res.status, retryAfterOf(res));
        note("api stt", { status: res.status, ms: performance.now() - t, kb: audio.length / 1024, type: mime, lang });
        return res;
      } catch (err) {
        note("api stt FAILED", { error: err, ms: performance.now() - t, kb: audio.length / 1024 });
        noteServer(false);
        throw new RecognitionError(`Network error reaching the Sarvam proxy: ${String(err)}`, "network");
      }
    };
    const plain = () => send(rec.base64, "audio/wav");

    // Upload size decides how long this takes on a phone, so send the small copy.
    // If this browser's format does not work, resend plain and stop trying it.
    let res = rec.small && smallWorks ? await send(rec.small.base64, rec.small.mime) : await plain();
    if (rec.small && smallWorks) {
      const refused = res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 413 && !speechServiceResting();
      // There was clearly sound, yet nothing was understood: rule out the format.
      const deaf = res.ok && rec.peak > 0.1 && !((await res.clone().json()) as { text?: string }).text?.trim();
      if (refused || deaf) {
        res = await plain();
        if (res.ok && ((await res.clone().json()) as { text?: string }).text?.trim()) smallWorks = false;
      }
    }
    // Short words are sometimes written in another language's letters ("બેસન" for
    // "बेसन"), which no item name matches. Ask again for the language in use.
    if (this.expect && language === "unknown" && res.ok && OTHER_LETTERS.test(((await res.clone().json()) as { text?: string }).text ?? "")) {
      const again = rec.small && smallWorks ? await send(rec.small.base64, rec.small.mime, toBcp47(this.expect)) : await send(rec.base64, "audio/wav", toBcp47(this.expect));
      if (again.ok) res = again;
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
