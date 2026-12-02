import "server-only";
import {
  evaluatePackControl,
  packHistoryFromOrders,
  resolvePackControl,
  type PackControlSlip,
  type PackHistoryOrder,
} from "@/lib/pack-control";
import { log } from "@/lib/logger";
import { adminDb } from "@/server/firestore/admin";
import type { Order } from "@/server/firestore/schema";
import { ordersForShop } from "@/server/tenant/queries";
import { getShop } from "@/server/tenant/shop";

const HISTORY_LIMIT = 500;

/**
 * Pick-list chrome for one order.
 * Returns null until the shop has saved Packkontrolle, so existing pick lists
 * keep the letterhead they have today.
 */
export async function loadPackControlSlip(
  order: Order,
  printPickList: boolean,
): Promise<PackControlSlip | null> {
  if (!printPickList || !order.shop_id) return null;
  const shop = await getShop(order.shop_id);
  if (!shop?.pack_control) return null;

  const config = resolvePackControl(shop.pack_control);
  if (!config.enabled) return { header: config.header, active: null };

  const history = await loadPackHistory(order);
  return {
    header: config.header,
    active: {
      assessment: evaluatePackControl(history, config),
      footer: config.footer_text,
      packedByLabel: config.packed_by_label,
      checkedByLabel: config.checked_by_label,
    },
  };
}

async function loadPackHistory(order: Order) {
  const current = {
    id: order.id,
    totalCents: centsOrNull(order.total_price_cents),
    cancelled: order.internal_status === "CANCELLED",
    currency: order.currency,
  };
  const customer = order.customer;
  if (!order.shop_id || (!customer?.shopify_id && !customer?.email)) {
    return packHistoryFromOrders([], current);
  }

  const db = adminDb();
  let query = ordersForShop(db, order.shop_id);
  query = customer.shopify_id
    ? query.where("customer.shopify_id", "==", customer.shopify_id)
    : query.where("customer.email", "==", (customer.email ?? "").toLowerCase());

  const snap = await query.limit(HISTORY_LIMIT).get();
  if (snap.size >= HISTORY_LIMIT) {
    log.warn("pack_control_history_capped", {
      shopId: order.shop_id,
      orderId: order.id,
      limit: HISTORY_LIMIT,
    });
  }

  const orders: PackHistoryOrder[] = snap.docs.map((doc) => {
    const row = doc.data() as Order;
    return {
      id: doc.id,
      totalCents: centsOrNull(row.total_price_cents),
      cancelled: row.internal_status === "CANCELLED",
    };
  });
  return packHistoryFromOrders(orders, current);
}

function centsOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" ? value : null;
}
