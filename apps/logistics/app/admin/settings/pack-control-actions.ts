"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { requireActiveShopId } from "@/lib/auth/tenant";
import {
  PackControlConfigSchema,
  PICK_HEADER_FLAG_KEYS,
  parseEuroToCents,
} from "@/lib/pack-control";
import { log } from "@/lib/logger";
import { updateShopPackControl } from "@/server/tenant/shop";

export type SavePackControlResult =
  | { ok: true }
  | { ok: false; error: string };

export async function savePackControlAction(
  formData: FormData,
): Promise<SavePackControlResult> {
  let user;
  try {
    user = await requireRole("ADMIN");
  } catch {
    return { ok: false, error: "forbidden" };
  }

  const largeOrderCents = parseEuroToCents(
    String(formData.get("large_order_eur") ?? ""),
  );
  if (largeOrderCents == null) {
    return {
      ok: false,
      error: "Bestellwert muss ein Betrag in Euro sein, z. B. 300 oder 300,50.",
    };
  }

  const header = Object.fromEntries(
    PICK_HEADER_FLAG_KEYS.map((key) => [key, formData.get(`header_${key}`) === "1"]),
  );
  const parsed = PackControlConfigSchema.safeParse({
    enabled: formData.get("enabled") === "1",
    large_order_cents: largeOrderCents,
    ampel_orange_from: Number(formData.get("ampel_orange_from")),
    ampel_red_from: Number(formData.get("ampel_red_from")),
    new_customer_four_eyes: formData.get("new_customer_four_eyes") === "1",
    red_four_eyes: formData.get("red_four_eyes") === "1",
    large_order_four_eyes: formData.get("large_order_four_eyes") === "1",
    orange_recheck: formData.get("orange_recheck") === "1",
    large_order_label: formData.get("large_order_label"),
    attention_suffix: formData.get("attention_suffix"),
    four_eyes_title: formData.get("four_eyes_title"),
    recheck_title: formData.get("recheck_title"),
    footer_text: formData.get("footer_text"),
    packed_by_label: formData.get("packed_by_label"),
    checked_by_label: formData.get("checked_by_label"),
    header,
  });
  if (!parsed.success) {
    return { ok: false, error: "Bitte die Eingaben prüfen." };
  }
  if (parsed.data.ampel_red_from <= parsed.data.ampel_orange_from) {
    return {
      ok: false,
      error: "Die Schwelle für Rot muss über der für Orange liegen.",
    };
  }

  const shopId = await requireActiveShopId(user);
  await updateShopPackControl(shopId, parsed.data, user.uid);
  log.info("pack_control_saved", { uid: user.uid, shopId, enabled: parsed.data.enabled });
  revalidatePath("/admin/settings");
  revalidatePath("/admin/settings/packkontrolle");
  revalidatePath("/lager/picking", "layout");
  return { ok: true };
}
