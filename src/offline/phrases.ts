import type { Item } from "../db/types";
import { OTHER_THINGS } from "../lang/otherThings";

// What people say around an item name at the counter. The offline model may only
// choose from these, so leave out anything that would be read as a price change.
//
// VERIFY: Hindi and Kannada need a native speaker's check, like the language packs.

interface Around { openers: string[]; amounts: string[]; questions: string[] }

const times = (counts: string[], units: string[]) => counts.flatMap((c) => units.map((u) => `${c} ${u}`));

const EN: Around = {
  openers: ["hello", "hi", "excuse me", "brother", "sir", "madam", "uncle", "aunty", "give me", "i want", "bhaiya"],
  amounts: [
    "what is the price of", "what's the price of", "price of", "rate of", "what is the rate of", "how much is", "how much for",
    ...["", "what is the price of ", "how much is "].flatMap((ask) => [
      ...times(["half", "quarter", "one", "two", "three", "four", "five", "ten"], ["kilo", "kg"]), "half a kilo", "quarter kilo",
      ...times(["fifty", "hundred", "one hundred", "two hundred", "two hundred fifty", "two hundred and fifty", "five hundred"], ["grams", "gram"]),
    ].map((a) => ask + a)),
    "one", "two", "three", "four", "five", "six", "ten", "a dozen", "one dozen", "half dozen", "one bunch", "two bunches",
  ],
  questions: ["price", "rate", "how much", "please", "how much is it"],
};

const AROUND: Record<string, Around> = {
  kn: {
    openers: ["ಅಣ್ಣ", "ಅಣ್ಣಾ", "ಅಕ್ಕ", "ಅಮ್ಮ", "ಅಂಕಲ್", "ಸರ್", "ಸಾರ್", "ಮೇಡಂ", "ರೀ", "ಹಲೋ", "ನನಗೆ", "ನಂಗೆ"],
    amounts: [
      ...times(["ಅರ್ಧ", "ಕಾಲು", "ಮುಕ್ಕಾಲು", "ಒಂದು", "ಎರಡು", "ಮೂರು", "ನಾಲ್ಕು", "ಐದು", "ಹತ್ತು"], ["ಕಿಲೋ", "ಕೆಜಿ", "kilo", "kg"]),
      ...times(["ಐವತ್ತು", "ನೂರು", "ಇನ್ನೂರು", "ಇನ್ನೂರ ಐವತ್ತು", "ಐನೂರು"], ["ಗ್ರಾಂ", "ಗ್ರಾಮ್", "gram"]),
      "ಒಂದು", "ಎರಡು", "ಮೂರು", "ನಾಲ್ಕು", "ಐದು", "ಆರು", "ಹತ್ತು", "ಒಂದು ಡಜನ್", "ಅರ್ಧ ಡಜನ್", "ಒಂದು ಕಟ್ಟು", "ಎರಡು ಕಟ್ಟು",
    ],
    questions: [
      "ಎಷ್ಟು", "ಬೆಲೆ ಎಷ್ಟು", "ಬೆಲೆ", "ರೇಟ್ ಎಷ್ಟು", "ರೇಟ್", "rate ಎಷ್ಟು", "rate", "ಎಷ್ಟಾಗುತ್ತೆ", "ಎಷ್ಟು ಆಗುತ್ತೆ", "ಎಷ್ಟು ರೂಪಾಯಿ",
      "ಕೊಡಿ", "ಬೇಕು", "ಕೆಜಿ ಎಷ್ಟು", "ಕಿಲೋ ಎಷ್ಟು", "ಕೆಜಿಗೆ ಎಷ್ಟು", "ಬೆಲೆ ಹೇಳಿ",
    ],
  },
  hi: {
    openers: ["भैया", "भइया", "भाई", "भाई साहब", "दीदी", "अंकल", "आंटी", "सर", "मैडम", "हेलो", "सुनो", "सुनिए", "मुझे", "अच्छा", "ज़रा"],
    amounts: [
      ...times(["आधा", "पाव", "पौन", "सवा", "डेढ़", "ढाई", "एक", "दो", "तीन", "चार", "पांच", "दस"], ["किलो", "केजी", "kilo", "kg"]),
      ...times(["पचास", "सौ", "दो सौ", "ढाई सौ", "पांच सौ"], ["ग्राम", "gram"]),
      "एक", "दो", "तीन", "चार", "पांच", "छह", "दस", "एक दर्जन", "आधा दर्जन", "एक गड्डी", "दो गड्डी",
    ],
    questions: [
      "कितने का है", "कितने की है", "कितने के हैं", "कितने का", "कितने की", "कितना है", "कितना", "का भाव क्या है", "का भाव", "का रेट क्या है", "का रेट",
      "का rate क्या है", "का rate", "का दाम क्या है", "का दाम", "का दाम बताओ", "कितने का होगा", "चाहिए", "दे दो", "दीजिए", "किलो कितने का है",
    ],
  },
  en: EN,
};

const SCRIPT: Record<string, RegExp> = { kn: /[ಀ-೿]/, hi: /[ऀ-ॿ]/ };

export interface ShopPhrases { openers: string[]; amounts: string[]; items: string[]; questions: string[] }

/** The words to listen for, given the language being spoken. */
export function shopPhrases(items: Item[], language: string): ShopPhrases {
  const around = AROUND[language] ?? EN;
  const own = SCRIPT[language];
  const names = items.flatMap((it) => [it.name, ...it.aliases]
    .filter((n) => !own || own.test(n) || n === it.name)
    // In a Kannada or Hindi sentence the model writes English words in small letters.
    .flatMap((n) => (/[A-Za-z]/.test(n) ? [n, n.toLowerCase()] : [n])));
  const listed = new Set(names);
  const others = `${OTHER_THINGS[language] ?? ""},${OTHER_THINGS.en}`.split(",").map((w) => w.trim()).filter((w) => !listed.has(w));
  return {
    openers: around.openers,
    amounts: language === "en" ? EN.amounts.flatMap((a) => [a, a[0].toUpperCase() + a.slice(1)]) : around.amounts,
    items: [...listed, ...others],
    questions: around.questions,
  };
}
