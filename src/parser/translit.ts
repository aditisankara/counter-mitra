// Best-effort Devanagari -> Latin transliteration, so native-script speech can
// match romanised aliases (and vice versa) after normalisation.
//
// VERIFY: This is an APPROXIMATE scheme tuned so common kirana words land close
// to their romanised spellings; fuzzy matching absorbs the rest. It is not a
// linguistically exact transliterator. Other scripts (Tamil, Telugu, …) pass
// through unchanged for now — add them per language if the Lab shows a need.

// Consonants -> Latin base (WITHOUT the inherent 'a').
const CONSONANTS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
  "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v", "ळ": "l",
  "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "फ़": "f", "ड़": "r", "ढ़": "rh",
};

// Independent vowels.
const VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
  "ऍ": "e", "ए": "e", "ऐ": "ai", "ऑ": "o", "ओ": "o", "औ": "au",
  "ऋ": "ri", "ॠ": "ree",
};

// Dependent vowel signs (matras) -> vowel, replacing the inherent 'a'.
const MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
  "ृ": "ri", "ॅ": "e", "े": "e", "ै": "ai", "ॉ": "o", "ो": "o", "ौ": "au",
};

const VIRAMA = "्";
const ANUSVARA = "ं";
const CHANDRABINDU = "ँ";
const VISARGA = "ः";
const NUKTA = "़";

/** True if the string contains any Devanagari code point. */
export function hasDevanagari(s: string): boolean {
  return /[ऀ-ॿ]/.test(s);
}

/** Transliterate Devanagari in `input` to Latin; non-Devanagari passes through. */
export function transliterate(input: string): string {
  if (!hasDevanagari(input)) return input;
  const chars = Array.from(input);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    // Merge a following nukta into the consonant for the combined forms above.
    let ch = chars[i];
    if (chars[i + 1] === NUKTA && CONSONANTS[ch + NUKTA]) {
      ch = ch + NUKTA;
      i++;
    }

    if (ch in CONSONANTS) {
      out += CONSONANTS[ch];
      const next = chars[i + 1];
      if (next === VIRAMA) {
        i++; // bare consonant, no vowel
      } else if (next && next in MATRAS) {
        out += MATRAS[next];
        i++;
      } else {
        out += "a"; // inherent vowel
      }
    } else if (ch in VOWELS) {
      out += VOWELS[ch];
    } else if (ch === ANUSVARA || ch === CHANDRABINDU) {
      out += "n";
    } else if (ch === VISARGA) {
      out += "h";
    } else if (ch === NUKTA) {
      // stray nukta — ignore
    } else {
      out += ch; // spaces, Latin, digits, punctuation
    }
  }
  return out;
}
