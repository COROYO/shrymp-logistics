/**
 * Shopify custom line items (manual orders, no catalog variant) and digital
 * products (`requires_shipping === false`) are stored and printed, but they
 * are not stock. Every reservation, Charge assignment, and inventory
 * decrement must skip them.
 */

type LineRef = {
  variant_id?: string | null;
  custom?: boolean | null;
  requires_shipping?: boolean | null;
};

/** Manual Shopify line with no catalog variant. */
export function isCustomLineItem(li: LineRef): boolean {
  return li.custom === true || !li.variant_id;
}

/** Digital product: no physical shipment, access by email. */
export function isDigitalLineItem(li: LineRef): boolean {
  return li.requires_shipping === false;
}

/**
 * Line-item flag wins when it was stored. Otherwise the variant catalog
 * flag fills in orders synced before we mirrored `requiresShipping`.
 */
export function lineItemIsDigital(
  li: LineRef,
  variantRequiresShipping?: boolean | null,
): boolean {
  if (li.requires_shipping === false) return true;
  if (li.requires_shipping === true) return false;
  return variantRequiresShipping === false;
}

export function isStockLineItem<T extends LineRef>(
  li: T,
): li is T & { variant_id: string } {
  return (
    !isCustomLineItem(li) &&
    !isDigitalLineItem(li) &&
    typeof li.variant_id === "string" &&
    li.variant_id.length > 0
  );
}

export function stockLineItems<T extends LineRef>(
  items: readonly T[],
): (T & { variant_id: string })[] {
  return items.filter(isStockLineItem);
}

/**
 * Copy `requires_shipping: false` from the variant catalog onto line items
 * that were synced before the flag existed. Returns the same array when
 * nothing changes.
 */
export function resolveLineItemShipping<T extends LineRef>(
  items: readonly T[],
  requiresShippingByVariant: ReadonlyMap<string, boolean>,
): T[] {
  let changed = false;
  const next = items.map((li) => {
    if (typeof li.requires_shipping === "boolean") return li;
    if (!li.variant_id) return li;
    if (requiresShippingByVariant.get(li.variant_id) === false) {
      changed = true;
      return { ...li, requires_shipping: false };
    }
    return li;
  });
  return changed ? next : (items as T[]);
}

/** Order has positions to show, none of which touch inventory. */
export function isDisplayOnlyOrder(items: readonly LineRef[]): boolean {
  return items.length > 0 && stockLineItems(items).length === 0;
}
