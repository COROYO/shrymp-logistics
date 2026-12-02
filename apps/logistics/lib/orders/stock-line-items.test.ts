import { describe, expect, it } from "vitest";
import {
  isDigitalLineItem,
  isDisplayOnlyOrder,
  isStockLineItem,
  lineItemIsDigital,
  resolveLineItemShipping,
  stockLineItems,
} from "./stock-line-items";

describe("digital line items", () => {
  it("does not treat a digital catalog line as stock", () => {
    const digital = { variant_id: "v1", requires_shipping: false };
    const physical = { variant_id: "v2" };
    expect(isDigitalLineItem(digital)).toBe(true);
    expect(isStockLineItem(digital)).toBe(false);
    expect(isStockLineItem(physical)).toBe(true);
    expect(stockLineItems([digital, physical])).toEqual([physical]);
    expect(isDisplayOnlyOrder([digital])).toBe(true);
  });

  it("falls back to the variant flag only when the line has none", () => {
    expect(lineItemIsDigital({ variant_id: "v" }, false)).toBe(true);
    expect(lineItemIsDigital({ variant_id: "v", requires_shipping: true }, false)).toBe(
      false,
    );
    const items = [{ id: "1", variant_id: "v", title: "Kurs" }];
    const stamped = resolveLineItemShipping(
      items,
      new Map([["v", false]]),
    );
    expect(stamped[0]?.requires_shipping).toBe(false);
    expect(resolveLineItemShipping(items, new Map([["v", true]]))).toBe(items);
  });
});
