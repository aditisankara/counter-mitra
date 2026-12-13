// Core domain types. Everything lives on one phone (IndexedDB via Dexie).
// Prices are always stored per BASE unit and only ever come from `Item.pricePerUnit`.

/** Canonical base units. An item's price is per ONE of these. */
export type BaseUnit = "kg" | "g" | "litre" | "piece" | "bunch";

export interface Item {
  id?: number;
  /** Stable PostgreSQL/API id. Local numeric ids remain the IndexedDB keys. */
  remoteId?: string;
  /** Last server version applied to this offline cache row. */
  remoteVersion?: number;
  /** Display name, in the owner's language/script. e.g. "Sugar" / "चीनी". */
  name: string;
  /**
   * Alternative spellings the helper might say: brands, scripts, romanisations,
   * English, common misspellings. Matching is fuzzy against these + `name`.
   */
  aliases: string[];
  /** The unit `pricePerUnit` is quoted in. */
  baseUnit: BaseUnit;
  /** Price in whole/partial rupees for ONE baseUnit (e.g. rupees per kg). */
  pricePerUnit: number;
  /**
   * Optional grouping key for variants shown as a choice, e.g. several oil
   * brands or rice grades share "oil" / "rice". null = standalone item.
   */
  variantGroup?: string | null;
  /** When the price was last set. Epoch ms. */
  updatedAt: number;
  createdAt: number;
}

/** One entry in an item's price-change history. Never deleted on price edits. */
export interface PriceChange {
  id?: number;
  itemId: number;
  oldPrice: number | null;
  newPrice: number;
  changedAt: number;
  source: "seed" | "owner-voice" | "owner-typed" | "import";
}

/**
 * Stock that came in, as the owner told it: not a live count. Over time this shows
 * how fast each item goes, from when it was bought again and how much.
 */
export interface Restock {
  id?: number;
  itemId: number;
  /** Kept with the note, so it still reads right if the item is renamed or removed. */
  itemName: string;
  /** In the item's own unit. */
  quantity: number;
  baseUnit: BaseUnit;
  /** What it cost for one unit, if the owner said. */
  cost: number | null;
  /** The selling price at the time, for one unit. */
  priceThen: number;
  /** The day it came in. Epoch ms. */
  at: number;
  /** When it was written down. */
  notedAt: number;
  /** The owner's words. */
  said: string;
}

export type LookupOutcome =
  | "answered" // a single price was spoken/shown
  | "multiple" // several variants offered as buttons
  | "unknown" // item not recognised -> "ask the owner", logged as missing
  | "silence" // nothing heard -> "say it again"
  | "tap" // answered via the offline tap grid, not voice
  | "error"; // recognition/network failure

/** What the parser made of a transcript. Stored verbatim for the lab + audits. */
export interface Interpretation {
  kind: "lookup" | "update" | "confirm" | "cancel" | "unknown";
  rawTranscript: string;
  /** Romanised, lowercased, digit-normalised form the parser worked on. */
  normalized: string;
  itemText?: string;
  matchedItemId?: number | null;
  quantity?: number | null;
  unit?: string | null;
  /** Spoken price (for updates), in rupees. Never used to answer lookups. */
  price?: number | null;
  /** 0..1 confidence of the item match. Below threshold => unknown. */
  confidence: number;
}

/** One lookup attempt, exportable as a spreadsheet for the lab/audit. */
export interface LookupLog {
  id?: number;
  at: number;
  rawTranscript: string;
  interpretation: Interpretation;
  confidence: number;
  /** Mic-release to answer-shown, in ms. The <1.5s target is measured here. */
  timeTakenMs: number;
  outcome: LookupOutcome;
  /** A repeat of the same query within 10s counts as a retry, not a new ask. */
  isRetry: boolean;
  /** Which recognition adapter produced the transcript. */
  adapter: string;
  detectedLanguage?: string | null;
  /** True when an LLM fallback suggested the item (and the helper confirmed it). */
  llmAssisted?: boolean;
}

/** An item a helper asked for that isn't in the list yet. */
export interface MissingItem {
  id?: number;
  /** Normalised query used as the dedupe key. */
  normalizedQuery: string;
  /** The most recent raw transcript, for the owner to read. */
  lastRawTranscript: string;
  count: number;
  firstSeen: number;
  lastSeen: number;
}

/**
 * A labelled recording from the lab page. Used to measure recognition + parser
 * accuracy/speed, and to harvest real transcripts as parser test cases.
 */
export interface LabClip {
  id?: number;
  /** What the speaker was asked to say, e.g. "quarter kg sugar" / "paav kg cheeni". */
  label: string;
  /** Free notes: speaker, accent, background noise, device. */
  note?: string;
  /** Best transcript the engine returned (null until run). */
  transcript: string | null;
  /** All hypotheses the engine returned, best-first (browser speech gives several). */
  alternatives?: string[];
  detectedLanguage: string | null;
  /** Browser round-trip latency, ms. The <1.5s target is judged here. */
  elapsedMs: number | null;
  /** Wispr's reported inference time, ms. */
  serverTimeMs: number | null;
  adapterId: string;
  /** Human judgement of whether the transcript was right. */
  judged: "unjudged" | "correct" | "wrong" | "partial";
  recordedAt: number;
  /** The captured WAV, kept for replay/re-run. */
  audio?: Blob;
}

/**
 * Latest cached wholesale (mandi/APMC) price for one commodity, keyed by the
 * canonical commodity key (see src/mandi/commodities.ts). Overwritten on each
 * daily fetch. Wholesale ₹/quintal — never shown as a shop price.
 */
export interface MandiPrice {
  /** Canonical commodity key, e.g. "sugar", "onion". Primary key. */
  commodity: string;
  /** Modal wholesale price, ₹/quintal, averaged across the district's markets. */
  modalPrice: number;
  /** Feed date the price is for (YYYY-MM-DD), or null if the feed omitted it. */
  date: string | null;
  /** When we fetched it (epoch ms). */
  fetchedAt: number;
}

/**
 * Latest cached wholesale price for one commodity at one market. Unlike MandiPrice
 * (a district average, for the nudge), this keeps the per-market detail the owner
 * features need: the bargaining number and "cheapest nearby mandi". Overwritten
 * per (commodity, market) on each daily fetch. ₹/quintal.
 */
export interface MandiMarketPrice {
  /** Canonical commodity key (see src/mandi/commodities.ts). */
  commodity: string;
  /** Market (mandi) name, as Agmarknet spells it. */
  market: string;
  /** District the market is in. */
  district: string;
  /** Modal (most common) wholesale price, ₹/quintal. */
  modal: number;
  /** Min price that day, ₹/quintal, or null. */
  min: number | null;
  /** Max price that day, ₹/quintal, or null. */
  max: number | null;
  /** Feed date (YYYY-MM-DD), or null. */
  date: string | null;
  /** When we fetched it (epoch ms). */
  fetchedAt: number;
}

/**
 * One point in the accumulated daily wholesale series for a commodity, powering
 * "good time to buy". The live feed is today-only, so we append one representative
 * point per commodity per feed date (deduped on write) and let history build up
 * over days; the demo seeds ~30 days so the feature works immediately. ₹/quintal.
 */
export interface MandiPricePoint {
  /** Auto-increment id. */
  id?: number;
  /** Canonical commodity key. */
  commodity: string;
  /** Representative modal price that day (mean of the day's markets), ₹/quintal. */
  modal: number;
  /** Feed date (YYYY-MM-DD). One row per (commodity, date). */
  date: string;
  /** When the point was recorded (epoch ms). */
  fetchedAt: number;
  /** Provenance guard: old rows without this field are real/live cache rows. */
  source?: "live" | "demo";
}

/**
 * The wholesale price we anchor an item's retail price against. Re-anchored when
 * the owner changes the price or dismisses a nudge, so a nudge re-arms only on a
 * FURTHER rise. Keyed by itemId.
 */
export interface MandiBaseline {
  /** itemId. Primary key. */
  itemId: number;
  /** Canonical commodity key this item tracks. */
  commodity: string;
  /** Wholesale price when anchored (₹/quintal). */
  baselinePrice: number;
  /** Feed date the baseline came from (YYYY-MM-DD). */
  baselineDate: string | null;
  /** When the baseline was anchored (epoch ms). */
  anchoredAt: number;
}

export type OwnerLanguage = "en" | "hi" | "kn";

export interface OwnerAssistantEvent {
  id?: number;
  at: number;
  transcript: string;
  language: OwnerLanguage;
  tool: string | null;
  status: "answered" | "clarification" | "proposed" | "confirmed" | "cancelled" | "error";
  source: "local" | "live" | "cached" | "demo" | "none";
  sourceDate: string | null;
  latencyMs: number;
  answer: string;
  confirmed: boolean;
}

/** Latest unsynced catalogue intent for one local item. Entries are collapsed by itemId. */
export interface CatalogueSyncOperation {
  /** Local item id; also the IndexedDB primary key so only the latest intent is kept. */
  itemId: number;
  mutationId: string;
  remoteId: string;
  kind: "upsert" | "delete";
  baseVersion: number;
  payload?: {
    name: string;
    aliases: string[];
    baseUnit: BaseUnit;
    pricePerUnit: number;
    variantGroup: string | null;
  };
  createdAt: number;
  attempts: number;
  error?: string;
}

/** Single-row settings table. */
export interface Settings {
  id: "singleton";
  /** PBKDF2/SHA-256 hash of the owner PIN. Never the PIN itself. */
  ownerPinHash: string | null;
  ownerPinSalt: string | null;
  /** Active interpretation pack id (see src/lang). */
  langPackId: string;
  /** Active recognition adapter id (see src/recognition). */
  recognitionAdapter: string;
  /** Item-match confidence below which an item is "unknown". 0..1. */
  confidenceThreshold: number;
  /** Owner-mode auto-lock after this many ms of inactivity. */
  ownerLockMs: number;
  /** Language to speak/show the reply in. "auto" follows the detected language. */
  replyLanguage?: "auto" | "en" | "hi" | "kn";
  /** Fixed language for the owner voice assistant. */
  ownerLanguage?: OwnerLanguage;
  /** Explicitly enables labelled fixture data for hackathon demonstrations. */
  ownerDemoMode?: boolean;
  /** Demo catalogue API credential, stored only on this device. Empty disables cloud sync. */
  catalogueShopKey?: string;
  /** Display identity entered on the demo connection screen; not authenticated. */
  catalogueUsername?: string;
  /** Signed hackathon demo session; authorizes the server without exposing its shop key. */
  catalogueDemoToken?: string;
  catalogueLastSyncedAt?: number;
  catalogueSyncError?: string | null;
  /** Mandi nudge: the owner's state (as Agmarknet spells it). Empty = feature off. */
  mandiState?: string;
  /** Mandi nudge: optional district filter. Empty = whole-state average. */
  mandiDistrict?: string;
  /** Mandi nudge: % rise that triggers a review flag. */
  mandiThresholdPct?: number;
  /** Owner's own market (mandi) name, for the bargaining number + "cheaper than yours". */
  mandiMarket?: string;
  /** Extra districts to scan for "cheapest nearby mandi" (the feed has no geography). */
  mandiCompareDistricts?: string[];
  /** Mandi nudge: last successful fetch (epoch ms); drives the 24h fetch guard. */
  mandiLastFetchAt?: number;
  /** Hides the clearly-labelled demo price-rise alert after the owner dismisses it. */
  simulatedPriceAlertDismissedAt?: number;
  /** Language picked in the walk-through. Unset = never picked. Does not change reply languages. */
  tourLanguage?: "en" | "hi" | "kn";
  /** Counter walk-through: when the helper tour was last completed/skipped (epoch ms). Unset = never shown. */
  tourSeenAt?: number;
  /** Owner walk-through: when the owner tour was last completed/skipped (epoch ms). Unset = never shown. */
  ownerTourSeenAt?: number;
  /** Rupee value shown is rounded to nearest rupee for speech + display. */
  schemaVersion: number;
}
