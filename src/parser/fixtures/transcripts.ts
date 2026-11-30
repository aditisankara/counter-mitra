import type { CanonicalUnit } from "../../lang/types";
import type { ParseKind } from "../parse";

// Representative transcripts with expected parses. These stand in for, and will
// be joined by, REAL transcripts exported from the Lab page (Milestone 1) — paste
// new rows here as they come in, so the parser is tested against what helpers
// actually say in the shop.

export interface ParseCase {
  input: string;
  kind: ParseKind;
  /** Expected single matched item (display name). */
  item?: string;
  /** For `multiple`: candidate names that should be offered. */
  anyOf?: string[];
  multiple?: boolean;
  quantity?: number | null;
  unit?: CanonicalUnit | null;
  quantityInBase?: number | null;
  price?: number | null;
  note?: string;
}

export const PARSE_CASES: ParseCase[] = [
  // --- lookups: bare item => per-unit price (no quantity) ---
  { input: "cheeni", kind: "lookup", item: "Sugar", quantity: null, unit: null },
  { input: "sugar", kind: "lookup", item: "Sugar", quantity: null },
  { input: "namak", kind: "lookup", item: "Salt" },
  { input: "doodh", kind: "lookup", item: "Milk" },
  { input: "dhaniya", kind: "lookup", item: "Coriander powder" },
  { input: "haldi", kind: "lookup", item: "Turmeric powder" },

  // --- lookups with quantity + unit ---
  { input: "paav kg cheeni", kind: "lookup", item: "Sugar", quantity: 0.25, unit: "kg", quantityInBase: 0.25 },
  { input: "quarter kg sugar", kind: "lookup", item: "Sugar", quantity: 0.25, unit: "kg", quantityInBase: 0.25 },
  { input: "half kg sugar", kind: "lookup", item: "Sugar", quantity: 0.5, unit: "kg", quantityInBase: 0.5 },
  { input: "two kg atta", kind: "lookup", item: "Wheat flour", quantity: 2, unit: "kg", quantityInBase: 2 },
  { input: "500 gram sugar", kind: "lookup", item: "Sugar", quantity: 500, unit: "g", quantityInBase: 0.5 },
  { input: "ek kilo pyaaz", kind: "lookup", item: "Onion", quantity: 1, unit: "kg", quantityInBase: 1 },
  { input: "do kilo aloo", kind: "lookup", item: "Potato", quantity: 2, unit: "kg", quantityInBase: 2 },
  { input: "dedh kg jeera", kind: "lookup", item: "Cumin seeds", quantity: 1.5, unit: "kg", quantityInBase: 1.5 },
  { input: "ek litre doodh", kind: "lookup", item: "Milk", quantity: 1, unit: "litre", quantityInBase: 1 },
  { input: "forty eight gram jeera", kind: "lookup", item: "Cumin seeds", quantity: 48, unit: "g", quantityInBase: 0.048 },

  // --- several matches: generic alias -> ask which ---
  { input: "tel", kind: "lookup", multiple: true, anyOf: ["Mustard oil", "Refined oil", "Sunflower oil"] },
  { input: "chawal", kind: "lookup", multiple: true, anyOf: ["Basmati rice", "Sona Masoori rice", "Idli rice"] },
  { input: "dal", kind: "lookup", multiple: true, anyOf: ["Toor dal", "Moong dal", "Chana dal"] },
  { input: "half kg rice", kind: "lookup", multiple: true, quantity: 0.5, unit: "kg", anyOf: ["Basmati rice"] },

  // --- specific variant should NOT be ambiguous ---
  { input: "mustard oil", kind: "lookup", item: "Mustard oil" },
  { input: "basmati", kind: "lookup", item: "Basmati rice" },
  { input: "toor dal", kind: "lookup", item: "Toor dal" },

  // --- price updates (owner) ---
  { input: "sugar is now forty eight", kind: "update", item: "Sugar", price: 48 },
  { input: "cheeni is now 50", kind: "update", item: "Sugar", price: 50 },
  { input: "namak is now 25", kind: "update", item: "Salt", price: 25 },
  { input: "aloo ka rate 30 rupaye", kind: "update", item: "Potato", price: 30 },

  // --- confirm / cancel ---
  { input: "haan", kind: "confirm" },
  { input: "ji haan", kind: "confirm" },
  { input: "theek hai", kind: "confirm" },
  { input: "ok", kind: "confirm" },
  { input: "yes correct", kind: "confirm" },
  { input: "nahi", kind: "cancel" },
  { input: "cancel", kind: "cancel" },
  { input: "ruko", kind: "cancel" },

  // --- unknown: not understood / not in list ---
  { input: "", kind: "unknown" },
  { input: "xyzzy gibberish", kind: "unknown" },
  { input: "washing machine", kind: "unknown" },

  // --- romanised Kannada (STT or a speaker may give Latin, not native script) ---
  { input: "akki", kind: "lookup", multiple: true, anyOf: ["Basmati rice", "Sona Masoori rice", "Idli rice"] },
  { input: "enne", kind: "lookup", multiple: true, anyOf: ["Mustard oil", "Refined oil", "Sunflower oil"] },
  { input: "haalu", kind: "lookup", item: "Milk" },
  { input: "sakkare", kind: "lookup", item: "Sugar" },
  { input: "uppu", kind: "lookup", item: "Salt" },

  // --- native script (Devanagari) ---
  { input: "चीनी", kind: "lookup", item: "Sugar" },
  { input: "नमक", kind: "lookup", item: "Salt" },
  { input: "आधा किलो चावल", kind: "lookup", multiple: true, quantity: 0.5, unit: "kg", anyOf: ["Basmati rice"] },
  { input: "५०० ग्राम चीनी", kind: "lookup", item: "Sugar", quantity: 500, unit: "g", quantityInBase: 0.5 },
];
