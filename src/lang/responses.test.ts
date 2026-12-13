import { describe, expect, it } from "vitest";
import { baseLang, replyLanguageFor, responseFor, type ResponseLocale } from "./responses";

const fallback: ResponseLocale = {
  phrases: {
    price: "FALLBACK {item} {price}", perUnit: "", unknown: "", sayAgain: "",
    chooseVariant: "", confirmUpdate: "", updateDone: "", unchecked: "",
  },
  ttsLocales: ["en-IN"],
};

describe("baseLang", () => {
  it("strips the region", () => {
    expect(baseLang("kn-IN")).toBe("kn");
    expect(baseLang("HI")).toBe("hi");
    expect(baseLang(null)).toBe("");
  });
});

describe("responseFor", () => {
  it("replies in the detected language when we have it", () => {
    expect(responseFor("kn-IN", fallback).phrases.price).toContain("ರೂಪಾಯಿ");
    expect(responseFor("hi-IN", fallback).phrases.price).toContain("रुपये");
    expect(responseFor("en-IN", fallback).phrases.price).toContain("rupees");
    expect(responseFor("kn-IN", fallback).ttsLocales[0]).toBe("kn-IN");
  });
  it("falls back for languages we don't answer in yet (e.g. Tamil) or null", () => {
    expect(responseFor("ta-IN", fallback).phrases.price).toContain("FALLBACK");
    expect(responseFor(null, fallback).phrases.price).toContain("FALLBACK");
  });
});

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
