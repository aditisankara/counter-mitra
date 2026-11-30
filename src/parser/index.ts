export { levenshtein, similarity, phraseSimilarity } from "./fuzzy";
export { transliterate, hasDevanagari } from "./translit";
export { normalize, tokenize } from "./normalize";
export {
  composeNumber,
  extractNumeric,
  combineQuantity,
  unitFactor,
  toBaseQuantity,
  type NumericExtract,
} from "./numbers";
export {
  buildMatchIndex,
  matchItem,
  type IndexedItem,
  type Candidate,
  type MatchResult,
} from "./match";
export { roundRupees, computeLookupRupees } from "./pricing";
export {
  parse,
  type ParseKind,
  type ParseResult,
  type ParseContext,
} from "./parse";
