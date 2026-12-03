"use client";

import { Fragment, type ReactNode } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import type { SlipBrandingConfig } from "@/lib/slip/defaults";
import type { SlipViewData } from "./types";
import { buildSlipSections } from "./slip-lines";
import { PackControlBlock, PackControlSignOff } from "./pack-control-block";
import de from "@/messages/de.json";

const DATE_LOCALE = "de-DE";

/**
 * Packing slips stay German regardless of the warehouse UI locale.
 * A nested provider supplies only that catalog so the rest of the page
 * keeps the user's language.
 */
const SLIP_MESSAGES = { packingSlip: de.packingSlip };

export function SlipBody({
  data,
  pageBreakAfter = false,
}: {
  data: SlipViewData;
  pageBreakAfter?: boolean;
}) {
  const pickList = data.branding.print_pick_list;
  return (
    <NextIntlClientProvider locale="de" messages={SLIP_MESSAGES}>
      <SlipDocument
        data={data}
        pageBreakAfter={pickList || pageBreakAfter}
      />
      {pickList ? (
        <SlipDocument data={data} kind="picklist" pageBreakAfter={pageBreakAfter} />
      ) : null}
    </NextIntlClientProvider>
  );
}

function SlipDocument({
  data,
  kind = "slip",
  pageBreakAfter = false,
}: {
  data: SlipViewData;
  kind?: "slip" | "picklist";
  pageBreakAfter?: boolean;
}) {
  const isPickList = kind === "picklist";
  const { branding, batchesEnabled } = data;
  const shipping = data.shippingAddress;
  const sections = buildSlipSections(
    data.lineItems,
    recordToMap(data.allocsByLi),
    recordToMap(data.variantTitleByLi),
    recordToMap(data.binByVariant),
    recordToMap(data.imageByVariant),
  );
  const showImage = branding.col_image;
  const showSku = branding.col_sku;
  const showBin = branding.col_bin;
  const showQty = branding.col_qty;
  const showCharge = batchesEnabled && branding.col_charge;
  const showVariant = sections.some((section) =>
    section.lines.some((line) => line.variantTitle),
  );
  const hasDigital = sections.some((section) =>
    section.lines.some((line) => line.digital),
  );
  const columnCount =
    1 +
    Number(isPickList) +
    Number(showVariant) +
    Number(showBin) +
    Number(showQty) +
    Number(showCharge) +
    Number(hasDigital);
  const documentTitle = isPickList ? "Pickliste" : branding.document_title;
  const chrome = isPickList ? (data.packControl ?? null) : null;
  const headerFlags = chrome?.header ?? null;
  const showBrand = headerFlags ? headerFlags.show_brand : true;
  const showEyebrow =
    (headerFlags ? headerFlags.show_eyebrow : branding.show_eyebrow) &&
    Boolean(branding.eyebrow);
  const showAddress =
    (headerFlags ? headerFlags.show_address : branding.show_address) &&
    Boolean(branding.company_line);
  const showEmail =
    (headerFlags ? headerFlags.show_email : branding.show_email) &&
    Boolean(branding.contact_email);
  const showDocumentTitle = headerFlags
    ? headerFlags.show_document_title
    : isPickList || branding.show_document_title;
  const showHeaderLsNo = headerFlags
    ? headerFlags.show_header_ls_no
    : branding.show_header_ls_no;
  const hasLetterhead =
    isPickList ||
    showBrand ||
    showEyebrow ||
    showAddress ||
    showEmail ||
    showDocumentTitle ||
    showHeaderLsNo;
  const metaBranding: SlipBrandingConfig = headerFlags
    ? {
        ...branding,
        show_customer_no: headerFlags.show_customer_no,
        show_ls_no: headerFlags.show_ls_no,
        show_ls_date: headerFlags.show_ls_date,
        show_order_no: headerFlags.show_order_no,
        show_order_date: headerFlags.show_order_date,
        show_page: headerFlags.show_page,
      }
    : isPickList
      ? { ...branding, show_customer_no: true }
      : branding;

  const t = useTranslations("packingSlip");

  const orderDate = data.createdAtIso ? new Date(data.createdAtIso) : null;
  const orderDateStr = orderDate
    ? orderDate.toLocaleDateString(DATE_LOCALE, {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "—";

  const accent = branding.accent_color;
  const header = branding.header_color;

  return (
    <article
      lang="de"
      data-slip-article
      className="mx-auto mt-10 max-w-[210mm] bg-white p-10 text-[12pt] text-brand-ink print:mt-0 print:p-0"
      style={pageBreakAfter ? { pageBreakAfter: "always" } : undefined}
    >
      {hasLetterhead ? (
      <header
        className="flex items-start justify-between border-b-[3px] pb-3"
        style={{ borderColor: accent }}
      >
        <div>
          {isPickList ? (
            <p className="text-[12pt] font-bold leading-snug text-brand-ink">
              BITTE NICHT DEM KUNDEN MITLIEFERN: INTERNES DOKUMENT
            </p>
          ) : null}
          {showEyebrow ? (
            <div
              className="text-[10pt] font-semibold uppercase tracking-[0.18em]"
              style={{ color: accent }}
            >
              {branding.eyebrow}
            </div>
          ) : null}
          {showBrand && !isPickList ? (
          <div
            className="mt-1 text-xl font-bold tracking-tight"
            style={{ color: header }}
          >
            {branding.brand_name}
          </div>
          ) : null}
          {showAddress ? (
            <div className="mt-1 whitespace-pre-line text-[10pt] leading-snug text-brand-navy/70">
              {branding.company_line}
            </div>
          ) : null}
          {showEmail ? (
            <div className="mt-0.5 text-[10pt] leading-snug text-brand-navy/70">
              {branding.contact_email}
            </div>
          ) : null}
        </div>
        {showDocumentTitle || showHeaderLsNo ? (
          <div className="text-right text-[10pt] text-brand-navy/70">
            {showDocumentTitle ? (
              <div
                className="text-[10pt] font-semibold uppercase tracking-[0.14em]"
                style={{ color: accent }}
              >
                {documentTitle}
              </div>
            ) : null}
            {showHeaderLsNo ? (
              <div
                className="mt-1 font-mono text-base font-bold"
                style={{ color: header }}
              >
                {data.lieferschein.number}
              </div>
            ) : null}
          </div>
        ) : null}
      </header>
      ) : null}

      <SlipMeta
        branding={metaBranding}
        customerNo={data.customerShopifyId ?? t("noCharge")}
        lsNo={data.lieferschein.number}
        lsDate={formatGermanDate(data.lieferschein.dateIso)}
        orderNo={data.orderName}
        orderDate={orderDateStr}
      />

      {isPickList ? null : (
      <section className="mt-6">
        <div
          className="mb-0.5 text-[8pt] font-semibold uppercase tracking-[0.12em]"
          style={{ color: accent }}
        >
          {t("shippingAddress")}
        </div>
        <address className="not-italic text-[10pt] leading-snug">
          <strong>
            {shipping?.first_name} {shipping?.last_name}
          </strong>
          {shipping?.company ? (
            <>
              <br />
              {shipping.company}
            </>
          ) : null}
          <br />
          {shipping?.address1}
          {shipping?.address2 ? (
            <>
              <br />
              {shipping.address2}
            </>
          ) : null}
          <br />
          {shipping?.zip} {shipping?.city}
          <br />
          {shipping?.country}
        </address>
      </section>
      )}

      {!isPickList && data.orderNote ? (
        <section
          className="mt-4 break-inside-avoid border-l-4 py-1 pl-3"
          style={{ borderColor: accent }}
        >
          <div
            className="mb-0.5 text-[8pt] font-semibold uppercase tracking-[0.12em]"
            style={{ color: accent }}
          >
            {t("orderNote")}
          </div>
          <p className="whitespace-pre-line text-[10pt] leading-snug text-brand-navy">
            {data.orderNote}
          </p>
        </section>
      ) : null}

      {isPickList && chrome?.active ? (
        <PackControlBlock assessment={chrome.active.assessment} />
      ) : null}

      <table className={`${isPickList && chrome?.active ? "mt-4" : "mt-6"} w-full border-collapse text-[11pt]`}>
        <thead>
          <tr className="text-left text-white" style={{ backgroundColor: header }}>
            {isPickList ? (
              <th className="w-[14mm] px-2 py-2 text-center text-[10pt] font-semibold">
                ✓
              </th>
            ) : null}
            <th className="px-3 py-2 text-[10pt] font-semibold uppercase tracking-[0.1em]">
              {t("product")}
            </th>
            {showVariant ? (
              <th className="w-[26%] px-3 py-2 pl-10 text-[10pt] font-semibold uppercase tracking-[0.1em]">
                {t("variant")}
              </th>
            ) : null}
            {showBin ? (
              <th className="px-3 py-2 text-[10pt] font-semibold uppercase tracking-[0.1em]">
                {t("bin")}
              </th>
            ) : null}
            {showQty ? (
              <th className="px-3 py-2 pr-4 text-right text-[10pt] font-semibold uppercase tracking-[0.1em]">
                {t("qty")}
              </th>
            ) : null}
            {showCharge ? (
              <th className="px-3 py-2 text-[10pt] font-semibold uppercase tracking-[0.1em]">
                {t("charge")}
              </th>
            ) : null}
            {hasDigital ? (
              <th className="w-[14mm] px-2 py-2 text-center text-[10pt] font-semibold">
                ✓
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {sections.map((section) => (
            <Fragment key={section.key}>
              {section.bundle ? (
                <tr
                  className="border-b border-l-4 border-zinc-300"
                  style={{
                    borderLeftColor: accent,
                    backgroundColor: `color-mix(in srgb, ${accent} 8%, white)`,
                  }}
                >
                  <td colSpan={columnCount} className="px-3 py-2">
                    <span
                      className="text-[9pt] font-semibold uppercase tracking-[0.12em]"
                      style={{ color: header }}
                    >
                      {t("bundle")}
                    </span>{" "}
                    <span className="font-semibold" style={{ color: header }}>
                      {section.bundle.title}
                    </span>
                    {section.bundle.quantity > 1 ? (
                      <span className="text-brand-navy/70">
                        {" "}
                        × {section.bundle.quantity}
                      </span>
                    ) : null}
                    {showSku && section.bundle.sku ? (
                      <span
                        className="ml-2 font-mono text-brand-navy/55"
                        style={{ fontSize: `${branding.sku_size_pt}pt` }}
                      >
                        {t("sku")} {section.bundle.sku}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ) : null}
              {section.lines.map((line) => (
                <tr
                  key={line.key}
                  className={`border-b border-zinc-300 align-top ${
                    section.bundle ? "border-l-4" : ""
                  }`}
                  style={
                    section.bundle
                      ? { borderLeftColor: `color-mix(in srgb, ${accent} 35%, white)` }
                      : undefined
                  }
                >
                  {isPickList ? (
                    <td className="px-2 py-2 text-center align-middle">
                      {line.digital ? null : <PenTick />}
                    </td>
                  ) : null}
                  <td className={`px-3 py-2 pr-4 ${section.bundle ? "pl-6" : ""}`}>
                    <div className={showImage ? "flex items-start gap-3" : undefined}>
                      {showImage ? (
                        line.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element -- Shopify CDN URL, printed as-is
                          <img
                            src={line.imageUrl}
                            alt=""
                            className="h-[14mm] w-[14mm] shrink-0 rounded border border-zinc-200 bg-white object-contain"
                          />
                        ) : (
                          <div className="h-[14mm] w-[14mm] shrink-0 rounded border border-dashed border-zinc-300" />
                        )
                      ) : null}
                      <div className="min-w-0">
                        <div
                          className="font-semibold"
                          style={{ color: header, fontSize: `${branding.title_size_pt}pt` }}
                        >
                          {line.title}
                        </div>
                        {line.digital ? (
                          <DigitalLineNote />
                        ) : line.custom ? (
                          <div className="mt-0.5 text-[9pt] text-brand-navy/55">
                            {t("custom")}
                          </div>
                        ) : null}
                        {showSku && line.sku ? (
                          <div
                            className="mt-0.5 font-mono text-brand-navy/55"
                            style={{ fontSize: `${branding.sku_size_pt}pt` }}
                          >
                            {t("sku")} {line.sku}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </td>
                  {showVariant ? (
                    <td className="w-[26%] px-3 py-2 pl-10 align-top text-brand-navy">
                      {line.variantTitle ? (
                        <div style={{ fontSize: `${branding.title_size_pt}pt` }}>
                          {line.variantTitle}
                        </div>
                      ) : null}
                    </td>
                  ) : null}
                  {showBin ? (
                    <td className="px-3 py-2 pr-4 font-mono text-[11pt] font-bold text-brand-navy">
                      {line.binCode ?? (
                        <span className="font-normal italic text-brand-navy/40">
                          {t("noBin")}
                        </span>
                      )}
                    </td>
                  ) : null}
                  {showQty ? (
                    <td className="px-3 py-2 pr-4 text-right text-brand-navy">
                      {showCharge && line.allocs.length > 1 ? (
                        <div className="space-y-0.5">
                          {line.allocs.map((a) => (
                            <div key={a.chargeNumber}>{a.qty}</div>
                          ))}
                        </div>
                      ) : (
                        line.qty
                      )}
                    </td>
                  ) : null}
                  {showCharge ? (
                    <td className="px-3 py-2 pr-4 font-mono">
                      {line.allocs.length === 0 ? (
                        <span className="italic text-brand-navy/40">
                          {t("noCharge")}
                        </span>
                      ) : line.allocs.length === 1 ? (
                        line.allocs[0]!.chargeNumber
                      ) : (
                        <div className="space-y-0.5">
                          {line.allocs.map((a) => (
                            <div key={a.chargeNumber}>{a.chargeNumber}</div>
                          ))}
                        </div>
                      )}
                    </td>
                  ) : null}
                  {hasDigital ? (
                    <td className="px-2 py-2 text-center align-middle">
                      {line.digital ? <DigitalTick label={t("digital")} /> : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>

      {isPickList && chrome?.active ? (
        <PackControlSignOff
          packedBy={chrome.active.packedByLabel}
          checkedBy={chrome.active.checkedByLabel}
        />
      ) : null}

      {isPickList ? null : (
      <section className="mt-12 flex items-start justify-between gap-8 text-[10pt] leading-relaxed text-brand-navy/80">
        <div className="min-w-0 flex-1">
          {branding.contact_email ? (
            <p className="mt-3">
              {t.rich("noteContact", {
                email: branding.contact_email,
                strong: (chunks) => <strong>{chunks}</strong>,
              })}
            </p>
          ) : null}
          <p className="mt-6 font-medium whitespace-pre-line">
            {branding.signature}
          </p>
        </div>
        {data.qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- merchant-supplied URL, printed as-is
          <img
            src={data.qrDataUrl}
            alt="QR-Code"
            width={128}
            height={128}
            className="h-[32mm] w-[32mm] shrink-0 object-contain"
          />
        ) : null}
      </section>
      )}

      {isPickList ? (
        chrome?.active?.footer ? (
          <footer className="mt-8 whitespace-pre-line border-t border-zinc-300 pt-2 text-[8pt] leading-snug text-brand-navy/70">
            {chrome.active.footer}
          </footer>
        ) : null
      ) : (
      <footer className="mt-16 flex justify-between gap-4 border-t border-zinc-300 pt-2 text-[8pt] text-brand-navy/60">
        <span>
          {t.rich("footerOrder", {
            order: data.orderName,
            mono: (chunks) => <span className="font-mono">{chunks}</span>,
          })}
          {" · Lieferschein "}
          <span className="font-mono">{data.lieferschein.number}</span>
          {" · "}
          <span data-slip-total>1</span>
          {" Seite(n)"}
        </span>
        <span className="max-w-[55%] text-right">{branding.footer_legal}</span>
      </footer>
      )}
    </article>
  );
}

function SlipMeta({
  branding,
  customerNo,
  lsNo,
  lsDate,
  orderNo,
  orderDate,
}: {
  branding: SlipBrandingConfig;
  customerNo: string;
  lsNo: string;
  lsDate: string;
  orderNo: string;
  orderDate: string;
}) {
  const rows: {
    key: string;
    label: string;
    value: ReactNode;
    mono?: boolean;
  }[] = [];
  if (branding.show_customer_no) {
    rows.push({ key: "customer", label: "Kd.-Nr.", value: customerNo, mono: true });
  }
  if (branding.show_ls_no) {
    rows.push({ key: "ls", label: "Ls.-Nr.", value: lsNo, mono: true });
  }
  if (branding.show_ls_date) {
    rows.push({ key: "ls-date", label: "Ls.-Datum", value: lsDate });
  }
  if (branding.show_order_no) {
    rows.push({ key: "order", label: "Be.-Nr.", value: orderNo, mono: true });
  }
  if (branding.show_order_date) {
    rows.push({ key: "order-date", label: "Be.-Datum", value: orderDate });
  }
  if (branding.show_page) {
    rows.push({
      key: "page",
      label: "Seite",
      value: (
        <>
          1 von <span data-slip-total>1</span>
        </>
      ),
    });
  }
  if (rows.length === 0) return null;

  return (
    <section
      className="mt-4 grid grid-cols-2 gap-x-8 gap-y-1 text-[10pt] text-brand-navy/80"
      aria-label="Lieferschein-Metadaten"
    >
      {rows.map((row) => (
        <MetaRow
          key={row.key}
          label={row.label}
          value={row.value}
          mono={row.mono}
        />
      ))}
    </section>
  );
}

function MetaRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="min-w-[80px] text-[10pt] font-semibold text-brand-navy/60">
        {label}
      </span>
      <span
        className={`text-[11pt] text-brand-navy ${mono ? "font-mono" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}

function DigitalLineNote() {
  const t = useTranslations("packingSlip");
  const label = t("digital");
  return (
    <div className="mt-1 flex items-center gap-2 text-[9pt] text-brand-navy">
      <DigitalTick label={label} />
      <span>{label}</span>
    </div>
  );
}

/** Empty square to tick with a pen while picking a physical line. */
function PenTick() {
  return (
    <span
      data-tick-box="pick"
      className="inline-block border-2 border-zinc-800"
      style={{ width: "5mm", height: "5mm" }}
    />
  );
}

/** Checkbox for a digital line: confirm that access was sent by email. */
function DigitalTick({ label }: { label: string }) {
  return (
    <input
      type="checkbox"
      data-tick-box="digital"
      aria-label={label}
      className="shrink-0 accent-zinc-900"
      style={{ width: "5mm", height: "5mm" }}
    />
  );
}

function recordToMap<T>(record: Record<string, T>): Map<string, T> {
  return new Map(Object.entries(record));
}

function formatGermanDate(iso: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}
