import { describe, expect, it } from "vitest";
import type { Item } from "../../db/types";
import { routeOwnerRequest } from "./router";

const items: Item[] = [{ id: 1, name: "Elaichi", aliases: ["cardamom"], baseUnit: "g", pricePerUnit: 3, createdAt: 1, updatedAt: 1 }];
describe("owner request router", () => {
  it("routes yesterday shop price", () => expect(routeOwnerRequest("How much was elaichi yesterday?", items)?.name).toBe("get_shop_price_at_date"));
  it("routes mandi trends", () => expect(routeOwnerRequest("What is the APMC trend for cardamom lately?", items)?.name).toBe("analyze_mandi_price_history"));
  it("requires confirmation for writes", () => expect(routeOwnerRequest("Update elaichi price to 350 rupees per 100 grams", items)?.name).toBe("propose_price_update"));
  it("routes APMC catalogue questions", () => expect(routeOwnerRequest("What all can I find in the APMC catalogue?", items)?.name).toBe("list_apmc_commodities"));
  it("routes Kannada APMC catalogue questions", () => expect(routeOwnerRequest("ಎಪಿಎಂಸಿಯಲ್ಲಿ ಏನೇನು ಸಿಗುತ್ತದೆ?", items)?.name).toBe("list_apmc_commodities"));
  it("routes Kannada yesterday questions", () => expect(routeOwnerRequest("ನಿನ್ನೆ ಏಲಕ್ಕಿ ಬೆಲೆ ಎಷ್ಟು?", items)?.name).toBe("get_shop_price_at_date"));
});
