import { Speaker } from "./speak";
import { speakSarvam, stopTts, ttsAvailable } from "./tts";
import { rememberedEngines } from "./engines";

/**
 * Speaks the reply with Sarvam's regional voice when available (so Kannada/Hindi
 * actually sound right on devices with no local voice), falling back to the
 * phone's own TTS. Drop-in for Speaker: same speak()/cancel() signature.
 */
export class Narrator {
  private sarvamOk = false;

  constructor(
    private readonly speaker: Speaker,
    private readonly baseUrl = "",
  ) {}

  async init(): Promise<void> {
    this.sarvamOk = Boolean(rememberedEngines()?.tts?.configured);
    this.sarvamOk = await ttsAvailable(this.baseUrl);
  }

  async speak(text: string, locales?: string[]): Promise<void> {
    const language = locales && locales.length ? locales[0] : undefined;
    if (
      this.sarvamOk &&
      language &&
      text.trim() &&
      (typeof navigator === "undefined" || navigator.onLine)
    ) {
      const played = await speakSarvam(text, language, this.baseUrl);
      if (played) return;
    }
    await this.speaker.speak(text, locales);
  }

  cancel(): void {
    stopTts();
    this.speaker.cancel();
  }
}
