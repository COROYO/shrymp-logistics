import { describe, expect, it } from "vitest";
import {
  evaluatePackControl,
  formatCentsAsEuroInput,
  packControlFormDefaults,
  packHistoryFromOrders,
  PACK_CONTROL_EXAMPLE,
  parseEuroToCents,
  resolvePackControl,
  summarizePackHistory,
  type PackHistoryOrder,
} from "./pack-control";

const order = (
  id: string,
  totalCents: number | null,
  cancelled = false,
): PackHistoryOrder => ({ id, totalCents, cancelled });

describe("pack history", () => {
  it("counts earlier orders and every 0 € order, including the one being packed", () => {
    const counts = summarizePackHistory(
      [
        order("current", 0),
        order("paid", 12_000),
        order("replacement", 0),
        order("void", 0, true),
        order("unknown", null),
      ],
      "current",
    );
    expect(counts.priorOrderCount).toBe(3);
    expect(counts.replacementCount).toBe(2);
  });

  it("adds the current order when the query did not return it", () => {
    const history = packHistoryFromOrders([order("paid", 5_000)], {
      id: "current",
      totalCents: 0,
      cancelled: false,
      currency: "eur",
    });
    expect(history.priorOrderCount).toBe(1);
    expect(history.replacementCount).toBe(1);
    expect(history.currency).toBe("EUR");
  });
});

describe("evaluatePackControl", () => {
  const config = resolvePackControl({ enabled: true });

  it("matches the sample: orange ampel, large order, four eyes", () => {
    const result = evaluatePackControl(PACK_CONTROL_EXAMPLE, config);
    expect(result.ampel).toBe("orange");
    expect(result.replacementLabel).toBe("1 Nachlieferung");
    expect(result.orderValueLabel).toBe("487,90 EUR");
    expect(result.orderValueHint).toBe("Große Bestellung");
    expect(result.banner).toEqual({
      tone: "four_eyes",
      title: "Vier-Augen-Prinzip erforderlich",
      detail: "Große Bestellung (> 300 EUR) / erhöhte Aufmerksamkeit.",
    });
  });

  it("turns the light red for a new customer and names that hint", () => {
    const result = evaluatePackControl(
      {
        priorOrderCount: 0,
        replacementCount: 0,
        currentTotalCents: 24_900,
        currency: "EUR",
      },
      config,
    );
    expect(result.ampel).toBe("red");
    expect(result.replacementLabel).toBe("0 Nachlieferungen");
    expect(result.ampelHint).toBe("Neukunde");
    expect(result.orderValueHint).toBeNull();
    expect(result.banner).toEqual({
      tone: "four_eyes",
      title: "Vier-Augen-Prinzip erforderlich",
      detail: "Neukunde / erhöhte Aufmerksamkeit.",
    });
  });

  it("leaves a returning customer green when nothing else applies", () => {
    const result = evaluatePackControl(
      {
        priorOrderCount: 2,
        replacementCount: 0,
        currentTotalCents: 24_900,
        currency: "EUR",
      },
      config,
    );
    expect(result.ampel).toBe("green");
    expect(result.ampelHint).toBeNull();
    expect(result.banner).toBeNull();
  });

  it("names a new customer when four eyes already applies", () => {
    const result = evaluatePackControl(
      {
        priorOrderCount: 0,
        replacementCount: 0,
        currentTotalCents: 48_790,
        currency: "EUR",
      },
      config,
    );
    expect(result.banner?.tone).toBe("four_eyes");
    expect(result.banner?.detail).toBe(
      "Neukunde / Große Bestellung (> 300 EUR) / erhöhte Aufmerksamkeit.",
    );
  });

  it("asks the packer to recheck on orange when four eyes does not apply", () => {
    const result = evaluatePackControl(
      {
        priorOrderCount: 3,
        replacementCount: 1,
        currentTotalCents: 2_000,
        currency: "EUR",
      },
      config,
    );
    expect(result.ampel).toBe("orange");
    expect(result.banner).toEqual({
      tone: "recheck",
      title: "Erneute Kontrolle durch den Packer.",
      detail: null,
    });
  });

  it("turns red from the second replacement and names that on the banner", () => {
    const result = evaluatePackControl(
      {
        priorOrderCount: 4,
        replacementCount: 2,
        currentTotalCents: 1_000,
        currency: "EUR",
      },
      config,
    );
    expect(result.ampel).toBe("red");
    expect(result.replacementLabel).toBe("2 Nachlieferungen");
    expect(result.banner?.detail).toBe("Ampel Rot / erhöhte Aufmerksamkeit.");
  });

  it("uses the shop thresholds, including an order of exactly 300 EUR", () => {
    const custom = resolvePackControl({
      enabled: true,
      large_order_cents: 50_000,
      ampel_orange_from: 2,
      ampel_red_from: 4,
      new_customer_four_eyes: false,
      red_four_eyes: false,
      large_order_four_eyes: true,
    });
    const under = evaluatePackControl(
      {
        priorOrderCount: 1,
        replacementCount: 1,
        currentTotalCents: 30_000,
        currency: "EUR",
      },
      custom,
    );
    expect(under.ampel).toBe("green");
    expect(under.banner).toBeNull();

    const exact = evaluatePackControl(
      {
        priorOrderCount: 1,
        replacementCount: 0,
        currentTotalCents: 50_000,
        currency: "EUR",
      },
      custom,
    );
    expect(exact.orderValueHint).toBe("Große Bestellung");
    expect(exact.banner?.detail).toContain("> 500 EUR");
  });

  it("leaves a missing order total as unknown and not a large order", () => {
    const result = evaluatePackControl(
      {
        priorOrderCount: 2,
        replacementCount: 0,
        currentTotalCents: null,
        currency: "EUR",
      },
      config,
    );
    expect(result.orderValueLabel).toBe("—");
    expect(result.banner).toBeNull();
  });
});

describe("resolvePackControl", () => {
  it("keeps red above orange when a stored pair is inverted", () => {
    const config = resolvePackControl({ ampel_orange_from: 5, ampel_red_from: 3 });
    expect(config.ampel_orange_from).toBe(5);
    expect(config.ampel_red_from).toBe(6);
  });

  it("keeps an explicit hidden header flag and an empty footer", () => {
    const config = resolvePackControl({
      footer_text: "  ",
      header: { show_address: false },
    });
    expect(config.footer_text).toBe("");
    expect(config.header.show_address).toBe(false);
    expect(config.header.show_brand).toBe(true);
  });

  it("suggests a short pick-list letterhead before the first save", () => {
    const config = packControlFormDefaults();
    expect(config.enabled).toBe(false);
    expect(config.header.show_address).toBe(false);
    expect(config.header.show_email).toBe(false);
    expect(config.header.show_eyebrow).toBe(false);
    expect(config.header.show_page).toBe(false);
    expect(config.header.show_ls_no).toBe(false);
    expect(config.header.show_customer_no).toBe(true);
    expect(config.header.show_order_no).toBe(true);
    expect(config.header.show_document_title).toBe(true);
    expect(config.header.show_brand).toBe(true);
  });
});

describe("euro input", () => {
  it("parses German amounts into cents", () => {
    expect(parseEuroToCents("300")).toBe(30_000);
    expect(parseEuroToCents("300,50")).toBe(30_050);
    expect(parseEuroToCents("300.5")).toBe(30_050);
    expect(parseEuroToCents("")).toBeNull();
    expect(parseEuroToCents("-1")).toBeNull();
    expect(parseEuroToCents("12,345")).toBeNull();
    expect(formatCentsAsEuroInput(30_000)).toBe("300");
    expect(formatCentsAsEuroInput(30_050)).toBe("300,50");
  });
});
