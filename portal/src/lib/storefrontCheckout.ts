// Storefront checkout v2 — shared server lib (Dec 4, 2026).
//
// The storefront (portal/src/app/p/[slug]/page.tsx) and the /buy cart
// post a whole cart to POST /api/storefront-checkout. This lib is the
// server side of that flow:
//
//   * validateStorefrontCart — pure validation + locked-price
//     resolution. Every price is re-derived from the locked tables
//     (never from the browser); a quoted form, an unbuyable form, a
//     missing level / plan / speed / method, or an invalid plan+cart
//     combination fails closed with a 400 and creates nothing.
//   * fulfillStorefrontCheckout — runs on a verified paid Stripe
//     session (webhook checkout.session.completed, or the success
//     page's on-demand session API). It claims the storefront lead
//     (one atomic claim, so the webhook + the success page can never
//     double-fulfill), creates ONE real case per payable cart item
//     through the shared createIntakeOrder, marks each case's first
//     invoice paid through the shared recordCheckoutCompleted, then
//     sends the per-case bundle-selection email (paid-only,
//     idempotent — the sender enforces both), the WhatsApp payment
//     receipt (best-effort), and the one paid email for the order.
//     An order that is never paid stays a lead in the Lead Sheet —
//     no case is created for an unpaid order.
//
// BILLING MODEL (founder, Dec 4, 2026 ~5:43 AM + Dec 9, 2026
// ~9:58 PM — AUTO-CHARGE WINS EVERYWHERE): Pay in Full = done at
// checkout. Pay in 3 = Instalment 1 is charged at checkout and
// instalments 2–3 are CHARGED AUTOMATICALLY on their contract
// dates to the card the client paid with. The storefront uses
// the SAME mechanism as /buy: the shared createCheckoutSession
// saves the card (setup_future_usage "off_session") and the
// webhook creates a Stripe Subscription Schedule per case
// (lib/payIn3Schedule.ts maybeSchedulePayIn3, called for every
// storefront Pay-in-3 case in the webhook's storefront branch).
// FALLBACK (unchanged): when no card can be saved for automatic
// charging, the webhook emails Stripe Payment Links instead and
// THAT fallback message — never the Pay in 3 offer itself — says
// the client pays each instalment by its due date. The checkout
// + success page say the auto-charge truth plainly.
//
// PAYMENT PLANS (founder, Dec 4, 2026 ~4:55 AM — OVERRIDES the
// earlier plan list): clients get ONLY Pay in Full or Pay in 3.
// NO Monthly 6, NO Monthly 12. This lib rejects a monthly plan
// value fail-closed (400, nothing created) — including a stale
// monthly value arriving from an old cart link. The monthly
// Stripe Prices are NOT deleted or archived (they simply stop
// being offered); the webhook's Monthly Subscription Schedule
// handling stays as-is and is now unused (no monthly
// subscriptions will be created through this flow).
//
// ACCOUNT BEFORE PAYMENT (founder, Dec 4 ~4:42 AM): the client's
// account must exist BEFORE the Stripe session is created, so the
// payment is tied to their account. The route resolves (or creates)
// the accounts row before the session; fulfillment therefore always
// finds an existing account by email and never re-invites. The
// password is the client's own — chosen by them at checkout in the
// browser (Supabase Auth signUp, direct to Supabase) or by signing
// in — and is never sent to our API, never stored, never logged.
//
// SERVER ONLY — imports Stripe + Supabase service clients. Never
// import from client code.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  validateIntakeOrder,
  type BeneficiaryLocation,
  type FilingMethod,
  type IntakeGoal,
  type PaymentPlanType,
  type SpeedId,
} from "./intakeCalculator";
import {
  PopupPriceError,
  resolvePopupPrices,
  type PopupCustomPrice,
} from "./popupOnboarding";
import {
  createIntakeOrder,
  type MailingAddress,
} from "./intakeOrder";
import {
  recordCheckoutCompleted,
  type AdminClient,
  type WebhookSession,
} from "./webhookRecords";
import { sendBundleSelectionEmail } from "./bundleSelectionEmail";
import { sendEmail } from "./email";
import { dispatchWhatsAppCaseUpdate } from "./whatsappCaseUpdates";
import {
  FEE_CALCULATOR_GOAL_FOR_FORM,
  unbuyableNoteForForm,
} from "./feeCalculatorPurchase";
import { isUnpricedForm } from "./quotedForms";
import type { LockedStripePrice } from "./stripePrices";
import { splitInvoices } from "./stripe";
import { PORTAL_PUBLIC_URL } from "./apiPath";
import { FOUNDER_SLUG } from "./founder";
import {
  sanitizeOwnPrices,
  type OwnPriceMap,
} from "./professionalPricing";
import type { LanguageCode } from "./i18n";

export type { MailingAddress };

const OFFICE_PHONE = "(772) 971-6129";

/** Levels the storefront cart carries — FLAT MODEL (Dec 10,
 *  2026): "we_file_it" is the one payable level ($250 flat per
 *  form, the shared we_file_it_form Stripe Price; the form code
 *  travels in the Checkout metadata). diy/review are lead-only —
 *  they are never charged here and never create a case (DIY $25 /
 *  Review $150 are paid from the case page after a case exists,
 *  per the fee-calculator contract). "human_review" is retired
 *  (folded into Review) and stays only so a saved cart naming it
 *  still renders as lead-only. The legacy tier values
 *  basic/standard/premium are accepted from saved carts and
 *  treated as we_file_it — never priced as tiers. */
export type StorefrontTier =
  | "we_file_it"
  | "basic"
  | "standard"
  | "premium"
  | "diy"
  | "review"
  | "human_review";

export interface StorefrontCartItem {
  kind: "form" | "bundle";
  /** Form code, or "BUNDLE" for the Family Adjustment Bundle. */
  form: string;
  tier: StorefrontTier;
  /** @deprecated Legacy TPS companion tier — accepted and ignored
   *  (the I-765 companion is priced at the same flat $250). */
  companionTier?: string | null;
  /** Bundle only (Dec 4, 2026): the family-bundle forms the
   *  client picked from the cheatsheet. Absent or all 7 = the
   *  whole bundle at the locked price; a subset is priced
   *  form-by-form. */
  bundleSelectedForms?: string[];
}

export interface StorefrontCartAddon {
  id: string;
  name: string;
  priceCents: number;
}

/** One payable cart item, fully resolved to locked prices — or,
 *  on a professional storefront, to the professional's own price
 *  where they set one (professional pricing, Dec 4, 2026). */
export interface ResolvedPayableItem {
  index: number;
  item: StorefrontCartItem;
  goal: IntakeGoal;
  beneficiaryLocation: BeneficiaryLocation | null;
  packageTitle: string;
  forms: string[];
  prepTotalCents: number;
  prices: LockedStripePrice[];
  /** The professional's own prices in this item, charged as
   *  custom Stripe line items (inline price_data). Empty when
   *  every price is locked — the founder's items always land
   *  here, and the whole Family Adjustment Bundle always does. */
  customPrices: PopupCustomPrice[];
  /** Prep-item keys charged at the professional's own price. */
  ownPricedForms: string[];
  /** Checkout plan for THIS item (full / installments_3 — the
   *  only two plans offered, founder Dec 4, 2026 ~4:55 AM). */
  checkoutPlan: "full" | "installments_3";
  installmentBaseCents?: number;
  /** Bundle subset + Pay-in-3 days (Dec 4, 2026) — carried through
   *  to fulfillment so createIntakeOrder builds the same order the
   *  cart validated (same forms, same due dates). */
  bundleSelectedForms?: string[];
  installmentDueDates?: [string, string] | null;
}

export interface LeadOnlyItem {
  index: number;
  item: StorefrontCartItem;
  reason: string;
}

export interface StorefrontCartResolution {
  payable: ResolvedPayableItem[];
  leadOnly: LeadOnlyItem[];
  /** Aggregated locked Prices for the Stripe session (by priceId,
   *  with quantity — e.g. the Rush speed Price repeats per item). */
  stripeItems: { priceId: string; quantity: number }[];
  /** Aggregated professional's own prices for the Stripe session
   *  (custom line items, one per own-priced form). Empty when
   *  every price is locked. */
  stripeCustomItems: { amountCents: number; label: string }[];
  /** True when any payable item carries the professional's own
   *  price — the session metadata says so, and the single-Price
   *  fast path in the route is disabled for it. */
  hasOwnPrices: boolean;
  payableTotalCents: number;
  /** Charged at checkout now: the full total, or Instalment 1 for
   *  Pay in 3. */
  chargedNowCents: number;
  checkoutPlan: "full" | "installments_3";
  installmentBaseCents?: number;
}

export class StorefrontCheckoutError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isTier(v: unknown): v is StorefrontTier {
  return (
    v === "we_file_it" ||
    v === "basic" ||
    v === "standard" ||
    v === "premium" ||
    v === "diy" ||
    v === "review" ||
    v === "human_review"
  );
}

function isPayableTier(t: StorefrontTier): boolean {
  return (
    t === "we_file_it" ||
    t === "basic" ||
    t === "standard" ||
    t === "premium"
  );
}

/** True when a form has NO locked prep price — the quoted forms
 *  (lib/quotedForms: I-526E / I-526 / I-829 / I-693 / I-907, the
 *  forms stripePrices.ts lists as "not created, by design"). Every
 *  other form prices at the shared flat Prepared With You Price. Such a
 *  form is sold as "Request a quote" and never enters checkout. */
export function isQuotedFormCode(formCode: string): boolean {
  return isUnpricedForm(formCode.toUpperCase());
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function itemLabel(item: StorefrontCartItem): string {
  const level =
    item.tier === "human_review"
      ? "Human Review (retired — included in Review)"
      : item.tier === "diy"
        ? "DIY"
        : item.tier === "review"
          ? "Review"
          : "Prepared With You";
  const form = item.kind === "bundle" ? "Family Adjustment Bundle" : item.form;
  return `${form} — ${level}`;
}

/**
 * Validate + price a whole cart. Pure: no database writes, no
 * Stripe call. Throws StorefrontCheckoutError(400) for anything
 * the client must fix (nothing created), 500 for a locked-price
 * inconsistency (nothing charged).
 */
export function validateStorefrontCart(args: {
  items: unknown;
  paymentPlan: unknown;
  speed: unknown;
  filingMethod: unknown;
  providerSlug: string;
  clientName: string;
  clientEmail: string;
  clientPhone?: string | null;
  preferredLanguage: string;
  /** Pay-in-3 days the client picked (Dec 4, 2026). */
  installmentDueDates?: [string, string] | null;
  /** Professional pricing (Dec 4, 2026): the provider's own
   *  per-form prices, in cents, keyed by prep-item key. Absent =
   *  locked prices everywhere. Loaded server-side from
   *  professional_form_fees (the founder's map is always empty)
   *  — never a browser-supplied price. */
  ownPrices?: OwnPriceMap | null;
}): StorefrontCartResolution {
  const {
    providerSlug,
    clientName,
    clientEmail,
    clientPhone,
    preferredLanguage,
  } = args;

  if (!Array.isArray(args.items) || args.items.length === 0) {
    throw new StorefrontCheckoutError(400, "Choose at least one service before paying. Nothing was created and nothing was charged.");
  }
  if (args.items.length > 10) {
    throw new StorefrontCheckoutError(400, "A cart holds at most 10 services — remove some and pay for the rest separately. Nothing was created and nothing was charged.");
  }
  const paymentPlan = args.paymentPlan as PaymentPlanType;
  // Founder, Dec 4, 2026 ~4:55 AM: ONLY Pay in Full or Pay in 3.
  // A monthly plan value (including one from a stale cart link)
  // is rejected fail-closed here, before anything is created.
  if (paymentPlan === "monthly_6" || paymentPlan === "monthly_12") {
    throw new StorefrontCheckoutError(400, "Monthly payment plans are not offered — choose Pay in Full or Pay in 3. Nothing was created and nothing was charged.");
  }
  if (paymentPlan !== "full_upfront" && paymentPlan !== "installments_3") {
    throw new StorefrontCheckoutError(400, "Choose how you want to pay — Pay in Full or Pay in 3. Nothing is pre-selected. Nothing was created and nothing was charged.");
  }
  const speed = args.speed as SpeedId;
  if (speed !== "standard" && speed !== "rush" && speed !== "express") {
    throw new StorefrontCheckoutError(400, "Choose how fast you need the packet prepared — Standard, Rush, or 24-Hour Express. Nothing is pre-selected. Nothing was created and nothing was charged.");
  }
  const filingMethod = args.filingMethod as FilingMethod;
  if (filingMethod !== "online" && filingMethod !== "paper") {
    throw new StorefrontCheckoutError(400, "Choose how you want to file — online or on paper. Nothing was created and nothing was charged.");
  }

  // Parse the cart items (never trust the browser's shape).
  const parsed: StorefrontCartItem[] = args.items.map((raw, i) => {
    const row = (raw ?? {}) as Record<string, unknown>;
    const kind = row.kind === "bundle" ? "bundle" : row.kind === "form" ? "form" : null;
    const form =
      typeof row.form === "string" ? row.form.trim().toUpperCase() : "";
    const tier = isTier(row.tier) ? row.tier : null;
    // Legacy companionTier is accepted and ignored — the TPS
    // companion I-765 prices at the same flat $250 as every form.
    const companionTier = null;
    // Bundle picker (Dec 4, 2026): the forms the client checked
    // off. Validated (subset of the 7 bundle forms) by the shared
    // validateIntakeOrder below — never trusted here.
    const bundleSelectedForms =
      kind === "bundle" && Array.isArray(row.bundleSelectedForms)
        ? (row.bundleSelectedForms as unknown[])
            .map((v) => (typeof v === "string" ? v.trim().toUpperCase() : ""))
            .filter(Boolean)
        : undefined;
    if (!kind || !form || !tier) {
      throw new StorefrontCheckoutError(
        400,
        `Service ${i + 1} in the cart is missing its form or level — pick it again. Nothing was created and nothing was charged.`
      );
    }
    if (kind === "bundle" && form !== "BUNDLE") {
      throw new StorefrontCheckoutError(400, "The bundle item is malformed — pick the Family Adjustment Bundle again. Nothing was created and nothing was charged.");
    }
    return { kind, form, tier, companionTier, bundleSelectedForms };
  });

  const payable: ResolvedPayableItem[] = [];
  const leadOnly: LeadOnlyItem[] = [];

  for (let i = 0; i < parsed.length; i++) {
    const item = parsed[i];
    // DIY / Review / Human Review are lead-only: never charged
    // here, never a case. They ride along in the lead.
    if (!isPayableTier(item.tier)) {
      const level =
        item.tier === "diy"
          ? "DIY $25"
          : item.tier === "review"
            ? "Review $150"
            : "Human Review (retired — included in Review $150)";
      leadOnly.push({
        index: i,
        item,
        reason: `${level} is not charged at checkout — it is paid from the case page after a case exists, so this item is recorded as a request for the professional to confirm.`,
      });
      continue;
    }
    // Quoted forms never enter checkout.
    if (item.kind === "form" && isQuotedFormCode(item.form)) {
      throw new StorefrontCheckoutError(
        400,
        `Form ${item.form} has no locked price — it is priced by quote. Use the quote form instead of checkout. Nothing was created and nothing was charged.`
      );
    }
    // Form -> intake goal (the honest next step for forms with
    // no online purchase: I-130 / I-485 / I-864 alone, I-730,
    // I-821D and the rest). Flat model: no tier is involved — the
    // goal's prep items price at $250 per form.
    const goalMapping = FEE_CALCULATOR_GOAL_FOR_FORM[item.form];
    if (!goalMapping) {
      throw new StorefrontCheckoutError(
        400,
        `${unbuyableNoteForForm(item.form)} Nothing was created and nothing was charged.`
      );
    }
    const mapping = {
      goal: goalMapping.goal,
      beneficiaryLocation: (goalMapping.goal === "family"
        ? "inside_us"
        : null) as BeneficiaryLocation | null,
    };
    // Shared intake validation (provider slug defaults to the
    // founder; a missing plan / speed is rejected here,
    // never defaulted). The professional's own prices ride in
    // here too, so the validated prep total is the amount that
    // will actually be charged — never the locked total when the
    // professional's price was set.
    let validated;
    try {
      validated = validateIntakeOrder({
        providerSlug,
        goal: mapping.goal,
        beneficiaryLocation: mapping.beneficiaryLocation,
        filingMethod,
        speed,
        paymentPlan,
        premiumProcessing: false,
        clientName,
        clientEmail,
        clientPhone: clientPhone ?? undefined,
        preferredLanguage,
        installmentDueDates: args.installmentDueDates ?? null,
        bundleSelectedForms: item.bundleSelectedForms ?? null,
        ownPrices: args.ownPrices ?? null,
      });
    } catch (e) {
      throw new StorefrontCheckoutError(
        400,
        `Validation failed for ${itemLabel(item)}: ${e instanceof Error ? e.message : "invalid intake order."} Nothing was created and nothing was charged.`
      );
    }
    if (validated.prep.prepFeeCents === null) {
      throw new StorefrontCheckoutError(
        400,
        `The order for ${itemLabel(item)} cannot be priced yet — a prep item has no locked flat price. Nothing was created and nothing was charged.`
      );
    }
    // Locked Stripe Prices for this item (throws 400 for a plan
    // the selection cannot be charged on — Pay in 3 on TPS — and
    // 500 when a locked price is missing. Monthly is rejected
    // above, before this call, so it never reaches the shared
    // price resolver.) The professional's own prices ride in
    // here too: an own-priced form comes back as a customPrice
    // (charged as a custom Stripe line item), never as a locked
    // Price — and the sum check inside still holds, because the
    // same own-price map priced the total above.
    let resolution;
    try {
      resolution = resolvePopupPrices({
        determination: validated.determination,
        paymentPlan,
        speed,
        prepTotalCents: validated.prep.prepFeeCents,
        ownPrices: args.ownPrices ?? null,
      });
    } catch (e) {
      if (e instanceof PopupPriceError) {
        throw new StorefrontCheckoutError(e.status, e.message);
      }
      throw new StorefrontCheckoutError(
        500,
        `The payment for ${itemLabel(item)} could not be prepared. Nothing was created and nothing was charged.`
      );
    }
    payable.push({
      index: i,
      item,
      goal: mapping.goal,
      beneficiaryLocation: mapping.beneficiaryLocation,
      packageTitle: validated.determination.packageTitle,
      forms: validated.determination.forms,
      prepTotalCents: validated.prep.prepFeeCents,
      prices: resolution.prices,
      customPrices: resolution.customPrices,
      ownPricedForms: validated.prep.ownPricedKeys,
      // Monthly is rejected above, before this call — the shared
      // resolver can only return full / installments_3 here.
      checkoutPlan: resolution.plan,
      installmentBaseCents: resolution.installmentBaseCents,
      bundleSelectedForms: item.bundleSelectedForms ?? undefined,
      installmentDueDates: args.installmentDueDates ?? null,
    });
  }

  if (payable.length === 0 && leadOnly.length === 0) {
    throw new StorefrontCheckoutError(400, "Choose at least one service before paying. Nothing was created and nothing was charged.");
  }

  // Cart-level plan rule (the shared plan applies to every
  // payable item): several payable services can only be Pay in
  // Full — Pay in 3 applies to one service at a time.
  // resolvePopupPrices already enforces the per-item side
  // (Pay in 3 single-item only).
  if (payable.length > 1 && paymentPlan !== "full_upfront") {
    throw new StorefrontCheckoutError(
      400,
      "Pay in 3 applies to one service at a time — this cart has more than one service to pay for. Choose Pay in Full, or pay for one service at a time. Nothing was created and nothing was charged."
    );
  }

  // Aggregate the locked Prices (by priceId, with quantity — the
  // Rush / Express speed Price repeats once per payable item) and
  // the professional's own prices (one custom line item per
  // own-priced form — never aggregated, so two forms at the same
  // own price still charge twice, never once).
  const byPriceId = new Map<string, number>();
  for (const p of payable) {
    for (const price of p.prices) {
      byPriceId.set(price.priceId, (byPriceId.get(price.priceId) ?? 0) + 1);
    }
  }
  const stripeItems = Array.from(byPriceId.entries()).map(
    ([priceId, quantity]) => ({ priceId, quantity })
  );
  const stripeCustomItems: { amountCents: number; label: string }[] = [];
  for (const p of payable) {
    for (const custom of p.customPrices) {
      stripeCustomItems.push({ amountCents: custom.amountCents, label: custom.label });
    }
  }
  const hasOwnPrices = stripeCustomItems.length > 0;
  const payableTotalCents = payable.reduce((s, p) => s + p.prepTotalCents, 0);
  const checkoutPlan: StorefrontCartResolution["checkoutPlan"] =
    payable.length > 0
      ? payable[0].checkoutPlan
      : "full";
  const installmentBaseCents =
    checkoutPlan === "installments_3" && payable.length === 1
      ? payable[0].installmentBaseCents
      : undefined;
  const chargedNowCents =
    checkoutPlan === "installments_3" && installmentBaseCents !== undefined
      ? splitInvoices(installmentBaseCents, "installments_3")[0].amountCents
      : payableTotalCents;

  return {
    payable,
    leadOnly,
    stripeItems,
    stripeCustomItems,
    hasOwnPrices,
    payableTotalCents,
    chargedNowCents,
    checkoutPlan,
    installmentBaseCents,
  };
}

// ---------------------------------------------------------------------------
// Fulfillment markers (single writer after the claim — see below).
// The lead's notes carry the cart (written by the route) plus one
// line per marker. Every marker line starts with its tag so a
// re-run can read what already happened without re-creating it.
// ---------------------------------------------------------------------------

export interface StorefrontCartMeta {
  version: 1;
  providerSlug: string;
  speed: SpeedId;
  paymentPlan: PaymentPlanType;
  filingMethod: FilingMethod;
  preferredLanguage: string;
  mailingAddress: MailingAddress | null;
  spouseMedicalFlag: boolean;
  userDirectionAt: string;
  items: StorefrontCartItem[];
  addons: StorefrontCartAddon[];
  referralCode: string | null;
  referrerAccountId: string | null;
  /** Pay-in-3 days the client picked for instalments 2 and 3
   *  (Dec 4, 2026). Absent = system monthly dates. Stored with the
   *  cart so fulfillment re-validates + creates the same order. */
  installmentDueDates?: [string, string] | null;
  /** Professional pricing (Dec 4, 2026): the provider's own
   *  per-form prices, in cents, as loaded by the route at
   *  checkout time. Fulfillment re-validates from THIS map, never
   *  re-loads — the checkout-time price is the contract. Absent
   *  (carts written before this build) = locked prices. */
  ownPrices?: OwnPriceMap;
}

export interface FulfilledCase {
  index: number;
  form: string;
  tier: string;
  packageTitle: string;
  caseId: string;
  clientCreated: boolean;
  /** Amount actually charged for this case at checkout (Instalment
   *  1 for Pay in 3, the full prep total otherwise). */
  paidCents: number;
  /** Full prep total for this case (the whole service fee). */
  totalCents: number;
  plan: string;
  installmentLabel: string | null;
}

export interface FailedItem {
  index: number;
  form: string;
  tier: string;
  error: string;
}

export interface FulfillOutcome {
  status: "fulfilled" | "in_progress" | "failed";
  sessionId: string;
  leadId: string;
  cases: FulfilledCase[];
  failed: FailedItem[];
  leadOnly: { index: number; form: string; tier: string; reason: string }[];
  /** True only when the paid email for this order was sent (or was
   *  already sent by an earlier run). */
  emailSent: boolean;
  warnings: string[];
}

function markerLine(tag: string, value: unknown): string {
  return `${tag} ${JSON.stringify(value)}`;
}

function readMarker<T>(notes: string, tag: string): T | null {
  const line = notes
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.startsWith(`${tag} `));
  if (!line) return null;
  try {
    return JSON.parse(line.slice(tag.length + 1)) as T;
  } catch {
    return null;
  }
}

function hasMarker(notes: string, tag: string): boolean {
  return notes
    .split("\n")
    .some((l) => l.trim().startsWith(`${tag} `));
}

function parseCart(notes: string): StorefrontCartMeta | null {
  const meta = readMarker<StorefrontCartMeta>(notes, "STOREFRONT_CART");
  if (!meta || meta.version !== 1 || !Array.isArray(meta.items)) return null;
  return meta;
}

interface LeadRow {
  id: string;
  preparer_id: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  preferred_language: string | null;
  pipeline_stage: string | null;
  notes: string | null;
}

type AnyClient = SupabaseClient;

async function readLead(admin: AnyClient, leadId: string): Promise<LeadRow | null> {
  const { data, error } = await admin
    .from("preparer_leads")
    .select("id, preparer_id, full_name, email, phone, preferred_language, pipeline_stage, notes")
    .eq("id", leadId)
    .maybeSingle();
  if (error || !data) return null;
  return data as LeadRow;
}

async function writeLeadNotes(
  admin: AnyClient,
  leadId: string,
  notes: string
): Promise<boolean> {
  const { error } = await admin
    .from("preparer_leads")
    .update({ notes })
    .eq("id", leadId);
  return !error;
}

/** The one paid email for the order. Subject carries no money and
 *  no PII. Body lists each case (form + tier + amount — amounts
 *  only in the body), the dashboard link, and how to sign in:
 *  a new client confirms the email first, then signs in with the
 *  email and the password they chose at checkout; an existing
 *  client signs in with their email and password. Non-refundable
 *  restated; government fees called out as separate. */
export async function sendStorefrontPaidEmail(args: {
  admin: AnyClient;
  lead: LeadRow;
  cases: FulfilledCase[];
  failed: FailedItem[];
  leadOnly: FulfillOutcome["leadOnly"];
  accountCreated: boolean;
  emailConfirmed: boolean;
}): Promise<boolean> {
  const { admin, lead, cases, failed, leadOnly, accountCreated, emailConfirmed } = args;
  const name = (lead.full_name ?? "").trim() || "there";
  const lines: string[] = [
    `Hi ${name},`,
    ``,
    `Your order is paid — your cases are ready.`,
    ``,
  ];
  for (const c of cases) {
    const amount = formatDollars(c.paidCents);
    const planLabel =
      c.plan === "installments_3"
        ? `Pay in 3 — Instalment 1 of 3 (${amount} paid now of ${formatDollars(c.totalCents)}; instalments 2–3 will be charged automatically on their contract dates to the card you paid with)`
        : `Paid in full — ${amount}`;
    lines.push(
      `• ${c.packageTitle} (${c.form} — ${c.tier}): ${planLabel}. Dashboard: ${PORTAL_PUBLIC_URL}/portal?caseId=${c.caseId}`
    );
  }
  if (failed.length > 0) {
    lines.push(``);
    lines.push(
      `We could not create a case for: ${failed.map((f) => `${f.form} (${f.tier})`).join(", ")}. You were not charged again for these — call or text ${OFFICE_PHONE} and the office will create the case or arrange a refund for that item.`
    );
  }
  if (leadOnly.length > 0) {
    lines.push(``);
    lines.push(
      `Also recorded for the professional to confirm (not charged at checkout): ${leadOnly.map((l) => `${l.form} (${l.tier})`).join(", ")}.`
    );
  }
  lines.push(``);
  if (accountCreated) {
    if (emailConfirmed) {
      lines.push(
        `Your account is ready. Sign in with the email and the password you created at checkout: ${PORTAL_PUBLIC_URL}/login`
      );
    } else {
      lines.push(
        `Your account was created. First, check your email to confirm your account — then sign in with the email and the password you created at checkout: ${PORTAL_PUBLIC_URL}/login`
      );
    }
  } else {
    lines.push(
      `Sign in to your dashboard with your email and password: ${PORTAL_PUBLIC_URL}/login`
    );
  }
  lines.push(``);
  lines.push(
    `Our service fee is non-refundable. Government (USCIS) fees are separate — they are paid to USCIS, not to us, and are not included above.`
  );
  lines.push(``);
  lines.push(
    `If you need legal advice, an attorney or a DOJ-accredited representative can help — ask the office and we will point you to one. We are document preparers, not attorneys, and we do not give legal advice.`
  );
  lines.push(``);
  lines.push(`Questions? Call or text ${OFFICE_PHONE}.`);
  const sent = await sendEmail({
    to: lead.email,
    subject: "Your order is paid — your cases are ready — Immigration with NIPTEI",
    text: lines.join("\n"),
  });
  return sent.ok;
}

/**
 * Fulfill a paid storefront Stripe session. Safe to call twice
 * (webhook + success-page poll): the first call claims the lead
 * with a conditional update (notes must not already contain a
 * fulfillment marker); a later call returns the recorded outcome.
 * A stale claim (> 5 minutes) may be re-claimed, skipping items
 * already recorded as created.
 */
export async function fulfillStorefrontCheckout(args: {
  admin: AnyClient;
  session: Pick<WebhookSession, "id" | "mode" | "payment_status" | "subscription" | "invoice" | "customer" | "metadata">;
  leadId: string;
}): Promise<FulfillOutcome> {
  const { admin, session, leadId } = args;
  const sessionId = session.id;

  const lead = await readLead(admin, leadId);
  if (!lead) {
    return {
      status: "failed",
      sessionId,
      leadId,
      cases: [],
      failed: [],
      leadOnly: [],
      emailSent: false,
      warnings: [`The order record (${leadId}) could not be found — nothing was created for this payment. Call the office at ${OFFICE_PHONE}.`],
    };
  }
  const cart = parseCart(lead.notes ?? "");
  if (!cart) {
    return {
      status: "failed",
      sessionId,
      leadId,
      cases: [],
      failed: [],
      leadOnly: [],
      emailSent: false,
      warnings: [`This order has no storefront cart recorded — nothing was created for this payment. Call the office at ${OFFICE_PHONE}.`],
    };
  }

  const notes0 = lead.notes ?? "";
  const existing = readMarker<Omit<FulfillOutcome, "status" | "sessionId" | "leadId"> & { sessionId: string }>(
    notes0,
    "STOREFRONT_FULFILLED"
  );
  if (existing) {
    return {
      status: "fulfilled",
      sessionId: existing.sessionId,
      leadId,
      cases: existing.cases ?? [],
      failed: existing.failed ?? [],
      leadOnly: existing.leadOnly ?? [],
      emailSent: existing.emailSent ?? false,
      warnings: existing.warnings ?? [],
    };
  }

  const inProgress = readMarker<{ sessionId: string; startedAt: string }>(
    notes0,
    "STOREFRONT_FULFILLING"
  );
  if (inProgress) {
    const started = Date.parse(inProgress.startedAt);
    if (Number.isFinite(started) && Date.now() - started < 5 * 60 * 1000) {
      return {
        status: "in_progress",
        sessionId: inProgress.sessionId,
        leadId,
        cases: [],
        failed: [],
        leadOnly: [],
        emailSent: false,
        warnings: ["Your cases are being created — check again in a few seconds."],
      };
    }
    // Stale claim: re-claim below, skipping items already
    // recorded as created (STOREFRONT_CASE markers).
  }

  // Claim: only one runner may write the FULFILLING marker.
  const claimedNotes = `${notes0}\n${markerLine("STOREFRONT_FULFILLING", {
    sessionId,
    startedAt: new Date().toISOString(),
  })}`;
  const { data: claimed, error: claimError } = await admin
    .from("preparer_leads")
    .update({ notes: claimedNotes })
    .eq("id", leadId)
    .not("notes", "like", "%STOREFRONT_FULFILL%")
    .select("id");
  if (claimError || !claimed || claimed.length === 0) {
    // Lost the race (or the lead vanished) — re-read and return
    // whatever the other runner recorded.
    const fresh = await readLead(admin, leadId);
    if (fresh) {
      const done = readMarker<FulfillOutcome>(fresh.notes ?? "", "STOREFRONT_FULFILLED");
      if (done) {
        return {
          status: "fulfilled",
          sessionId: done.sessionId,
          leadId,
          cases: done.cases ?? [],
          failed: done.failed ?? [],
          leadOnly: done.leadOnly ?? [],
          emailSent: done.emailSent ?? false,
          warnings: done.warnings ?? [],
        };
      }
    }
    return {
      status: "in_progress",
      sessionId,
      leadId,
      cases: [],
      failed: [],
      leadOnly: [],
      emailSent: false,
      warnings: ["Your cases are being created — check again in a few seconds."],
    };
  }

  let notes = claimedNotes;
  const warnings: string[] = [];
  const cases: FulfilledCase[] = [];
  const failed: FailedItem[] = [];
  const leadOnly: FulfillOutcome["leadOnly"] = [];
  let accountCreatedAny = false;

  // Items already created by a stale earlier run.
  const alreadyDone = new Map<number, { caseId: string; clientCreated: boolean }>();
  for (const line of notes.split("\n")) {
    const t = line.trim();
    if (!t.startsWith("STOREFRONT_CASE ")) continue;
    try {
      const m = JSON.parse(t.slice("STOREFRONT_CASE ".length)) as {
        index: number;
        caseId: string;
        clientCreated: boolean;
      };
      if (typeof m.index === "number" && m.caseId) alreadyDone.set(m.index, m);
    } catch {
      // Ignore a malformed marker line.
    }
  }

  // Re-validate the cart against the locked tables (prices may
  // have been corrected between checkout and fulfillment). A
  // failure here must NOT silently charge the wrong amount — the
  // item is recorded as failed and the office fixes it. The
  // professional's own prices come from the CART MARKER (the map
  // the route loaded at checkout time), NOT re-loaded — the
  // checkout-time price is the contract; a price the
  // professional changes after checkout never rewrites an order
  // already paid for. Carts written before this build carry no
  // map and re-validate locked, exactly as they were charged.
  const ownPrices = sanitizeOwnPrices(cart.ownPrices ?? null);
  let resolution: StorefrontCartResolution | null = null;
  try {
    resolution = validateStorefrontCart({
      items: cart.items,
      paymentPlan: cart.paymentPlan,
      speed: cart.speed,
      filingMethod: cart.filingMethod,
      providerSlug: cart.providerSlug,
      clientName: lead.full_name ?? "",
      clientEmail: lead.email,
      clientPhone: lead.phone,
      preferredLanguage: cart.preferredLanguage,
      installmentDueDates: cart.installmentDueDates ?? null,
      ownPrices,
    });
  } catch (e) {
    warnings.push(
      `The cart could not be re-validated after payment (${e instanceof Error ? e.message : "invalid cart"}). No case was created — call the office at ${OFFICE_PHONE}; do not pay again.`
    );
  }

  if (resolution) {
    const byIndex = new Map(resolution.payable.map((p) => [p.index, p]));
    for (let i = 0; i < cart.items.length; i++) {
      const item = cart.items[i];
      const resolved = byIndex.get(i);
      if (!resolved) {
        // Lead-only item (DIY / Review / Human Review).
        const lo = resolution.leadOnly.find((l) => l.index === i);
        leadOnly.push({
          index: i,
          form: item.form,
          tier: item.tier,
          reason: lo?.reason ?? "Recorded for the professional to confirm — not charged at checkout.",
        });
        continue;
      }
      const done = alreadyDone.get(i);
      if (done) {
        cases.push({
          index: i,
          form: item.form,
          tier: item.tier,
          packageTitle: resolved.packageTitle,
          caseId: done.caseId,
          clientCreated: done.clientCreated,
          paidCents:
            resolved.checkoutPlan === "installments_3"
              ? splitInvoices(resolved.prepTotalCents, "installments_3")[0].amountCents
              : resolved.prepTotalCents,
          totalCents: resolved.prepTotalCents,
          plan: cart.paymentPlan,
          installmentLabel: null,
        });
        continue;
      }
      // One real case per payable item, through the shared path.
      // Dec 18, 2026: createIntakeOrder THROWS on a failed database
      // write; unguarded, the throw escaped the whole storefront
      // checkout as a raw 500. A throw is now folded into the same
      // { ok: false } shape the per-item failure handling below
      // already records, so the client gets the plain failure +
      // office-help message instead of an error page.
      let created: Awaited<ReturnType<typeof createIntakeOrder>>;
      try {
        created = await createIntakeOrder(admin, {
        providerSlug: cart.providerSlug,
        goal: resolved.goal,
        beneficiaryLocation: resolved.beneficiaryLocation,
        filingMethod: cart.filingMethod,
        speed: cart.speed,
        paymentPlan: cart.paymentPlan,
        premiumProcessing: false,
        clientName: lead.full_name ?? "",
        clientEmail: lead.email,
        clientPhone: lead.phone ?? undefined,
        // The route validated the language against the 7 codes;
        // anything else defaults to English here.
        preferredLanguage: (["en", "es", "ht", "fr", "pt", "zh", "ar"].includes(cart.preferredLanguage)
          ? cart.preferredLanguage
          : "en") as LanguageCode,
        spouseMedicalFlag: cart.spouseMedicalFlag,
        mailingAddress: cart.mailingAddress,
        installmentDueDates: resolved.installmentDueDates ?? null,
        bundleSelectedForms: resolved.bundleSelectedForms ?? null,
        // The checkout-time own-price map (from the stored cart),
        // so the invoice is built at the price that was actually
        // charged — never the locked total when the professional's
        // price was charged instead.
        ownPrices,
      });
      } catch (e) {
        created = {
          ok: false,
          status: 500,
          error: `the case could not be created: ${e instanceof Error ? e.message : "unknown error"}.`,
        } as Awaited<ReturnType<typeof createIntakeOrder>>;
      }
      if (!created.ok) {
        const message = created.error ?? "the case could not be created.";
        failed.push({ index: i, form: item.form, tier: item.tier, error: message });
        notes = `${notes}\n${markerLine("STOREFRONT_FAILED", {
          index: i,
          form: item.form,
          tier: item.tier,
          error: message,
        })}`;
        await writeLeadNotes(admin, leadId, notes);
        warnings.push(
          `We could not create a case for ${itemLabel(item)} — ${message} You were not charged again for it. Call the office at ${OFFICE_PHONE} and the office will create the case or arrange a refund for that item.`
        );
        continue;
      }
      if (created.clientCreated) accountCreatedAny = true;
      // Record the case IMMEDIATELY, so a later retry never
      // re-creates it.
      notes = `${notes}\n${markerLine("STOREFRONT_CASE", {
        index: i,
        form: item.form,
        tier: item.tier,
        caseId: created.caseId,
        clientCreated: created.clientCreated,
      })}`;
      await writeLeadNotes(admin, leadId, notes);

      // Mark this case's first invoice paid for THIS case's
      // share. The Stripe session charged the whole cart at
      // once; the shared recordCheckoutCompleted marks one
      // invoice paid — we synthesize one session per case so
      // each case's invoice is recorded exactly once.
      const perCaseSession: WebhookSession = {
        id: session.id,
        mode: session.mode,
        payment_status: "paid",
        subscription: session.subscription,
        invoice: session.invoice,
        customer: session.customer,
        metadata: {
          price_id: resolved.prices.map((p) => p.priceId).join(","),
          price_key: resolved.prices.map((p) => p.key).join(","),
          plan: resolved.checkoutPlan,
          total_cents: String(resolved.prepTotalCents),
          form_code: resolved.forms[0] ?? item.form,
          case_id: created.caseId,
          account_id: created.clientAccountId ?? "",
          invoice_id: created.firstInvoiceId ?? "",
          ...(resolved.checkoutPlan === "installments_3"
            ? {
                installment: "1_of_3",
                installment_amount_cents: String(
                  splitInvoices(resolved.prepTotalCents, "installments_3")[0].amountCents
                ),
              }
            : {}),
          // Professional pricing (Dec 4, 2026): the audit trail
          // for a case charged at the professional's own price —
          // which forms, at what amounts. The invoice itself is
          // already at the own-aware total (see createIntakeOrder
          // above); this metadata only records why.
          ...(resolved.customPrices.length > 0
            ? {
                professional_pricing: "own",
                custom_total_cents: String(
                  resolved.customPrices.reduce((s, c) => s + c.amountCents, 0)
                ),
                custom_items: resolved.customPrices
                  .map((c) => `${c.key}:${c.amountCents}`)
                  .join(";"),
              }
            : {}),
        },
      };
      const recorded = await recordCheckoutCompleted(
        admin as unknown as AdminClient | null,
        perCaseSession
      );
      warnings.push(...recorded.warnings);

      // Bundle-selection email — paid-only, idempotent inside
      // the sender; no-ops for non-bundle cases.
      try {
        await sendBundleSelectionEmail(admin, { caseId: created.caseId });
      } catch {
        warnings.push(
          `The bundle-selection email for ${itemLabel(item)} could not be sent — it will be resent once the case is paid.`
        );
      }
      // WhatsApp payment receipt — best-effort, never blocks.
      try {
        await dispatchWhatsAppCaseUpdate(admin, {
          caseId: created.caseId,
          event: "payment_received",
          vars: {
            service: resolved.packageTitle,
            amount: formatDollars(resolved.prepTotalCents),
          },
        });
      } catch {
        // Receipt is best-effort; the email + dashboard carry it.
      }

      const installmentLabel =
        resolved.checkoutPlan === "installments_3"
          ? `Instalment 1 of 3 (${formatDollars(
              splitInvoices(resolved.prepTotalCents, "installments_3")[0].amountCents
            )} paid now; instalments 2–3 will be charged automatically on their contract dates to the card you paid with)`
          : null;
      cases.push({
        index: i,
        form: item.form,
        tier: item.tier,
        packageTitle: resolved.packageTitle,
        caseId: created.caseId,
        clientCreated: created.clientCreated,
        paidCents:
          resolved.checkoutPlan === "installments_3"
            ? splitInvoices(resolved.prepTotalCents, "installments_3")[0].amountCents
            : resolved.prepTotalCents,
        totalCents: resolved.prepTotalCents,
        plan: cart.paymentPlan,
        installmentLabel,
      });
    }
  }

  // One paid email for the order (guarded: never sent twice).
  let emailSent = hasMarker(notes, "STOREFRONT_PAID_EMAIL_SENT");
  if (cases.length > 0 && !emailSent) {
    // Whether the client's Auth email is confirmed (best-effort:
    // generic wording when the lookup fails).
    let emailConfirmed = false;
    try {
      const { data: account } = await admin
        .from("accounts")
        .select("auth_user_id")
        .eq("email", lead.email)
        .maybeSingle();
      const authUserId = (account as { auth_user_id?: string | null } | null)
        ?.auth_user_id;
      if (authUserId) {
        const { data: user } = await admin.auth.admin.getUserById(authUserId);
        emailConfirmed = Boolean(user?.user?.email_confirmed_at);
      }
    } catch {
      emailConfirmed = false;
    }
    const sent = await sendStorefrontPaidEmail({
      admin,
      lead,
      cases,
      failed,
      leadOnly,
      accountCreated: accountCreatedAny,
      emailConfirmed,
    });
    if (sent) {
      emailSent = true;
      notes = `${notes}\nSTOREFRONT_PAID_EMAIL_SENT ${new Date().toISOString()}`;
      await writeLeadNotes(admin, leadId, notes);
    } else {
      warnings.push(
        "The paid confirmation email could not be sent — your cases are still ready on your dashboard. Call the office if you do not receive it."
      );
    }
  }

  // Finalize: mark the lead converted when at least one case was
  // created, and record the outcome for any later re-run.
  const outcome: Omit<FulfillOutcome, "status" | "sessionId" | "leadId"> = {
    cases,
    failed,
    leadOnly,
    emailSent,
    warnings,
  };
  notes = `${notes}\n${markerLine("STOREFRONT_FULFILLED", {
    sessionId,
    ...outcome,
  })}`;
  const { error: finalError } = await admin
    .from("preparer_leads")
    .update({
      notes,
      ...(cases.length > 0 ? { pipeline_stage: "converted" } : {}),
    })
    .eq("id", leadId);
  if (finalError) {
    warnings.push(
      "Your cases were created, but the order record could not be updated — call the office if your dashboard does not show them."
    );
  }

  return { status: "fulfilled", sessionId, leadId, ...outcome };
}
