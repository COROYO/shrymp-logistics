import { z } from "zod";

/**
 * Pick-list quality gate.
 *
 * A 0 € order stands in for a complaint / replacement shipment
 * ("Nachlieferung"). The traffic light counts those orders for the customer.
 * Four-eyes is a second person; orange alone means the packer rechecks.
 * A new customer (no earlier non-cancelled order) turns the light red and is
 * named on the light and on the warning. The replacement count stays visible,
 * so a red light with zero replacements is explained by that hint.
 * With no red or yellow warning the four-eyes box stays plain gray.
 */

export const PICK_HEADER_FLAG_KEYS = [
  "show_brand",
  "show_eyebrow",
  "show_address",
  "show_email",
  "show_document_title",
  "show_header_ls_no",
  "show_customer_no",
  "show_ls_no",
  "show_ls_date",
  "show_order_no",
  "show_order_date",
  "show_page",
] as const;

export type PickHeaderFlag = (typeof PICK_HEADER_FLAG_KEYS)[number];
export type PickHeaderFlags = Record<PickHeaderFlag, boolean>;

export const DEFAULT_PACK_FOOTER = [
  "Ampel: Grün = 0 / Orange = 1 / Rot = ab 2 fehlerbedingten Nachlieferungen.",
  "Vier Augen: Neukunde, Rot oder über 300 EUR. Orange: erneute Kontrolle durch den Packer.",
  "Intern archivieren.",
].join("\n");

const DEFAULT_PICK_HEADER: PickHeaderFlags = {
  show_brand: true,
  show_eyebrow: true,
  show_address: true,
  show_email: true,
  show_document_title: true,
  show_header_ls_no: true,
  show_customer_no: true,
  show_ls_no: true,
  show_ls_date: true,
  show_order_no: true,
  show_order_date: true,
  show_page: true,
};

export const DEFAULT_PACK_CONTROL = {
  enabled: false,
  /** Cents. At or above this, the order is a large order. */
  large_order_cents: 30_000,
  ampel_orange_from: 1,
  ampel_red_from: 2,
  new_customer_four_eyes: true,
  red_four_eyes: true,
  large_order_four_eyes: true,
  orange_recheck: true,
  large_order_label: "Große Bestellung",
  attention_suffix: "erhöhte Aufmerksamkeit.",
  four_eyes_title: "Vier-Augen-Prinzip erforderlich",
  recheck_title: "Erneute Kontrolle durch den Packer.",
  footer_text: DEFAULT_PACK_FOOTER,
  packed_by_label: "gepackt von",
  checked_by_label: "kontrolliert von",
  header: DEFAULT_PICK_HEADER,
} as const;

export type PackControlConfig = {
  enabled: boolean;
  large_order_cents: number;
  ampel_orange_from: number;
  ampel_red_from: number;
  new_customer_four_eyes: boolean;
  red_four_eyes: boolean;
  large_order_four_eyes: boolean;
  orange_recheck: boolean;
  large_order_label: string;
  attention_suffix: string;
  four_eyes_title: string;
  recheck_title: string;
  footer_text: string;
  packed_by_label: string;
  checked_by_label: string;
  header: PickHeaderFlags;
};

const headerSchema = z.object({
  show_brand: z.boolean().default(true),
  show_eyebrow: z.boolean().default(true),
  show_address: z.boolean().default(true),
  show_email: z.boolean().default(true),
  show_document_title: z.boolean().default(true),
  show_header_ls_no: z.boolean().default(true),
  show_customer_no: z.boolean().default(true),
  show_ls_no: z.boolean().default(true),
  show_ls_date: z.boolean().default(true),
  show_order_no: z.boolean().default(true),
  show_order_date: z.boolean().default(true),
  show_page: z.boolean().default(true),
});

/** Stored on the shop. Missing keys keep the defaults so older docs still parse. */
export const PackControlConfigSchema = z.object({
  enabled: z.boolean().default(false),
  large_order_cents: z.number().int().nonnegative().max(100_000_000).default(30_000),
  ampel_orange_from: z.number().int().min(1).max(98).default(1),
  ampel_red_from: z.number().int().min(2).max(99).default(2),
  new_customer_four_eyes: z.boolean().default(true),
  red_four_eyes: z.boolean().default(true),
  large_order_four_eyes: z.boolean().default(true),
  orange_recheck: z.boolean().default(true),
  large_order_label: z.string().trim().min(1).max(80).default("Große Bestellung"),
  attention_suffix: z.string().trim().max(160).default("erhöhte Aufmerksamkeit."),
  four_eyes_title: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .default("Vier-Augen-Prinzip erforderlich"),
  recheck_title: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .default("Erneute Kontrolle durch den Packer."),
  footer_text: z.string().trim().max(1200).default(DEFAULT_PACK_FOOTER),
  packed_by_label: z.string().trim().min(1).max(40).default("gepackt von"),
  checked_by_label: z.string().trim().min(1).max(40).default("kontrolliert von"),
  header: headerSchema.default(DEFAULT_PICK_HEADER),
});

export type AmpelLevel = "green" | "orange" | "red";

export type PackAssessment = {
  ampel: AmpelLevel;
  replacementCount: number;
  replacementLabel: string;
  /** Why the light is red besides the replacement count. Null otherwise. */
  ampelHint: string | null;
  orderValueLabel: string;
  /** Set when the order is at or above the large-order threshold. */
  orderValueHint: string | null;
  banner: {
    tone: "four_eyes" | "recheck";
    title: string;
    detail: string | null;
  } | null;
};

/** What the pick list renders. Null on the slip until the shop has saved this page. */
export type PackControlSlip = {
  header: PickHeaderFlags;
  /** Ampel, signature lines and legend. Null while the system is switched off. */
  active: {
    assessment: PackAssessment;
    footer: string;
    packedByLabel: string;
    checkedByLabel: string;
  } | null;
};

export type PackHistoryOrder = {
  id: string;
  totalCents: number | null;
  cancelled: boolean;
};

export type PackHistory = {
  /** Earlier non-cancelled orders. The order being packed does not count. */
  priorOrderCount: number;
  /**
   * Non-cancelled 0 € orders, including the one being packed when it is 0 €.
   * That is the stand-in for an error replacement.
   */
  replacementCount: number;
  currentTotalCents: number | null;
  currency: string;
};

/** Screenshot-shaped example: returning customer, one replacement, 487,90 EUR. */
export const PACK_CONTROL_EXAMPLE: PackHistory = {
  priorOrderCount: 2,
  replacementCount: 1,
  currentTotalCents: 48_790,
  currency: "EUR",
};

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function intIn(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) return fallback;
  if (value < min || value > max) return fallback;
  return value;
}

function text(value: unknown, fallback: string, allowEmpty = false): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed && !allowEmpty) return fallback;
  return trimmed;
}

export function resolvePickHeader(
  partial?: Partial<PickHeaderFlags> | null,
): PickHeaderFlags {
  const header = { ...DEFAULT_PICK_HEADER };
  if (!partial) return header;
  for (const key of PICK_HEADER_FLAG_KEYS) {
    const value = partial[key];
    if (typeof value === "boolean") header[key] = value;
  }
  return header;
}

export function resolvePackControl(
  partial?: Partial<Omit<PackControlConfig, "header">> & {
    header?: Partial<PickHeaderFlags> | null;
  } | null,
): PackControlConfig {
  const defaults = DEFAULT_PACK_CONTROL;
  const orange = intIn(partial?.ampel_orange_from, 1, 98, defaults.ampel_orange_from);
  let red = intIn(partial?.ampel_red_from, 2, 99, defaults.ampel_red_from);
  if (red <= orange) red = Math.min(99, orange + 1);
  return {
    enabled: flag(partial?.enabled, defaults.enabled),
    large_order_cents: intIn(
      partial?.large_order_cents,
      0,
      100_000_000,
      defaults.large_order_cents,
    ),
    ampel_orange_from: orange,
    ampel_red_from: red,
    new_customer_four_eyes: flag(
      partial?.new_customer_four_eyes,
      defaults.new_customer_four_eyes,
    ),
    red_four_eyes: flag(partial?.red_four_eyes, defaults.red_four_eyes),
    large_order_four_eyes: flag(
      partial?.large_order_four_eyes,
      defaults.large_order_four_eyes,
    ),
    orange_recheck: flag(partial?.orange_recheck, defaults.orange_recheck),
    large_order_label: text(partial?.large_order_label, defaults.large_order_label),
    attention_suffix: text(partial?.attention_suffix, defaults.attention_suffix, true),
    four_eyes_title: text(partial?.four_eyes_title, defaults.four_eyes_title),
    recheck_title: text(partial?.recheck_title, defaults.recheck_title),
    footer_text: text(partial?.footer_text, defaults.footer_text, true),
    packed_by_label: text(partial?.packed_by_label, defaults.packed_by_label),
    checked_by_label: text(partial?.checked_by_label, defaults.checked_by_label),
    header: resolvePickHeader(partial?.header),
  };
}

/**
 * Suggested letterhead for a shop that has never saved Packkontrolle.
 * Compact on purpose: the traffic light needs the room the address block used.
 * The printed pick list stays as it is until they save.
 */
export function packControlFormDefaults(): PackControlConfig {
  return resolvePackControl({
    header: {
      show_brand: true,
      show_eyebrow: false,
      show_address: false,
      show_email: false,
      show_document_title: true,
      show_header_ls_no: true,
      show_customer_no: true,
      show_ls_no: false,
      show_ls_date: false,
      show_order_no: true,
      show_order_date: true,
      show_page: false,
    },
  });
}

export function parseEuroToCents(raw: string): number | null {
  const normalized = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, frac = ""] = normalized.split(".");
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents > 100_000_000) return null;
  return cents;
}

export function formatCentsAsEuroInput(cents: number): string {
  const hasFraction = cents % 100 !== 0;
  return new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function formatEuroAmount(cents: number, currency: string): string {
  const value = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
  return `${value} ${currency}`;
}

function formatThreshold(cents: number): string {
  const hasFraction = cents % 100 !== 0;
  return new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function summarizePackHistory(
  orders: PackHistoryOrder[],
  currentOrderId: string,
): { priorOrderCount: number; replacementCount: number } {
  let priorOrderCount = 0;
  let replacementCount = 0;
  for (const order of orders) {
    if (order.cancelled) continue;
    if (order.id !== currentOrderId) priorOrderCount += 1;
    if (order.totalCents === 0) replacementCount += 1;
  }
  return { priorOrderCount, replacementCount };
}

export function packHistoryFromOrders(
  orders: PackHistoryOrder[],
  current: PackHistoryOrder & { currency: string | null },
): PackHistory {
  const rows = orders.some((order) => order.id === current.id)
    ? orders
    : [...orders, current];
  return {
    ...summarizePackHistory(rows, current.id),
    currentTotalCents: current.totalCents,
    currency: (current.currency || "EUR").trim().toUpperCase() || "EUR",
  };
}

function replacementLabel(count: number): string {
  return count === 1 ? "1 Nachlieferung" : `${count} Nachlieferungen`;
}

function ampelLevel(count: number, config: PackControlConfig): AmpelLevel {
  if (count >= config.ampel_red_from) return "red";
  if (count >= config.ampel_orange_from) return "orange";
  return "green";
}

export function evaluatePackControl(
  history: PackHistory,
  config: PackControlConfig,
): PackAssessment {
  const currency = history.currency || "EUR";
  const isNew = history.priorOrderCount === 0;
  const replacementAmpel = ampelLevel(history.replacementCount, config);
  const newCustomerRed = isNew && config.new_customer_four_eyes;
  const ampel: AmpelLevel =
    replacementAmpel === "red" || newCustomerRed ? "red" : replacementAmpel;
  const cents = history.currentTotalCents;
  const isLarge = cents != null && cents >= config.large_order_cents;
  const fourEyes =
    newCustomerRed ||
    (replacementAmpel === "red" && config.red_four_eyes) ||
    (isLarge && config.large_order_four_eyes);

  let banner: PackAssessment["banner"] = null;
  if (fourEyes) {
    const reasons: string[] = [];
    if (newCustomerRed) reasons.push("Neukunde");
    if (replacementAmpel === "red" && config.red_four_eyes) reasons.push("Ampel Rot");
    if (isLarge && config.large_order_four_eyes) {
      reasons.push(
        `${config.large_order_label} (> ${formatThreshold(config.large_order_cents)} ${currency})`,
      );
    }
    const suffix = config.attention_suffix.trim();
    if (suffix) reasons.push(suffix);
    banner = {
      tone: "four_eyes",
      title: config.four_eyes_title,
      detail: reasons.length > 0 ? reasons.join(" / ") : null,
    };
  } else if (ampel === "orange" && config.orange_recheck) {
    banner = { tone: "recheck", title: config.recheck_title, detail: null };
  }

  return {
    ampel,
    replacementCount: history.replacementCount,
    replacementLabel: replacementLabel(history.replacementCount),
    ampelHint: newCustomerRed ? "Neukunde" : null,
    orderValueLabel: cents == null ? "—" : formatEuroAmount(cents, currency),
    orderValueHint: isLarge ? config.large_order_label : null,
    banner,
  };
}
