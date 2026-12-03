import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { resolveSlipBranding } from "@/lib/slip/defaults";
import {
  evaluatePackControl,
  PACK_CONTROL_EXAMPLE,
  resolvePackControl,
} from "@/lib/pack-control";
import type { PackControlSlip } from "@/lib/pack-control";
import type { SlipViewData } from "./types";
import { SlipBody } from "./slip-body";

function view(printPickList: boolean, packControl: PackControlSlip | null = null): SlipViewData {
  return {
    orderId: "o1",
    orderName: "#1001",
    createdAtIso: "2026-01-02T00:00:00.000Z",
    customerShopifyId: "42",
    shippingAddress: {
      first_name: "Ada",
      last_name: "Lovelace",
      company: null,
      address1: "Straße 1",
      address2: null,
      zip: "51373",
      city: "Leverkusen",
      country: "DE",
      country_code: "DE",
      phone: null,
    },
    lineItems: [
      {
        id: "li1",
        variant_id: "v1",
        variant_gid: null,
        qty: 2,
        title: "Dose",
        sku: "SKU-1",
      },
    ],
    allocsByLi: {},
    variantTitleByLi: {},
    binByVariant: { v1: "A-01" },
    imageByVariant: {},
    orderNote: "Bitte klingeln",
    lieferschein: { number: "LS-9", dateIso: "2026-01-03T00:00:00.000Z" },
    branding: resolveSlipBranding({
      print_pick_list: printPickList,
      show_order_note: true,
    }),
    batchesEnabled: false,
    qrDataUrl: null,
    packControl,
  };
}

function articles(html: string): string[] {
  return html.split('data-slip-article').slice(1);
}

describe("SlipBody pick list", () => {
  it("prints the digital-product note and a checkbox on both pages", () => {
    const data = view(true);
    data.lineItems = [
      ...data.lineItems,
      {
        id: "li-digital",
        variant_id: "v-digital",
        variant_gid: null,
        qty: 1,
        title: "Online-Kurs",
        sku: "DIGI",
        requires_shipping: false,
      },
    ];
    const html = renderToStaticMarkup(createElement(SlipBody, { data }));
    const pages = articles(html);
    expect(pages).toHaveLength(2);
    for (const page of pages) {
      expect(page).toContain("Online-Kurs");
      expect(page).toContain("Digitales Produkt - Zugang per E-Mail");
      const digital = page.split("Online-Kurs")[1] ?? "";
      const boxes = digital.split('data-tick-box="digital"').length - 1;
      expect(boxes).toBe(2);
      expect(digital).toContain('type="checkbox"');
      expect(digital).not.toContain('data-tick-box="pick"');
    }
    expect(pages[1]!.split("Online-Kurs")[0]).toContain('data-tick-box="pick"');
  });

  it("prints only the delivery note when the setting is off", () => {
    const html = renderToStaticMarkup(createElement(SlipBody, { data: view(false) }));
    expect(articles(html)).toHaveLength(1);
    expect(html).not.toContain("Pickliste");
    expect(html).toContain("Lieferadresse");
    expect(html).toContain("Bitte klingeln");
    expect(html).toContain("Seite(n)");
  });

  it("adds a pick list on its own page: header, customer no, lines, checkbox, no footer", () => {
    const html = renderToStaticMarkup(createElement(SlipBody, { data: view(true) }));
    const pages = articles(html);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("page-break-after:always");
    expect(pages[0]).toContain("Lieferadresse");
    expect(pages[0]).toContain("Seite(n)");
    expect(pages[0]).not.toContain("BITTE NICHT DEM KUNDEN MITLIEFERN");

    const pick = pages[1]!;
    expect(pick).toContain("BITTE NICHT DEM KUNDEN MITLIEFERN");
    expect(pick).toContain("Pickliste");
    expect(pick).toContain("Kd.-Nr.");
    expect(pick).toContain("42");
    expect(pick).toContain("Dose");
    expect(pick).toContain("A-01");
    expect(pick).toContain("border-2");
    expect(pick).not.toContain("Lieferadresse");
    expect(pick).not.toContain("Bitte klingeln");
    expect(pick).not.toContain("Seite(n)");
    expect(pick).not.toContain("page-break-after");
  });
});

describe("SlipBody pack control", () => {
  it("prints the traffic light, signatures and legend above the lines", () => {
    const config = resolvePackControl({ enabled: true });
    const html = renderToStaticMarkup(
      createElement(SlipBody, {
        data: view(true, {
          header: config.header,
          active: {
            assessment: evaluatePackControl(PACK_CONTROL_EXAMPLE, config),
            footer: config.footer_text,
            packedByLabel: config.packed_by_label,
            checkedByLabel: config.checked_by_label,
          },
        }),
      }),
    );
    const pages = articles(html);
    expect(pages).toHaveLength(2);
    expect(pages[0]).not.toContain("Nachlieferung");
    expect(pages[0]).toContain("Seite(n)");

    const pick = pages[1]!;
    expect(pick).toContain("Vier Augen");
    expect(pick).toContain("Erforderlich");
    expect(pick).toContain("#D0121A");
    expect(pick).not.toContain("Kundenklasse");
    expect(pick).toContain("1 Nachlieferung");
    expect(pick).toContain("487,90 EUR");
    expect(pick).toContain("Große Bestellung");
    expect(pick).toContain("Vier-Augen-Prinzip erforderlich");
    expect(pick).toContain("Große Bestellung (&gt; 300 EUR) / erhöhte Aufmerksamkeit.");
    expect(pick).toContain("gepackt von");
    expect(pick).toContain("kontrolliert von");
    expect(pick).toContain("Intern archivieren.");
    expect(pick).toContain("Dose");
    expect(pick.indexOf("Vier Augen")).toBeLessThan(pick.indexOf("Dose"));
    expect(pick).not.toContain("Lieferadresse");
    expect(pick).not.toContain("Seite(n)");
  });

  it("prints a red light and the Neukunde hint on a first order", () => {
    const config = resolvePackControl({ enabled: true });
    const html = renderToStaticMarkup(
      createElement(SlipBody, {
        data: view(true, {
          header: config.header,
          active: {
            assessment: evaluatePackControl(
              {
                priorOrderCount: 0,
                replacementCount: 0,
                currentTotalCents: 24_900,
                currency: "EUR",
              },
              config,
            ),
            footer: config.footer_text,
            packedByLabel: config.packed_by_label,
            checkedByLabel: config.checked_by_label,
          },
        }),
      }),
    );
    const pick = articles(html)[1]!;
    expect(pick).toContain('data-ampel="red"');
    expect(pick).toContain("Neukunde");
    expect(pick).toContain("0 Nachlieferungen");
    expect(pick).toContain("249,00 EUR");
    expect(pick).toContain("Erforderlich");
    expect(pick).toContain("Neukunde / erhöhte Aufmerksamkeit.");
    expect(pick).not.toContain("Ampel Rot");
  });

  it("prints a gray four-eyes box when a returning customer has no warning", () => {
    const config = resolvePackControl({ enabled: true });
    const html = renderToStaticMarkup(
      createElement(SlipBody, {
        data: view(true, {
          header: config.header,
          active: {
            assessment: evaluatePackControl(
              {
                priorOrderCount: 2,
                replacementCount: 0,
                currentTotalCents: 24_900,
                currency: "EUR",
              },
              config,
            ),
            footer: config.footer_text,
            packedByLabel: config.packed_by_label,
            checkedByLabel: config.checked_by_label,
          },
        }),
      }),
    );
    const pick = articles(html)[1]!;
    expect(pick).toContain('data-ampel="green"');
    expect(pick).toContain("Keine");
    expect(pick).toContain("0 Nachlieferungen");
    expect(pick).not.toContain("Vier-Augen-Prinzip erforderlich");
    expect(pick).not.toContain("#D0121A");
  });

  it("hides letterhead parts on the pick list and keeps the delivery note", () => {
    const html = renderToStaticMarkup(
      createElement(SlipBody, {
        data: view(true, {
          header: resolvePackControl({
            header: {
              show_address: false,
              show_email: false,
              show_document_title: false,
              show_eyebrow: false,
            },
          }).header,
          active: null,
        }),
      }),
    );
    const pages = articles(html);
    const branding = resolveSlipBranding(null);
    expect(pages[0]).toContain(branding.company_line);
    expect(pages[1]).not.toContain(branding.company_line);
    expect(pages[1]).not.toContain("Pickliste");
    expect(pages[1]).not.toContain("Nachlieferung");
    expect(pages[1]).not.toContain("gepackt von");
    expect(pages[1]).toContain("BITTE NICHT DEM KUNDEN MITLIEFERN");
    expect(pages[1]).not.toContain(branding.brand_name);
  });
});
