// Smart Intake Calculator — Question 1 goal picker + the one flat
// prep price + speed fees + government fees.
// ---------------------------------------------------------------------------
// Client component, pure — no Supabase, no Stripe, no sending, no
// live lookups.
//
// Question 1 ("What immigration goal are you applying for?") lists
// every goal in src/lib/formChecklists.ts, including the four expanded
// forms (I-131, I-751, I-539, I-129F).
//
// PRICE RULES (FLAT MODEL, Dec 10, 2026 — do not weaken these):
// - There are NO preparation tiers to pick. Every goal carries ONE
//   flat Prepared With You price from its checklist template
//   (prepFeeUsd: $250 per form; the Family Adjustment Bundle is
//   $999). The speed is never pre-selected: the client must tap a
//   speed before any total is shown.
// - Speed fees (src/lib/intakeCalculator.ts SPEED_OPTIONS):
//   Standard + $0, Rush + $199, Express + $499. Speed is PACKET
//   PREPARATION TIME, NOT USCIS processing time.
// - Government fees are shown on their own lines with LOCKED or
//   TO BE CONFIRMED labels, never combined with the prep fee, and
//   every total carries: "Government fees change. Confirm the
//   current fee at uscis.gov/fees before you pay."
// - Review is $150/form (a human always checks) — see
//   src/lib/serviceTiers.ts.
"use client";

import { useMemo, useState } from "react";
import {
  FORM_CHECKLIST_TEMPLATES,
  type FormChecklistTemplate,
} from "@/lib/formChecklists";
import {
  GOV_FEE_DISCLAIMER,
  SPEED_OPTIONS,
  formatDollars,
  type SpeedId,
} from "@/lib/intakeCalculator";
import {
  INTAKE_SERVICE_OPTIONS,
  type IntakeServiceOption,
} from "@/lib/dynamicIntakeSchemas";

function dollars(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

export default function SmartIntakeCalculator() {
  const [goalId, setGoalId] = useState<string | null>(null);
  const [speed, setSpeed] = useState<SpeedId | null>(null);
  const [serviceOption, setServiceOption] =
    useState<IntakeServiceOption>("preparer");

  const goal: FormChecklistTemplate | null = useMemo(
    () => FORM_CHECKLIST_TEMPLATES.find((t) => t.id === goalId) ?? null,
    [goalId]
  );

  const pickGoal = (id: string) => {
    setGoalId(id);
    // Nothing carries over between goals: speed starts untapped.
    setSpeed(null);
  };

  const speedOption = speed ? SPEED_OPTIONS.find((s) => s.id === speed) ?? null : null;
  const speedFeeUsd = speedOption ? speedOption.feeCents / 100 : null;

  const prepTotal =
    goal && goal.prepFeeUsd !== null && speedFeeUsd !== null
      ? goal.prepFeeUsd + speedFeeUsd
      : null;

  return (
    <section
      aria-labelledby="smart-intake-calculator-heading"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 id="smart-intake-calculator-heading" className="text-base font-semibold">
        Smart Intake Calculator
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        Compare the flat preparation price and the government fees before
        you choose. The preparation fee and the government fee are always
        separate — never combined into one price.
      </p>

      {/* Question 1 — goal */}
      <h3 className="mt-4 text-sm font-semibold">
        Question 1 — What immigration goal are you applying for?
      </h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {FORM_CHECKLIST_TEMPLATES.map((template) => {
          const selected = goalId === template.id;
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => pickGoal(template.id)}
              aria-pressed={selected}
              className={`rounded border p-3 text-left text-sm ${
                selected
                  ? "border-blue-600 bg-blue-50"
                  : "border-slate-200 bg-slate-50"
              }`}
            >
              <span className="font-medium">{template.name}</span>
              <span className="block text-xs text-slate-600">
                {template.formsIncluded.join(", ")}
                {template.prepFeeUsd !== null
                  ? ` · Prep ${dollars(template.prepFeeUsd)} flat`
                  : " · Prep fee TO BE CONFIRMED"}
              </span>
            </button>
          );
        })}
      </div>

      {goal && (
        <div className="mt-4">
          <p className="text-sm text-slate-600">{goal.summary}</p>

          {/* Service option — all four, on every goal */}
          <h3 className="mt-4 text-sm font-semibold">
            Who helps you? (All four options — pick one)
          </h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {INTAKE_SERVICE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setServiceOption(option.id)}
                aria-pressed={serviceOption === option.id}
                title={option.note}
                className={`rounded border px-3 py-1.5 text-xs font-semibold ${
                  serviceOption === option.id
                    ? "border-blue-600 bg-blue-50"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Review is $150 per form and a human always checks it. Only an
            attorney gives legal advice.
          </p>

          {/* Flat prep price — one price, nothing to pick */}
          <h3 className="mt-4 text-sm font-semibold">
            Preparation price — one flat price (Prepared With You)
          </h3>
          {goal.prepFeeUsd !== null ? (
            <p className="mt-2 text-sm">
              <span className="font-semibold">{dollars(goal.prepFeeUsd)}</span>{" "}
              flat for this goal. {goal.prepFeeNote}
            </p>
          ) : (
            <p className="mt-2 text-sm text-amber-700">
              No locked prep fee for this goal — TO BE CONFIRMED. Do not
              quote a price until it is confirmed.
            </p>
          )}

          {/* Speed — never pre-selected */}
          {goal.prepFeeUsd !== null && (
            <>
              <h3 className="mt-4 text-sm font-semibold">
                Tap a preparation speed (packet preparation time — NOT USCIS
                processing time)
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {SPEED_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSpeed(option.id)}
                    aria-pressed={speed === option.id}
                    title={option.note}
                    className={`rounded border px-3 py-2 text-sm font-semibold ${
                      speed === option.id
                        ? "border-blue-600 bg-blue-50"
                        : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    {option.label} — {option.dayRange}
                    {option.feeCents > 0
                      ? ` +${formatDollars(option.feeCents)}`
                      : " +$0"}
                  </button>
                ))}
              </div>
              {!speed && (
                <p className="mt-1 text-xs text-slate-500">
                  Tap a speed above — the prep total needs a speed.
                </p>
              )}
            </>
          )}

          {/* Totals */}
          {prepTotal !== null && speedOption && (
            <div className="mt-4 rounded border border-slate-200 p-3">
              <h3 className="text-sm font-semibold">
                Your estimate — {goal.name}
              </h3>
              <dl className="mt-2 space-y-1 text-sm">
                <div className="flex justify-between gap-2">
                  <dt>
                    Preparation fee (Prepared With You — flat
                    {` + ${speedOption.label} preparation`})
                  </dt>
                  <dd className="font-semibold">{dollars(prepTotal)}</dd>
                </div>
                {speedFeeUsd !== null && speedFeeUsd > 0 && (
                  <div className="flex justify-between gap-2 text-xs text-slate-600">
                    <dt>
                      of which: speed fee ({speedOption.label} — packet
                      preparation time, NOT USCIS processing)
                    </dt>
                    <dd>{dollars(speedFeeUsd)}</dd>
                  </div>
                )}
              </dl>
              <h4 className="mt-3 text-sm font-semibold">
                Government fees — separate from the preparation fee
              </h4>
              <ul className="mt-1 space-y-1 text-sm">
                {goal.govFees.map((fee) => {
                  const amount =
                    fee.amountCents !== null
                      ? dollars(fee.amountCents / 100)
                      : "TO BE CONFIRMED";
                  return (
                    <li key={fee.label} className="flex flex-wrap justify-between gap-2">
                      <span>
                        {fee.label}
                        {fee.appliesOnly ? ` (${fee.appliesOnly})` : ""}
                      </span>
                      <span className="font-semibold">
                        {amount} — {fee.locked ? "LOCKED" : "TO BE CONFIRMED"}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-slate-600">{goal.govTotalNote}</p>
              <p className="mt-2 text-xs font-semibold text-slate-700">
                {GOV_FEE_DISCLAIMER}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Help:{" "}
                {INTAKE_SERVICE_OPTIONS.find((o) => o.id === serviceOption)?.label}
                . Preparation fee shown is the flat Prepared With You price
                {` with ${speedOption.label} preparation`}
                . Government fees are paid to the government, not to us.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
