// Bundle form selector — the price block for select-your-forms
// bundles (founder, Dec 11, 2026; Bundle 11 first, then every
// bundle). Client component: the client ticks the forms their case
// needs and the total updates live — required forms are locked on,
// optional billable forms are $250 each, $0-count forms are shown
// as included lines that never add to the total.
//
// The total shown here is a DISPLAY. Checkout re-computes it
// server-side from the ticked form codes (lib/bundleSelection.ts)
// and rejects the checkout if the two disagree — a stale or forged
// total never becomes a charge. Bundles are Prepared With You,
// Pay in Full only; Prepared For You is not sold on bundles.
"use client";

import { useMemo, useState } from "react";

import type { BundleSelectionModel } from "@/lib/bundleSelection";
import CheckoutButton from "@/components/CheckoutButton";

function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US")}`;
}

export default function BundleSelectorBlock({
  model,
  priceNote,
  initialSelectedCodes,
}: {
  model: BundleSelectionModel;
  priceNote?: string;
  /** Starting selection handed off from the homepage bundle
   *  selector (?forms=…), already validated server-side against
   *  this model. Re-checked here against the model's own codes;
   *  anything off falls back to the model's defaults. Display and
   *  starting state only — checkout still recomputes the price
   *  server-side from the final selection. */
  initialSelectedCodes?: string[];
}) {
  const [selected, setSelected] = useState<string[]>(() => {
    const valid = (initialSelectedCodes ?? []).filter((c) =>
      model.billableCodes.includes(c)
    );
    return valid.length &&
      model.requiredCodes.every((c) => valid.includes(c))
      ? valid
      : model.defaultSelectedCodes;
  });

  const derived = useMemo(() => {
    const selectedSet = new Set(selected);
    const selectedBillable = model.billableCodes.filter((c) =>
      selectedSet.has(c)
    );
    const isFullSet =
      selectedBillable.length === model.billableCodes.length;
    const familyPriceApplies = model.isFamily && isFullSet;
    // The fee is the sum of the selected entries' own prices —
    // $250 a form everywhere, except the Asylum core, whose entry
    // carries the $850 all-in Stage 1 base. The Family full-set
    // price ($999) is the one override.
    const selectedEntries = model.entries.filter(
      (e) => e.kind !== "included" && selectedSet.has(e.code)
    );
    const ourFeeCents = familyPriceApplies
      ? (model.fixedPriceCents ?? selectedBillable.length * model.perFormCents)
      : selectedEntries.reduce((sum, e) => sum + e.priceCents, 0);
    const stage2Ticks = selectedEntries.filter(
      (e) => e.priceCents === model.perFormCents
    ).length;
    const shownEntries = model.entries.filter(
      (e) => e.kind === "included" || selectedSet.has(e.code)
    );
    const govLines = [
      ...shownEntries.map((e) => ({
        code: e.displayCode,
        label: e.label,
        paidToNote: e.paidToNote,
        requirementLabel: e.requirementLabel,
        condition: e.condition,
        feeText: e.feeText,
        feeCents: e.feeCents,
      })),
      ...model.extraFeeLines.map((l) => ({
        code: l.code,
        label: l.label,
        paidToNote: l.paidToNote,
        requirementLabel: l.requirementLabel,
        condition: l.condition,
        feeText: l.feeText,
        feeCents: l.feeCents,
      })),
    ];
    const govKnownCents = govLines.reduce(
      (sum, l) => sum + (l.feeCents ?? 0),
      0
    );
    const govComplete = govLines.every((l) => l.feeCents !== null);
    return {
      selectedSet,
      selectedBillable,
      isFullSet,
      familyPriceApplies,
      ourFeeCents,
      stage2Ticks,
      govLines,
      govKnownCents,
      govComplete,
    };
  }, [model, selected]);

  const toggle = (code: string, on: boolean) => {
    setSelected((prev) =>
      on ? [...prev, code] : prev.filter((c) => c !== code)
    );
  };

  return (
    <section
      aria-label="Price breakdown"
      className="mt-4 rounded border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 className="text-base font-semibold">
        {model.basePriceCents > 0
          ? `Stage 1 is set — ${formatDollars(model.basePriceCents)} all-in. Add Stage 2 forms only if you need them`
          : `Build your bundle — ${formatDollars(model.perFormCents)} per form`}
      </h2>
      <p className="mt-2 text-sm font-medium text-slate-800">
        Add only the forms your case needs.
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Required forms start ticked and locked in, because the
        bundle cannot work without them — every other form starts
        unticked, and the total grows only as you add forms. Our
        fee and the government fees are always on separate lines —
        the full total shows before you pay.
      </p>

      <div className="mt-3 space-y-2 text-sm">
        {model.entries.map((entry) => (
          <div
            key={entry.code}
            className="flex items-baseline justify-between gap-4"
          >
            <span>
              {entry.kind === "included" ? (
                <span className="font-semibold">{entry.displayCode}</span>
              ) : (
                <label className="font-semibold">
                  <input
                    type="checkbox"
                    className="mr-2"
                    checked={
                      entry.kind === "required" ||
                      derived.selectedSet.has(entry.code)
                    }
                    disabled={entry.kind === "required"}
                    onChange={(e) => toggle(entry.code, e.target.checked)}
                  />
                  {entry.displayCode}
                </label>
              )}{" "}
              — {entry.label}
              <span className="block text-slate-600">
                {entry.kind === "required"
                  ? "Required — this bundle cannot work without it."
                  : entry.kind === "included"
                    ? "Included with this bundle — never counted in the price."
                    : `Optional — only if it applies${entry.condition ? ` — ${entry.condition}` : ""}.`}
              </span>
            </span>
            <span className="font-semibold">
              {entry.kind === "included"
                ? "$0 — included"
                : formatDollars(entry.priceCents)}
            </span>
          </div>
        ))}

        <div className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-2">
          <span className="font-semibold">
            Our preparation fees — Prepared With You
            <span className="block font-normal text-slate-600">
              {derived.familyPriceApplies
                ? `The full set of ${model.billableCodes.length} forms at the Family price`
                : model.basePriceCents > 0
                  ? `Stage 1: ${formatDollars(model.basePriceCents)} all-in (petition + personal statement)${derived.stage2Ticks > 0 ? ` + ${derived.stage2Ticks} Stage 2 form${derived.stage2Ticks === 1 ? "" : "s"} × ${formatDollars(model.perFormCents)}` : ""} · Live session · your hands, our voice · Pay in Full only`
                  : `${derived.selectedBillable.length} form${derived.selectedBillable.length === 1 ? "" : "s"} × ${formatDollars(model.perFormCents)} · Live session · your hands, our voice · Pay in Full only`}
            </span>
          </span>
          <span className="font-semibold">
            {formatDollars(derived.ourFeeCents)}
          </span>
        </div>

        {derived.familyPriceApplies && model.familySavingCents > 0 && (
          <p className="text-sm text-slate-700">
            Buying these forms one by one would cost{" "}
            {formatDollars(
              model.billableCodes.length * model.perFormCents
            )}{" "}
            — the Family price saves you{" "}
            {formatDollars(model.familySavingCents)}.
          </p>
        )}
        {model.isFamily && !derived.isFullSet && (
          <p className="text-sm text-slate-700">
            The $999 Family price (save $251) applies only when all{" "}
            {model.billableCodes.length} billable forms are selected —
            your selection prices at {formatDollars(model.perFormCents)}{" "}
            per form, with no saving.
          </p>
        )}

        {derived.govLines.map((line) => (
          <div
            key={`${line.code}-${line.label}`}
            className="flex items-baseline justify-between gap-4"
          >
            <span>
              Government fee — {line.code}
              <span className="block text-slate-600">
                {line.paidToNote} · {line.requirementLabel}
                {line.condition ? ` — ${line.condition}` : ""}
              </span>
            </span>
            <span className="text-right">{line.feeText}</span>
          </div>
        ))}

        <div className="flex items-baseline justify-between gap-4 border-t border-slate-100 pt-2">
          <span className="font-semibold">Government fees</span>
          <span className="text-right font-semibold">
            {derived.govComplete
              ? formatDollars(derived.govKnownCents)
              : derived.govKnownCents > 0
                ? `${formatDollars(derived.govKnownCents)} for the priced lines, plus the confirmed amounts for the rest`
                : "Confirmed before you pay"}
          </span>
        </div>

        {priceNote && <p className="text-xs text-slate-500">{priceNote}</p>}

        <div className="flex items-baseline justify-between gap-4 border-t-2 border-slate-200 pt-2">
          <span className="font-bold">Total</span>
          <span className="text-right font-bold">
            {derived.govComplete
              ? formatDollars(derived.ourFeeCents + derived.govKnownCents)
              : `${formatDollars(derived.ourFeeCents)} (our fee) + government fees — the full total is always shown before you pay`}
          </span>
        </div>
      </div>

      <p className="mt-3 text-sm text-slate-700">
        Bundles are <strong>Prepared With You</strong> — a live
        session where you fill in the forms in your own account
        while we teach you, step by step.{" "}
        <strong>Prepared For You is not sold on bundles</strong> — if
        you pick it, this bundle is Prepared With You, and we say so
        before you pay. Government fees are paid to the government,
        never to us, and are never combined into our fee.
      </p>

      <div className="mt-4">
        <CheckoutButton
          needsClientState
          bundleSelection={{
            slug: model.slug,
            forms: derived.selectedBillable,
          }}
          expectedTotalCents={derived.ourFeeCents}
          plan="full"
          label={`Buy — ${formatDollars(derived.ourFeeCents)} (Pay in Full)`}
          disabled={derived.selectedBillable.length === 0}
        />
        <p className="mt-2 text-xs text-slate-500">
          Pay in Full only — no Pay in 3 on bundles. Not sure yet?
          The 15-minute choosing call is free and is never a gate:{" "}
          <a href="tel:+17729716129" className="underline">
            (772) 971-6129
          </a>
          .
        </p>
      </div>
    </section>
  );
}
