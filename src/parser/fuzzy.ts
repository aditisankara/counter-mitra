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
