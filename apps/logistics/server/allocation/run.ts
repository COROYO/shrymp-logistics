import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/server/firestore/admin";
import {
  Collections,
  type Allocation,
  type AllocationRunStatus,
  type AllocationTrigger,
  type Batch,
  type Order,
  type OrderInternalStatus,
  type Variant,
} from "@/server/firestore/schema";
import { allocate } from "./runAllocation";
import {
  REALLOCATABLE_STATUSES,
  allocationRunMayWriteStatus,
} from "./status-guard";
import type { AllocationInput, OrderInput, VariantAvail, Decision } from "./types";
import { hasPriorityTag } from "./types";
import {
  isDisplayOnlyOrder,
  resolveLineItemShipping,
  stockLineItems,
} from "@/lib/orders/stock-line-items";
import { processOutbox, processOutboxByIds } from "@/server/shopify/outbox";
import { enqueueAllocationRun } from "./enqueue";
import { log } from "@/lib/logger";
import { isBatchExpired } from "@/server/picking/batch-assignability";
import { loadAssignableRemainingByVariant } from "@/server/inventory/shippable-stock";
import { loadLagerConfig } from "@/server/lager/config";
import { loadPreAssignedShippableOrderIds } from "@/server/picking/pre-assigned-orders";
import { ordersForShop } from "@/server/tenant/queries";
import { normalizeShopId } from "@/server/tenant/id";
import { effectiveOrderTags } from "@/server/automation/order-tags";
import { dispatchAutomationEvent } from "@/server/automation/dispatch";

/**
 * Firestore-backed allocation run.
 *
 * High-level flow (queue concurrency guarantees no parallel writers):
 *   1. Read `orders` (status ∈ {NEW, SHIP, STOP}) and the `variants` they
 *      reference.
 *   2. Compute per-variant available-to-reserve. With Chargen enabled this
 *      comes from unassigned assignable `remaining_qty` (MHD-aware). With
 *      Chargen disabled it is simply `on_hand_total − reserved_total` on the
 *      variant — no batch reads, no pre-assigned order pinning.
 *   3. Update orders' internal_status and adjust variant.reserved_total by the
 *      in-memory delta (RECONCILE/MANUAL recompute from scratch instead).
 *   4. Release any printed Charge assignments for orders flipped back to STOP
 *      (restore batch.remaining_qty).
 *   5. Queue LAGER_TAGS_SET outbox entries wherever the decision differs from
 *      the LAGER tag state we last confirmed on Shopify (`lager_tag_synced`).
 *   6. Persist `allocation_runs/{runId}` with stats.
 *
 * Orders in PICKING, PACKED or CANCELLED state are NEVER touched.
 */

// The run loads + may write only its own states; single source of truth in
// status-guard.ts (also used to guard against clobbering PACKED/CANCELLED).
const ORDER_STATUSES_TO_REALLOCATE = REALLOCATABLE_STATUSES;

export type RunAllocationInFirestoreOptions = {
  shopId: string;
  triggeredBy: AllocationTrigger;
  triggerEventId?: string;
};

export type RunAllocationInFirestoreResult = {
  runId: string;
  shipCount: number;
  stopCount: number;
  expressShipCount: number;
  durationMs: number;
  outbox: { processed: number; failed: number; done: number };
};

export async function runAllocationInFirestore(
  opts: RunAllocationInFirestoreOptions,
): Promise<RunAllocationInFirestoreResult> {
  const db = adminDb();
  const shopId = normalizeShopId(opts.shopId);
  const runRef = db.collection(Collections.AllocationRuns).doc();
  const startedAt = FieldValue.serverTimestamp();

  await runRef.set({
    id: runRef.id,
    shop_id: shopId,
    triggered_by: opts.triggeredBy,
    trigger_event_id: opts.triggerEventId,
    started_at: startedAt,
    status: "RUNNING" satisfies AllocationRunStatus,
  });

  try {
    // ----- 1. Load orders -----
    const ordersSnap = await ordersForShop(db, shopId)
      .where("internal_status", "in", [...ORDER_STATUSES_TO_REALLOCATE])
      .get();
    const ordersRaw = ordersSnap.docs
      .map((d) => d.data() as Order)
      .filter((o) => !o.automation_hold);
    const lagerCfg = await loadLagerConfig(shopId);
    const batchesEnabled = lagerCfg.batches_enabled;

    // Quantity currently reserved BY THIS SET (orders presently in SHIP). We
    // "give it back" into the pool, then let the algorithm re-compete for it —
    // so a re-run is idempotent and reservation deltas net out correctly.
    const oldSetReserved = new Map<string, number>();
    for (const o of ordersRaw) {
      if (o.internal_status !== "SHIP") continue;
      for (const li of stockLineItems(o.line_items)) {
        oldSetReserved.set(
          li.variant_id,
          (oldSetReserved.get(li.variant_id) ?? 0) + li.qty,
        );
      }
    }

    // ----- 2. Load referenced variants → available-to-reserve -----
    // Locked stock = demand of orders currently in PICKING (being packed right
    // now). Those are the only reservations the run must NOT touch. Orders in
    // NEW/SHIP/STOP all re-compete from the remaining pool, so we don't
    // subtract them. We compute this LIVE from order state rather than trusting
    // `variant.reserved_total` — that cache is maintained by the hot-path delta
    // and can drift, which would understate `available` and STOP orders that
    // actually have stock (the bug this replaces).
    const pickingSnap = await ordersForShop(db, shopId)
      .where("internal_status", "==", "PICKING")
      .get();
    const lockedByVariant = new Map<string, number>();
    for (const d of pickingSnap.docs) {
      const o = d.data() as Order;
      for (const li of stockLineItems(o.line_items ?? [])) {
        lockedByVariant.set(
          li.variant_id,
          (lockedByVariant.get(li.variant_id) ?? 0) + li.qty,
        );
      }
    }

    const recomputeVariantIds = new Set<string>();
    for (const o of ordersRaw) {
      for (const li of stockLineItems(o.line_items)) {
        recomputeVariantIds.add(li.variant_id);
      }
    }
    const shippingStamped = new Set<string>();

    const variantIds = Array.from(
      new Set(
        ordersRaw.flatMap((o) =>
          stockLineItems(o.line_items).map((li) => li.variant_id),
        ),
      ),
    );
    const variants: VariantAvail[] = [];
    let preAssignedOrderIds = new Set<string>();
    if (variantIds.length > 0) {
      const variantRefs = variantIds.map((id) =>
        db.collection(Collections.Variants).doc(id),
      );
      const variantSnaps = await db.getAll(...variantRefs);

      let remainingByVariant: Map<string, number>;

      if (batchesEnabled) {
        [remainingByVariant, preAssignedOrderIds] = await Promise.all([
          loadAssignableRemainingByVariant(variantIds, shopId),
          loadPreAssignedShippableOrderIds(ordersRaw, shopId),
        ]);
      } else {
        remainingByVariant = new Map();
        for (const snap of variantSnaps) {
          if (!snap.exists) continue;
          const v = snap.data() as Variant;
          remainingByVariant.set(
            snap.id,
            Math.max(0, (v.on_hand_total ?? 0) - (v.reserved_total ?? 0)),
          );
        }
        preAssignedOrderIds = new Set();
      }

      const shippingByVariant = new Map<string, boolean>();
      for (const snap of variantSnaps) {
        if (!snap.exists) continue; // missing → allocate() reports UNKNOWN_VARIANT
        const v = snap.data() as Variant;
        shippingByVariant.set(snap.id, v.requires_shipping !== false);
        const remaining = remainingByVariant.get(snap.id) ?? 0;
        // Batch mode: unassigned assignable Chargen minus PICKING lock.
        // Variant mode: on_hand − reserved minus PICKING lock.
        const available = remaining - (lockedByVariant.get(snap.id) ?? 0);
        variants.push({ variantId: snap.id, available });
      }
      // Digital variants must not compete for stock. Stamp the flag onto the
      // in-memory order so SHIP/STOP and the reservation delta ignore them.
      // oldSetReserved was counted before this, so a variant that drops out
      // releases the quantity the previous run had reserved.
      for (const o of ordersRaw) {
        const next = resolveLineItemShipping(o.line_items, shippingByVariant);
        if (next !== o.line_items) {
          o.line_items = next;
          shippingStamped.add(o.id);
        }
      }
    }

    const orders: OrderInput[] = ordersRaw.map((o) => ({
      id: o.id,
      createdAtMs: toMs(o.created_at_shopify),
      tags: effectiveOrderTags(o),
      priorityScore: o.priority_score ?? 0,
      financialStatus: o.shopify_financial_status,
      fulfillmentStatus: o.shopify_fulfillment_status,
      lineItems: stockLineItems(o.line_items).map((li) => ({
        id: li.id,
        variantId: li.variant_id,
        qty: li.qty,
      })),
    }));

    // ----- 3. Allocate (pure) -----
    const input: AllocationInput = {
      variants,
      orders,
      preAssignedOrderIds,
      priorityTags: lagerCfg.priority_tags,
      shipPaymentStatuses: lagerCfg.ship_payment_statuses,
      shipFulfillmentStatuses: lagerCfg.ship_fulfillment_statuses,
    };
    const result = allocate(input);
    // Custom-only orders have nothing to reserve. allocate() sees an empty
    // line list and STOPs them as EMPTY_ORDER; they should still ship.
    let shipCount = result.stats.shipCount;
    let stopCount = result.stats.stopCount;
    const decisions: Decision[] = result.decisions.map((d) => {
      if (d.status !== "STOP" || d.reason !== "EMPTY_ORDER") return d;
      const order = ordersRaw.find((o) => o.id === d.orderId);
      if (!order || !isDisplayOnlyOrder(order.line_items)) return d;
      shipCount += 1;
      stopCount -= 1;
      return {
        orderId: d.orderId,
        status: "SHIP",
        mode: hasPriorityTag(
          effectiveOrderTags(order),
          lagerCfg.priority_tags,
        )
          ? "EXPRESS"
          : "STANDARD",
      };
    });

    // ----- 4. Commit -----
    // RECONCILE/MANUAL are rare, operator-initiated safety nets: recompute
    // reserved_total from order state (self-healing of any drift). The hot
    // path uses cheap in-memory deltas instead.
    const recomputeMode: "delta" | "full" =
      opts.triggeredBy === "RECONCILE" || opts.triggeredBy === "MANUAL"
        ? "full"
        : "delta";
    const lagerOutboxIds = await commitDecisions(
      runRef.id,
      shopId,
      decisions,
      ordersRaw,
      oldSetReserved,
      recomputeMode,
      batchesEnabled,
      lagerCfg.shopify_writeback_tags,
      shippingStamped,
      recomputeVariantIds,
    );

    // Fire SHIP/STOP automation for status transitions (best-effort).
    for (const d of decisions) {
      const prev = ordersRaw.find((o) => o.id === d.orderId);
      if (!prev) continue;
      const nextStatus = d.status === "SHIP" ? "SHIP" : "STOP";
      if (prev.internal_status === nextStatus) continue;
      await dispatchAutomationEvent({
        shopId,
        trigger: nextStatus === "SHIP" ? "ORDER_SHIP" : "ORDER_STOP",
        orderId: d.orderId,
      });
    }

    await runRef.update({
      finished_at: FieldValue.serverTimestamp(),
      status: "COMMITTED" satisfies AllocationRunStatus,
      stats: {
        ship_count: shipCount,
        stop_count: stopCount,
        duration_ms: Math.round(result.stats.durationMs),
      },
    });

    log.info("allocation_run_committed", {
      runId: runRef.id,
      ...result.stats,
    });

    const outbox = { processed: 0, failed: 0, done: 0 };
    // Push the LAGER tag entries we just created *first* and by id, so they
    // can't be starved by a backlog of older due rows in the windowed drain.
    try {
      const r = await processOutboxByIds(lagerOutboxIds);
      outbox.processed += r.processed;
      outbox.failed += r.failed;
      outbox.done += r.done;
    } catch (e) {
      log.warn("post_run_lager_tag_drain_failed", { error: String(e) });
    }
    try {
      const r = await processOutbox(100);
      outbox.processed += r.processed;
      outbox.failed += r.failed;
      outbox.done += r.done;
    } catch (e) {
      log.warn("post_run_outbox_drain_failed", { error: String(e) });
    }

    // ---- Tail sweep: catch orders that were written DURING this run ----
    // The pre-run snapshot fixed the set we'd process. If a webhook arrived
    // between snapshot read and commit, that order is still in NEW and would
    // otherwise wait for the next external trigger. Re-enqueue if any exist.
    // We bound recursion with an opts flag so we don't loop forever during
    // a steady stream of inbound orders.
    if (opts.triggeredBy !== "TAIL_SWEEP") {
      try {
        const leftover = await ordersForShop(db, shopId)
          .where("internal_status", "==", "NEW")
          .limit(1)
          .get();
        if (!leftover.empty) {
          log.info("allocation_tail_sweep_enqueue", {
            runId: runRef.id,
            leftoverNew: leftover.size,
            shopId,
          });
          await enqueueAllocationRun({
            shopId,
            triggeredBy: "TAIL_SWEEP",
            triggerEventId: runRef.id,
          });
        }
      } catch (e) {
        log.warn("tail_sweep_check_failed", { error: String(e) });
      }
    }

    return {
      runId: runRef.id,
      shipCount: result.stats.shipCount,
      stopCount: result.stats.stopCount,
      expressShipCount: result.stats.expressShipCount,
      durationMs: result.stats.durationMs,
      outbox,
    };
  } catch (e) {
    log.error("allocation_run_failed", {
      runId: runRef.id,
      error: String(e),
    });
    await runRef
      .update({
        finished_at: FieldValue.serverTimestamp(),
        status: "FAILED" satisfies AllocationRunStatus,
        error: e instanceof Error ? e.message : String(e),
      })
      .catch(() => {});
    throw e;
  }
}

async function commitDecisions(
  runId: string,
  shopId: string,
  decisions: Decision[],
  ordersRaw: Order[],
  oldSetReserved: Map<string, number>,
  recomputeMode: "delta" | "full",
  batchesEnabled: boolean,
  writebackTags: boolean,
  shippingStamped: ReadonlySet<string>,
  recomputeVariantIds: Set<string>,
): Promise<string[]> {
  const db = adminDb();
  const decisionByOrderId = new Map(decisions.map((d) => [d.orderId, d]));

  // BulkWriter handles batching, throughput throttling and retries for us —
  // no manual 450-op WriteBatch bookkeeping, and writes are parallelized.
  const bulk = db.bulkWriter();

  // Re-read the CURRENT state of every snapshot order right before committing.
  // `ordersRaw` is the pre-run snapshot and can be many seconds old (a long run,
  // or a backlog on the serialized queue). In that window an order may have
  // advanced — via its OWN transaction — to PICKING/PACKED/CANCELLED. We must
  // never blind-write a stale SHIP/STOP decision over such a status: that
  // resurrects a packed order to SHIP and lets a later fulfillment webhook
  // consume its Chargen a SECOND time (the double-deduction bug).
  const orderRefs = ordersRaw.map((o) =>
    db.collection(Collections.Orders).doc(o.id),
  );
  const currentSnaps =
    orderRefs.length > 0 ? await db.getAll(...orderRefs) : [];
  const currentById = new Map(currentSnaps.map((s) => [s.id, s]));

  // Quantity this set reserves AFTER the run (orders now in SHIP), per variant.
  const newSetReserved = new Map<string, number>();
  // Orders flipped to STOP — if any of them were already printed (have open
  // Charge assignments) we must hand the batch stock back.
  const stopOrderIds: string[] = [];
  // Orders whose confirmed LAGER tag state differs from the new decision and
  // therefore need a (re-)push to Shopify: orderId → target status.
  const lagerTagSyncs = new Map<string, "SHIP" | "STOP">();

  for (const o of ordersRaw) {
    const decision =
      decisionByOrderId.get(o.id) ??
      ({ orderId: o.id, status: "STOP", reason: "EMPTY_ORDER" } as const);
    const nextStatus = decision.status === "SHIP" ? "SHIP" : "STOP";

    // Reserved-quantity + STOP-release accounting is computed over the FULL
    // snapshot set (unchanged): it nets old vs. new reservations per variant and
    // is self-healed by RECONCILE/MANUAL runs. Only the status/tag WRITES below
    // are guarded.
    if (nextStatus === "SHIP") {
      for (const li of stockLineItems(o.line_items)) {
        newSetReserved.set(
          li.variant_id,
          (newSetReserved.get(li.variant_id) ?? 0) + li.qty,
        );
      }
    } else {
      stopOrderIds.push(o.id);
    }

    // --- Guard: never (re)write an order that has moved on ---
    // Skip the status write AND the LAGER tag push when the order is no longer
    // in one of the run's own states (or has vanished). The `lastUpdateTime`
    // precondition closes the tiny remaining gap between this re-read and the
    // BulkWriter flush: if the order changes in that window the write is
    // rejected (FAILED_PRECONDITION) instead of clobbering — which we swallow.
    const snap = currentById.get(o.id);
    const curStatus = snap?.exists
      ? (snap.data()?.internal_status as OrderInternalStatus | undefined)
      : undefined;
    if (!snap?.exists || !allocationRunMayWriteStatus(curStatus)) {
      continue;
    }

    const orderRef = db.collection(Collections.Orders).doc(o.id);
    void bulk
      .update(
        orderRef,
        {
          internal_status: nextStatus,
          stop_reason:
            decision.status === "STOP"
              ? decision.reason
              : FieldValue.delete(),
          allocation_run_id: runId,
          updated_at: FieldValue.serverTimestamp(),
          ...(shippingStamped.has(o.id) ? { line_items: o.line_items } : {}),
        },
        { lastUpdateTime: snap.updateTime },
      )
      .catch((err: { code?: number }) => {
        // FAILED_PRECONDITION (9): the order advanced between re-read and flush
        // → dropping this stale status write is the correct, intended outcome.
        if (err?.code !== 9) {
          log.warn("allocation_status_write_failed", {
            runId,
            orderId: o.id,
            code: err?.code,
          });
        }
      });

    // LAGER tags are owned by our system — never derived from Shopify's tag
    // mirror. Push (set the correct LAGER tag, drop the opposite) whenever the
    // decision differs from the tag state we last *confirmed* on Shopify. This
    // repairs drift: a previous push that silently failed left `lager_tag_synced`
    // unchanged, so it gets retried here instead of being skipped.
    if (writebackTags && nextStatus !== o.lager_tag_synced) {
      lagerTagSyncs.set(o.id, nextStatus);
    }
  }

  // --- Release Charge assignments for orders flipped back to STOP ---
  // Only relevant when Chargen tracking is on — without it there are no
  // batch assignments to restore.
  if (batchesEnabled && stopOrderIds.length > 0) {
    await releaseAssignmentsForStoppedOrders(bulk, stopOrderIds);
  }

  // --- Update variant reserved_total / available ---
  if (recomputeMode === "full") {
    // Self-healing path (RECONCILE/MANUAL): flush writes first, then recompute
    // reserved_total from authoritative order state.
    await bulk.close();
    await recomputeReservedTotals(shopId, recomputeVariantIds);
  } else {
    // Hot path: apply the in-memory delta = (now reserved by set) − (was
    // reserved by set). on_hand is untouched, so available moves opposite.
    const vids = new Set<string>([
      ...oldSetReserved.keys(),
      ...newSetReserved.keys(),
    ]);
    for (const vid of vids) {
      const delta =
        (newSetReserved.get(vid) ?? 0) - (oldSetReserved.get(vid) ?? 0);
      if (delta === 0) continue;
      const ref = db.collection(Collections.Variants).doc(vid);
      void bulk.update(ref, {
        reserved_total: FieldValue.increment(delta),
        available: FieldValue.increment(-delta),
        updated_at: FieldValue.serverTimestamp(),
      });
    }
    await bulk.close();
  }

  // --- Outbox entries for Shopify LAGER tag pushes ---
  if (lagerTagSyncs.size === 0) return [];
  return enqueueLagerTagSync(shopId, lagerTagSyncs);
}

/**
 * Delete any open (un-consumed) Charge assignments for the given orders and
 * return their stock to the batches (`remaining_qty += qty`). Uses atomic
 * increments so it's safe against a concurrent print transaction on the same
 * batch.
 */
async function releaseAssignmentsForStoppedOrders(
  bulk: FirebaseFirestore.BulkWriter,
  orderIds: string[],
): Promise<void> {
  const db = adminDb();
  const referenceDate = new Date();
  const snaps = await Promise.all(
    chunk(orderIds, 30).map((c) =>
      db.collection(Collections.Allocations).where("order_id", "in", c).get(),
    ),
  );
  const restoreByBatch = new Map<string, number>();
  for (const snap of snaps) {
    for (const doc of snap.docs) {
      const a = doc.data() as Allocation;
      if (a.consumed_at) continue; // packed or already released → leave
      void bulk.delete(doc.ref);
      restoreByBatch.set(a.batch_id, (restoreByBatch.get(a.batch_id) ?? 0) + a.qty);
    }
  }
  const batchSnaps = await Promise.all(
    [...restoreByBatch.keys()].map((id) =>
      db.collection(Collections.Batches).doc(id).get(),
    ),
  );
  const batchExpiryById = new Map<string, unknown>();
  for (const snap of batchSnaps) {
    if (snap.exists) {
      batchExpiryById.set(snap.id, (snap.data() as Batch).expiry_date);
    }
  }
  for (const [batchId, qty] of restoreByBatch) {
    if (qty === 0) continue;
    const ref = db.collection(Collections.Batches).doc(batchId);
    const expiry = batchExpiryById.get(batchId);
    void bulk.update(ref, {
      remaining_qty: FieldValue.increment(qty),
      status:
        expiry && isBatchExpired(expiry, referenceDate) ? "EXPIRED" : "ACTIVE",
    });
  }
}

/**
 * Recompute reserved_total from authoritative order state: a variant's
 * reservation = Σ line-item qty over all orders in SHIP or PICKING (decided to
 * ship, not yet packed). Used only by the rare RECONCILE/MANUAL self-heal.
 */
async function recomputeReservedTotals(
  shopId: string,
  variantIds: Set<string>,
): Promise<void> {
  const db = adminDb();
  const ids = [...variantIds];
  if (ids.length === 0) return;

  const reservedByVariant = new Map<string, number>();
  for (const status of ["SHIP", "PICKING"] as const) {
    const snap = await ordersForShop(db, shopId)
      .where("internal_status", "==", status)
      .get();
    for (const d of snap.docs) {
      const o = d.data() as Order;
      for (const li of stockLineItems(o.line_items)) {
        if (!variantIds.has(li.variant_id)) continue;
        reservedByVariant.set(
          li.variant_id,
          (reservedByVariant.get(li.variant_id) ?? 0) + li.qty,
        );
      }
    }
  }

  const refs = ids.map((vid) => db.collection(Collections.Variants).doc(vid));
  const snaps = await db.getAll(...refs);

  const bulk = db.bulkWriter();
  for (const snap of snaps) {
    if (!snap.exists) continue;
    const cur = snap.data() ?? {};
    const onHand = (cur["on_hand_total"] as number | undefined) ?? 0;
    const reserved = reservedByVariant.get(snap.id) ?? 0;
    void bulk.update(snap.ref, {
      reserved_total: reserved,
      available: onHand - reserved,
      updated_at: FieldValue.serverTimestamp(),
    });
  }
  await bulk.close();
}

async function enqueueLagerTagSync(
  shopId: string,
  syncs: Map<string, "SHIP" | "STOP">,
): Promise<string[]> {
  const db = adminDb();
  const bulk = db.bulkWriter();
  const now = FieldValue.serverTimestamp();
  const ids: string[] = [];

  for (const [orderId, status] of syncs) {
    // Deterministic id per order: a re-enqueue overwrites any still-pending
    // entry instead of piling up duplicate tag pushes for the same order.
    const ref = db
      .collection(Collections.ShopifyOutbox)
      .doc(`lagertags_${orderId}`);
    void bulk.set(ref, {
      id: ref.id,
      shop_id: shopId,
      op: "LAGER_TAGS_SET",
      payload: { orderId, status },
      attempts: 0,
      next_retry_at: now,
      created_at: now,
    });
    ids.push(ref.id);
  }
  await bulk.close();
  return ids;
}

function chunk<T>(arr: T[], size: number): T[][] {
  if (size <= 0) return [arr];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function toMs(ts: unknown): number {
  if (ts == null) return 0;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "string") return new Date(ts).getTime();
  if (typeof ts === "object") {
    const o = ts as {
      toMillis?: () => number;
      seconds?: number;
      nanoseconds?: number;
    };
    if (typeof o.toMillis === "function") return o.toMillis();
    if (typeof o.seconds === "number") {
      return o.seconds * 1000 + (o.nanoseconds ?? 0) / 1e6;
    }
  }
  return 0;
}
