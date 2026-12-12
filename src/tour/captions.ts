// Tour caption strings, per language. Mirrors the per-language pattern in
// src/lang/responses.ts (NOT the LangPack.phrases, which are parser/reply only).
// The tour speaks the `line` aloud in the language picked on its first card; `example` is a
// visual hint chip (e.g. a sample thing to say) and is not spoken.
//
// English is the source of truth. Regional strings are tagged // VERIFY: for a
// native speaker to confirm, same discipline as src/lang/responses.ts.

export type TourLang = "en" | "hi" | "kn";

export type CaptionKey =
  | "language"
  | "welcome"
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

// Write these the way you would explain the app to someone standing at the
// counter. Names of on-screen buttons (Items, More, Show me how) stay in
// English in every language, because that is what the buttons say.

const EN: Record<CaptionKey, Caption> = {
  language: { line: "Choose your language" },
  welcome: { line: "Can't remember a price? Ask this phone." },
  tryIt: { line: "Hold this button, say the item and how much, then let go.", example: "two kilo onion" },
  price: { line: "The price comes here, and the phone says it too. If an item is not on the list, ask the owner." },
  tapGrid: { line: "No internet? Tap Items and pick it from the list." },
  owner: { line: "Prices are changed here. Only the owner can do it, with a PIN." },
  ownerWelcome: { line: "This page is only for you. To ask about a price or change one, hold this button and speak." },
  ownerPrices: { line: "All your items are here. Tap one to change its price." },
  ownerAlerts: { line: "If mandi rates go up, you will see it here. Also anything people asked for that is not on your list." },
  ownerSettings: { line: "Come here to change the language or your PIN, or to take a backup." },
  ownerDone: { line: "That's all. No price changes until you save it." },
  done: { line: "That's all. To see this again, tap More, then Show me how." },
};

// VERIFY: Hindi tour captions. Confirm wording with a native speaker.
const HI: Record<CaptionKey, Caption> = {
  language: { line: "अपनी भाषा चुनिए" },
  welcome: { line: "दाम याद नहीं? इस फ़ोन से पूछ लीजिए।" },
  tryIt: { line: "यह बटन दबाकर रखिए, सामान का नाम और कितना चाहिए बोलिए, फिर छोड़ दीजिए।", example: "दो किलो प्याज़" },
  price: { line: "दाम यहाँ दिखेगा, और फ़ोन बोलकर भी बताएगा। सामान लिस्ट में न हो, तो मालिक से पूछ लीजिए।" },
  tapGrid: { line: "इंटरनेट नहीं चल रहा? Items दबाइए और लिस्ट में से सामान चुन लीजिए।" },
  owner: { line: "दाम यहाँ से बदलते हैं। सिर्फ़ मालिक बदल सकते हैं, PIN डालकर।" },
  ownerWelcome: { line: "यह पेज सिर्फ़ आपके लिए है। दाम पूछना हो या बदलना हो, तो यह बटन दबाकर बोलिए।" },
  ownerPrices: { line: "आपका सारा सामान यहाँ है। जिसका दाम बदलना हो, उस पर दबाइए।" },
  ownerAlerts: { line: "मंडी में भाव बढ़ेगा, तो यहाँ दिखेगा। किसी ने ऐसा सामान पूछा जो लिस्ट में नहीं है, तो वह भी यहीं मिलेगा।" },
  ownerSettings: { line: "भाषा या PIN बदलना हो, या बैकअप लेना हो, तो यहाँ आइए।" },
  ownerDone: { line: "बस, इतना ही। जब तक आप सेव नहीं करेंगे, कोई दाम नहीं बदलेगा।" },
  done: { line: "बस, इतना ही। फिर से देखना हो, तो More दबाइए, फिर Show me how।" },
};

// VERIFY: Kannada tour captions. Confirm wording with a native speaker.
const KN: Record<CaptionKey, Caption> = {
  language: { line: "ನಿಮ್ಮ ಭಾಷೆ ಆರಿಸಿ" },
  welcome: { line: "ಬೆಲೆ ನೆನಪಿಲ್ವಾ? ಈ ಫೋನನ್ನು ಕೇಳಿ." },
  tryIt: { line: "ಈ ಬಟನ್ ಒತ್ತಿ ಹಿಡಿದು, ಯಾವ ಸಾಮಾನು, ಎಷ್ಟು ಬೇಕು ಅಂತ ಹೇಳಿ, ಆಮೇಲೆ ಬಿಡಿ.", example: "ಎರಡು ಕಿಲೋ ಈರುಳ್ಳಿ" },
  price: { line: "ಬೆಲೆ ಇಲ್ಲಿ ಕಾಣುತ್ತೆ, ಫೋನ್ ಕೂಡ ಹೇಳುತ್ತೆ. ಸಾಮಾನು ಲಿಸ್ಟ್‌ನಲ್ಲಿ ಇಲ್ಲದಿದ್ದರೆ ಮಾಲೀಕರನ್ನು ಕೇಳಿ." },
  tapGrid: { line: "ಇಂಟರ್ನೆಟ್ ಇಲ್ವಾ? Items ಒತ್ತಿ, ಲಿಸ್ಟ್‌ನಿಂದ ಸಾಮಾನು ಆರಿಸಿ." },
  owner: { line: "ಬೆಲೆ ಬದಲಾಯಿಸೋದು ಇಲ್ಲಿ. ಮಾಲೀಕರು ಮಾತ್ರ PIN ಹಾಕಿ ಬದಲಾಯಿಸಬಹುದು." },
  ownerWelcome: { line: "ಈ ಪುಟ ನಿಮಗೆ ಮಾತ್ರ. ಬೆಲೆ ಕೇಳೋಕೆ ಅಥವಾ ಬದಲಾಯಿಸೋಕೆ ಈ ಬಟನ್ ಒತ್ತಿ ಹಿಡಿದು ಮಾತಾಡಿ." },
  ownerPrices: { line: "ನಿಮ್ಮ ಎಲ್ಲಾ ಸಾಮಾನು ಇಲ್ಲಿದೆ. ಯಾವುದರ ಬೆಲೆ ಬದಲಾಯಿಸಬೇಕೋ ಅದನ್ನು ಒತ್ತಿ." },
  ownerAlerts: { line: "ಮಂಡಿಯಲ್ಲಿ ಬೆಲೆ ಏರಿದರೆ ಇಲ್ಲಿ ಕಾಣುತ್ತೆ. ಲಿಸ್ಟ್‌ನಲ್ಲಿ ಇಲ್ಲದ ಸಾಮಾನನ್ನು ಯಾರಾದರೂ ಕೇಳಿದ್ದರೆ, ಅದೂ ಇಲ್ಲೇ ಸಿಗುತ್ತೆ." },
  ownerSettings: { line: "ಭಾಷೆ ಅಥವಾ PIN ಬದಲಾಯಿಸೋಕೆ, ಬ್ಯಾಕಪ್ ತೆಗೆದುಕೊಳ್ಳೋಕೆ ಇಲ್ಲಿ ಬನ್ನಿ." },
  ownerDone: { line: "ಅಷ್ಟೇ. ನೀವು ಸೇವ್ ಮಾಡೋವರೆಗೂ ಯಾವ ಬೆಲೆಯೂ ಬದಲಾಗಲ್ಲ." },
  done: { line: "ಅಷ್ಟೇ. ಮತ್ತೆ ನೋಡಬೇಕಾದರೆ More ಒತ್ತಿ, ಆಮೇಲೆ Show me how ಒತ್ತಿ." },
};

/** The walk-through's own buttons, plus each language's name for itself. */
export const TOUR_UI: Record<TourLang, { name: string; next: string; skip: string; start: string }> = {
  en: { name: "English", next: "Next", skip: "Skip", start: "Start" },
  hi: { name: "हिंदी", next: "आगे", skip: "छोड़ें", start: "शुरू करें" },
  kn: { name: "ಕನ್ನಡ", next: "ಮುಂದೆ", skip: "ಬಿಟ್ಟುಬಿಡಿ", start: "ಶುರು ಮಾಡಿ" },
};

const CAPTIONS: Record<TourLang, Record<CaptionKey, Caption>> = { en: EN, hi: HI, kn: KN };

/** BCP-47 TTS voices per tour language (device TTS fallback order). */
const TTS: Record<TourLang, string[]> = {
  en: ["en-IN", "en-US"],
  hi: ["hi-IN", "en-IN"],
  kn: ["kn-IN", "en-IN"],
};

/**
 * The walk-through's language: the one picked in the walk-through, else the
 * owner's reply language, else English ("auto" has nothing to detect yet).
 */
export function tourLang(picked?: string | null, replyLanguage?: string | null): TourLang {
  const known = (code?: string | null) => TOUR_LANGS.find((l) => l === code?.toLowerCase());
  return known(picked) ?? known(replyLanguage) ?? "en";
}

export function captionFor(lang: TourLang, key: CaptionKey): Caption {
  return CAPTIONS[lang][key] ?? EN[key];
}

export function ttsLocalesFor(lang: TourLang): string[] {
  return TTS[lang] ?? TTS.en;
}

export const TOUR_LANGS: TourLang[] = ["en", "hi", "kn"];
export { CAPTIONS as _CAPTIONS };
