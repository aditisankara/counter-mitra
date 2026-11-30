import type { Item } from "../db/types";

export interface LlmSuggestion {
  itemId: number;
  confidence: number;
}

/** Below this LLM confidence we don't even offer a suggestion. */
export const LLM_SUGGEST_MIN = 0.5;

/** Is the LLM fallback configured on the backend? */
export async function llmAvailable(baseUrl = ""): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    if (!res.ok) return false;
    const data = (await res.json()) as { engines?: { llm?: { configured?: boolean } } };
    return Boolean(data.engines?.llm?.configured);
  } catch {
    return false;
  }
}

/**
 * Ask the LLM to map a transcript to ONE existing item. Returns a suggestion or
 * null. The LLM only ever picks an item id — the price is still read from the
 * stored item downstream, and the suggestion is always confirmed by the user.
 */
export async function llmResolve(
  transcript: string,
  items: Item[],
  baseUrl = "",
  signal?: AbortSignal,
): Promise<LlmSuggestion | null> {
  try {
    const res = await fetch(`${baseUrl}/api/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript,
        items: items.map((i) => ({ id: i.id, name: i.name, aliases: i.aliases })),
      }),
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { itemId?: number | null; confidence?: number };
    return pickSuggestion(data, items);
  } catch {
    return null;
  }
}

/**
 * Pure: validate an LLM response into a usable suggestion, or null. Only accepts
 * an id that exists in `items` and clears the confidence floor.
 */
export function pickSuggestion(
  data: { itemId?: number | null; confidence?: number },
  items: Item[],
  minConfidence = LLM_SUGGEST_MIN,
): LlmSuggestion | null {
  const id = data.itemId;
  const conf = Number(data.confidence);
  if (id == null || !Number.isFinite(conf)) return null;
  if (conf < minConfidence) return null;
  if (!items.some((it) => it.id === id)) return null;
  return { itemId: id, confidence: conf };
}
