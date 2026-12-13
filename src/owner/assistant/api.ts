import type { OwnerLanguage } from "../../db/types";
import { getSettings } from "../../db/db";
import { OWNER_TOOL_NAMES, type OwnerAnswerResponse, type OwnerAssistantTurn, type OwnerPlanResponse, type OwnerToolCall, type OwnerToolResult } from "./types";

async function post<T>(url: string, body: unknown): Promise<T> {
  const settings = await getSettings();
  const shopKey = (settings.catalogueShopKey ?? import.meta.env.VITE_SHOP_KEY ?? "").trim();
  const demoToken = settings.catalogueDemoToken?.trim() ?? "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (demoToken) headers["X-Demo-Session"] = demoToken;
  else if (shopKey) headers["X-Shop-Key"] = shopKey;
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : `Request failed (${response.status})`);
  return data as T;
}

let ownerCloudAvailable: boolean | null = null;

async function requireOwnerCloud(): Promise<void> {
  // Cache success, but retry failures: a startup race or brief outage must not
  // disable Smart help for the rest of the browser session.
  if (ownerCloudAvailable !== true) {
    try {
      const response = await fetch("/api/health");
      const data = response.ok
        ? await response.json() as { engines?: { ownerAssistant?: { configured?: boolean } } }
        : null;
      ownerCloudAvailable = data?.engines?.ownerAssistant?.configured === true;
    } catch {
      ownerCloudAvailable = false;
    }
  }
  if (!ownerCloudAvailable) throw new Error("Cloud owner assistant is unavailable; using local commands.");
}

export async function planOwnerRequest(transcript: string, language: OwnerLanguage, turns: OwnerAssistantTurn[], consent: boolean): Promise<OwnerPlanResponse> {
  await requireOwnerCloud();
  const safeTurns = turns.slice(-3).map(({ question, tool }) => ({ question, tool }));
  const result = await post<OwnerPlanResponse>("/api/owner/plan", { transcript, language, turns: safeTurns, consent });
  if (result.kind === "tool" && (!result.toolCall || !OWNER_TOOL_NAMES.includes(result.toolCall.name))) throw new Error("Planner returned an invalid tool.");
  return result;
}

export async function composeOwnerAnswer(transcript: string, language: OwnerLanguage, toolCall: OwnerToolCall, toolResult: OwnerToolResult, consent: boolean, planToken: string): Promise<OwnerAnswerResponse> {
  await requireOwnerCloud();
  return post<OwnerAnswerResponse>("/api/owner/respond", { transcript, language, toolCall, toolResult, consent, planToken });
}
