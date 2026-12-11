// Popup onboarding — price resolution (Dec 3, 2026; FLAT MODEL
// restructure Dec 10, 2026).
//
// Pure functions the popup route uses to turn a validated intake
// selection into locked Stripe Price(s). No Stripe call, no DB
// call, no client-supplied amounts: every price comes from the
// locked map (src/lib/stripePrices.ts) and every total is
// re-derived server-side from the locked intake tables.
//
// FLAT MODEL — there are no Basic / Standard / Premium tiers and
// no tier selections. A legacy `tierSelections` field in a request
// is accepted and IGNORED — it is never priced from. Resolution
// rules:
//   * Every prep item resolves to the ONE shared Prepared With You Price
//     (we_file_it_form, $250 per form; the form code travels in
//     the Checkout metadata). An item with its own locked flat
//     Price (e.g. AR-11 $19.70) resolves to that Price instead, and
//     AR-11 resolves to the ar11 Price ($19.70).
//   * The Family Adjustment Bundle (all 7 forms) resolves to the
//     one bundle_family Price ($999) — Pay in Full ONLY.
//   * A bundle SUBSET is priced form by form at $250 per billable
//     form (I-130A / I-693 contribute $0 and add no line item).
//   * Speed fee (Rush +$199 / Express +$499, locked) is charged
//     as its own locked Price (speed_rush / speed_express) on a
//     Pay-in-Full checkout, so the charged total always equals
//     the order's prep total. Standard (+$0) has no Price.
//   * Pay in 3: single one-time service only. The charged amount
//     is Instalment 1 of the PREP TOTAL (flat price + speed), not
//     of the form price alone — the shared checkout lib splits
//     from `installmentBaseCents` (see lib/checkoutSession.ts).
//     Bundles never take Pay in 3.
//   * Monthly 6 / 12 are RETIRED — any monthly plan value is
//     refused with a plain 400, never a guessed price, never a
//     silent fallback to full.
//   * Multi-item selections (TPS: I-821 + I-765) with any plan
//     other than Pay in Full → 400: "Pay in 3 applies to one
//     service at a time".
//
// additionalForms (follow-ups, never charged): a code is valid
// when it is a known single form (the serviceTiers template map:
// I-130, I-485, I-821, I-765, N-400, I-589, I-90, I-864, I-131,
// I-751, I-539, I-129F) or a Family Adjustment Bundle form
// (I-130, I-485, I-130A, I-864, I-765, I-131, I-693). Unknown
// codes → rejected. Codes already in the order are dropped —
// they are ordered already, not follow-ups.
import { FAMILY_ADJUSTMENT_BUNDLE } from "./bundles";
import { TEMPLATE_ID_FOR_FORM } from "./serviceTiers";
import {
  getLockedPriceByKey,
  weFileItPriceKey,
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
  PrepItem,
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
export const POPUP_ADDITIONAL_FORM_CODES: readonly string[] = Array.from(
  new Set([
    ...Object.keys(TEMPLATE_ID_FOR_FORM).filter(
      (k) => k !== "family-adjustment-bundle"
    ),
    ...FAMILY_ADJUSTMENT_BUNDLE.forms,
  ])
);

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
   *  "professional's price", so the receipt shows whose price
   *  it is. Never the platform's locked price. */
  label: string;
  /** The professional's set price, integer cents. */
  amountCents: number;
}

export interface PopupPriceResolution {
  /** Locked Prices to charge (1 for a single item, one per form
   *  for multi-form Pay in Full, 1 bundle Price for the bundle). */
  prices: LockedStripePrice[];
  /** Professional's own prices to charge as custom Stripe line
   *  items (inline price_data, no locked Price). Empty when every
   *  item is locked — the founder's resolutions always land here.
   *  Pay in 3 carries none: the instalment is split from
   *  installmentBaseCents (own-aware) and the locked Price is
   *  only its label. */
  customPrices: PopupCustomPrice[];
  /** Checkout plan (full / installments_3 only). */
  plan: CheckoutPlan;
  /** Pay-in-3 only: the prep total (flat price + speed) the first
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

/** The locked Price for one prep item in the flat model: the
 *  bundle Price for the full Family Bundle, the item's own locked
 *  flat Price when one exists (AR-11, I-140G), otherwise
 *  the ONE shared Prepared With You Price. A $0 item (I-130A — free with
 *  I-130; I-693 — the doctor charges separately) returns null and
 *  adds no line item. An item with NO locked price returns null
 *  only when its flat price is $0 — anything else is a price-list
 *  gap and throws 500. */
function priceForPrepItem(item: PrepItem): LockedStripePrice | null {
  if (item.key === "family-adjustment-bundle") {
    return lockedPriceOrThrow("bundle_family");
  }
  if (item.flatPriceUsd === null) {
    throw new PopupPriceError(
      500,
      `No locked Stripe Price exists for "${item.key}" — the price list is incomplete, so nothing was charged. Please call the office at (772) 971-6129.`
    );
  }
  if (item.flatPriceUsd === 0) return null;
  const cents = Math.round(item.flatPriceUsd * 100);
  // The item's own locked flat Price wins (AR-11 $19.70, I-140G…).
  const own = getLockedPriceByKey(
    item.key === "AR-11" ? "ar11" : `${item.key.toLowerCase()}_flat`
  );
  if (own && own.amountCents === cents) return own;
  const shared = lockedPriceOrThrow(weFileItPriceKey(item.key));
  if (shared.amountCents === cents) return shared;
  throw new PopupPriceError(
    500,
    `No locked Stripe Price matches the flat price for "${item.key}" — the price list is incomplete, so nothing was charged. Please call the office at (772) 971-6129.`
  );
}

/**
 * Resolve a validated intake selection to locked Stripe Prices.
 * Throws PopupPriceError(400) when the selection cannot be
 * charged this way, PopupPriceError(500) when a locked price is
 * missing. The charged total always equals prepTotalCents: for
 * Pay in Full the item amounts sum to it (checked here); for
 * Pay in 3 the split base is it.
 *
 * `tierSelections` is a LEGACY field: older clients still send
 * it. It is accepted and ignored — never priced from.
 */
export function resolvePopupPrices(args: {
  determination: IntakeDetermination;
  tierSelections?: unknown;
  paymentPlan: PaymentPlanType;
  speed: "standard" | "rush" | "express";
  prepTotalCents: number;
  /** Professional pricing (Dec 4, 2026): the provider's own
   *  per-form prices, in cents, keyed by prep-item key. Absent =
   *  locked prices everywhere. The map must be the SAME map
   *  computePrepTotal used, so the sum check below holds. */
  ownPrices?: OwnPriceMap | null;
}): PopupPriceResolution {
  const { determination, paymentPlan, speed, prepTotalCents } = args;
  const own = sanitizeOwnPrices(args.ownPrices ?? null);
  const items = determination.prepItems;
  const isFullBundle =
    items.length === 1 && items[0].key === "family-adjustment-bundle";

  if (paymentPlan === "monthly_6" || paymentPlan === "monthly_12") {
    throw new PopupPriceError(
      400,
      "Monthly payment plans are not offered — choose Pay in Full or Pay in 3. Nothing was created and nothing was charged."
    );
  }
  const checkoutPlan: CheckoutPlan =
    paymentPlan === "installments_3" ? "installments_3" : "full";

  // Bundles are Pay in Full only — no Pay in 3 on a bundle.
  if (checkoutPlan === "installments_3" && isFullBundle) {
    throw new PopupPriceError(
      400,
      "Bundles are Pay in Full only — no Pay in 3 on a bundle. Nothing was created and nothing was charged."
    );
  }

  // Pay in 3: one service at a time (TPS has two prep items). A
  // bundle subset is ONE service bought in part, so it may use
  // Pay in 3: the representative Price is the shared Prepared With You
  // Price and the AMOUNT is the subset total via
  // installmentBaseCents, never a bundle price.
  if (checkoutPlan === "installments_3") {
    if (items.length !== 1 && !determination.isBundleSubset) {
      throw new PopupPriceError(
        400,
        "Pay in 3 applies to one service at a time — this selection has more than one service. Choose Pay in Full, or pay for one service at a time. Nothing was created and nothing was charged."
      );
    }
    const representative = determination.isBundleSubset
      ? lockedPriceOrThrow(weFileItPriceKey(items[0].key))
      : priceForPrepItem(items[0]);
    if (!representative) {
      throw new PopupPriceError(
        500,
        "This selection has no chargeable price — nothing was charged. Please call the office at (772) 971-6129."
      );
    }
    return {
      prices: [representative],
      customPrices: [],
      plan: checkoutPlan,
      installmentBaseCents: prepTotalCents,
    };
  }

  // Pay in Full: every prep item + the speed fee (when not
  // Standard). A prep item with the professional's OWN price
  // (professional pricing, Dec 4, 2026) is charged as a custom
  // line item instead of the locked Price — the locked Price is
  // never charged alongside it, and the sum check below still
  // holds because computePrepTotal used the same own-price map.
  // $0 prep items add no line item. The whole-bundle prep item
  // never has an own price, so the locked bundle price stands.
  const customPrices: PopupCustomPrice[] = [];
  const prices: LockedStripePrice[] = [];
  for (const item of items) {
    const ownCents =
      item.key === "family-adjustment-bundle"
        ? null
        : ownPriceCentsForKey(own, item.key);
    if (ownCents !== null) {
      customPrices.push({
        key: item.key,
        label: `${item.key} — professional's price`,
        amountCents: ownCents,
      });
      continue;
    }
    const price = priceForPrepItem(item);
    if (price) prices.push(price);
  }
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
