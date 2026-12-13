import { describe, expect, it } from "vitest";
import { SEED_ITEMS } from "../../db/seed";
import type { Item } from "../../db/types";
import { NOT_NOTES, SENTENCES, type Expected } from "./sentences";
import { stockQuestion } from "./ask";
import { isRelativePriceRequest, itemsIn, shopWords, understand } from "./understand";

const items: Item[] = SEED_ITEMS.map((s, i) => ({ ...s, id: i + 1, createdAt: 0, updatedAt: 0 }));
const shop = shopWords(items);

export function result(said: string): Expected[] | string {
  const u = understand(said, shop);
  if (!u) return "nothing";
  if (u.missing) return `asks ${u.missing.need}`;
  return u.notes.map((n) => JSON.parse(JSON.stringify({ item: n.item.name, price: n.price, stock: n.stock, cost: n.cost, daysAgo: n.daysAgo || undefined })) as Expected);
}

describe.each(["en", "hi", "kn"] as const)("what owners say: %s", (lang) => {
  it.each(SENTENCES[lang].filter((c) => c.length > 1).map(([said, ...expected]) => [said, expected]))("%s", (said, expected) => {
    expect(result(said as string)).toEqual(expected);
  });
});
it.each(NOT_NOTES)("writes nothing down for: %s", (said) => {
  const u = understand(said, shop);
  expect([said, u?.notes ?? []]).toEqual([said, []]);
});

describe("LLM routing boundary", () => {
  it.each(["Increase sugar by 2 rupees", "Reduce sugar by 3 rupees", "आलू का भाव 2 रुपये बढ़ाओ", "ಸಕ್ಕರೆ ಬೆಲೆ 2 ರೂಪಾಯಿ ಹೆಚ್ಚಿಸಿ"])("keeps relative arithmetic local: %s", (said) => {
    expect(isRelativePriceRequest(said)).toBe(true);
  });
  it.each(["Set sugar to 48 rupees", "Sugar is now 48 rupees", "आलू का भाव 30 रुपये कर दो", "ಸಕ್ಕರೆ ಬೆಲೆ 48 ರೂಪಾಯಿ ಮಾಡಿ"])("allows absolute proposals through the planner: %s", (said) => {
    expect(isRelativePriceRequest(said)).toBe(false);
  });
});

describe("being careful", () => {
  const u = (said: string) => understand(said, shop)!;
  it.each([["add kasuri methi 100 grams 40 rupees", "kasuri methi"], ["कसूरी मेथी जोड़ो 100 ग्राम 40 रुपये", "kasuri methi"]])("%s is a new item, not methi seeds", (said) => {
    expect([u(said).notes, u(said).missing?.need, Boolean(u(said).missing?.unknown), u(said).missing?.price]).toEqual([[], "item", true, { value: 40, per: 100, unit: "g" }]);
  });
  it.each(["kasuri methi 150 rupees", "ಕಸೂರಿ ಮೆಂತ್ಯ 150 ರೂಪಾಯಿ"])("%s is checked first", (said) => expect(u(said).notes.every((n) => n.check) && u(said).notes.length).toBeTruthy());
  it.each([["sugar is now 480 rupees", "far-from-old-price"], ["sugar 4 rupees", "far-from-old-price"], ["sugar 50 kg", "stock-or-not"], ["sugar 45 rupees 48 rupees", "two-prices"]])("%s is checked: %s", (said, why) => expect(u(said).notes[0].check).toBe(why));
  it("asks when a name is shared, then takes the answer", () => {
    const first = u("rice 60 rupees");
    expect(first.missing?.need).toBe("which");
    const then = understand("basmati", shop, first.missing)!;
    expect([then.notes[0].item.name, then.notes[0].price]).toEqual(["Basmati", 60]);
  });
  it.each([["sugar stock came", "stock", "50 kg", { stock: 50 }], ["change the sugar price", "price", "48 rupees", { price: 48 }], ["ಸಕ್ಕರೆ ಬೆಲೆ ಬದಲಾಯಿಸಿ", "price", "48", { price: 48 }]])("%s: asks for the %s", (said, need, answer, want) => {
    const first = u(said as string);
    expect(first.missing?.need).toBe(need);
    expect(understand(answer as string, shop, first.missing)!.notes[0]).toMatchObject(want as object);
  });
  it("a new sentence wins over an old question", () => {
    const first = u("rice 60 rupees");
    expect(understand("onion 55 rupees", shop, first.missing)!.notes.map((n) => [n.item.name, n.price])).toEqual([["Onion", 55]]);
  });
  it("says so when the unit does not fit", () => expect(u("sugar 48 rupees a bunch").missing?.need).toBe("unit"));
});

describe("questions find their item", () => {
  it.each([
    ["When did I last restock sugar?", "last", "Sugar"], ["How much onion did I buy last month?", "total", "Onion"], ["How much sugar did I restock this month?", "total", "Sugar"],
    ["चीनी आखिरी बार कब मंगाई थी?", "last", "Sugar"], ["पिछले महीने कितना प्याज़ मंगाया?", "total", "Onion"], ["प्याज़ पिछली बार कब आया?", "last", "Onion"],
    ["ಸಕ್ಕರೆ ಕೊನೆಯದಾಗಿ ಯಾವಾಗ ಬಂತು?", "last", "Sugar"], ["ಕಳೆದ ತಿಂಗಳು ಎಷ್ಟು ಈರುಳ್ಳಿ ತಂದಿದ್ದೆ?", "total", "Onion"], ["ಈ ತಿಂಗಳು ಎಷ್ಟು ಸಕ್ಕರೆ ತಂದಿದ್ದೀನಿ?", "total", "Sugar"],
  ])("%s", (said, kind, item) => {
    const q = stockQuestion(said, shop);
    expect([q?.kind, q?.items.map((i) => i.name)]).toEqual([kind, [item]]);
  });
  it.each([["How much was toor dal yesterday", ["Toor dal"]], ["rename kala chana", ["Kala chana"]], ["what is the weather", []]])("%s", (said, names) =>
    expect(itemsIn(said as string, shop).map((i) => i.name)).toEqual(names));
  it.each(["Should I restock sugar?", "ಸಕ್ಕರೆ ಬೆಲೆ ಎಷ್ಟು?", "चीनी का दाम क्या है"])("%s is not about past stock", (said) => expect(stockQuestion(said, shop)).toBeNull());
});
