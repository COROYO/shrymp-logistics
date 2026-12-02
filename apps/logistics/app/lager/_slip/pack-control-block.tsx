import type { ReactNode } from "react";
import type { PackAssessment } from "@/lib/pack-control";

const AMPEL_COLOR = {
  green: "#16803C",
  orange: "#E07A00",
  red: "#D0121A",
} as const;

/**
 * Traffic-light strip printed above the pick-list lines.
 * Colors are set inline so they survive print (browsers drop Tailwind backgrounds).
 */
export function PackControlBlock({ assessment }: { assessment: PackAssessment }) {
  const ampelColor = AMPEL_COLOR[assessment.ampel];
  return (
    <section
      data-pack-control
      data-ampel={assessment.ampel}
      className="mt-4 break-inside-avoid"
      style={{ WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
    >
      <div className="grid grid-cols-3 gap-2">
        <FourEyesCard assessment={assessment} />
        <Card label="Ampel">
          <span
            aria-hidden
            className="mt-1 inline-block h-[3.5mm] w-[3.5mm] rounded-full"
            style={{ backgroundColor: ampelColor }}
          />
          <div
            className="mt-1 text-[10pt] font-semibold leading-tight"
            style={{ color: ampelColor }}
          >
            {assessment.replacementLabel}
          </div>
          {assessment.ampelHint ? (
            <div
              className="mt-1 text-[8.5pt] font-bold uppercase leading-tight tracking-[0.04em]"
              style={{ color: ampelColor }}
            >
              {assessment.ampelHint}
            </div>
          ) : null}
        </Card>
        <Card label="Bestellwert">
          <div className="text-[13pt] font-bold leading-tight text-zinc-900">
            {assessment.orderValueLabel}
          </div>
          {assessment.orderValueHint ? (
            <div className="mt-1 text-[8.5pt] font-bold uppercase leading-tight tracking-[0.04em] text-zinc-900">
              {assessment.orderValueHint}
            </div>
          ) : null}
        </Card>
      </div>
      {assessment.banner ? (
        <div className="mt-3">
          <div
            className="text-[11pt] font-bold uppercase leading-tight tracking-[0.02em]"
            style={{
              color: assessment.banner.tone === "four_eyes" ? "#D0121A" : AMPEL_COLOR.orange,
            }}
          >
            {assessment.banner.title}
          </div>
          {assessment.banner.detail ? (
            <p className="mt-0.5 text-[10pt] leading-snug text-zinc-800">
              {assessment.banner.detail}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

export function PackControlSignOff({
  packedBy,
  checkedBy,
}: {
  packedBy: string;
  checkedBy: string;
}) {
  return (
    <section className="mt-10 grid grid-cols-2 gap-10 break-inside-avoid text-[10pt] text-zinc-900">
      <SignLine label={packedBy} />
      <SignLine label={checkedBy} />
    </section>
  );
}

const FOUR_EYES_FACE = {
  required: { color: "#D0121A", value: "Erforderlich" },
  recheck: { color: "#E07A00", value: "Kontrolle" },
} as const;

function fourEyesFace(assessment: PackAssessment) {
  if (assessment.banner?.tone === "four_eyes") return FOUR_EYES_FACE.required;
  if (assessment.banner?.tone === "recheck") return FOUR_EYES_FACE.recheck;
  return null;
}

function FourEyesCard({ assessment }: { assessment: PackAssessment }) {
  const face = fourEyesFace(assessment);
  if (!face) {
    return (
      <Card label="Vier Augen">
        <div className="text-[13pt] font-bold leading-tight text-zinc-900">Keine</div>
      </Card>
    );
  }
  return (
    <div className="px-3 py-2.5" style={{ backgroundColor: face.color, color: "#fff" }}>
      <div className="text-[8pt] font-semibold uppercase tracking-[0.12em] text-white/80">
        Vier Augen
      </div>
      <div className="text-[13pt] font-bold uppercase leading-tight">{face.value}</div>
    </div>
  );
}

function Card({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-[#F3F4F6] px-3 py-2.5">
      <div className="text-[8pt] font-semibold uppercase tracking-[0.12em] text-zinc-500">
        {label}
      </div>
      {children}
    </div>
  );
}

function SignLine({ label }: { label: string }) {
  return (
    <div>
      <div className="text-[9pt] font-semibold uppercase tracking-[0.08em] text-zinc-600">
        {label}
      </div>
      <div className="mt-8 border-b border-zinc-800" />
    </div>
  );
}
