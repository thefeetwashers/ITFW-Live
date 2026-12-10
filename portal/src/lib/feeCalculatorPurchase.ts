// Fee Calculator + cart purchase — form → intake-goal mapping
// (Dec 3, 2026).
//
// The public Fee Calculator (#view-feecalc) and the cart let a
// visitor pick ONE form + tier. The intake engine is goal-based
// (src/lib/intakeCalculator.ts), so this lib maps a picked form to
// the goal whose prep items are exactly that form — or, for the
// bundle, the Family Adjustment Bundle goal. NOTHING here invents
// a price: every price is re-derived from the locked tables
// (SINGLE_FORM_TIER_PRICES / FAMILY_ADJUSTMENT_BUNDLE) and the
// intake engine re-validates the whole order server-side before
// anything is created.
//
// Buyable online (a goal exists for the form):
//   N-400, I-90, I-765, I-589, I-131, I-751, I-539, I-129F —
//   single-form goals, one prep item each.
//   I-821 — TPS goal, TWO prep items (I-821 + I-765): the buy
//   page asks for the I-765 tier too (nothing pre-selected).
//   BUNDLE — Family Adjustment Bundle goal (inside the US).
//
// NOT buyable online (no goal exists for the form alone):
//   I-130 / I-485 / I-864 — bundle forms. They are bought as the
//   Family Adjustment Bundle, or priced one by one in the guided
//   intake. The buy page says so plainly and offers the bundle.
//   I-730 — flat $299, no intake goal. Arranged with the office.
//   Quoted forms, DIY, Review, RFE responses — not intake
//   orders either. The buy page lists them with an honest note
//   (DIY $25 / Review $75 are paid from the case page after the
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
  type TierId,
  type TierSelection,
} from "./intakeCalculator";
import { FAMILY_ADJUSTMENT_BUNDLE } from "./bundles";
import { SINGLE_FORM_TIER_PRICES } from "./serviceTiers";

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
  tier: TierId | null;
}

/** Form code → the intake goal that orders exactly that form.
 *  `companionForm` is a second prep item the goal requires
 *  (TPS: I-821 + I-765) — its tier is collected on the buy page. */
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

export const TIER_LABELS: Record<TierId, string> = {
  basic: "Basic",
  standard: "Standard",
  premium: "Premium",
};

function isTierId(v: string): v is TierId {
  return v === "basic" || v === "standard" || v === "premium";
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
 * Format: "<kind>:<form>:<tier>" — e.g. "form:I-485:standard",
 * "bundle:BUNDLE:premium", "diy:I-765:", "review:BUNDLE:",
 * "rfe::", "human-review::", "quoted:I-601:". Form is a code,
 * "BUNDLE", or empty; tier is basic|standard|premium or empty.
 * Returns null for anything malformed — the buy page drops it
 * and says so, never trusts it.
 */
export function parseBuyItem(raw: unknown): BuyItem | null {
  if (typeof raw !== "string") return null;
  const parts = raw.split(":");
  if (parts.length !== 3) return null;
  const [kindRaw, formRaw, tierRaw] = parts.map((p) => p.trim());
  if (!isBuyItemKind(kindRaw)) return null;
  const form = formRaw ? formRaw.toUpperCase() : null;
  const tier = tierRaw ? tierRaw.toLowerCase() : null;
  if (tier !== null && !isTierId(tier)) return null;
  if (kindRaw === "form" || kindRaw === "bundle") {
    if (!form || !tier) return null;
  }
  return { kind: kindRaw, form, tier: tier as TierId | null };
}

/** Encode one BuyItem back to its query value (round-trip). */
export function encodeBuyItem(item: BuyItem): string {
  return `${item.kind}:${item.form ?? ""}:${item.tier ?? ""}`;
}

/**
 * Locked prep price in DOLLARS for a service item, from the
 * locked tables — never from the URL, never from the browser.
 * Returns null for anything without a locked price (DIY /
 * Review / RFE / quoted / unpriced forms).
 */
export function buyItemPrepPriceDollars(item: BuyItem): number | null {
  if (item.kind === "bundle") {
    if (!item.tier) return null;
    return FAMILY_ADJUSTMENT_BUNDLE.price[item.tier];
  }
  if (item.kind === "form" && item.form && item.tier) {
    const prices = SINGLE_FORM_TIER_PRICES[item.form];
    return prices ? prices[item.tier] : null;
  }
  return null;
}

/** True when the item can be bought through the intake engine. */
export function isBuyableServiceItem(item: BuyItem): boolean {
  if (item.kind !== "form" && item.kind !== "bundle") return false;
  if (!item.form || !item.tier) return false;
  return item.form in FEE_CALCULATOR_GOAL_FOR_FORM;
}

export interface BuyOrderMapping {
  goal: IntakeGoal;
  beneficiaryLocation: BeneficiaryLocation | null;
  tierSelections: TierSelection[];
}

/**
 * Map one picked service to the intake order it becomes.
 * Throws a plain Error (no creation, no charge) when the form
 * has no online purchase — the message is the honest next step.
 *
 * Bundle subset (Dec 4, 2026): when `bundleSelectedForms` names
 * fewer than all 7 family-bundle forms, the tierSelections become
 * one per selected form (all at the same tier) so the order is
 * priced form-by-form; all 7 (or no selection) keeps the single
 * bundle key at the locked bundle price.
 */
export function resolveBuyItemOrder(args: {
  form: string;
  tier: TierId;
  companionTier?: TierId | null;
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
  if (form === "BUNDLE" && Array.isArray(args.bundleSelectedForms) && args.bundleSelectedForms.length > 0) {
    const wanted = args.bundleSelectedForms.map((c) => c.toUpperCase());
    const selected = FAMILY_ADJUSTMENT_BUNDLE.forms.filter((c) => wanted.includes(c));
    if (selected.length > 0 && selected.length < FAMILY_ADJUSTMENT_BUNDLE.forms.length) {
      return {
        goal: mapping.goal,
        beneficiaryLocation: mapping.goal === "family" ? "inside_us" : null,
        tierSelections: selected.map((code) => ({ key: code, tier: args.tier })),
      };
    }
  }
  const tierSelections: TierSelection[] = [
    {
      key: form === "BUNDLE" ? "family-adjustment-bundle" : form,
      tier: args.tier,
    },
  ];
  if (mapping.companionForm) {
    if (!args.companionTier) {
      throw new Error(
        `TPS includes a work permit (Form I-765) — choose its tier too before paying. Nothing was created and nothing was charged.`
      );
    }
    tierSelections.push({ key: mapping.companionForm, tier: args.companionTier });
  }
  return {
    goal: mapping.goal,
    beneficiaryLocation: mapping.goal === "family" ? "inside_us" : null,
    tierSelections,
  };
}
