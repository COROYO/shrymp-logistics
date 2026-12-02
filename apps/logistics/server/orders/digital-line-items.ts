import "server-only";
import { adminDb } from "@/server/firestore/admin";
import { Collections, type Variant } from "@/server/firestore/schema";
import { resolveLineItemShipping } from "@/lib/orders/stock-line-items";

type LineRef = {
  variant_id?: string | null;
  requires_shipping?: boolean | null;
};

/**
 * Fill `requires_shipping: false` from the variant catalog for line items
 * synced before we stored the Shopify flag. No-op when every line already
 * has the field.
 */
export async function withDigitalLineItems<T extends LineRef>(
  items: readonly T[],
): Promise<T[]> {
  const ids = [
    ...new Set(
      items
        .filter(
          (li) => li.variant_id && typeof li.requires_shipping !== "boolean",
        )
        .map((li) => li.variant_id as string),
    ),
  ];
  if (ids.length === 0) return items as T[];

  const db = adminDb();
  const snaps = await db.getAll(
    ...ids.map((id) => db.collection(Collections.Variants).doc(id)),
  );
  const byVariant = new Map<string, boolean>();
  for (const snap of snaps) {
    if (!snap.exists) continue;
    byVariant.set(
      snap.id,
      (snap.data() as Variant).requires_shipping !== false,
    );
  }
  return resolveLineItemShipping(items, byVariant);
}
