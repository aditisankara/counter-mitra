import { describe, expect, it } from "vitest";
import { DEFAULT_ADAPTER_ID, listAdapters, makeAdapter } from "./index";

describe("recognition registry", () => {
  it("defaults to Sarvam", () => {
    expect(DEFAULT_ADAPTER_ID).toBe("sarvam");
    expect(makeAdapter(DEFAULT_ADAPTER_ID).id).toBe("sarvam");
    expect(makeAdapter("unknown-id").id).toBe("sarvam"); // falls back to default
  });

  it("builds each adapter with the right capture mode", () => {
    expect(makeAdapter("sarvam").mode).toBe("audio");
    expect(makeAdapter("wispr-rest").mode).toBe("audio");
    expect(makeAdapter("web-speech").mode).toBe("live");
    expect(makeAdapter("mock").mode).toBe("live");
  });

  it("offers Sarvam first and Web Speech in the picker", () => {
    const ids = listAdapters().map((a) => a.id);
    expect(ids[0]).toBe("sarvam");
    expect(ids).toContain("web-speech");
  });
});
