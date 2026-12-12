// Tour caption strings, per language. Mirrors the per-language pattern in
// src/lang/responses.ts (NOT the LangPack.phrases, which are parser/reply only).
// The tour speaks the `line` aloud in the owner's reply language; `example` is a
// visual hint chip (e.g. a sample thing to say) and is not spoken.
//
// English is the source of truth. Regional strings are tagged // VERIFY: for a
// native speaker to confirm, same discipline as src/lang/responses.ts.

export type TourLang = "en" | "hi" | "kn";

export type CaptionKey =
  | "welcome"
  | "holdExplain"
  | "tryIt"
  | "price"
  | "tapGrid"
  | "owner"
  | "ownerWelcome"
  | "ownerPrices"
  | "ownerAlerts"
  | "ownerSettings"
  | "ownerDone"
  | "done";

export interface Caption {
  /** Spoken aloud and shown as the caption line. */
  line: string;
  /** Optional sample-phrase chip shown under the line (not spoken). */
  example?: string;
}

const EN: Record<CaptionKey, Caption> = {
  welcome: { line: "This is your price helper. Ask by voice — it says the price out loud." },
  holdExplain: { line: "Hold this button, say the item and how much, then let go." },
  tryIt: { line: "Your turn — hold the button and say an item.", example: "do kilo pyaaz" },
  price: { line: "It shows and says the price — only from your list, never a guess." },
  tapGrid: { line: "No internet? Tap the item here instead." },
  owner: { line: "Tap Owner to set a PIN. Prices are set here — no one else can change them." },
  ownerWelcome: { line: "Owner mode keeps your prices, market alerts, and shop settings in one protected place." },
  ownerPrices: { line: "Prices shows your catalogue and anything helpers asked for that Counter Mitra did not know." },
  ownerAlerts: { line: "Alerts turns mandi rates into useful signals: what to bargain for, where it is cheaper, and when to buy." },
  ownerSettings: { line: "Settings holds reply language, your PIN, backups, price history, and this walk-through." },
  ownerDone: { line: "That is owner mode: set prices, review alerts, and keep the shop configured." },
  done: { line: "You're ready. Hold, speak, hear the price." },
};

// VERIFY: Hindi tour captions — confirm wording/politeness with a native speaker.
const HI: Record<CaptionKey, Caption> = {
  welcome: { line: "यह आपका दाम बताने वाला है। बोलकर पूछो — यह दाम ज़ोर से बोलता है।" },
  holdExplain: { line: "इस बटन को दबाकर रखो, चीज़ और कितनी बोलो, फिर छोड़ दो।" },
  tryIt: { line: "अब आपकी बारी — बटन दबाकर कोई चीज़ बोलो।", example: "दो किलो प्याज़" },
  price: { line: "यह दाम दिखाता और बोलता है — सिर्फ़ आपकी सूची से, अंदाज़ा नहीं।" },
  tapGrid: { line: "इंटरनेट नहीं है? यहाँ चीज़ पर दबाओ।" },
  owner: { line: "मालिक पर दबाकर पिन लगाओ। दाम यहीं लगते हैं — कोई और नहीं बदल सकता।" },
  ownerWelcome: { line: "मालिक मोड में आपके दाम, मंडी अलर्ट और दुकान की सेटिंग सुरक्षित रहती हैं।" },
  ownerPrices: { line: "दाम में आपकी सूची और वे चीज़ें दिखती हैं जिन्हें सहायक ने पूछा लेकिन ऐप नहीं पहचान पाया।" },
  ownerAlerts: { line: "अलर्ट मंडी के दाम से बताते हैं कि कहाँ मोलभाव करें, कहाँ सस्ता है और कब खरीदना ठीक है।" },
  ownerSettings: { line: "सेटिंग में जवाब की भाषा, पिन, बैकअप, दाम का इतिहास और यह परिचय मिलता है।" },
  ownerDone: { line: "मालिक मोड तैयार है: दाम लगाएँ, अलर्ट देखें और दुकान की सेटिंग संभालें।" },
  done: { line: "हो गया। दबाओ, बोलो, दाम सुनो।" },
};

// VERIFY: Kannada tour captions — confirm script/wording with a native speaker.
const KN: Record<CaptionKey, Caption> = {
  welcome: { line: "ಇದು ನಿಮ್ಮ ಬೆಲೆ ಸಹಾಯಕ. ಧ್ವನಿಯಲ್ಲಿ ಕೇಳಿ — ಅದು ಬೆಲೆಯನ್ನು ಗಟ್ಟಿಯಾಗಿ ಹೇಳುತ್ತದೆ." },
  holdExplain: { line: "ಈ ಗುಂಡಿಯನ್ನು ಒತ್ತಿ ಹಿಡಿಯಿರಿ, ವಸ್ತು ಮತ್ತು ಎಷ್ಟು ಎಂದು ಹೇಳಿ, ನಂತರ ಬಿಡಿ." },
  tryIt: { line: "ನಿಮ್ಮ ಸರದಿ — ಗುಂಡಿ ಒತ್ತಿ ಹಿಡಿದು ಒಂದು ವಸ್ತು ಹೇಳಿ.", example: "ಎರಡು ಕಿಲೋ ಈರುಳ್ಳಿ" },
  price: { line: "ಇದು ಬೆಲೆಯನ್ನು ತೋರಿಸುತ್ತದೆ ಮತ್ತು ಹೇಳುತ್ತದೆ — ನಿಮ್ಮ ಪಟ್ಟಿಯಿಂದ ಮಾತ್ರ, ಊಹೆ ಅಲ್ಲ." },
  tapGrid: { line: "ಇಂಟರ್ನೆಟ್ ಇಲ್ಲವೇ? ಇಲ್ಲಿ ವಸ್ತುವನ್ನು ಒತ್ತಿ." },
  owner: { line: "ಮಾಲೀಕ ಒತ್ತಿ ಪಿನ್ ಹಾಕಿ. ಬೆಲೆಗಳನ್ನು ಇಲ್ಲಿ ಹಾಕಲಾಗುತ್ತದೆ — ಬೇರೆಯವರು ಬದಲಾಯಿಸಲಾಗದು." },
  ownerWelcome: { line: "ಮಾಲೀಕ ಮೋಡ್ ನಿಮ್ಮ ಬೆಲೆಗಳು, ಮಾರುಕಟ್ಟೆ ಸೂಚನೆಗಳು ಮತ್ತು ಅಂಗಡಿಯ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ಸುರಕ್ಷಿತವಾಗಿಡುತ್ತದೆ." },
  ownerPrices: { line: "ಬೆಲೆಗಳಲ್ಲಿ ನಿಮ್ಮ ಪಟ್ಟಿ ಮತ್ತು ಸಹಾಯಕರು ಕೇಳಿದರೂ ಗುರುತಿಸಲಾಗದ ವಸ್ತುಗಳು ಕಾಣಿಸುತ್ತವೆ." },
  ownerAlerts: { line: "ಸೂಚನೆಗಳು ಮಂಡಿ ದರದಿಂದ ಎಲ್ಲಿ ಚೌಕಾಸಿ ಮಾಡಬೇಕು, ಎಲ್ಲಿ ಕಡಿಮೆ ಮತ್ತು ಯಾವಾಗ ಖರೀದಿಸಬೇಕು ಎಂದು ತಿಳಿಸುತ್ತವೆ." },
  ownerSettings: { line: "ಸೆಟ್ಟಿಂಗ್‌ಗಳಲ್ಲಿ ಉತ್ತರದ ಭಾಷೆ, ಪಿನ್, ಬ್ಯಾಕಪ್, ಬೆಲೆ ಇತಿಹಾಸ ಮತ್ತು ಈ ಪರಿಚಯ ಇವೆ." },
  ownerDone: { line: "ಮಾಲೀಕ ಮೋಡ್ ಸಿದ್ಧ: ಬೆಲೆ ಹಾಕಿ, ಸೂಚನೆ ನೋಡಿ ಮತ್ತು ಅಂಗಡಿ ಸೆಟ್ಟಿಂಗ್‌ಗಳನ್ನು ನಿರ್ವಹಿಸಿ." },
  done: { line: "ಸಿದ್ಧ. ಒತ್ತಿ, ಹೇಳಿ, ಬೆಲೆ ಕೇಳಿ." },
};

const CAPTIONS: Record<TourLang, Record<CaptionKey, Caption>> = { en: EN, hi: HI, kn: KN };

/** BCP-47 TTS voices per tour language (device TTS fallback order). */
const TTS: Record<TourLang, string[]> = {
  en: ["en-IN", "en-US"],
  hi: ["hi-IN", "en-IN"],
  kn: ["kn-IN", "en-IN"],
};

/**
 * Resolve the owner's reply-language setting to a tour language. There is no
 * "detected question language" during the tour (no question asked yet), so
 * "auto"/unset falls back to English.
 */
export function tourLang(replyLanguage?: string | null): TourLang {
  const code = (replyLanguage ?? "").toLowerCase();
  return code === "hi" || code === "kn" ? code : "en";
}

export function captionFor(lang: TourLang, key: CaptionKey): Caption {
  return CAPTIONS[lang][key] ?? EN[key];
}

export function ttsLocalesFor(lang: TourLang): string[] {
  return TTS[lang] ?? TTS.en;
}

export const TOUR_LANGS: TourLang[] = ["en", "hi", "kn"];
export { CAPTIONS as _CAPTIONS };
