import { describe, expect, it } from "vitest";
import { baseLang, responseFor, type ResponseLocale } from "./responses";

const fallback: ResponseLocale = {
  phrases: {
    price: "FALLBACK {item} {price}", perUnit: "", unknown: "", sayAgain: "",
    chooseVariant: "", confirmUpdate: "", updateDone: "",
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
