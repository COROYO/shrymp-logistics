"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  formatCentsAsEuroInput,
  type PackControlConfig,
  type PickHeaderFlag,
} from "@/lib/pack-control";
import {
  dispatchAdminJobError,
  dispatchAdminJobSuccess,
} from "@/app/admin/_components/admin-jobs-events";
import { savePackControlAction } from "./pack-control-actions";

const labelClass = "block text-xs font-medium text-brand-navy/60";

const inputClass =
  "mt-1.5 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-brand-ink shadow-sm focus:border-brand-navy focus:outline-none focus:ring-2 focus:ring-brand-navy/20";

const HEADER_TOGGLES: readonly { name: PickHeaderFlag; label: string }[] = [
  { name: "show_brand", label: "Markenname" },
  { name: "show_eyebrow", label: "Subheadline" },
  { name: "show_address", label: "Anschrift" },
  { name: "show_email", label: "E-Mail" },
  { name: "show_document_title", label: "Dokumenttitel" },
  { name: "show_header_ls_no", label: "Lieferscheinnummer rechts" },
  { name: "show_customer_no", label: "Kundennummer" },
  { name: "show_ls_no", label: "Lieferscheinnummer" },
  { name: "show_ls_date", label: "Lieferscheindatum" },
  { name: "show_order_no", label: "Bestellnummer" },
  { name: "show_order_date", label: "Bestelldatum" },
  { name: "show_page", label: "Seite" },
];

type Covered = (typeof HEADER_TOGGLES)[number]["name"];
type Missing = Exclude<PickHeaderFlag, Covered>;
const _allHeaderFlagsCovered: Missing extends never ? true : never = true;
void _allHeaderFlagsCovered;

export function PackControlForm({ current }: { current: PackControlConfig }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [largeOrder, setLargeOrder] = useState(
    formatCentsAsEuroInput(current.large_order_cents),
  );

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await savePackControlAction(fd);
      if (res.ok) {
        dispatchAdminJobSuccess({
          title: "Packkontrolle",
          message: "Packkontrolle gespeichert.",
        });
        router.refresh();
      } else {
        dispatchAdminJobError({
          title: "Packkontrolle",
          message: res.error === "forbidden" ? "Keine Berechtigung." : res.error,
        });
      }
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-8">
      <label className="flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-brand-navy">
        <input
          type="checkbox"
          name="enabled"
          value="1"
          defaultChecked={current.enabled}
          className="h-4 w-4 rounded border-zinc-300"
        />
        Ampel auf der Pickliste drucken
      </label>

      <fieldset className="space-y-4">
        <legend className={labelClass}>Schwellen</legend>
        <p className="text-xs text-brand-navy/60">
          Eine Nachlieferung ist jede nicht stornierte Bestellung mit 0 €
          Warenwert, auch die aktuelle. Grün liegt darunter, Orange ab der
          ersten Schwelle, Rot ab der zweiten. Ab dem Bestellwert gilt die
          Sendung als groß.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelClass} htmlFor="ampel_orange_from">
              Orange ab Nachlieferungen
            </label>
            <input
              id="ampel_orange_from"
              name="ampel_orange_from"
              type="number"
              required
              min={1}
              max={98}
              step={1}
              defaultValue={current.ampel_orange_from}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="ampel_red_from">
              Rot ab Nachlieferungen
            </label>
            <input
              id="ampel_red_from"
              name="ampel_red_from"
              type="number"
              required
              min={2}
              max={99}
              step={1}
              defaultValue={current.ampel_red_from}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="large_order_eur">
              Große Bestellung ab (EUR)
            </label>
            <input
              id="large_order_eur"
              name="large_order_eur"
              inputMode="decimal"
              required
              value={largeOrder}
              onChange={(e) => setLargeOrder(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={labelClass}>Vier Augen</legend>
        <p className="text-xs text-brand-navy/60">
          Die linke Box ist rot bei Ampel Rot oder großer Bestellung und gelb
          bei Orange. Ohne diesen Hinweis bleibt sie grau. Neukunde heißt:
          keine frühere, nicht stornierte Bestellung. Ohne Kundennummer und
          ohne E-Mail gilt der Auftrag ebenfalls als Neukunde. Das allein
          färbt die Box nicht; der Name steht nur mit auf dem Hinweis, wenn
          Vier Augen schon gilt.
        </p>
        <div className="space-y-2">
          <Check
            name="new_customer_four_eyes"
            checked={current.new_customer_four_eyes}
            label="Neukunde zusätzlich im Hinweis nennen"
          />
          <Check
            name="red_four_eyes"
            checked={current.red_four_eyes}
            label="Ampel Rot löst Vier-Augen aus"
          />
          <Check
            name="large_order_four_eyes"
            checked={current.large_order_four_eyes}
            label="Große Bestellung löst Vier-Augen aus"
          />
          <Check
            name="orange_recheck"
            checked={current.orange_recheck}
            label="Orange: erneute Kontrolle durch den Packer"
          />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={labelClass}>Texte auf der Pickliste</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="large_order_label"
            label="Hinweis unter dem Bestellwert"
            defaultValue={current.large_order_label}
            maxLength={80}
          />
          <Field
            name="attention_suffix"
            label="Zusatz unter der Warnung"
            defaultValue={current.attention_suffix}
            maxLength={160}
            required={false}
          />
          <Field
            name="four_eyes_title"
            label="Überschrift Vier-Augen"
            defaultValue={current.four_eyes_title}
            maxLength={120}
          />
          <Field
            name="recheck_title"
            label="Hinweis bei Orange"
            defaultValue={current.recheck_title}
            maxLength={160}
          />
          <Field
            name="packed_by_label"
            label="Unterschrift Packer"
            defaultValue={current.packed_by_label}
            maxLength={40}
          />
          <Field
            name="checked_by_label"
            label="Unterschrift Kontrolle"
            defaultValue={current.checked_by_label}
            maxLength={40}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="footer_text">
            Footer
          </label>
          <textarea
            id="footer_text"
            name="footer_text"
            rows={4}
            maxLength={1200}
            defaultValue={current.footer_text}
            className={inputClass}
          />
          <p className="mt-1.5 text-xs text-brand-navy/60">
            Steht unten auf der Pickliste anstelle des Lieferschein-Footers.
            Wenn du Schwellen änderst, passe den Text mit an. Leer lassen
            blendet den Footer aus.
          </p>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className={labelClass}>Briefkopf der Pickliste</legend>
        <p className="text-xs text-brand-navy/60">
          Nur die Pickliste. Der Lieferschein behält sein Layout. Die
          Vorauswahl lässt Anschrift, E-Mail und doppelte Belegzeilen weg,
          damit über den Positionen Platz für die Ampel bleibt. Haken setzen,
          wenn eine Zeile doch drauf soll. Wirkt nach dem Speichern, auch
          wenn die Ampel aus ist.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {HEADER_TOGGLES.map((toggle) => (
            <Check
              key={toggle.name}
              name={`header_${toggle.name}`}
              checked={current.header[toggle.name]}
              label={toggle.label}
            />
          ))}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={pending}
        className="btn-primary text-sm disabled:opacity-50"
      >
        {pending ? "Speichern…" : "Packkontrolle speichern"}
      </button>
    </form>
  );
}

function Field({
  name,
  label,
  defaultValue,
  maxLength,
  required = true,
}: {
  name: string;
  label: string;
  defaultValue: string;
  maxLength: number;
  required?: boolean;
}) {
  return (
    <div>
      <label className={labelClass} htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        required={required}
        maxLength={maxLength}
        defaultValue={defaultValue}
        className={inputClass}
      />
    </div>
  );
}

function Check({
  name,
  label,
  checked,
}: {
  name: string;
  label: string;
  checked: boolean;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-brand-navy">
      <input
        type="checkbox"
        name={name}
        value="1"
        defaultChecked={checked}
        className="h-4 w-4 rounded border-zinc-300"
      />
      {label}
    </label>
  );
}
