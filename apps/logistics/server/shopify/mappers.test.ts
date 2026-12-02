import { describe, expect, it } from "vitest";
import { mapShopifyOrderToFirestore, orderLineItemsFromGql } from "./mappers";

const baseOrder = {
  id: 5001,
  admin_graphql_api_id: "gid://shopify/Order/5001",
  name: "#1001",
  tags: "EXPRESS_DHL, vip",
  created_at: "2026-05-26T10:00:00Z",
  updated_at: "2026-05-26T10:01:00Z",
  financial_status: "paid",
  fulfillment_status: null,
  shipping_address: {
    first_name: "Anna",
    last_name: "Müller",
    address1: "Musterstr. 1",
    zip: "10115",
    city: "Berlin",
    country: "Germany",
    country_code: "DE",
  },
  line_items: [
    {
      id: 7001,
      variant_id: 9001,
      title: "Black Cod 200g",
      quantity: 4,
      sku: "BC-200",
    },
  ],
};

const SHOP = "test-shop.myshopify.com";

describe("mapShopifyOrderToFirestore", () => {
  it("maps tags from CSV string and preserves order id as string", () => {
    const doc = mapShopifyOrderToFirestore(baseOrder, SHOP, null);
    expect(doc.id).toBe("5001");
    expect(doc.shop_id).toBe(SHOP);
    expect(doc.tags).toEqual(["EXPRESS_DHL", "vip"]);
    expect(doc.internal_status).toBe("NEW");
  });

  it("accepts tags as array", () => {
    const doc = mapShopifyOrderToFirestore(
      { ...baseOrder, tags: ["A", "B"] },
      SHOP,
      null,
    );
    expect(doc.tags).toEqual(["A", "B"]);
  });

  it("maps cancelled_at to internal_status=CANCELLED", () => {
    const doc = mapShopifyOrderToFirestore(
      { ...baseOrder, cancelled_at: "2026-05-26T11:00:00Z" },
      SHOP,
      "SHIP",
    );
    expect(doc.internal_status).toBe("CANCELLED");
  });

  it("preserves previous internal_status on re-mirror", () => {
    const doc = mapShopifyOrderToFirestore(baseOrder, SHOP, "SHIP");
    expect(doc.internal_status).toBe("SHIP");
  });

  it("converts variant_id to string and builds GID", () => {
    const doc = mapShopifyOrderToFirestore(baseOrder, SHOP, null);
    expect(doc.line_items[0]?.variant_id).toBe("9001");
    expect(doc.line_items[0]?.variant_gid).toBe(
      "gid://shopify/ProductVariant/9001",
    );
  });

  it("keeps custom line items that have no Shopify variant", () => {
    const doc = mapShopifyOrderToFirestore(
      {
        ...baseOrder,
        line_items: [
          ...baseOrder.line_items,
          {
            id: 7002,
            variant_id: null,
            title: "Grußkarte",
            quantity: 2,
            sku: null,
          },
        ],
      },
      SHOP,
      null,
    );
    expect(doc.line_items).toHaveLength(2);
    expect(doc.line_items[1]).toMatchObject({
      id: "7002",
      title: "Grußkarte",
      qty: 2,
      variant_id: null,
      variant_gid: null,
      custom: true,
    });
  });

  it("maps GraphQL custom items and drops removed lines", () => {
    const items = orderLineItemsFromGql([
      {
        id: "gid://shopify/LineItem/1",
        title: "Black Cod",
        quantity: 1,
        sku: "BC",
        variant: { id: "gid://shopify/ProductVariant/9" },
        lineItemGroup: null,
      },
      {
        id: "gid://shopify/LineItem/2",
        title: "  Handschriftliche Karte  ",
        quantity: 1,
        sku: null,
        variant: null,
        lineItemGroup: null,
      },
      {
        id: "gid://shopify/LineItem/3",
        title: "Removed",
        quantity: 0,
        sku: null,
        variant: null,
        lineItemGroup: null,
      },
    ]);
    expect(items.map((li) => li.title)).toEqual([
      "Black Cod",
      "Handschriftliche Karte",
    ]);
    expect(items[1]?.custom).toBe(true);
    expect(items[1]?.variant_id).toBeNull();
    expect(items[0]?.requires_shipping).toBe(true);
  });

  it("keeps digital line items out of stock by requiresShipping", () => {
    const items = orderLineItemsFromGql([
      {
        id: "gid://shopify/LineItem/9",
        title: "Online-Kurs",
        quantity: 1,
        sku: "DIGI",
        requiresShipping: false,
        variant: { id: "gid://shopify/ProductVariant/9" },
        lineItemGroup: null,
      },
    ]);
    expect(items[0]).toMatchObject({
      title: "Online-Kurs",
      requires_shipping: false,
      variant_id: "9",
    });
  });

  it("returns null shipping_address when not provided", () => {
    const doc = mapShopifyOrderToFirestore(
      { ...baseOrder, shipping_address: null },
      SHOP,
      null,
    );
    expect(doc.shipping_address).toBeNull();
  });

  it("maps shipping method from first shipping line", () => {
    const doc = mapShopifyOrderToFirestore(
      {
        ...baseOrder,
        shipping_lines: [
          { title: "DHL Paket Nachnahme", code: "dhl_cod" },
        ],
      },
      SHOP,
      null,
    );
    expect(doc.shipping_method).toEqual({
      title: "DHL Paket Nachnahme",
      code: "dhl_cod",
    });
  });
});
