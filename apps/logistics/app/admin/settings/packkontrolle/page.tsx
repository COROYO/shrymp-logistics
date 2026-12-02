import Link from "next/link";
import { requireTenantPageContext } from "@/lib/auth/tenant-page";
import {
  evaluatePackControl,
  packControlFormDefaults,
  PACK_CONTROL_EXAMPLE,
  resolvePackControl,
} from "@/lib/pack-control";
import { PackControlBlock } from "@/app/lager/_slip/pack-control-block";
import { getShop } from "@/server/tenant/shop";
import { PackControlForm } from "../pack-control-form";

export const dynamic = "force-dynamic";

export default async function PackControlSettingsPage() {
  const { shopId } = await requireTenantPageContext(
    "/admin/settings/packkontrolle",
  );
  const shop = await getShop(shopId);
  const current = shop?.pack_control
    ? resolvePackControl(shop.pack_control)
    : packControlFormDefaults();
  const example = evaluatePackControl(PACK_CONTROL_EXAMPLE, current);

  return (
    <section className="card p-6">
      <p className="eyebrow">Pickliste</p>
      <h2 className="mt-1 text-sm font-medium text-brand-navy">
        Packkontrolle
      </h2>
      <p className="mt-1 max-w-2xl text-xs text-brand-navy/60">
        Ampel über der Positionsliste, damit fehlerhafte Pakete auffallen,
        bevor sie rausgehen. Schwellen, Texte und der Briefkopf gelten pro
        Shop. Gedruckt wird das nur auf der Pickliste — die schaltest du unter{" "}
        <Link
          href="/admin/settings/lieferschein"
          className="text-brand-burgundy underline"
        >
          Lieferschein
        </Link>{" "}
        ein. Unten stehen danach „gepackt von“ und „kontrolliert von“.
      </p>

      <div className="mt-6 rounded-md border border-zinc-200 bg-white p-4">
        <p className="text-xs font-medium text-brand-navy/60">
          Beispiel mit den gespeicherten Schwellen
        </p>
        <p className="mt-1 text-xs text-brand-navy/60">
          Eine frühere 0-€-Bestellung, aktuelle Bestellung 487,90 EUR.
          Keine echte Bestellung.
        </p>
        <div className="mt-4">
          <PackControlBlock assessment={example} />
        </div>
        {current.footer_text ? (
          <p className="mt-6 whitespace-pre-line border-t border-zinc-200 pt-2 text-[8pt] leading-snug text-zinc-500">
            {current.footer_text}
          </p>
        ) : null}
      </div>

      <div className="mt-8">
        <PackControlForm current={current} />
      </div>
    </section>
  );
}
