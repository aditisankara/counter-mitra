import type { BaseUnit, OwnerLanguage } from "../../db/types";

export const OWNER_TOOL_NAMES = [
  "list_catalogue",
  "list_price_alerts",
  "list_apmc_commodities",
  "get_shop_price_at_date",
  "analyze_shop_price_history",
  "get_latest_mandi_price",
  "analyze_mandi_price_history",
  "compare_mandi_prices",
  "assess_buying_price",
  "propose_price_update",
  "propose_item_add",
  "propose_item_rename",
  "propose_alias_add",
  "propose_item_delete",
  "propose_mandi_setup",
  "propose_alert_dismiss",
] as const;

export type OwnerToolName = (typeof OWNER_TOOL_NAMES)[number];

export interface OwnerToolCall {
  id: string;
  name: OwnerToolName;
  arguments: Record<string, unknown>;
}

export interface OwnerToolResult {
  ok: boolean;
  source: "local" | "live" | "cached" | "demo" | "none";
  sourceDate: string | null;
  data: Record<string, unknown>;
  error?: string;
}

export interface OwnerAssistantTurn {
  question: string;
  answer: string;
  tool: OwnerToolName | null;
}

export type PendingOwnerMutation =
  | {
      token: string;
      expiresAt: number;
      kind: "price-update";
      itemId: number;
      itemName: string;
      baseUnit: BaseUnit;
      oldPrice: number;
      newPrice: number;
      quotedPrice: number;
      quotedQuantity: number;
      quotedUnit: string;
    }
  | {
      token: string;
      expiresAt: number;
      kind: "item-add";
      name: string;
      aliases: string[];
      baseUnit: BaseUnit;
      pricePerUnit: number;
      quotedPrice: number;
      quotedQuantity: number;
      quotedUnit: string;
    }
  | {
      token: string;
      expiresAt: number;
      kind: "item-rename";
      itemId: number;
      oldName: string;
      newName: string;
    }
  | {
      token: string;
      expiresAt: number;
      kind: "alias-add";
      itemId: number;
      itemName: string;
      alias: string;
    }
  | {
      token: string;
      expiresAt: number;
      kind: "item-delete";
      itemId: number;
      itemName: string;
    }
  | {
      token: string;
      expiresAt: number;
      kind: "mandi-setup";
      state: string;
      district: string;
    }
  | {
      token: string;
      expiresAt: number;
      kind: "alert-dismiss";
      itemId: number;
      itemName: string;
    };

export interface OwnerPlanResponse {
  kind: "tool" | "clarification" | "unsupported";
  planToken?: string;
  toolCall?: OwnerToolCall;
  text?: string;
}

export interface OwnerAnswerResponse {
  answer: string;
  recoveryCode?: "configure_mandi" | "choose_item" | "check_catalogue" | "wait_for_data" | "try_later";
}

export interface OwnerAssistantRequestContext {
  language: OwnerLanguage;
  turns: OwnerAssistantTurn[];
}
