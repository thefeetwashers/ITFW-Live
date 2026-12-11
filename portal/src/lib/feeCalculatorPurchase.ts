// Fee Calculator + cart purchase — form → intake-goal mapping
// (Dec 3, 2026; FLAT MODEL Dec 10, 2026).
//
// The public Fee Calculator (#view-feecalc) and the cart let a
// visitor pick ONE form. The intake engine is goal-based
// (src/lib/intakeCalculator.ts), so this lib maps a picked form to
// the goal whose prep items are exactly that form — or, for the
// bundle, the Family Adjustment Bundle goal. NOTHING here invents
// a price: in the flat model every form is $250 (Prepared With You, one
// price per form) and the Family Adjustment Bundle is one price,
// $999 (FAMILY_ADJUSTMENT_BUNDLE.priceCents). There are NO tiers.
// The intake engine re-validates the whole order server-side
// before anything is created.
//
// Buyable online (a goal exists for the form):
//   N-400, I-90, I-765, I-589, I-131, I-751, I-539, I-129F —
//   single-form goals, one prep item each.
//   I-821 — TPS goal, TWO prep items (I-821 + I-765), both priced
//   flat by the intake engine — no companion pick is needed.
//   BUNDLE — Family Adjustment Bundle goal (inside the US).
//
// NOT buyable online (no goal exists for the form alone):
//   I-130 / I-485 / I-864 — bundle forms. They are bought as the
//   Family Adjustment Bundle, or priced one by one in the guided
//   intake. The buy page says so plainly and offers the bundle.
//   I-730 — no intake goal. Arranged with the office.
//   Quoted forms, DIY, Review, RFE responses — not intake
//   orders either. The buy page lists them with an honest note
//   (DIY $25 / Review $150 are paid from the case page after the
//   case is created; RFE responses are priced after the
//   preparer reads the notice).
//
// The buy page submits ONE service item per request, so each
// purchase creates exactly ONE case + ONE order + ONE invoice
// set through the shared createIntakeOrder() — the same code
// path as the popup onboarding and the guided intake. A cart
// with several services is bought one service at a time; the
// other items stay listed on the buy page with their own Buy
// buttons. No multi-service order is invented.
import {
  type BeneficiaryLocation,
  type IntakeGoal,
} from "./intakeCalculator";
import { FAMILY_ADJUSTMENT_BUNDLE } from "./bundles";

/** Flat Prepared With You price per form, dollars (Dec 10, 2026). */
export const FLAT_FORM_PRICE_DOLLARS = 250;

/** Kinds of cart / Fee Calculator selections the buy page carries. */
export type BuyItemKind =
  | "form"
  | "bundle"
  | "diy"
  | "review"
  | "rfe"
  | "human-review"
  | "quoted";

export interface BuyItem {
  kind: BuyItemKind;
  /** Form code, or "BUNDLE" for the Family Adjustment Bundle,
   *  or null when the item has no form (RFE / Human Review). */
  form: string | null;
}

/** Form code → the intake goal that orders exactly that form.
 *  `companionForm` is a second prep item the goal includes
 *  (TPS: I-821 + I-765) — it is priced flat with the goal, no
 *  separate pick is collected on the buy page. */
export const FEE_CALCULATOR_GOAL_FOR_FORM: Record<
  string,
  { goal: IntakeGoal; companionForm?: string }
> = {
  "N-400": { goal: "citizenship" },
  "I-90": { goal: "renewal" },
  "I-765": { goal: "work_permit" },
  "I-589": { goal: "asylum" },
  "I-131": { goal: "travel_document" },
  "I-751": { goal: "remove_conditions" },
  "I-539": { goal: "extend_change_status" },
  "I-129F": { goal: "fiance_visa" },
  "I-821": { goal: "tps", companionForm: "I-765" },
  BUNDLE: { goal: "family" },
};

/** Plain next step for a form with no online purchase. Shown on
 *  the buy page — never a dead end, never a fake buy button. */
export const FEE_CALCULATOR_UNBUYABLE: Record<string, string> = {
  "I-130":
    "This form is part of the Family Adjustment Bundle — buy the bundle below, or start the guided intake and your preparer will price the single form for you.",
  "I-485":
    "This form is part of the Family Adjustment Bundle — buy the bundle below, or start the guided intake and your preparer will price the single form for you.",
  "I-864":
    "This form is part of the Family Adjustment Bundle — buy the bundle below, or start the guided intake and your preparer will price the single form for you.",
  "I-730":
    "I-730 has no online purchase yet — text or call the office at (772) 971-6129 and we will arrange it for you.",
};

/**
 * The honest next step for any form with no online purchase —
 * the map entry when one exists, otherwise the generic guided-
 * intake step. Every priced form the cart can carry gets a real
 * next step on the buy page (I-129, I-140, I-360, I-821D and
 * the rest have locked prices but no single-form intake goal,
 * so they are priced one by one in the guided intake — never
 * left with a blank note and no way forward).
 */
export function unbuyableNoteForForm(form: string): string {
  return (
    FEE_CALCULATOR_UNBUYABLE[form.toUpperCase()] ??
    `Form ${form.toUpperCase()} is not bought online yet — start the guided intake and your preparer will price it for you, or text or call the office at (772) 971-6129.`
  );
}

function isBuyItemKind(v: string): v is BuyItemKind {
  return (
    v === "form" ||
    v === "bundle" ||
    v === "diy" ||
    v === "review" ||
    v === "rfe" ||
    v === "human-review" ||
    v === "quoted"
  );
}

/**
 * Parse one buy-page `item` query value.
 * Format: "<kind>:<form>" — e.g. "form:I-485", "bundle:BUNDLE",
 * "diy:I-765", "rfe:". Form is a code, "BUNDLE", or empty.
 * LEGACY: old cart links carry a third segment (the retired tier
 * pick, "<kind>:<form>:<tier>") — it is accepted and IGNORED,
 * never priced from. Returns null for anything malformed — the
 * buy page drops it and says so, never trusts it.
 */
export function parseBuyItem(raw: unknown): BuyItem | null {
  if (typeof raw !== "string") return null;
  const parts = raw.split(":");
  if (parts.length !== 2 && parts.length !== 3) return null;
  const [kindRaw, formRaw] = parts.map((p) => p.trim());
  if (!isBuyItemKind(kindRaw)) return null;
  const form = formRaw ? formRaw.toUpperCase() : null;
  if (kindRaw === "form" || kindRaw === "bundle") {
    if (!form) return null;
  }
  return { kind: kindRaw, form };
}

/** Encode one BuyItem back to its query value (round-trip). The
 *  trailing empty segment keeps the legacy 3-part shape old
 *  links and parsers expect. */
export function encodeBuyItem(item: BuyItem): string {
  return `${item.kind}:${item.form ?? ""}:`;
}

/**
 * Flat prep price in DOLLARS for a service item, from the locked
 * flat model — never from the URL, never from the browser.
 * Returns null for anything without a locked price (DIY /
 * Review / RFE / quoted / unpriced forms).
 */
export function buyItemPrepPriceDollars(item: BuyItem): number | null {
  if (item.kind === "bundle") {
    return FAMILY_ADJUSTMENT_BUNDLE.priceCents / 100;
  }
  if (item.kind === "form" && item.form) {
    const mapping = FEE_CALCULATOR_GOAL_FOR_FORM[item.form];
    if (!mapping) return null;
    // One flat $250 per prep item in the goal (TPS has two:
    // I-821 + its I-765 companion).
    return mapping.companionForm ? FLAT_FORM_PRICE_DOLLARS * 2 : FLAT_FORM_PRICE_DOLLARS;
  }
  return null;
}

/** True when the item can be bought through the intake engine. */
export function isBuyableServiceItem(item: BuyItem): boolean {
  if (item.kind !== "form" && item.kind !== "bundle") return false;
  if (!item.form) return false;
  return item.form in FEE_CALCULATOR_GOAL_FOR_FORM;
}

export interface BuyOrderMapping {
  goal: IntakeGoal;
  beneficiaryLocation: BeneficiaryLocation | null;
  /** Family-bundle subset passthrough (buy page, Dec 4, 2026):
   *  the forms the client picked from the cheatsheet, or null
   *  for the whole bundle. validateIntakeOrder prices a subset
   *  form-by-form at the flat $250 per billable form. */
  bundleSelectedForms: string[] | null;
}

/**
 * Map one picked service to the intake order it becomes.
 * Throws a plain Error (no creation, no charge) when the form
 * has no online purchase — the message is the honest next step.
 * No tiers: the order's prices are derived server-side from the
 * goal's determination by validateIntakeOrder.
 */
export function resolveBuyItemOrder(args: {
  form: string;
  bundleSelectedForms?: string[] | null;
}): BuyOrderMapping {
  const form = args.form.toUpperCase();
  const mapping = FEE_CALCULATOR_GOAL_FOR_FORM[form];
  if (!mapping) {
    throw new Error(
      FEE_CALCULATOR_UNBUYABLE[form] ??
        `Form ${form} cannot be bought online yet — text or call the office at (772) 971-6129 and we will arrange it for you.`
    );
  }
  return {
    goal: mapping.goal,
    beneficiaryLocation: mapping.goal === "family" ? "inside_us" : null,
    bundleSelectedForms:
      form === "BUNDLE" && Array.isArray(args.bundleSelectedForms) && args.bundleSelectedForms.length > 0
        ? args.bundleSelectedForms
        : null,
  };
}
