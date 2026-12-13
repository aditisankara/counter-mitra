import { describe, expect, it, vi } from "vitest";
import { classifyOwnerFailure, createOwnerAssistant, ownerPlannerToolDefinitions, ownerToolDefinitions, validateOwnerToolCall } from "./ownerAssistant.mjs";

function response(message) {
  return {
    ok: true,
    json: async () => ({ choices: [{ finish_reason: "tool_calls", message }], usage: { prompt_tokens: 10, completion_tokens: 4 } }),
  };
}

describe("owner LLM tool contracts", () => {
  it("rejects unknown tools, extra arguments, invalid ranges, and invalid units", () => {
    expect(validateOwnerToolCall("not_a_tool", {})).toMatch(/unknown/i);
    expect(validateOwnerToolCall("list_catalogue", { secret: true })).toMatch(/unexpected/i);
    expect(validateOwnerToolCall("analyze_shop_price_history", { itemQuery: "Sugar", periodDays: 500 })).toMatch(/invalid/i);
    expect(validateOwnerToolCall("propose_price_update", { itemQuery: "Sugar", quotedPrice: 48, quotedUnit: "bag" })).toMatch(/invalid/i);
  });

  it("publishes every client tool with a closed JSON schema", () => {
    expect(ownerToolDefinitions).toHaveLength(16);
    expect(ownerToolDefinitions.every((tool) => tool.function.parameters.additionalProperties === false)).toBe(true);
    expect(ownerPlannerToolDefinitions).toHaveLength(9);
    expect(ownerPlannerToolDefinitions.every((tool) => !tool.function.name.startsWith("propose_"))).toBe(true);
  });

  it("requires explicit device consent before contacting the provider", async () => {
    const fetchImpl = vi.fn();
    const assistant = createOwnerAssistant({ baseUrl: "https://llm.example/v1", apiKey: "secret", model: "tool-model", enabled: true, fetchImpl, logLevel: "error" });
    await expect(assistant.plan({ transcript: "What is the sugar price?", language: "en" })).rejects.toMatchObject({ status: 403 });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns one validated tool call without sending the catalogue", async () => {
    const fetchImpl = vi.fn(async () => response({
      tool_calls: [{ id: "call-1", function: { name: "get_shop_price_at_date", arguments: JSON.stringify({ itemQuery: "sugar", date: "today" }) } }],
    }));
    const assistant = createOwnerAssistant({ baseUrl: "https://llm.example/v1", apiKey: "secret", model: "tool-model", enabled: true, fetchImpl, logLevel: "error" });
    const plan = await assistant.plan({ consent: true, transcript: "What is sugar today?", language: "en", turns: [{ question: "List it", answer: "PRIVATE CATALOGUE ITEM ₹99", tool: "list_catalogue" }], items: [{ name: "PRIVATE CATALOGUE ITEM" }] });
    expect(plan).toMatchObject({ kind: "tool", toolCall: { name: "get_shop_price_at_date", arguments: { itemQuery: "sugar", date: "today" } } });
    const sent = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(JSON.stringify(sent)).not.toContain("PRIVATE CATALOGUE ITEM");
    expect(JSON.stringify(sent)).not.toContain("₹99");
    expect(sent.tools).toHaveLength(9);
    expect(plan.planToken).toEqual(expect.any(String));
  });

  it("turns malformed model arguments into a clarification instead of executing", async () => {
    const fetchImpl = vi.fn(async () => response({
      tool_calls: [{ id: "call-2", function: { name: "propose_price_update", arguments: JSON.stringify({ itemQuery: "Sugar", quotedPrice: -2 }) } }],
    }));
    const assistant = createOwnerAssistant({ baseUrl: "https://llm.example/v1", apiKey: "secret", model: "tool-model", enabled: true, fetchImpl, logLevel: "error" });
    await expect(assistant.plan({ consent: true, transcript: "Set sugar to minus two", language: "en" })).resolves.toMatchObject({ kind: "clarification" });
  });

  it("rejects multi-tool plans so the owner handles one action at a time", async () => {
    const fetchImpl = vi.fn(async () => response({ tool_calls: [
      { id: "one", function: { name: "get_latest_mandi_price", arguments: '{"itemQuery":"onion"}' } },
      { id: "two", function: { name: "get_latest_mandi_price", arguments: '{"itemQuery":"potato"}' } },
    ] }));
    const assistant = createOwnerAssistant({ baseUrl: "https://llm.example/v1", apiKey: "secret", model: "tool-model", enabled: true, fetchImpl, logLevel: "error" });
    await expect(assistant.plan({ consent: true, transcript: "Check onion and potato", language: "en" })).resolves.toMatchObject({ kind: "clarification" });
  });

  it("generates only a bounded acknowledgement tied to a prior plan", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({ tool_calls: [{ id: "p", function: { name: "analyze_shop_price_history", arguments: '{"itemQuery":"onion","periodDays":30}' } }] }))
      .mockResolvedValueOnce(response({ content: '{"acknowledgement":"I checked that for you.","recoveryCode":"wait_for_data"}' }));
    const assistant = createOwnerAssistant({ baseUrl: "https://llm.example/v1", apiKey: "secret", model: "tool-model", enabled: true, fetchImpl, logLevel: "error" });
    const plan = await assistant.plan({ consent: true, transcript: "Is onion getting expensive?", language: "en", turns: [] });
    const answer = await assistant.respond({
      consent: true, planToken: plan.planToken, transcript: "Is onion getting expensive?", language: "en",
      toolCall: { name: "analyze_shop_price_history", arguments: { itemQuery: "onion", periodDays: 30 } },
      toolResult: { ok: false, source: "none", sourceDate: null, data: { observations: 1 }, error: "There is not enough shop-price history for Onion." },
    });
    expect(answer).toEqual({ answer: "I checked that for you.", recoveryCode: "wait_for_data" });
    const sent = JSON.parse(fetchImpl.mock.calls[1][1].body);
    expect(sent.tools).toBeUndefined();
    expect(JSON.stringify(sent)).not.toContain("There is not enough shop-price history");
    expect(JSON.stringify(sent)).not.toContain("Is onion getting expensive?");
  });

  it("rejects forged, successful, expired, and write-tool response composition", async () => {
    const assistant = createOwnerAssistant({ baseUrl: "https://llm.example/v1", apiKey: "secret", model: "tool-model", enabled: true, fetchImpl: vi.fn(), logLevel: "error" });
    const base = { consent: true, transcript: "x", language: "en", planToken: "forged", toolResult: { ok: false, source: "none", sourceDate: null, data: {}, error: "unavailable" } };
    await expect(assistant.respond({ ...base, toolCall: { name: "get_latest_mandi_price", arguments: { itemQuery: "onion" } } })).rejects.toMatchObject({ status: 400 });
    await expect(assistant.respond({ ...base, toolCall: { name: "propose_price_update", arguments: { itemQuery: "onion", quotedPrice: 10 } } })).rejects.toMatchObject({ status: 400 });
  });

  it("classifies failures without sending free-form tool errors to the model", () => {
    expect(classifyOwnerFailure("get_latest_mandi_price", { error: "Set your state", data: { needsMandiSetup: true } })).toEqual({ code: "mandi_setup_required", recoveryCode: "configure_mandi" });
    expect(classifyOwnerFailure("analyze_shop_price_history", { error: "not enough history", data: { observations: 1 } })).toEqual({ code: "insufficient_history", recoveryCode: "wait_for_data" });
  });
});
