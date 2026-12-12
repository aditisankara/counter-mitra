import { localizedName } from "../src/counter/resolve";
import { SEED_ITEMS } from "../src/db/seed";
import type { Item } from "../src/db/types";
import { linesToRecord } from "../src/offline/voiceLines";
import { LINES } from "../src/owner/notes/replies";
import { _CAPTIONS } from "../src/tour/captions";

// Numbers that came out unclear when read from digits, so they are spelled out.
export const sayAs: Record<string, Record<string, string>> = {
  kn: {
    "3 ರೂಪಾಯಿ": "ಮೂರು ರೂಪಾಯಿ.", "4 ರೂಪಾಯಿ": "ನಾಲ್ಕು ರೂಪಾಯಿ.", "7 ರೂಪಾಯಿ": "ಏಳು ರೂಪಾಯಿ.", "42 ರೂಪಾಯಿ": "ನಲವತ್ತೆರಡು ರೂಪಾಯಿ.",
    "59 ರೂಪಾಯಿ": "ಐವತ್ತೊಂಬತ್ತು ರೂಪಾಯಿ.", "80 ರೂಪಾಯಿ": "ಎಂಬತ್ತು ರೂಪಾಯಿ.", "91 ರೂಪಾಯಿ": "ತೊಂಬತ್ತೊಂದು ರೂಪಾಯಿ.", "800 ರೂಪಾಯಿ": "ಎಂಟುನೂರು ರೂಪಾಯಿ.",
  },
  en: { "72 rupees": "Seventy two rupees." },
};

export const voiceLines = Object.fromEntries((["kn", "hi", "en"] as const).map((l) => [l, [
  ...linesToRecord(l, SEED_ITEMS.map((i) => ({ name: localizedName(i as Item, l), price: i.pricePerUnit, unit: i.baseUnit }))),
  ...Object.values(_CAPTIONS[l]).map((c) => c.line),
  ...Object.values(LINES[l]),
]]));
