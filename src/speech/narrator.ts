import { note } from "../diary/diary";
import { Speaker } from "./speak";
import { saveVoiceForLater, speakRecorded, speakSarvam, speakSaved, stopTts, ttsAvailable } from "./tts";

import { looksOffline, rememberedEngines, speechServiceResting } from "./engines";

/**
 * Speaks the reply in a real regional voice: from the recordings that ship with
 * the app, joined together if need be, else live from Sarvam. The phone's own
 * voice comes last, since many phones have none for Kannada. Drop-in for Speaker: same speak()/cancel() signature.
 */
export class Narrator {
  private sarvamOk = false;
  /** Bumped by cancel(), so a line still queued is not said after a new question. */
  private turn = 0;
  /** Told which voice will speak, then which one really did. */
  onVoice?: (voice: "api" | "device") => void;

  constructor(
    private readonly speaker: Speaker,
    private readonly baseUrl = "",
  ) {}

  async init(): Promise<void> {
    this.sarvamOk = Boolean(rememberedEngines()?.tts?.configured);
    if (this.sarvamOk) this.onVoice?.("api");
    this.sarvamOk = await ttsAvailable(this.baseUrl);
    this.onVoice?.(this.sarvamOk ? "api" : "device");
  }

  async speak(text: string, locales?: string[]): Promise<void> {
    const language = locales?.[0];
    if (language && text.trim()) {
      const t = performance.now();
      const said = async (voice: "api" | "device", how: Promise<boolean>, what: string) => {
        if (!(await how)) return false;
        note("spoke", { with: what, text, ms: performance.now() - t });
        this.onVoice?.(voice);
        return true;
      };
      const online = this.sarvamOk && navigator.onLine && !looksOffline() && !speechServiceResting();
      // Whatever is on the phone starts at once; Sarvam is asked only for the rest.
      if (await said("device", speakRecorded(text, language, "whole"), "recording")) return;
      if (await said("device", speakSaved(text, language), "saved sarvam")) return;
      if (await said("device", speakRecorded(text, language, "joined"), "joined recordings")) {
        if (online) saveVoiceForLater(text, language, this.baseUrl); // smoother next time
        return;
      }
      if (online && await said("api", speakSarvam(text, language, this.baseUrl), "live sarvam")) return;
      if (await said("device", speakRecorded(text, language, "price"), "price only")) return;
    }
    this.onVoice?.("device");
    note("spoke", { with: "phone voice", text });
    await this.speaker.speak(text, locales);
  }

  /** Say several lines one after another, each its own recording where there is one. */
  async speakAll(texts: string[], locales?: string[]): Promise<void> {
    const turn = this.turn;
    for (const text of texts) {
      if (turn !== this.turn) return;
      await this.speak(text, locales);
    }
  }

  cancel(): void {
    this.turn++;
    stopTts();
    this.speaker.cancel();
  }
}
