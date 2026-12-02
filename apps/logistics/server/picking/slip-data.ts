import "server-only";
import { adminDb } from "@/server/firestore/admin";
import {
  Collections,
  type Allocation,
  type Batch,
  type Order,
  type Product,
  type Variant,
} from "@/server/firestore/schema";
import {
  getOrAssignLieferscheinNo,
  type LieferscheinRef,
} from "./lieferschein";
import {
  assignBatchesForOrder,
  orderAssignmentCoversLineItems,
} from "./assign-batches";
import { orderAssignmentCoversLineItemsAnyState } from "./assignment-coverage";
import { releaseUnshippableBatchAssignments } from "./release-invalid-assignments";
import { loadLagerConfig } from "@/server/lager/config";
import { loadSlipBranding, type SlipBrandingConfig } from "@/server/slip/branding";
import { loadPackControlSlip } from "@/server/pack-control/load";
import type { PackControlSlip } from "@/lib/pack-control";
import { assertShopAccessibleForPage } from "@/lib/auth/tenant-page";
import { runWithTenantAsync } from "@/server/tenant/context";
import {
  isBatchAssignableForShipping,
  isBatchExpired,
} from "./batch-assignability";
import { log } from "@/lib/logger";
import { withDigitalLineItems } from "@/server/orders/digital-line-items";
import { loadBinsForVariants } from "@/server/warehouse/bins";
import type {
  SlipAllocLine,
  SlipAssignmentBlockReason,
  SlipViewData,
} from "@/app/lager/_slip/types";

export type {
  SlipAllocLine,
  SlipAssignmentBlockReason,
  SlipViewData,
} from "@/app/lager/_slip/types";

export class SlipAssignmentBlockedError extends Error {
  readonly orderId: string;
  readonly reason: SlipAssignmentBlockReason;
  readonly minDaysBeforeExpiry: number;

  constructor(
    orderId: string,
    reason: SlipAssignmentBlockReason,
    minDaysBeforeExpiry: number,
  ) {
    super(`slip_assignment_blocked:${reason}`);
    this.name = "SlipAssignmentBlockedError";
    this.orderId = orderId;
    this.reason = reason;
    this.minDaysBeforeExpiry = minDaysBeforeExpiry;
  }
}

export type SlipData = {
  order: Order;
  allocsByLi: Map<string, SlipAllocLine[]>;
  /**
   * Variant title per line item id (e.g. "300g"). Omitted / "Default Title"
   * variants resolve to null — those products have no real variant, so the
   * slip shouldn't show a redundant line.
   */
  variantTitleByLi: Map<string, string | null>;
  lieferschein: LieferscheinRef;
  branding: SlipBrandingConfig;
  /** When false, Chargen are disabled and the slip omits the Charge column. */
  batchesEnabled: boolean;
  /** variantId → Lagerplatz code (for pickers on the printed slip). */
  binByVariant: Map<string, string | null>;
  /** variantId → thumbnail URL. Only loaded when `branding.col_image` is on. */
  imageByVariant: Map<string, string | null>;
  /** QR image URL, present when the shop set one. */
  qrDataUrl: string | null;
  /** Pick-list traffic light. Null until Packkontrolle has been saved. */
  packControl: PackControlSlip | null;
};

/** Shopify's placeholder title for products without real variants. */
const DEFAULT_VARIANT_TITLE = "Default Title";

/**
 * Load the data needed to render a packing slip (order + allocations + batch
 * metadata). Shared between the single-slip view and the bulk-slip view.
 *
 * Returns `null` if the order doesn't exist.
 */
export async function loadSlipData(
  orderId: string,
  opts?: { preview?: boolean },
): Promise<SlipData | null> {
  const db = adminDb();

  const orderSnap = await db
    .collection(Collections.Orders)
    .doc(orderId)
    .get();
  if (!orderSnap.exists) return null;
  const order = orderSnap.data() as Order;
  order.line_items = await withDigitalLineItems(order.line_items);
  const shopId = order.shop_id;
  // Tenant gate before any assignment/Lieferschein mutation on foreign data.
  await assertShopAccessibleForPage(shopId, `/lager/picking/${orderId}/slip`);
  const lagerCfg = await loadLagerConfig(shopId ?? undefined);
  const branding = await loadSlipBranding(shopId);
  const qrDataUrl = branding.qr_url || null;

  // A finished (PACKED) order is a REPRINT: its Chargen are already pinned and
  // consumed. We must not re-assign or re-validate expiry — just render the
  // slip from the existing (consumed) allocations exactly as first printed.
  const isReprint = order.internal_status === "PACKED";
  const batchesEnabled = lagerCfg.batches_enabled;
  // Admin preview only renders what is already stored. It must not pin
  // Chargen or issue a Lieferschein number.
  const preview = opts?.preview === true;

  if (!preview && batchesEnabled && !isReprint && shopId) {
    // Tenant context so the batch helpers resolve lager config for this shop.
    await runWithTenantAsync(shopId, async () => {
      await releaseUnshippableBatchAssignments(orderId);

      // Assign the oldest-MHD Chargen to this order BEFORE we read them. This is
      // the moment batches get pinned: pickers may work orders in arbitrary
      // sequence, but each slip always takes the oldest batch still on the shelf,
      // transactionally (no two slips can grab the same units). Idempotent on
      // reprint. Without a complete assignment we must not issue a Lieferschein.
      try {
        await assignBatchesForOrder(orderId);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.startsWith("assign_batches_expired_blocked")) {
          throw new SlipAssignmentBlockedError(
            orderId,
            "expired",
            lagerCfg.batch_min_days_before_expiry,
          );
        }
        if (msg.startsWith("assign_batches_near_expiry_blocked")) {
          throw new SlipAssignmentBlockedError(
            orderId,
            "near_expiry",
            lagerCfg.batch_min_days_before_expiry,
          );
        }
        if (msg.startsWith("assign_batches_insufficient")) {
          throw new SlipAssignmentBlockedError(
            orderId,
            "incomplete",
            lagerCfg.batch_min_days_before_expiry,
          );
        }
        log.warn("assign_batches_on_slip_failed", { orderId, error: msg });
      }
    });
  }

  const allocSnap = await db
    .collection(Collections.Allocations)
    .where("order_id", "==", orderId)
    .get();
  const allocs = allocSnap.docs.map((d) => d.data() as Allocation);

  if (!preview && batchesEnabled) {
    const covered = isReprint
      ? orderAssignmentCoversLineItemsAnyState(order.line_items, allocs)
      : orderAssignmentCoversLineItems(order.line_items, allocs);
    if (!covered) {
      throw new SlipAssignmentBlockedError(
        orderId,
        "incomplete",
        lagerCfg.batch_min_days_before_expiry,
      );
    }
  }
  const batchIds = Array.from(new Set(allocs.map((a) => a.batch_id)));
  const batchSnaps = await Promise.all(
    batchIds.map((b) => db.collection(Collections.Batches).doc(b).get()),
  );
  const batchById = new Map<string, Batch>();
  for (const b of batchSnaps) {
    if (b.exists) batchById.set(b.id, b.data() as Batch);
  }

  if (!preview && batchesEnabled && !isReprint) {
    const referenceDate = new Date();
    const minDays = lagerCfg.batch_min_days_before_expiry;
    const openAllocs = allocs.filter((a) => !a.consumed_at);
    for (const a of openAllocs) {
      const b = batchById.get(a.batch_id);
      if (
        !b ||
        !isBatchAssignableForShipping(b.expiry_date, minDays, referenceDate)
      ) {
        const reason =
          b && isBatchExpired(b.expiry_date, referenceDate)
            ? "expired"
            : "near_expiry";
        throw new SlipAssignmentBlockedError(orderId, reason, minDays);
      }
    }
  }

  const allocsByLi = new Map<string, SlipAllocLine[]>();
  for (const a of allocs) {
    const b = batchById.get(a.batch_id);
    if (!b) continue;
    const exp = b.expiry_date as unknown as
      | { toDate?(): Date; seconds?: number }
      | undefined;
    let iso: string | null = null;
    if (exp && typeof (exp as { toDate?: unknown }).toDate === "function") {
      iso = (exp as { toDate(): Date }).toDate().toISOString().slice(0, 10);
    } else if (
      exp &&
      typeof (exp as { seconds?: number }).seconds === "number"
    ) {
      iso = new Date((exp as { seconds: number }).seconds * 1000)
        .toISOString()
        .slice(0, 10);
    }
    const entry: SlipAllocLine = {
      lineItemId: a.line_item_id,
      chargeNumber: b.charge_number,
      expiryDateIso: iso,
      qty: a.qty,
    };
    const list = allocsByLi.get(a.line_item_id);
    if (list) list.push(entry);
    else allocsByLi.set(a.line_item_id, [entry]);
  }

  // Variant titles per line item (for the slip's "Variante" column). Skip
  // Shopify's "Default Title" placeholder — those products have no variant.
  const variantIds = Array.from(
    new Set(
      order.line_items
        .map((li) => li.variant_id)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  );
  const variantTitleById = new Map<string, string | null>();
  const variantById = new Map<string, Variant>();
  if (variantIds.length > 0) {
    const variantSnaps = await db.getAll(
      ...variantIds.map((id) => db.collection(Collections.Variants).doc(id)),
    );
    for (const v of variantSnaps) {
      if (!v.exists) continue;
      const variant = v.data() as Variant;
      variantById.set(v.id, variant);
      const title = variant.title?.trim() || null;
      variantTitleById.set(
        v.id,
        title && title !== DEFAULT_VARIANT_TITLE ? title : null,
      );
    }
  }
  const variantTitleByLi = new Map<string, string | null>();
  for (const li of order.line_items) {
    variantTitleByLi.set(
      li.id,
      li.variant_id ? (variantTitleById.get(li.variant_id) ?? null) : null,
    );
  }

  const bins = await loadBinsForVariants(variantIds);
  const binByVariant = new Map<string, string | null>();
  for (const vid of variantIds) {
    binByVariant.set(vid, bins.get(vid)?.code ?? null);
  }

  const imageByVariant = branding.col_image
    ? await loadSlipImages(variantById)
    : new Map<string, string | null>();

  const packControl = await loadPackControlSlip(order, branding.print_pick_list);

  // Assign (or reuse) Lieferschein-Nr. AFTER reading the order so we have
  // the freshest doc. The helper is itself transactional — if the order
  // already has a number the existing one comes back, otherwise a new one
  // is allocated and written through.
  const lieferschein = preview
    ? {
        number: order.lieferschein_no ?? "—",
        dateIso: order.lieferschein_no
          ? (tsToDate(order.lieferschein_date)?.toISOString() ??
            new Date().toISOString())
          : "",
      }
    : await getOrAssignLieferscheinNo(orderId);
  // Reflect the assignment locally so the SlipBody renders the right value
  // on the FIRST print without an extra read round-trip.
  if (!preview) order.lieferschein_no = lieferschein.number;

  return {
    order,
    allocsByLi,
    variantTitleByLi,
    lieferschein,
    branding,
    batchesEnabled,
    binByVariant,
    imageByVariant,
    qrDataUrl,
    packControl,
  };
}

/** Slip thumbnails print at ~14mm; request a small rendition from Shopify's CDN. */
const SLIP_IMAGE_WIDTH_PX = 160;

/** variantId → thumbnail URL, falling back to the product's main image. */
async function loadSlipImages(
  variantById: Map<string, Variant>,
): Promise<Map<string, string | null>> {
  const db = adminDb();
  const productIds = Array.from(
    new Set(
      [...variantById.values()]
        .filter((v) => !v.image_url && v.product_id)
        .map((v) => v.product_id),
    ),
  );
  const productImageById = new Map<string, string | null>();
  if (productIds.length > 0) {
    const snaps = await db.getAll(
      ...productIds.map((id) => db.collection(Collections.Products).doc(id)),
    );
    for (const s of snaps) {
      if (s.exists) productImageById.set(s.id, (s.data() as Product).image_url ?? null);
    }
  }
  const out = new Map<string, string | null>();
  for (const [id, v] of variantById) {
    const url = v.image_url ?? productImageById.get(v.product_id) ?? null;
    out.set(id, url ? thumbnailUrl(url) : null);
  }
  return out;
}

function thumbnailUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname !== "cdn.shopify.com") return url;
    u.searchParams.set("width", String(SLIP_IMAGE_WIDTH_PX));
    return u.toString();
  } catch {
    return url;
  }
}

/** Flatten Maps and timestamps so a client chunk can render the slip. */
export function toSlipViewData(data: SlipData): SlipViewData {
  return {
    orderId: data.order.id,
    orderName: data.order.name,
    createdAtIso: tsToDate(data.order.created_at_shopify)?.toISOString() ?? null,
    customerShopifyId: data.order.customer?.shopify_id ?? null,
    shippingAddress: data.order.shipping_address ?? null,
    lineItems: data.order.line_items,
    allocsByLi: Object.fromEntries(data.allocsByLi),
    variantTitleByLi: Object.fromEntries(data.variantTitleByLi),
    binByVariant: Object.fromEntries(data.binByVariant),
    imageByVariant: Object.fromEntries(data.imageByVariant),
    orderNote: data.branding.show_order_note
      ? data.order.customer_note?.trim() || null
      : null,
    lieferschein: data.lieferschein,
    branding: data.branding,
    batchesEnabled: data.batchesEnabled,
    qrDataUrl: data.qrDataUrl,
    packControl: data.packControl,
  };
}

export function tsToDate(t: unknown): Date | null {
  if (!t) return null;
  const o = t as { toDate?(): Date; seconds?: number };
  if (typeof o.toDate === "function") return o.toDate();
  if (typeof o.seconds === "number") return new Date(o.seconds * 1000);
  return null;
}
