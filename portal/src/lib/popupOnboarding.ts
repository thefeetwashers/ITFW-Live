// Popup onboarding — price resolution (Dec 3, 2026).
//
// Pure functions the popup route uses to turn a validated intake
// selection into locked Stripe Price(s). No Stripe call, no DB
// call, no client-supplied amounts: every price comes from the
// 132 locked map (src/lib/stripePrices.ts) and every total is
// re-derived server-side from the locked intake tables.
//
// Resolution rules:
//   * Single prep item → one price: the Family Adjustment Bundle
//     resolves to bundle_<tier>; any other prep item resolves to
//     formTierPriceKey(form code, tier), e.g. i-130_standard.
//   * TPS (two prep items, I-821 + I-765) → items
//     [i-821_<tier>, i-765_<tier>] (each item keeps its own
//     picked tier), Pay in Full only.
//   * Speed fee (Rush +$199 / Express +$399, locked) is charged
//     as its own locked Price (speed_rush / speed_express) on a
//     Pay-in-Full checkout, so the charged total always equals
//     the order's prep total. Standard (+$0) has no Price.
//   * Pay in 3: single one-time price only. The charged amount is
//     Instalment 1 of the PREP TOTAL (tier + speed), not of the
//     tier price alone — the shared checkout lib splits from
//     `installmentBaseCents` (see lib/checkoutSession.ts).
//   * Monthly 6 / 12: ONLY the Family Adjustment Bundle has
//     locked monthly Prices (bundle_monthly_<tier>_<cycles>).
//     A single form has no monthly Stripe Price, so a monthly
//     plan for any other goal is refused with a plain 400 —
//     never a guessed price, never a silent fallback to full.
//   * Multi-item (TPS) with any plan other than Pay in Full →
//     400: "Pay in 3 and Monthly apply to one service at a time".
//
// additionalForms (follow-ups, never charged): a code is valid
// when it is a SINGLE_FORM_TIER_PRICES key (I-130, I-485, I-821,
// I-765, N-400, I-589, I-90, I-864, I-131, I-751, I-539, I-129F)
// or a Family Adjustment Bundle form (I-130, I-485, I-130A,
// I-864, I-765, I-131, I-693). Unknown codes → rejected.
// Codes already in the order are dropped — they are ordered
// already, not follow-ups.
import { FAMILY_ADJUSTMENT_BUNDLE } from "./bundles";
import { SINGLE_FORM_TIER_PRICES } from "./serviceTiers";
import {
  formTierPriceKey,
  getLockedPriceByKey,
  type LockedStripePrice,
} from "./stripePrices";
import {
  ownPriceCentsForKey,
  sanitizeOwnPrices,
  type OwnPriceMap,
} from "./professionalPricing";
import type {
  IntakeDetermination,
  PaymentPlanType,
  TierSelection,
} from "./intakeCalculator";
import type { CheckoutPlan } from "./checkoutSession";

/** Error with an HTTP status the popup route returns as-is.
 *  400 = the visitor's selection cannot be charged this way;
 *  500 = a locked price is missing server-side (never the
 *  visitor's fault, never charged). */
export class PopupPriceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Form codes a visitor may name as an additional form
 *  (follow-up only, never charged). */
export const POPUP_ADDITIONAL_FORM_CODES: readonly string[] = [
  ...Object.keys(SINGLE_FORM_TIER_PRICES),
  ...FAMILY_ADJUSTMENT_BUNDLE.forms,
];

/**
 * Validate + dedupe additional form codes. Unknown codes throw
 * PopupPriceError(400). Codes already in the order are dropped
 * (they are ordered already, not follow-ups).
 */
export function validateAdditionalFormCodes(
  codes: unknown,
  orderedForms: readonly string[]
): string[] {
  if (codes === undefined || codes === null) return [];
  if (!Array.isArray(codes)) {
    throw new PopupPriceError(400, "additionalForms must be a list of form codes.");
  }
  const known = new Set(POPUP_ADDITIONAL_FORM_CODES);
  const ordered = new Set(orderedForms);
  const out: string[] = [];
  for (const raw of codes) {
    const code = typeof raw === "string" ? raw.trim() : "";
    if (!code) continue;
    if (!known.has(code)) {
      throw new PopupPriceError(
        400,
        `Unknown additional form "${code}" — it is not one of the forms this office prepares. Nothing was created and nothing was charged.`
      );
    }
    if (ordered.has(code)) continue;
    if (!out.includes(code)) out.push(code);
  }
  return out;
}

export interface PopupCustomPrice {
  /** Prep-item key (uppercase form code, e.g. "I-130"). */
  key: string;
  /** Stripe product name for the custom line item — the form +
   *  tier + "professional's price", so the receipt shows whose
   *  price it is. Never the platform's locked price. */
  label: string;
  /** The professional's set price, integer cents. */
  amountCents: number;
}

export interface PopupPriceResolution {
  /** Locked Prices to charge (1 for a single item, 2–3 for TPS
   *  Pay in Full, 1 bundle-monthly for Monthly). */
  prices: LockedStripePrice[];
  /** Professional's own prices to charge as custom Stripe line
   *  items (inline price_data, no locked Price). Empty when every
   *  item is locked — the founder's resolutions always land here.
   *  Pay in 3 carries none: the instalment is split from
   *  installmentBaseCents (own-aware) and the locked Price is
   *  only its label. */
  customPrices: PopupCustomPrice[];
  /** Checkout plan (full / installments_3 / monthly_6 / monthly_12). */
  plan: CheckoutPlan;
  /** Pay-in-3 only: the prep total (tier + speed) the first
   *  instalment is split from. */
  installmentBaseCents?: number;
}

function lockedPriceOrThrow(key: string): LockedStripePrice {
  const price = getLockedPriceByKey(key);
  if (!price) {
    throw new PopupPriceError(
      500,
      `No locked Stripe Price exists for "${key}" — the price list is incomplete, so nothing was charged. Please call the office at (772) 971-6129.`
    );
  }
  return price;
}

function tierPriceKeyForPrepItem(key: string, tier: "basic" | "standard" | "premium"): string {
  if (key === "family-adjustment-bundle") return `bundle_${tier}`;
  return formTierPriceKey(key, tier);
}

/**
 * Resolve a validated intake selection to locked Stripe Prices.
 * Throws PopupPriceError(400) when the selection cannot be
 * charged this way, PopupPriceError(500) when a locked price is
 * missing. The charged total always equals prepTotalCents:
 * for Pay in Full the item amounts sum to it (checked here);
 * for Pay in 3 the base is it; for Monthly the first monthly
 * charge is the locked monthly amount (Standard drifts by
 * -2c/+4c vs the bundle total — the founder's exact monthly
 * amounts, documented in lib/stripePrices.ts).
 */
export function resolvePopupPrices(args: {
  determination: IntakeDetermination;
  tierSelections: TierSelection[];
  paymentPlan: PaymentPlanType;
  speed: "standard" | "rush" | "express";
  prepTotalCents: number;
  /** Professional pricing (Dec 4, 2026): the provider's own
   *  per-form prices, in cents, keyed by prep-item key. Absent =
   *  locked prices everywhere. The map must be the SAME map
   *  computePrepTotal used, so the sum check below holds. */
  ownPrices?: OwnPriceMap | null;
}): PopupPriceResolution {
  const { determination, tierSelections, paymentPlan, speed, prepTotalCents } = args;
  const own = sanitizeOwnPrices(args.ownPrices ?? null);
  const items = determination.prepItems;

  const tierFor = (key: string): "basic" | "standard" | "premium" => {
    const pick = tierSelections.find((s) => s.key === key);
    if (!pick) {
      throw new PopupPriceError(
        400,
        `Choose a tier for ${key} before paying. Nothing was created and nothing was charged.`
      );
    }
    return pick.tier;
  };

  const checkoutPlan: CheckoutPlan =
    paymentPlan === "full_upfront"
      ? "full"
      : paymentPlan === "installments_3"
        ? "installments_3"
        : paymentPlan === "monthly_6"
          ? "monthly_6"
          : "monthly_12";

  // Monthly 6 / 12: only the Family Adjustment Bundle has locked
  // monthly Prices. A single form has none — refuse plainly.
  if (checkoutPlan === "monthly_6" || checkoutPlan === "monthly_12") {
    if (items.length !== 1 || items[0].key !== "family-adjustment-bundle") {
      throw new PopupPriceError(
        400,
        "Monthly payments (6 or 12 months) are only available for the Family Adjustment Bundle — no monthly price exists for a single form. Choose Pay in Full or Pay in 3, or call the office at (772) 971-6129 about a manual monthly plan. Nothing was created and nothing was charged."
      );
    }
    // FIX (Dec 3, 2026 — review): the locked monthly Prices are
    // the bundle tier price split across 6/12 payments — they do
    // NOT include the Rush (+$199) / Express (+$399) speed fee,
    // and no locked monthly speed Price exists. Charging monthly
    // with a speed fee would collect the bundle total only and
    // leave the $199/$399 sitting unpaid on the invoices while
    // the webhook marked invoice 1 paid. Monthly is therefore
    // Standard speed only; Rush / Express must use Pay in Full
    // or Pay in 3 (both include the speed fee in the charge).
    if (speed !== "standard") {
      throw new PopupPriceError(
        400,
        "Monthly payments are only available at Standard speed — the Rush / Express fee cannot be split across monthly payments. Choose Standard speed, or Pay in Full / Pay in 3 for Rush or Express. Nothing was created and nothing was charged."
      );
    }
    const cycles = checkoutPlan === "monthly_6" ? 6 : 12;
    const price = lockedPriceOrThrow(
      `bundle_monthly_${tierFor("family-adjustment-bundle")}_${cycles}`
    );
    return { prices: [price], customPrices: [], plan: checkoutPlan };
  }

  // Pay in 3: one service at a time (TPS has two prep items).
  if (checkoutPlan === "installments_3") {
    // Bundle subset (Dec 4, 2026): several per-form prep items,
    // but ONE service — the family bundle bought in part. The
    // representative Price is the bundle tier Price (its label is
    // the bundle name); the AMOUNT is the subset total via
    // installmentBaseCents, never the bundle price.
    if (determination.isBundleSubset) {
      const price = lockedPriceOrThrow(`bundle_${tierFor(items[0].key)}`);
      return { prices: [price], customPrices: [], plan: checkoutPlan, installmentBaseCents: prepTotalCents };
    }
    if (items.length !== 1) {
      throw new PopupPriceError(
        400,
        "Pay in 3 and Monthly apply to one service at a time — this selection has more than one service. Choose Pay in Full, or pay for one service at a time. Nothing was created and nothing was charged."
      );
    }
    const price = lockedPriceOrThrow(
      tierPriceKeyForPrepItem(items[0].key, tierFor(items[0].key))
    );
    return { prices: [price], customPrices: [], plan: checkoutPlan, installmentBaseCents: prepTotalCents };
  }

  // Pay in Full: every prep item + the speed fee (when not Standard).
  // A prep item with the professional's OWN price is charged as a
  // custom line item (its label says so) instead of the locked
  // Price — the locked Price is never charged alongside it.
  // $0 prep items (I-130A — free with I-130; I-693 — the doctor
  // charges separately) have no locked Price and contribute $0, so
  // they add no line item. Any other item without a locked Price
  // is a price-list gap and still throws.
  const customPrices: PopupCustomPrice[] = [];
  const prices = items.flatMap((item) => {
    const ownCents = ownPriceCentsForKey(own, item.key);
    if (ownCents !== null) {
      const tier = tierFor(item.key);
      const tierLabel = tier.charAt(0).toUpperCase() + tier.slice(1);
      customPrices.push({
        key: item.key,
        label: `${item.key} — ${tierLabel} — professional's price`,
        amountCents: ownCents,
      });
      return [];
    }
    const key = tierPriceKeyForPrepItem(item.key, tierFor(item.key));
    const price = getLockedPriceByKey(key);
    if (price) return [price];
    const zero =
      item.tierPrices &&
      item.tierPrices.basic === 0 &&
      item.tierPrices.standard === 0 &&
      item.tierPrices.premium === 0;
    if (zero) return [];
    return [lockedPriceOrThrow(key)];
  });
  if (speed === "rush") prices.push(lockedPriceOrThrow("speed_rush"));
  if (speed === "express") prices.push(lockedPriceOrThrow("speed_express"));
  const sumCents =
    prices.reduce((sum, p) => sum + p.amountCents, 0) +
    customPrices.reduce((sum, c) => sum + c.amountCents, 0);
  if (sumCents !== prepTotalCents) {
    throw new PopupPriceError(
      500,
      `The prices for this selection add up to ${sumCents} cents but the order total is ${prepTotalCents} cents — the amounts do not match, so nothing was charged. Please call the office at (772) 971-6129.`
    );
  }
  return { prices, customPrices, plan: "full" };
}
