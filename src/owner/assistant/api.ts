import type { Item, OwnerLanguage } from "../../db/types";
import { OWNER_TOOL_NAMES, type OwnerAnswerResponse, type OwnerAssistantTurn, type OwnerPlanResponse, type OwnerToolCall, type OwnerToolResult } from "./types";

async function post<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof data.message === "string" ? data.message : `Request failed (${response.status})`);
  return data as T;
}

export async function planOwnerRequest(transcript: string, language: OwnerLanguage, turns: OwnerAssistantTurn[], items: Item[]): Promise<OwnerPlanResponse> {
  const result = await post<OwnerPlanResponse>("/api/owner/plan", { transcript, language, turns: turns.slice(-3), items: items.slice(0, 300).map(({ id, name, aliases, baseUnit }) => ({ id, name, aliases: aliases.slice(0, 6), baseUnit })) });
  if (result.kind === "tool" && (!result.toolCall || !OWNER_TOOL_NAMES.includes(result.toolCall.name))) throw new Error("Planner returned an invalid tool.");
  return result;
}

export async function composeOwnerAnswer(transcript: string, language: OwnerLanguage, turns: OwnerAssistantTurn[], toolCall: OwnerToolCall, toolResult: OwnerToolResult): Promise<OwnerAnswerResponse> {
  return post<OwnerAnswerResponse>("/api/owner/respond", { transcript, language, turns: turns.slice(-3), toolCall, toolResult });
}
