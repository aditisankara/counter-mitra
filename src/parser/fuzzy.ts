// Pure fuzzy-matching helpers. No DB, no pack — just strings.

/** Classic Levenshtein edit distance. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

/** Similarity in [0,1] from edit distance, 1 = identical. */
export function similarity(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a, b) / maxLen;
}

/**
 * Coverage similarity of a multi-word `query` against a multi-word `term`:
 * the average, over query words, of each word's best match among term words.
 *
 * Unlike a plain max-over-words, this does NOT let one shared word (e.g. "oil")
 * make "mustard oil" and "refined oil" look identical — "mustard" still has to
 * match something. A single-word query that equals one term word still scores 1
 * (so a generic alias like "tel" or "rice" matches every variant -> "which one?").
 */
export function phraseSimilarity(query: string, term: string): number {
  const qWords = query.split(/\s+/).filter(Boolean);
  const tWords = term.split(/\s+/).filter(Boolean);
  if (!qWords.length || !tWords.length) return similarity(query, term);
  let sum = 0;
  for (const q of qWords) {
    let best = 0;
    for (const t of tWords) {
      const s = similarity(q, t);
      if (s > best) best = s;
    }
    sum += best;
  }
  return sum / qWords.length;
}

/**
 * Even out spellings that sound the same when Hindi/Kannada words are written in
 * Latin letters: cheeni/chini, pyaaz/pyaj, aaloo/alu, sakkare/sakare. Kannada
 * script gets the same treatment for vowel length.
 */
export function foldSpelling(word: string): string {
  return word
    .replace(/([a-z]{3})oes$/, "$1o") // tomatoes, potatoes
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/z/g, "j")
    .replace(/w/g, "v")
    .replace(/ph/g, "f")
    .replace(/([a-z])\1+/g, "$1")
    // Kannada: recognition often swaps long and short vowels (ಬೇಳೆ heard as ಬೆಳೆ).
    // Text arrives decomposed, so a long e/i/o is the short one plus U+0CD5.
    .replace(/\u0CD5/g, "")
    .replace(/(?<!\u0CC6)\u0CC2/g, "\u0CC1")
    .replace(/ಬಿಳೆ/g, "ಬೆಳೆ"); // ಬೇಳೆ (dal) is also heard as ಬೀಳೆ
}

/** Shortest word where one wrong letter is still clearly a misspelling. */
const TYPO_MIN_LENGTH = 6;

/**
 * Is `a` surely the same word as `b`? Same spelling after folding, or one letter
 * off in a long word with the same first letter. Short words are never given the
 * benefit of the doubt: imli/idli and soda/sona are one letter apart.
 */
export function sameWord(a: string, b: string): boolean {
  const x = foldSpelling(a);
  const y = foldSpelling(b);
  if (x === y) return true;
  return x[0] === y[0] && Math.min(x.length, y.length) >= TYPO_MIN_LENGTH - 1 &&
    Math.max(x.length, y.length) >= TYPO_MIN_LENGTH && levenshtein(x, y) <= 1;
}

const JOINERS = new Set(["ka", "ki", "ke"]);

/**
 * `query` is the whole of `term`, not just part of it: "atta" is the whole of
 * "atta" but only part of "besan atta". Ignores ka/ki/ke and word spacing.
 */
export function wholePhrase(query: string, term: string): boolean {
  const words = (s: string) => s.split(/\s+/).filter((w) => w && !JOINERS.has(w));
  const q = words(query);
  const t = words(term);
  if (!q.length || !t.length) return false;
  return (q.length === t.length && q.every((w, i) => sameWord(w, t[i]))) ||
    foldSpelling(q.join("")) === foldSpelling(t.join(""));
}

/**
 * Every word of `query` is a word of `term` ("dal chini" = "dalchini" too). A
 * misspelt word only counts when it is the whole name: one letter turns "sabun"
 * (soap) into "sabut", which is merely one word of "sabut urad".
 */
export function samePhrase(query: string, term: string): boolean {
  const q = query.split(/\s+/).filter(Boolean);
  const t = term.split(/\s+/).filter(Boolean);
  if (!q.length || !t.length) return false;
  return wholePhrase(query, term) || q.every((w) => t.some((x) => foldSpelling(w) === foldSpelling(x)));
}
