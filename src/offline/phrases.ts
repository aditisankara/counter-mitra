import type { Item } from "../db/types";
import { HINDI_NUMBERS, KANNADA_NUMBERS } from "../lang/numberWords";
import { OTHER_THINGS } from "../lang/otherThings";
import type { SentenceShape } from "./grammar";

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

/** What a helper says: [brother,] [how much] item [question]. */
export function counterSentences(items: Item[], language: string): SentenceShape {
  const p = shopPhrases(items, language);
  return {
    parts: [
      { words: p.openers, then: [1, 2] },
      { words: p.amounts, then: [2] },
      { words: p.items, then: [3], end: true },
      { words: p.questions, then: [], end: true },
    ],
    start: [0, 1, 2],
  };
}

// VERIFY: Hindi and Kannada with a native speaker.
interface OwnerWords {
  note: string[]; price: string[]; perBefore: string[]; hundreds: string[]; numbers: string[]; rupees: string[]; perAfter: string[]; done: string[];
  and: string[]; today: string[]; units: string[]; of: string[]; came: string[]; bought: string[]; ask: string[];
  /** "by 2 rupees": said after the amount. */
  change: string[];
}
const ENGLISH_ONES = "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const ENGLISH_NUMBERS = [...ENGLISH_ONES, ..."twenty thirty forty fifty sixty seventy eighty ninety".split(" ").flatMap((t) => [t, ...ENGLISH_ONES.slice(0, 9).map((o) => `${t} ${o}`)])];
const OWNER: Record<string, OwnerWords> = {
  en: {
    note: ["note down", "note", "write down", "set", "change", "update", "make", "note down a price", "note down the price of", "the price of", "set the price of", "change the price of", "increase", "reduce", "increase the price of", "reduce the price of"],
    price: ["by", "is now", "is", "price", "price is", "price is now", "price to", "to", "now", "rate", "rate is", "are"], perBefore: [],
    hundreds: ["one hundred", "one hundred and", "hundred", "two hundred", "two hundred and", "three hundred", "three hundred and", "four hundred", "four hundred and", "five hundred", "five hundred and"],
    numbers: ENGLISH_NUMBERS, rupees: ["rupees", "rupee"], perAfter: ["a kg", "per kg", "a kilo", "per kilo", "kg", "kilo", "each", "a piece", "a bunch", "per piece"], done: ["now", "from today", "please"],
    and: ["and", "and i", "i"], today: ["today", "yesterday"], units: ["kg", "kilo", "kilos", "pieces", "bunches"], of: ["of"],
    came: ["came", "came in", "stock came", "restocked"], bought: ["i restocked", "restocked", "i bought", "bought", "i got", "got", "received", "add", "new stock"], ask: [], change: ["more", "less"],
  },
  hi: {
    note: ["नोट करो", "नोट कर लो", "लिखो", "लिख लो"], price: ["का दाम", "का भाव", "का रेट", "अब", "का दाम अब", "का भाव अब", "दाम", "भाव", "का rate", "रेट", "को", "का प्राइस", "का price"], perBefore: [],
    hundreds: ["एक सौ", "सौ", "दो सौ", "तीन सौ", "चार सौ", "पांच सौ"], numbers: Object.keys(HINDI_NUMBERS), rupees: ["रुपये", "रुपए", "रुपया", "रूपये"],
    perAfter: ["किलो", "प्रति किलो", "पर किलो", "kg", "kilo", "पीस", "गड्डी"], done: ["कर दो", "नोट कर लो", "नोट करो", "लिख लो", "लिखो", "है", "हो गया", "हो गया है", "रख दो", "रखो"],
    and: ["और", "और आज"], today: ["आज", "कल", "आज मैंने"], units: ["किलो", "केजी", "kg", "kilo", "पीस", "गड्डी"], of: [],
    came: ["आया", "आयी", "आई", "आया है", "आई है", "आ गया", "आ गई", "मंगाया", "मंगाई", "खरीदा", "खरीदी", "लाया", "लिया", "स्टॉक आया", "स्टॉक आया है", "का स्टॉक आया", "का स्टॉक आया है", "माल आया", "restock किया", "रीस्टॉक किया", "रीस्टॉक की", "stock आया"],
    bought: [], ask: [],
    change: ["", "से "].flatMap((by) => ["बढ़ाओ", "बढ़ा दो", "कम करो", "कम कर दो", "घटाओ", "घटा दो"].map((c) => by + c)),
  },
  kn: {
    note: ["ನೋಟ್ ಮಾಡಿ", "ನೋಟ್ ಮಾಡ್ಕೊಳ್ಳಿ", "ನೋಟ್ ಮಾಡಿಕೊಳ್ಳಿ", "ನೋಟ್ ಮಾಡ್ಕೋ", "note ಮಾಡಿ", "ಬರೆದುಕೊಳ್ಳಿ", "ಬರ್ಕೊಳ್ಳಿ"], price: ["ಬೆಲೆ", "ರೇಟ್", "rate", "ಈಗ", "ಬೆಲೆ ಈಗ", "ದರ"],
    perBefore: ["ಕೆಜಿಗೆ", "ಕಿಲೋಗೆ", "ಒಂದು ಕೆಜಿಗೆ", "kg ಗೆ", "ಪೀಸಿಗೆ", "ಕಟ್ಟಿಗೆ"], hundreds: ["ನೂರ", "ನೂರು", "ಇನ್ನೂರ", "ಇನ್ನೂರು", "ಮುನ್ನೂರ", "ಮುನ್ನೂರು", "ನಾನೂರ", "ನಾನೂರು", "ಐನೂರ", "ಐನೂರು"],
    numbers: [..."ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು ಹತ್ತು ಹನ್ನೊಂದು ಹನ್ನೆರಡು ಹದಿಮೂರು ಹದಿನಾಲ್ಕು ಹದಿನೈದು ಹದಿನಾರು ಹದಿನೇಳು ಹದಿನೆಂಟು ಹತ್ತೊಂಬತ್ತು".split(" "), ...Object.keys(KANNADA_NUMBERS)],
    rupees: ["ರೂಪಾಯಿ", "ರುಪಾಯಿ"], perAfter: ["ಕೆಜಿ", "ಕೆಜಿಗೆ"], done: ["ಮಾಡಿ", "ನೋಟ್ ಮಾಡಿ", "ನೋಟ್ ಮಾಡಿಕೊಳ್ಳಿ", "ನೋಟ್ ಮಾಡ್ಕೊಳ್ಳಿ", "note ಮಾಡಿ", "ಬರೆದುಕೊಳ್ಳಿ", "ಆಗಿದೆ", "ಆಯ್ತು", "ಹಾಕಿ", "ಇಡಿ"],
    and: ["ಮತ್ತು", "ಮತ್ತೆ"], today: ["ಇವತ್ತು", "ನಿನ್ನೆ", "ಇಂದು"], units: ["ಕೆಜಿ", "ಕಿಲೋ", "kg", "kilo", "ಪೀಸ್", "ಕಟ್ಟು"], of: [],
    came: ["ಬಂತು", "ಬಂದಿದೆ", "ಸ್ಟಾಕ್ ಬಂತು", "ಸ್ಟಾಕ್ ಬಂದಿದೆ", "stock ಬಂತು", "stock ಬಂದಿದೆ", "ತಂದಿದ್ದೀನಿ", "ತಂದೆ", "ತಗೊಂಡೆ", "ಖರೀದಿ ಮಾಡಿದೆ", "ರೀಸ್ಟಾಕ್ ಮಾಡಿದೆ", "restock ಮಾಡಿದೆ"], bought: [], ask: [],
    change: ["ಜಾಸ್ತಿ ಮಾಡಿ", "ಹೆಚ್ಚಿಸಿ", "ಕಡಿಮೆ ಮಾಡಿ", "ಕಮ್ಮಿ ಮಾಡಿ", "ಇಳಿಸಿ"],
  },
};

/** What an owner says: a price, stock that came in, or both. */
export function ownerSentences(items: Item[], language: string): SentenceShape {
  const w = OWNER[language] ?? OWNER.en, names = shopPhrases(items, language);
  const NOTE = 0, ITEM = 1, PRICE = 2, PER = 3, HUNDRED = 4, NUMBER = 5, RUPEES = 6, AFTER = 7, DONE = 8, AND = 9, TODAY = 10, BOUGHT = 11, COUNT_H = 12, COUNT = 13, UNIT = 14, OF = 15, ITEM2 = 16, CAME = 17, TODAY2 = 18, ASK = 19, CHANGE = 20;
  const stock = [AND, TODAY, BOUGHT, COUNT_H, COUNT];
  const number = [HUNDRED, NUMBER];
  return {
    parts: [
      { words: w.note, then: [ITEM] },
      { words: names.items, then: [PRICE, PER, ...number, COUNT_H, COUNT, TODAY, ASK], end: true },
      { words: w.price, then: [PER, ...number, ASK] },
      { words: w.perBefore, then: number },
      { words: w.hundreds, then: [NUMBER, RUPEES] },
      { words: w.numbers, then: [RUPEES] },
      { words: w.rupees, then: [AFTER, DONE, CHANGE, ...stock], end: true },
      { words: w.perAfter, then: [DONE, ...stock], end: true },
      { words: w.done, then: stock, end: true },
      { words: w.and, then: [TODAY, BOUGHT, COUNT_H, COUNT] },
      { words: w.today, then: [BOUGHT, COUNT_H, COUNT, ITEM] },
      { words: w.bought, then: [COUNT_H, COUNT] },
      { words: w.hundreds, then: [COUNT, UNIT] },
      { words: w.numbers, then: [UNIT] },
      { words: w.units, then: [OF, ITEM2, CAME, TODAY2] },
      { words: w.of, then: [ITEM2] },
      { words: names.items, then: [CAME, TODAY2], end: true },
      { words: w.came, then: [TODAY2], end: true },
      { words: w.today, then: [], end: true },
      { words: names.questions, then: [], end: true },
      { words: w.change, then: [], end: true },
    ],
    start: [NOTE, ITEM, TODAY, BOUGHT, COUNT_H, COUNT],
  };
}
