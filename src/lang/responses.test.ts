import { describe, expect, it } from "vitest";
import { replyLanguageFor } from "./responses";

describe("replyLanguageFor", () => {
  it("answers in the language of the question", () => {
    expect(replyLanguageFor("auto", "kn-IN", "hi")).toBe("kn");
    expect(replyLanguageFor("auto", "hi-IN", null)).toBe("hi");
  });
  it("uses the picked language when the question is labelled English or unknown", () => {
    expect(replyLanguageFor("auto", "en-IN", "kn")).toBe("kn"); // "Togari bele"
    expect(replyLanguageFor("auto", "gu-IN", "hi")).toBe("hi");
    expect(replyLanguageFor("auto", null, "kn")).toBe("kn");
  });
  it("is English when nothing was picked", () => expect(replyLanguageFor(undefined, "en-IN", null)).toBe("en"));
  it("always follows the owner's own setting", () => expect(replyLanguageFor("kn", "hi-IN", "en")).toBe("kn"));
});
