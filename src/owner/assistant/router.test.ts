import { describe, expect, it } from "vitest";
import type { Item } from "../../db/types";
import { isProtectedOwnerCall, routeOwnerRequest } from "./router";

const items: Item[] = [
  { id: 1, name: "Elaichi", aliases: ["cardamom"], baseUnit: "g", pricePerUnit: 3, createdAt: 1, updatedAt: 1 },
  { id: 2, name: "Potato", aliases: ["aloo", "आलू", "ಆಲೂಗಡ್ಡೆ", "alugadde"], baseUnit: "kg", pricePerUnit: 28, createdAt: 1, updatedAt: 1 },
];
describe("owner request router", () => {
  it("routes yesterday shop price", () => expect(routeOwnerRequest("How much was elaichi yesterday?", items)?.name).toBe("get_shop_price_at_date"));
  it("routes mandi trends", () => expect(routeOwnerRequest("What is the APMC trend for cardamom lately?", items)?.name).toBe("analyze_mandi_price_history"));
  it("extracts price and quantity for confirmed price writes", () => {
    const routed = routeOwnerRequest("Update elaichi price to 350 rupees per 100 grams", items);
    expect(routed?.name).toBe("propose_price_update");
    expect(routed?.arguments).toMatchObject({ itemQuery: "Elaichi", quotedPrice: 350, quotedQuantity: 100, quotedUnit: "grams" });
  });
  it("extracts a clean new-item draft", () => {
    const routed = routeOwnerRequest("Add kesar one gram 300 rupees", items);
    expect(routed?.name).toBe("propose_item_add");
    expect(routed?.arguments).toMatchObject({ name: "Kesar", quotedPrice: 300, quotedQuantity: 1, quotedUnit: "gram" });
  });
  it("routes catalogue management writes", () => {
    expect(routeOwnerRequest("Delete elaichi item", items)?.name).toBe("propose_item_delete");
    expect(routeOwnerRequest("Rename elaichi to Green cardamom", items)).toMatchObject({ name: "propose_item_rename", arguments: { itemQuery: "Elaichi", newName: "Green cardamom" } });
    expect(routeOwnerRequest("Add alias green spice to elaichi", items)).toMatchObject({ name: "propose_alias_add", arguments: { itemQuery: "Elaichi", alias: "green spice" } });
  });
  it("lists the shop catalogue", () => expect(routeOwnerRequest("Show my inventory items", items)?.name).toBe("list_catalogue"));
  it("gets the current shop price without requiring the word today", () => expect(routeOwnerRequest("What is the price of elaichi?", items)).toMatchObject({ name: "get_shop_price_at_date", arguments: { itemQuery: "Elaichi", date: "today" } }));
  it("lists and dismisses price alerts", () => {
    expect(routeOwnerRequest("Show my price alerts", items)?.name).toBe("list_price_alerts");
    expect(routeOwnerRequest("Dismiss the elaichi alert", items)).toMatchObject({ name: "propose_alert_dismiss", arguments: { itemQuery: "Elaichi" } });
  });
  it("routes APMC area setup", () => expect(routeOwnerRequest("Set APMC state to Karnataka district Bangalore", items)).toMatchObject({ name: "propose_mandi_setup", arguments: { state: "Karnataka", district: "Bangalore" } }));
  it("routes APMC catalogue questions", () => expect(routeOwnerRequest("What all can I find in the APMC catalogue?", items)?.name).toBe("list_apmc_commodities"));
  it("marks writes as protected while leaving analysis read-only", () => {
    expect(isProtectedOwnerCall(routeOwnerRequest("Delete elaichi item", items))).toBe(true);
    expect(isProtectedOwnerCall(routeOwnerRequest("Update elaichi price to 350 rupees per 100 grams", items))).toBe(true);
    expect(isProtectedOwnerCall(routeOwnerRequest("What is the APMC trend for cardamom lately?", items))).toBe(false);
  });
  it("routes Kannada APMC catalogue questions", () => expect(routeOwnerRequest("ಎಪಿಎಂಸಿಯಲ್ಲಿ ಏನೇನು ಸಿಗುತ್ತದೆ?", items)?.name).toBe("list_apmc_commodities"));
  it("routes Kannada yesterday questions", () => expect(routeOwnerRequest("ನಿನ್ನೆ ಏಲಕ್ಕಿ ಬೆಲೆ ಎಷ್ಟು?", items)?.name).toBe("get_shop_price_at_date"));
  it("routes a natural Hindi price edit", () => expect(routeOwnerRequest("आलू का भाव 30 रुपये किलो कर दो", items)).toMatchObject({ name: "propose_price_update", arguments: { itemQuery: "Potato", quotedPrice: 30, quotedQuantity: 1 } }));
  it("routes a natural Kannada price edit", () => expect(routeOwnerRequest("ಆಲೂಗಡ್ಡೆ ಬೆಲೆ ಕೆಜಿಗೆ 30 ರೂಪಾಯಿ ಮಾಡಿ", items)).toMatchObject({ name: "propose_price_update", arguments: { itemQuery: "Potato", quotedPrice: 30, quotedQuantity: 1 } }));
  it("accepts concise multilingual assignments but not questions", () => {
    expect(routeOwnerRequest("आलू 30 रुपये किलो", items)?.name).toBe("propose_price_update");
    expect(routeOwnerRequest("ಆಲೂಗಡ್ಡೆ 30 ರೂಪಾಯಿ ಕೆಜಿ", items)?.name).toBe("propose_price_update");
    expect(routeOwnerRequest("आलू कितना रुपये किलो?", items)?.name).toBe("get_shop_price_at_date");
  });
});
