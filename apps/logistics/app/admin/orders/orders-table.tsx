"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import type { OrderInternalStatus } from "@/server/firestore/schema";
import { OrderNoteIcon } from "@/app/_components/order-note-icon";
import { openBulkPrintSlips } from "@/app/lager/print-slips/open-print-slips";
import {
  LagerStatusChip,
  ShopifyStatusChip,
} from "@/app/_components/order-status";

export type OrderLineItemBundleRef = {
  groupId: string;
  title: string;
  quantity: number;
  variantSku: string | null;
};

/** A Charge (batch) pinned to a line item, set at packing-slip print. */
export type ChargeRow = {
  chargeNumber: string;
  expiryIso: string | null;
  qty: number;
};

export type OrderLineItemRow = {
  id: string;
  title: string;
  variantTitle: string;
  sku: string | null;
  qty: number;
  imageUrl: string | null;
  imageMissingReason: "no_variant" | "no_product" | "no_image" | null;
  variantId: string | null;
  /** Shopify custom line: no catalog product and no stock. */
  custom: boolean;
  /** Digital product: no shipment, access by email. */
  digital: boolean;
  onHand: number;
  reserved: number;
  available: number;
  /** Assigned Chargen (FEFO), present once the packing slip was printed. */
  charges: ChargeRow[];
  /** Original Shopify line-item ids that were folded into this row. */
  mergedFromIds: string[];
  bundle: OrderLineItemBundleRef | null;
};

export type OrderRow = {
  id: string;
  name: string;
  status: OrderInternalStatus;
  financialStatus: string | null;
  fulfillmentStatus: string | null;
  tags: string[];
  stopReason: string | null;
  createdIso: string;
  itemCount: number;
  lineItems: OrderLineItemRow[];
  customerNote: string | null;
};

function financialStatusBadge(status: string | null): string {
  if (!status) return "chip chip-soft";
  const u = status.toUpperCase();
  if (u === "PAID") return "chip chip-emerald";
  if (u === "PENDING" || u === "AUTHORIZED" || u === "EXPIRED") {
    return "chip chip-amber";
  }
  if (u === "PARTIALLY_PAID") return "chip chip-amber";
  return "chip chip-soft";
}

export function OrdersTable({
  orders,
  priorityTags = [],
  searchActive = false,
}: {
  orders: OrderRow[];
  priorityTags?: readonly string[];
  searchActive?: boolean;
}) {
  const t = useTranslations("ordersAdmin");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const prioritySet = useMemo(() => new Set(priorityTags), [priorityTags]);

  const allSelected =
    orders.length > 0 && orders.every((o) => selected.has(o.id));
  const someSelected = selected.size > 0 && !allSelected;
  const selectedIds = useMemo(() => Array.from(selected), [selected]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  function toggleRow(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(orders.map((o) => o.id)));
  }

  function handlePrintSlips() {
    if (selectedIds.length === 0) return;
    openBulkPrintSlips(selectedIds);
  }

  if (orders.length === 0) {
    return (
      <p className="px-6 py-10 text-center text-sm text-brand-navy/60">
        {searchActive ? t("emptySearch") : t("empty")}
      </p>
    );
  }

  return (
    <div>
      {selected.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-brand-cream px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-brand-navy">
              {t("selected", { count: selected.size })}
            </span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="text-xs font-medium text-brand-navy/60 hover:text-brand-burgundy"
            >
              {t("clear")}
            </button>
          </div>
          <button
            type="button"
            onClick={handlePrintSlips}
            className="inline-flex items-center gap-2 rounded-md bg-brand-burgundy px-4 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-brand-burgundy-dark"
          >
            {t("printSlips", { count: selected.size })}
          </button>
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="table-brand">
          <thead>
            <tr>
              <th className="w-10">
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected;
                  }}
                  onChange={toggleAll}
                  aria-label={t("selectAll")}
                  className="h-4 w-4 cursor-pointer accent-brand-burgundy"
                />
              </th>
              <th className="w-10"></th>
              <th>{t("table.order")}</th>
              <th>{t("table.created")}</th>
              <th>{t("table.lagerStatus")}</th>
              <th>{t("table.fulfillment")}</th>
              <th>{t("table.payment")}</th>
              <th>{t("table.items")}</th>
              <th>{t("table.tags")}</th>
              <th>{t("table.stopReason")}</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const isOpen = expanded.has(o.id);
              return (
                <Row
                  key={o.id}
                  order={o}
                  isOpen={isOpen}
                  isSelected={selected.has(o.id)}
                  onToggle={() => toggle(o.id)}
                  onSelect={() => toggleRow(o.id)}
                  prioritySet={prioritySet}
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Row({
  order,
  isOpen,
  isSelected,
  onToggle,
  onSelect,
  prioritySet,
}: {
  order: OrderRow;
  isOpen: boolean;
  isSelected: boolean;
  onToggle: () => void;
  onSelect: () => void;
  prioritySet: Set<string>;
}) {
  const t = useTranslations("ordersAdmin");
  return (
    <>
      <tr
        className={
          isOpen ? "bg-brand-navy-50" : isSelected ? "bg-brand-navy/5" : undefined
        }
      >
        <td>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onSelect}
            aria-label={t("selectRow")}
            className="h-4 w-4 cursor-pointer accent-brand-burgundy"
          />
        </td>
        <td>
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isOpen}
            aria-label={t("table.expand")}
            className="flex h-7 w-7 items-center justify-center rounded text-brand-navy/50 transition-colors hover:bg-brand-navy hover:text-white"
          >
            <svg
              viewBox="0 0 20 20"
              fill="currentColor"
              className={`h-4 w-4 transition-transform ${
                isOpen ? "rotate-90" : ""
              }`}
            >
              <path
                fillRule="evenodd"
                d="M7.21 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 1 1-1.06-1.06L10.94 10 7.21 6.28a.75.75 0 0 1 0-1.06Z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </td>
        <td className="font-mono font-medium text-brand-navy">
          <span className="inline-flex items-center gap-1.5">
            <OrderNoteIcon note={order.customerNote} />
            <Link
              href={`/admin/orders/${order.id}`}
              className="hover:text-brand-burgundy"
            >
              {order.name}
            </Link>
          </span>
        </td>
        <td className="text-sm text-brand-navy/60">
          {order.createdIso
            ? new Date(order.createdIso).toLocaleString("de-DE")
            : "—"}
        </td>
        <td>
          <LagerStatusChip status={order.status} />
          {order.status === "PACKED" ? (
            <a
              href={`/lager/picking/${order.id}/slip`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block whitespace-nowrap text-xs font-medium text-brand-burgundy hover:text-brand-burgundy-dark"
            >
              {t("printSlip")}
            </a>
          ) : null}
        </td>
        <td>
          <ShopifyStatusChip
            kind="fulfillment"
            status={order.fulfillmentStatus}
          />
        </td>
        <td>
          <span className={financialStatusBadge(order.financialStatus)}>
            {order.financialStatus ?? "—"}
          </span>
        </td>
        <td className="text-sm">
          <span className="font-medium text-brand-navy">
            {order.itemCount}
          </span>{" "}
          <span className="text-xs text-brand-navy/50 font-mono block text-nowrap">
            ({order.lineItems.length} {t("table.lineItems")})
          </span>
        </td>
        <td>
          <div className="flex flex-wrap gap-1">
            {order.tags.map((tag) => (
              <span
                key={tag}
                className={
                  prioritySet.has(tag) ? "chip chip-burgundy" : "chip chip-soft"
                }
              >
                {tag}
              </span>
            ))}
          </div>
        </td>
        <td className="text-xs text-brand-navy/60">{order.stopReason ?? ""}</td>
      </tr>
      {isOpen ? (
        <tr className="bg-brand-navy-50">
          <td colSpan={10} className="px-4 pb-4 pt-0">
            <LineItems items={order.lineItems} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

type LineItemGroup =
  | { kind: "single"; item: OrderLineItemRow }
  | {
      kind: "bundle";
      ref: OrderLineItemBundleRef;
      items: OrderLineItemRow[];
    };

function groupLineItemsByBundle(items: OrderLineItemRow[]): LineItemGroup[] {
  const groups: LineItemGroup[] = [];
  const indexByGroupId = new Map<string, number>();
  for (const li of items) {
    if (li.bundle) {
      const idx = indexByGroupId.get(li.bundle.groupId);
      if (idx !== undefined) {
        const existing = groups[idx];
        if (existing && existing.kind === "bundle") existing.items.push(li);
      } else {
        indexByGroupId.set(li.bundle.groupId, groups.length);
        groups.push({ kind: "bundle", ref: li.bundle, items: [li] });
      }
    } else {
      groups.push({ kind: "single", item: li });
    }
  }
  return groups;
}

function LineItems({ items }: { items: OrderLineItemRow[] }) {
  const t = useTranslations("ordersAdmin");
  if (items.length === 0) {
    return (
      <p className="px-2 py-3 text-xs text-brand-navy/60">
        {t("table.noLineItems")}
      </p>
    );
  }
  const groups = groupLineItemsByBundle(items);
  return (
    <div className="overflow-hidden rounded-md border border-zinc-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-brand-cream text-left text-xs font-medium text-brand-navy/70">
          <tr>
            <th className="w-16 px-3 py-2">{t("table.image")}</th>
            <th className="px-3 py-2">{t("table.product")}</th>
            <th className="px-3 py-2">{t("table.skuLbl")}</th>
            <th className="px-3 py-2">{t("table.charge")}</th>
            <th className="px-3 py-2 text-right">{t("table.qty")}</th>
            <th className="px-3 py-2 text-right">{t("table.stock")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {groups.map((g) =>
            g.kind === "single" ? (
              <ItemRow key={g.item.id} item={g.item} component={false} />
            ) : (
              <BundleSection
                key={g.ref.groupId}
                bundle={g.ref}
                items={g.items}
              />
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

function BundleSection({
  bundle,
  items,
}: {
  bundle: OrderLineItemBundleRef;
  items: OrderLineItemRow[];
}) {
  const t = useTranslations("ordersAdmin");
  return (
    <>
      <tr className="bg-brand-cream">
        <td colSpan={7} className="px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip chip-navy">{t("table.bundleBadge")}</span>
            <span className="font-medium text-brand-navy">{bundle.title}</span>
            {bundle.variantSku ? (
              <span className="font-mono text-xs text-brand-navy/50">
                {bundle.variantSku}
              </span>
            ) : null}
            <span className="ml-auto text-xs text-brand-navy/70">
              ×{" "}
              <span className="font-mono font-medium tabular-nums">
                {bundle.quantity}
              </span>{" "}
              {t("table.bundles")} · {items.length} {t("table.components")}
            </span>
          </div>
        </td>
      </tr>
      {items.map((li) => (
        <ItemRow key={li.id} item={li} component={true} />
      ))}
    </>
  );
}

function ItemRow({
  item: li,
  component,
}: {
  item: OrderLineItemRow;
  component: boolean;
}) {
  const t = useTranslations("ordersAdmin");
  const shortfall = !li.custom && !li.digital && li.available < li.qty;
  return (
    <tr className={component ? "bg-brand-cream/60" : undefined}>
      <td className="px-3 py-2">
        <div className="flex items-center gap-2">
          {component ? (
            <span
              aria-hidden
              className="ml-1 inline-block h-8 w-3 border-l-2 border-b-2 border-brand-navy/20"
            />
          ) : null}
          <div
            className="h-12 w-12 overflow-hidden rounded border border-zinc-200 bg-zinc-50"
            title={
              li.custom
                ? t("table.customItem")
                : li.imageMissingReason === "no_variant"
                ? t("table.imageMissing.noVariant")
                : li.imageMissingReason === "no_product"
                  ? t("table.imageMissing.noProduct")
                  : li.imageMissingReason === "no_image"
                    ? t("table.imageMissing.noImage")
                    : undefined
            }
          >
            {li.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={li.imageUrl}
                alt=""
                className="h-full w-full object-cover"
                loading="lazy"
              />
            ) : li.custom ? null : (
              <div className="flex h-full w-full items-center justify-center text-center text-xs leading-tight text-zinc-400">
                {li.imageMissingReason === "no_variant"
                  ? t("table.imageMissing.noVariantShort")
                  : li.imageMissingReason === "no_product"
                    ? t("table.imageMissing.noProductShort")
                    : t("table.imageMissing.noneShort")}
              </div>
            )}
          </div>
        </div>
      </td>
      <td className="px-3 py-2">
        <div className="flex items-center gap-1.5 font-medium">
          {li.title}
          {li.mergedFromIds.length > 1 ? (
            <span
              className="rounded bg-zinc-200 px-1.5 py-0.5 text-xs font-medium text-zinc-700"
              title={t("table.mergedFrom", {
                count: li.mergedFromIds.length,
                ids: li.mergedFromIds.join(", "),
              })}
            >
              ×{li.mergedFromIds.length}
            </span>
          ) : null}
        </div>
        {li.digital ? (
          <div className="text-xs text-zinc-500">{t("table.digitalItem")}</div>
        ) : li.custom ? (
          <div className="text-xs text-zinc-500">{t("table.customItem")}</div>
        ) : li.variantTitle && li.variantTitle !== "Default Title" ? (
          <div className="text-xs text-zinc-500">{li.variantTitle}</div>
        ) : null}
      </td>
      <td className="px-3 py-2 font-mono text-xs">{li.sku ?? "—"}</td>
      <td className="px-3 py-2">
        <ChargeCell charges={li.charges} />
      </td>
      <td className="px-3 py-2 text-right text-base font-medium tabular-nums">
        {li.qty}
      </td>
      <td className="px-3 py-2 text-right">
        {li.digital ? (
          <span className="text-xs text-brand-navy/60">{t("table.digitalItem")}</span>
        ) : li.custom ? (
          <span className="text-xs text-brand-navy/40">{t("table.customItem")}</span>
        ) : (
          <StockBadge
            onHand={li.onHand}
            reserved={li.reserved}
            available={li.available}
            shortfall={shortfall}
          />
        )}
      </td>
    </tr>
  );
}

function ChargeCell({ charges }: { charges: ChargeRow[] }) {
  const t = useTranslations("ordersAdmin.table");
  if (charges.length === 0) {
    return <span className="text-xs text-brand-navy/30">—</span>;
  }
  return (
    <div className="flex flex-col gap-1">
      {charges.map((c) => (
        <span
          key={c.chargeNumber}
          className="inline-flex w-fit items-center gap-1.5 rounded bg-brand-navy/5 px-1.5 py-0.5 text-xs"
        >
          <span className="font-mono font-medium text-brand-navy">
            {c.chargeNumber}
          </span>
          {charges.length > 1 ? (
            <span className="font-mono text-brand-navy/45 tabular-nums">
              ×{c.qty}
            </span>
          ) : null}
        </span>
      ))}
    </div>
  );
}

function StockBadge({
  onHand,
  reserved,
  available,
  shortfall,
}: {
  onHand: number;
  reserved: number;
  available: number;
  shortfall: boolean;
}) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // SSR-hydration flip — running this synchronously is intentional.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  const TOOLTIP_WIDTH = 176;
  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      top: r.bottom + 6,
      left: Math.max(8, r.right - TOOLTIP_WIDTH),
    });
  };

  const show = () => {
    updatePos();
    setOpen(true);
  };
  const hide = () => setOpen(false);

  const t = useTranslations("ordersAdmin.table");
  const color = shortfall
    ? "bg-amber-100 text-amber-800 ring-amber-200"
    : "bg-emerald-100 text-emerald-800 ring-emerald-200";

  return (
    <>
      <span
        ref={triggerRef}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        tabIndex={0}
        className={`inline-flex cursor-default items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset tabular-nums outline-none ${color}`}
      >
        {available}
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          className="h-3 w-3 opacity-60"
          aria-hidden
        >
          <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm.75 4.5a.75.75 0 0 0-1.5 0v4.5a.75.75 0 0 0 .22.53l3 3a.75.75 0 1 0 1.06-1.06l-2.78-2.78V6.5Z" />
        </svg>
      </span>
      {mounted && open && pos
        ? createPortal(
            <div
              role="tooltip"
              style={{
                position: "fixed",
                top: pos.top,
                left: pos.left,
                width: TOOLTIP_WIDTH,
              }}
              className="pointer-events-none z-50 rounded-md bg-zinc-900 px-3 py-2 text-left text-xs text-white shadow-lg"
            >
              <div className="flex justify-between gap-3 tabular-nums">
                <span className="text-zinc-400">{t("onHand")}</span>
                <span className="font-mono">{onHand}</span>
              </div>
              <div className="flex justify-between gap-3 tabular-nums">
                <span className="text-zinc-400">{t("reserved")}</span>
                <span className="font-mono">{reserved}</span>
              </div>
              <div className="mt-1 flex justify-between gap-3 border-t border-zinc-700 pt-1 tabular-nums">
                <span className="text-zinc-400">{t("available")}</span>
                <span className="font-mono font-medium">{available}</span>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
