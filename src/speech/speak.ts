// Speech output. Primary path is the phone's built-in TTS (SpeechSynthesis),
// choosing the best voice for the pack's locales. Cheap phones may lack a
// regional voice, so pre-generated audio clips can be layered on top later
// (drop files in public/clips/ and resolve them in clipUrlFor); when a clip is
// absent we fall back to TTS. Numbers/prices are spoken as plain text for now.

export interface SpeakerOptions {
  /** Preferred BCP-47 locales in priority order, e.g. ["hi-IN","en-IN"]. */
  locales: string[];
  rate?: number;
}

/** Hook for pre-generated clips. Returns a URL or null (then TTS is used). */
export function clipUrlFor(_key: string): string | null {
  return null; // no bundled clips yet
}

export class Speaker {
  private locales: string[];
  private rate: number;

  constructor(opts: SpeakerOptions) {
    this.locales = opts.locales;
    this.rate = opts.rate ?? 0.95;
  }

  isAvailable(): boolean {
    return (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof SpeechSynthesisUtterance !== "undefined"
    );
  }

  private pickVoice(locales: string[]): SpeechSynthesisVoice | null {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    for (const loc of locales) {
      const v = voices.find((x) => x.lang.toLowerCase().startsWith(loc.toLowerCase()));
      if (v) return v;
    }
    return null;
  }

  /**
   * Speak text; resolves when done (or immediately if unavailable).
   * `locales` overrides the voice for this utterance (reply-in-detected-language).
   */
  speak(text: string, locales?: string[]): Promise<void> {
    return new Promise((resolve) => {
      if (!this.isAvailable() || !text.trim()) return resolve();
      try {
        const wanted = locales && locales.length ? locales : this.locales;
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        const v = this.pickVoice(wanted);
        if (v) {
          u.voice = v;
          u.lang = v.lang;
        } else if (wanted[0]) {
          u.lang = wanted[0];
        }
        u.rate = this.rate;
        u.onend = () => resolve();
        u.onerror = () => resolve();
        window.speechSynthesis.speak(u);
      } catch {
        resolve();
      }
    });
  }

  cancel(): void {
    if (this.isAvailable()) window.speechSynthesis.cancel();
  }
}

/** Some browsers populate voices asynchronously; call once early. */
export function warmUpVoices(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.getVoices();
  }
}
