import { describe, expect, it } from "vitest";
import { parseVoiceItemCreation } from "./voiceCreate";

describe("parseVoiceItemCreation", () => {
  it("creates an English loose spice priced per gram", () => {
    const r = parseVoiceItemCreation("add kesar one gram 300 rupees");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.name).toBe("Kesar");
    expect(r.draft.baseUnit).toBe("g");
    expect(r.draft.pricePerUnit).toBe(300);
    expect(r.draft.aliases).toContain("saffron");
  });

  it("normalizes a price quoted for 100 grams", () => {
    const r = parseVoiceItemCreation("black pepper 100 grams 80 rupees");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.name).toBe("Black pepper");
    expect(r.draft.pricePerUnit).toBe(0.8);
    expect(r.draft.quotedQuantity).toBe(100);
  });

  it("recognises Kannada item, unit, and digits", () => {
    const r = parseVoiceItemCreation("ಏಲಕ್ಕಿ ೧೦೦ ಗ್ರಾಂ ೮೦ ರೂಪಾಯಿ");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.name).toBe("Cardamom");
    expect(r.draft.baseUnit).toBe("g");
    expect(r.draft.pricePerUnit).toBe(0.8);
    expect(r.draft.aliases).toContain("ಏಲಕ್ಕಿ");
  });

  it("supports Hindi aliases", () => {
    const r = parseVoiceItemCreation("लौंग 50 gram 100 rupees");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.draft.name).toBe("Clove");
    expect(r.draft.pricePerUnit).toBe(2);
  });

  it("requires a name, unit, and price", () => {
    expect(parseVoiceItemCreation("kesar 300").ok).toBe(false);
    expect(parseVoiceItemCreation("one gram 300 rupees").ok).toBe(false);
    expect(parseVoiceItemCreation("kesar gram").ok).toBe(false);
  });
});
