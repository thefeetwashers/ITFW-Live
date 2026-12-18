// Shared Stripe Checkout Session creation (Dec 3, 2026 — popup
// onboarding).
//
// This is the session-creation body of POST /api/checkout, extracted
// verbatim so the popup route (POST /api/popup-onboarding) creates
// the same sessions under the same guards. The checkout route is now
// a thin wrapper over this function; its validation, responses,
// status codes and messages are unchanged.
//
// Guards (all preserved):
//   * The Price ID (or every Price ID in `items`) MUST be in the
//     locked map — an unknown Price ID is rejected with 400.
//     Never accept an arbitrary price, never invent a Price ID.
//   * Plans: "full" (default for one-time Prices; `items` 1–10
//     allowed ONLY with plan "full"); "installments_3" (one-time
//     Prices only — Stripe has NO native Pay-in-3, so Checkout
//     charges Instalment 1 only as a custom one-time amount and
//     instalments 2–3 are collected on the days the client picked
//     through a Stripe Subscription Schedule created by the webhook
//     (lib/payIn3Schedule.ts) — the card is saved at checkout via
//     setup_future_usage "off_session"; when no card can be saved,
//     payment links are emailed instead). BUNDLE Prices are Pay in
//     Full ONLY — installments_3 on a bundle Price is rejected.
//     Prices flagged `offered: false` are rejected — Guided DIY
//     included, EXCEPT per form through its gate: the Guided DIY
//     Price may be sold only for a form on
//     GUIDED_DIY_AVAILABLE_FORM_CODES (stripePrices.ts), as a
//     single-form checkout carrying that form code and the
//     guided_diy method. The list is empty today, so Guided DIY
//     is rejected for every form, exactly as before the gate.
//   * Founder exemption: the founder's own preparer account is
//     never charged the $49/mo preparer subscription.
//   * DIY already-paid check: a DIY checkout with case + account
//     + form code refuses with 409 when the unlock is already paid.
//   * Nothing is charged by this module itself — Stripe Checkout
//     collects the payment; the webhook records the result.
//
// Popup-only options (never used by /api/checkout, so its
// behaviour is byte-identical):
//   * `appUrl` — explicit base URL for success/cancel URLs.
//     Default is the existing NEXT_PUBLIC_APP_URL fallback.
//     `successUrl` / `cancelUrl` — absolute URL overrides (the
//     popup passes request-origin URLs; NEXT_PUBLIC_APP_URL
//     points at the public site, and success must land on the
//     real portal).
//   * `metadataExtra` — extra session metadata (the popup adds
//     source:"popup_onboarding" and invoice_id). Core metadata
//     keys always win over extras.
//   * `installmentBaseCents` — server-computed total (tier price
//     + speed fee) that Pay-in-3 splits are computed from, instead
//     of the single locked Price amount. The value is computed
//     server-side from locked prices, never taken from the client.
//   * `customItems` — professional pricing (Dec 4, 2026): custom
//     line items (inline price_data) for a professional's own
//     prices, charged beside — or instead of — locked Prices.
//     Validated here ($1–$10,000, 1–10 items, short label); the
//     amounts are server-computed from professional_form_fees,
//     never browser-supplied. A cart with no locked Price at all
//     is valid when customItems are present; Pay in 3 still
//     splits from installmentBaseCents.
//   * `skipPaymentPlanInsert` — DO NOT double-record the payment
//     plan: POST /api/confirm-intake-order (and the popup order
//     step) ALREADY inserts a payment_plans row for the case+plan
//     with the correct prep total (tier + speed) and the provider
//     id. The checkout route's installments_3 branch used to
//     insert a SECOND row (provider_id null, total = the single
//     Price amount, i.e. WITHOUT the speed fee) whenever caseId +
//     accountId were supplied. When this flag is set the insert is
//     skipped and `paymentPlanSkipped` is true; the order's row is
//     the single record of the plan, and the webhook's Pay-in-3
//     paid_cents update still targets it by case_id +
//     pay_choice. See portal/docs/popup-onboarding-portal-2026-12-03.md.
//
// The function returns a plain result object — it never builds a
// NextResponse — so both routes map it the same way. An optional
// `admin` client may be injected (tests pass a fake); production
// callers omit it and the service-role client is built from env.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getStripe } from "./stripeClient";
import { resolveAppUrl } from "./appUrl";
import { isFounderExempt } from "./founderExemption";
import {
  checkTrialEligibility,
  isTrialPriceKey,
  TRIAL_CARD_NOTICE,
  TRIAL_DAYS,
  type TrialEligibilityRow,
} from "./trial";
import {
  getLockedPriceById,
  getLockedPriceByKey,
  isGuidedDiyAvailableForForm,
  isOfferedPrice,
  type LockedStripePrice,
} from "./stripePrices";
import {
  validateBundleSelection,
  type BundleSelectionValidation,
} from "./bundleSelection";
import { isOrderMethod } from "./serviceTiers";
import { splitInvoices } from "./stripe";
import {
  DIY_FORM_CODES,
  diyAlreadyPaidNotice,
  getDiyUnlockForCase,
} from "./diy";
import {
  classifyCheckoutService,
  geoGateDecision,
  type GeoGateDecision,
} from "./stateGate";

// FLAT MODEL (Dec 10, 2026): Checkout offers Pay in Full and
// Pay in 3 only. Monthly 6 / 12 are retired from sale — their
// Prices left the locked map, so no monthly plan can be created
// here (legacy monthly subscriptions are still serviced by the
// webhook). Bundles are PAY IN FULL ONLY (guard below).
export type CheckoutPlan = "full" | "installments_3";

const PLANS: CheckoutPlan[] = ["full", "installments_3"];

export interface CheckoutSessionItemInput {
  priceId: string;
  quantity?: number;
}

/** One custom line item (a professional's own price) — charged
 *  with inline price_data, NOT a locked Stripe Price. The amount
 *  is server-computed from professional_form_fees (never a
 *  browser-supplied number); the label names the form + tier and
 *  says it is the professional's price, so the Stripe receipt
 *  shows whose price it is. */
export interface CheckoutSessionCustomItem {
  amountCents: number;
  label: string;
}

export interface CreateCheckoutSessionInput {
  email?: string;
  accountId?: string;
  caseId?: string;
  priceId?: string;
  priceKey?: string;
  items?: CheckoutSessionItemInput[];
  /** Professional pricing (Dec 4, 2026): custom line items for
   *  the professional's own prices. May stand alone (a cart
   *  with no locked Price at all) or beside locked items
   *  (e.g. an own-priced form + the Rush speed Price). */
  customItems?: CheckoutSessionCustomItem[];
  plan?: string;
  formCode?: string;
  /** The METHOD the client chose for a per-form order (Dec 11,
   *  2026): "diy" | "guided_diy" | "review" | "with_you" |
   *  "for_you". Recorded in the session metadata so the cart line
   *  and the created case show it ("I-765 — Prepared For You —
   *  $450"). An unknown method is a 400, exactly like an unknown
   *  plan; a method that contradicts the Price it rides on
   *  (for_you on the $250 Price, with_you on the $450 Price) is
   *  also a 400 — the named service and the charge must agree. */
  method?: string;
  /** The client's OWN stated state (Dec 12, 2026 — the state
   *  geo-gate, lib/stateGate.ts). Asked once at checkout for
   *  service orders; never inferred. Required for a paid
   *  PREPARER-service checkout (Tier 3 refuses, Tier 2 proceeds
   *  with the rider notice, Tier 1 / unresearched proceed and
   *  are logged); ignored by the gate for open services (DIY,
   *  Guided DIY, membership, rent — the unlock rule), where it
   *  is recorded only when valid. Server-side wizard routes pass
   *  the state the client already gave that flow (the storefront
   *  mailing address, the popup form's state field). */
  clientState?: string;
  /** 30-day free trial (Dec 4, 2026, founder approved): start the
   *  professional subscription with trial_period_days = 30 and the
   *  card saved at checkout. Only for a single locked professional
   *  subscription Price; one trial per account ever (checked
   *  server-side before the session is created). */
  trial?: boolean;
  successPath?: string;
  cancelPath?: string;
  /** Base URL for success/cancel URLs. Default: the existing
   *  NEXT_PUBLIC_APP_URL fallback (https://immigration.niptei.com/app). */
  appUrl?: string;
  /** Absolute success/cancel URL overrides (popup: request origin). */
  successUrl?: string;
  cancelUrl?: string;
  /** Extra session metadata (popup: source + invoice_id). */
  metadataExtra?: Record<string, string>;
  /** Skip the installments_3 payment_plans insert — the order
   *  step already recorded the plan row for this case. */
  skipPaymentPlanInsert?: boolean;
  /** Bundle form selection (Dec 11, 2026 — select-your-forms
   *  bundles): the bundle page slug + the form codes the client
   *  ticked. The server recomputes the total from the codes via
   *  lib/bundleSelection.ts — the client's own total is never
   *  trusted, only compared (expectedTotalCents). Mutually
   *  exclusive with priceId / priceKey / items / customItems. */
  bundleSelection?: { slug: string; forms: string[] };
  /** The total the client saw on the bundle page, in cents. When
   *  supplied with bundleSelection it must equal the
   *  server-computed total exactly, or the checkout is rejected —
   *  a forged or stale total never becomes a charge. */
  expectedTotalCents?: number;
  /** Server-computed Pay-in-3 base total (tier + speed), in cents. */
  installmentBaseCents?: number;
  /** Injected Supabase client for the plan insert (tests only). */
  admin?: SupabaseClient | null;
}

export interface CheckoutSessionSuccess {
  ok: true;
  /** Stripe Checkout URL. Null only when Stripe returns a session
   *  with no URL (an anomaly) — the /api/checkout wrapper passes
   *  it through exactly as before; the popup route treats null
   *  as a 502 and never redirects to it. */
  url: string | null;
  sessionId: string;
  mode: "payment" | "subscription";
  plan: CheckoutPlan;
  priceId: string;
  chargedNowCents?: number;
  totalCents: number;
  remainingInstalments?: { label: string; amountCents: number; dueDate: string }[];
  note: string;
  warnings: string[];
  /** True when this session starts a 30-day free trial. */
  trial?: boolean;
  /** True when the installments_3 payment_plans insert was skipped
   *  because the order already recorded the plan row. */
  paymentPlanSkipped: boolean;
  /** True when this call inserted a payment_plans row. */
  paymentPlanRecorded: boolean;
  /** Tier 2 state-rider notice (Dec 12, 2026): present when a
   *  preparer-service checkout proceeded from a Tier 2 state —
   *  the buy surface shows it in the agreement step. */
  stateNotice?: string;
}

export interface CheckoutSessionFailure {
  ok: false;
  status: number;
  error: string;
  founderExempt?: boolean;
  alreadyPaid?: boolean;
  unlockedBy?: string | null;
  /** True when the trial was refused because this account already
   *  used its one free trial (or already has a subscription). */
  trialAlreadyUsed?: boolean;
  /** State geo-gate detail (Dec 12, 2026): present when the gate
   *  refused or asked — the state the client stated (null when
   *  none was), its research tier, and the gate's action. */
  geoGate?: { state: string | null; tier: string | null; action: string };
}

export type CreateCheckoutSessionResult =
  | CheckoutSessionSuccess
  | CheckoutSessionFailure;

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function safePath(v: unknown, fallback: string): string {
  const s = asString(v);
  // Only relative paths on our own site — never an open redirect.
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
}

function getServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function createCheckoutSession(
  input: CreateCheckoutSessionInput
): Promise<CreateCheckoutSessionResult> {
  // --- BUNDLE FORM SELECTION (Dec 11, 2026) ---------------------------
  // Select-your-forms bundles: validate and price the selection
  // FIRST, before Stripe is even touched — the total is recomputed
  // server-side from the ticked form codes (lib/bundleSelection.ts)
  // and a client-supplied total is only ever compared against it.
  // A selection never rides beside a Price, items or custom items:
  // ambiguity is a 400, fail-closed.
  let bundleSel: Extract<BundleSelectionValidation, { ok: true }> | null =
    null;
  if (input.bundleSelection !== undefined) {
    if (
      asString(input.priceId) ||
      asString(input.priceKey) ||
      (Array.isArray(input.items) && input.items.length > 0) ||
      (Array.isArray(input.customItems) && input.customItems.length > 0)
    ) {
      return {
        ok: false,
        status: 400,
        error:
          "A bundle form selection cannot be combined with a Price, items or professional prices in one checkout. No checkout session was created and nothing was charged.",
      };
    }
    const planRaw = asString(input.plan);
    if (planRaw && planRaw !== "full") {
      return {
        ok: false,
        status: 400,
        error:
          "Bundles are Pay in Full only — no Pay in 3 on a bundle. No checkout session was created and nothing was charged.",
      };
    }
    const validation = validateBundleSelection(
      asString(input.bundleSelection.slug),
      input.bundleSelection.forms
    );
    if (!validation.ok) {
      return { ok: false, status: 400, error: validation.error };
    }
    if (
      typeof input.expectedTotalCents === "number" &&
      Number.isInteger(input.expectedTotalCents) &&
      input.expectedTotalCents !== validation.totalCents
    ) {
      return {
        ok: false,
        status: 400,
        error:
          "The total shown does not match the server-computed total for the forms selected — reload the bundle page and try again. No checkout session was created and nothing was charged.",
      };
    }
    bundleSel = validation;
  }

  // --- Validate the custom items FIRST (professional pricing) --------
  // A custom item is a server-computed own price: 1–10 items, each
  // $1–$10,000 (the same range the pricing lib enforces), with a
  // short honest label. Anything else is a 400 — fail-closed,
  // before Stripe is even touched, so a bad custom item can never
  // become a charge.
  const customItems: CheckoutSessionCustomItem[] = [];
  if (input.customItems !== undefined) {
    if (!Array.isArray(input.customItems) || input.customItems.length > 10) {
      return { ok: false, status: 400, error: "customItems must list 0–10 professional prices." };
    }
    for (const raw of input.customItems as unknown[]) {
      const row = (raw ?? {}) as Record<string, unknown>;
      const amountCents = row.amountCents;
      const label = typeof row.label === "string" ? row.label.trim() : "";
      if (
        typeof amountCents !== "number" ||
        !Number.isInteger(amountCents) ||
        amountCents < 100 ||
        amountCents > 1_000_000 ||
        !label ||
        label.length > 200
      ) {
        return {
          ok: false,
          status: 400,
          error:
            "A professional's price must be $1–$10,000 with a short label. Nothing was created and nothing was charged.",
        };
      }
      customItems.push({ amountCents, label });
    }
  }

  const stripe = getStripe();
  if (!stripe) {
    return {
      ok: false,
      status: 501,
      error:
        "Stripe checkout not configured — STRIPE_SECRET_KEY is not set in Vercel / .env.local. No checkout session was created and nothing was charged.",
    };
  }

  const email = asString(input.email);
  const accountId = asString(input.accountId);
  const caseId = asString(input.caseId);
  const plan = asString(input.plan) as CheckoutPlan;

  // --- Resolve the Price(s) against the locked map -----------------------
  let prices: LockedStripePrice[] = [];
  if (bundleSel) {
    // The selection was already validated + priced above: charge
    // exactly the lines the validator computed — the bundle's own
    // locked Price at the full default selection, Prepared With
    // You per-form lines (quantity = the number of billable forms
    // ticked) for a smaller selection, or a humanitarian track's
    // Stage 1 base line + Stage 2 per-form lines.
    prices = [];
    for (const line of bundleSel.lines) {
      const locked = getLockedPriceById(line.priceId);
      if (!locked) {
        return {
          ok: false,
          status: 400,
          error:
            "The Price for this bundle selection is not one of the locked Stripe Prices. No checkout session was created.",
        };
      }
      prices.push({
        ...locked,
        quantity: line.quantity,
      } as LockedStripePrice & { quantity: number });
    }
  } else if (Array.isArray(input.items)) {
    if (input.items.length === 0) {
      // No locked Prices — allowed ONLY with custom items (a cart
      // charged entirely at the professional's own prices). An
      // empty basket either way is a 400.
      if (customItems.length === 0) {
        return { ok: false, status: 400, error: "items must list 1–10 locked Prices." };
      }
      prices = [];
    } else if (input.items.length > 10) {
      return { ok: false, status: 400, error: "items must list 1–10 locked Prices." };
    } else {
      for (const item of input.items as unknown as Record<string, unknown>[]) {
        const price = getLockedPriceById(asString(item?.priceId));
        if (!price) {
          return {
            ok: false,
            status: 400,
            error: `Unknown Price ID "${asString(item?.priceId)}" — not one of the locked Stripe Prices. No checkout session was created.`,
          };
        }
        const qty =
          typeof item?.quantity === "number" && item.quantity > 0
            ? Math.floor(item.quantity)
            : 1;
        prices.push({ ...price, quantity: qty } as LockedStripePrice & { quantity: number });
      }
    }
  } else {
    const price =
      getLockedPriceById(asString(input.priceId)) ??
      getLockedPriceByKey(asString(input.priceKey));
    if (!price) {
      // No locked Price — allowed ONLY with custom items (a cart
      // charged entirely at the professional's own prices).
      if (customItems.length === 0) {
        return {
          ok: false,
          status: 400,
          error:
            "A locked Price ID (or priceKey) is required — it must be one of the locked Stripe Prices. No checkout session was created.",
        };
      }
      prices = [];
    } else {
      prices = [price];
    }
  }
  const single = prices.length === 1 ? prices[0] : null;

  // --- FOUNDER EXEMPTION (Dec 3, 2026) --------------------------------
  // The founder's own preparer account is never charged the $49/mo
  // preparer subscription — no Checkout Session is ever created for
  // her for it. This guard denies only; the accountId / email here
  // are client-supplied, so they are never trusted to GRANT
  // anything, only to refuse a charge for the founder's account.
  // Every other preparer keeps the exact behaviour below.
  if (
    single?.key === "subscription_preparer" &&
    isFounderExempt(accountId || null, email || null)
  ) {
    return {
      ok: false,
      status: 400,
      error:
        "Founder — exempt from the $49/month preparer fee. No checkout session was created and nothing was charged.",
      founderExempt: true,
    };
  }

  // --- 30-DAY FREE TRIAL (Dec 4, 2026, founder approved) --------------
  // One trial per professional account, ever, with the card saved at
  // checkout (Stripe subscription trial — the card is charged
  // automatically at day 30 unless the professional cancels). The
  // checks below run BEFORE any Stripe session is created:
  //   * trial only for a single locked professional subscription
  //     Price (Preparer / Attorney / DOJ / Law Student / Employer);
  //   * founder accounts never trial (exempt, never charged);
  //   * the account must exist, its email must match the account on
  //     file, and its role must match the price's role — a trial is
  //     tied to the account that registered it, never to a
  //     client-supplied id alone;
  //   * any prior subscriptions row with a trial price key (any
  //     status) or a trialing/active profile refuses with 409 — one
  //     trial per account, ever.
  // The check needs the account store: without it the trial cannot
  // start (fail closed — a trial with no one-trial check could be
  // repeated). No card data is read, stored or logged here.
  const trialRequested = input.trial === true;
  if (trialRequested) {
    if (!single || prices.length !== 1 || !isTrialPriceKey(single.key)) {
      return {
        ok: false,
        status: 400,
        error:
          "The 30-day free trial applies to one professional subscription at a time (Preparer $49/mo, Attorney $99/mo, DOJ $24.50/$49.50/mo, Law Student $35/mo, Employer $49/mo). Nothing was created and nothing was charged.",
      };
    }
    if (isFounderExempt(accountId || null, email || null)) {
      return {
        ok: false,
        status: 400,
        error:
          "Founder — exempt from the subscription fee. No trial is needed and none is started.",
        founderExempt: true,
      };
    }
    if (!accountId) {
      return {
        ok: false,
        status: 400,
        error:
          "A 30-day free trial needs the account it belongs to. Register first, then start the trial from your account. Nothing was created and nothing was charged.",
      };
    }
    const trialAdmin = input.admin ?? getServiceClient();
    if (!trialAdmin) {
      return {
        ok: false,
        status: 501,
        error:
          "The 30-day free trial needs the account store connected — it is not set, so the one-trial check cannot run. Nothing was created and nothing was charged.",
      };
    }
    let accountEmail: string | null = null;
    let accountRole: string | null = null;
    let profileStatus: string | null = null;
    let priorSubscriptions: TrialEligibilityRow[] = [];
    try {
      const { data: accountRow } = await trialAdmin
        .from("accounts")
        .select("email, role")
        .eq("id", accountId)
        .maybeSingle();
      const account = (accountRow ?? {}) as Record<string, unknown>;
      accountEmail = typeof account.email === "string" ? account.email : null;
      accountRole = typeof account.role === "string" ? account.role : null;
      const { data: subRows } = await trialAdmin
        .from("subscriptions")
        .select("price_key, status")
        .eq("account_id", accountId)
        .limit(50);
      priorSubscriptions = (Array.isArray(subRows) ? subRows : []).map(
        (r) => {
          const rec = r as Record<string, unknown>;
          return {
            price_key: typeof rec.price_key === "string" ? rec.price_key : "",
            status: typeof rec.status === "string" ? rec.status : "",
          };
        }
      );
      const { data: profileRow } = await trialAdmin
        .from("professional_profiles")
        .select("subscription_status")
        .eq("account_id", accountId)
        .maybeSingle();
      const profile = (profileRow ?? {}) as Record<string, unknown>;
      profileStatus =
        typeof profile.subscription_status === "string"
          ? profile.subscription_status
          : null;
    } catch {
      return {
        ok: false,
        status: 502,
        error:
          "The one-trial check could not be read — nothing was created and nothing was charged. Try again in a moment.",
      };
    }
    if (!accountEmail && !accountRole) {
      return {
        ok: false,
        status: 400,
        error:
          "No account matches this trial request. Register first, then start the trial from your account. Nothing was created and nothing was charged.",
      };
    }
    const eligibility = checkTrialEligibility({
      accountId,
      email,
      priceKey: single.key,
      priorSubscriptions,
      accountEmail,
      accountRole,
      profileSubscriptionStatus: profileStatus,
      founderExempt: false,
    });
    if (!eligibility.eligible) {
      return {
        ok: false,
        status: eligibility.status,
        error: eligibility.error,
        trialAlreadyUsed: eligibility.status === 409,
      };
    }
  }

  // --- Never charge twice for the same DIY unlock ------------------------
  if (
    single &&
    (single.key === "diy_form" || single.key === "diy_bundle") &&
    caseId &&
    accountId &&
    typeof input.formCode === "string" &&
    DIY_FORM_CODES.includes(input.formCode)
  ) {
    const unlock = await getDiyUnlockForCase(
      accountId,
      caseId,
      input.formCode
    );
    if (unlock.configured && unlock.unlocked) {
      return {
        ok: false,
        status: 409,
        error:
          diyAlreadyPaidNotice(unlock) ??
          "Already paid — this DIY unlock is already confirmed in our records. You will not be charged again.",
        alreadyPaid: true,
        unlockedBy: unlock.unlockedBy,
      };
    }
  }

  // --- Validate the plan against the Price kind ---------------------------
  // Guided DIY is gated PER FORM (Dec 12, 2026 — stripePrices.ts,
  // GUIDED_DIY_AVAILABLE_FORM_CODES): the Price may be sold only
  // as a single-form checkout, for a form on the verified-video
  // list, carrying that form code. Anything else — a form not on
  // the list, no form code, or the Price riding inside a
  // multi-item cart where no per-form code can be checked — is a
  // 400. The list is empty today, so every Guided DIY attempt is
  // refused here, exactly as the old global flag refused it.
  const guidedDiyPrice = prices.find((pr) => pr.key === "guided_diy_form");
  if (guidedDiyPrice) {
    if (!single || single.key !== "guided_diy_form") {
      return {
        ok: false,
        status: 400,
        error:
          "Guided DIY is bought one form at a time, from that form's own page — it cannot ride inside a multi-item checkout. No checkout session was created and nothing was charged.",
      };
    }
    if (!isGuidedDiyAvailableForForm(input.formCode)) {
      return {
        ok: false,
        status: 400,
        error:
          typeof input.formCode === "string" && input.formCode
            ? `Guided DIY is not available for Form ${input.formCode} yet — its teaching video is not ready. No checkout session was created and nothing was charged.`
            : "Guided DIY is sold per form — this checkout does not name a form whose teaching video is ready. No checkout session was created and nothing was charged.",
      };
    }
  }
  // Any OTHER wired-but-not-offered Price can never be sold.
  // An entry may carry its own truthful refusal
  // (`notOfferedMessage`, stripePrices.ts) when the generic
  // "is not offered yet" sentence would misstate reality —
  // VAWA is the standing example: the service IS offered, priced
  // by selection; only its retired flat Price is not.
  const notOffered = prices.find(
    (pr) => pr.key !== "guided_diy_form" && !isOfferedPrice(pr)
  );
  if (notOffered) {
    return {
      ok: false,
      status: 400,
      error:
        notOffered.notOfferedMessage ??
        `${notOffered.label} is not offered yet — no checkout session was created and nothing was charged.`,
    };
  }
  // An unrecognised plan is REJECTED, never silently converted to
  // Pay in Full (Dec 10, 2026): monthly_6 / monthly_12 were retired
  // from sale, and quietly changing a client's payment plan would be
  // a false charge. Only "full" and "installments_3" are sold.
  if (plan && !PLANS.includes(plan)) {
    return {
      ok: false,
      status: 400,
      error: `Payment plan "${plan}" is not offered — choose Pay in Full or Pay in 3 (bundles are Pay in Full only). No checkout session was created and nothing was charged.`,
    };
  }
  // METHOD (Dec 11, 2026): an unrecognised method is REJECTED,
  // never silently dropped — the same fail-closed rule as plans
  // above. And the method must agree with the Price it rides on:
  // Prepared For You is the $450 Price and Prepared With You the
  // $250 Price; a mismatch would charge the wrong amount for the
  // named service.
  const method = asString(input.method);
  if (method && !isOrderMethod(method)) {
    return {
      ok: false,
      status: 400,
      error: `Method "${method}" is not offered — choose DIY, Guided DIY, Review, Prepared With You or Prepared For You. No checkout session was created and nothing was charged.`,
    };
  }
  if (single && method === "for_you" && single.key !== "prepared_for_you_form") {
    return {
      ok: false,
      status: 400,
      error: "Prepared For You is the $450 per-form Price — this checkout does not carry it. No checkout session was created and nothing was charged.",
    };
  }
  if (single && method === "with_you" && single.key === "prepared_for_you_form") {
    return {
      ok: false,
      status: 400,
      error: "Prepared With You is the $250 per-form Price — this checkout carries the $450 Prepared For You Price. No checkout session was created and nothing was charged.",
    };
  }
  // Guided DIY method/Price agreement (Dec 12, 2026) — the same
  // fail-closed rule as the two checks above: the named method
  // and the charged Price must be the same service.
  if (single && method === "guided_diy" && single.key !== "guided_diy_form") {
    return {
      ok: false,
      status: 400,
      error: "Guided DIY is the $75 per-form Price — this checkout does not carry it. No checkout session was created and nothing was charged.",
    };
  }
  if (single && single.key === "guided_diy_form" && method && method !== "guided_diy") {
    return {
      ok: false,
      status: 400,
      error: "Guided DIY is the $75 video course — this checkout names a different method for it. No checkout session was created and nothing was charged.",
    };
  }

  // --- STATE GEO-GATE (Dec 12, 2026 — lib/stateGate.ts) ------------------
  // Paid PREPARER services are regulated by the CLIENT's state.
  // The decision comes from what the server resolved (method +
  // locked Price keys + bundle selection + professional custom
  // items), never from a client-supplied flag. OPEN services
  // (DIY, Guided DIY, membership, rent, translation…) proceed in
  // every state with or without a stated state — the unlock rule.
  // A PREPARER service needs the client's own stated state:
  // Tier 3 refuses (attorney/DOJ door), Tier 2 proceeds with the
  // rider notice, Tier 1 / unresearched proceed. The state is
  // logged best-effort (migration 0064) and rides the session
  // metadata — the gate decides identically whether or not the
  // log table exists yet.
  const gate: GeoGateDecision = geoGateDecision({
    serviceClass: classifyCheckoutService({
      method: method || null,
      priceKeys: prices.map((p) => p.key),
      bundleSelection: bundleSel != null,
      customItemCount: customItems.length,
    }),
    clientState: input.clientState,
  });
  if (gate.serviceClass === "preparer" && gate.state) {
    try {
      const logClient = input.admin ?? getServiceClient();
      if (logClient) {
        await logClient.from("checkout_state_log").insert({
          client_state: gate.state,
          geo_tier: String(gate.tier),
          service_class: gate.serviceClass,
          outcome: gate.action === "proceed" ? "proceed" : "blocked_tier3",
          price_keys: prices.map((p) => p.key).join(",") || null,
          source:
            typeof input.metadataExtra?.source === "string"
              ? input.metadataExtra.source
              : "api_checkout",
          account_id: accountId || null,
          case_id: caseId || null,
        });
      }
    } catch {
      // The log is a report feed, never a gate dependency: a
      // missing table (migration 0064 not yet run) or a failed
      // insert changes nothing about the decision above.
    }
  }
  if (gate.action !== "proceed") {
    return {
      ok: false,
      status: 400,
      error: gate.message ?? "This checkout cannot proceed. Nothing was charged.",
      geoGate: {
        state: gate.state,
        tier: gate.tier == null ? null : String(gate.tier),
        action: gate.action,
      },
    };
  }

  const effectivePlan: CheckoutPlan =
    plan && PLANS.includes(plan) ? plan : "full";
  if (prices.length > 1 && effectivePlan !== "full") {
    return {
      ok: false,
      status: 400,
      error: "Pay in 3 applies to one Price at a time — multi-item checkout is Pay in Full only.",
    };
  }
  // Bundles are PAY IN FULL ONLY (founder, Dec 10, 2026).
  if (single?.bundle && effectivePlan !== "full") {
    return {
      ok: false,
      status: 400,
      error: "Bundles are Pay in Full only — no Pay in 3 on a bundle. No checkout session was created.",
    };
  }
  if (single && single.kind !== "one_time" && effectivePlan !== "full") {
    // Recurring Prices: "full" means "start the subscription".
    return {
      ok: false,
      status: 400,
      error: `Plan "${effectivePlan}" does not apply to recurring Price ${single?.priceId}.`,
    };
  }
  // Founder correction (Dec 4, 2026): Pay in Full or Pay in 3 ONLY.
  // Monthly 6/12 are no longer offered, so fail closed here too — the
  // same rejection /api/popup-onboarding and the storefront checkout
  // already apply. The Monthly Stripe Prices stay in the catalog
  // (never deleted or archived) and the webhook still applies the
  // stop to any legacy monthly subscription; no NEW monthly checkout
  // can be created from this route.
  if ((["monthly_6", "monthly_12"] as string[]).includes(effectivePlan)) {
    return {
      ok: false,
      status: 400,
      error: "Monthly plans are no longer offered. Pay in Full or Pay in 3.",
    };
  }

  const isSubscription = Boolean(single && single.kind !== "one_time");
  // Pay-in-3 base total: the server-computed prep total (tier +
  // speed) when the caller supplies it, else the single Price
  // amount. The base is never a client-supplied number.
  const installmentBaseCents =
    typeof input.installmentBaseCents === "number" &&
    Number.isInteger(input.installmentBaseCents) &&
    input.installmentBaseCents > 0
      ? input.installmentBaseCents
      : single?.amountCents ?? 0;
  const totalCents =
    effectivePlan === "installments_3" && installmentBaseCents > 0
      ? installmentBaseCents
      : prices.reduce(
          (sum, p) => sum + p.amountCents * ((p as LockedStripePrice & { quantity?: number }).quantity ?? 1),
          0
        ) + customItems.reduce((sum, c) => sum + c.amountCents, 0);

  // Dec 18, 2026: the base is resolved through lib/appUrl.ts —
  // the raw NEXT_PUBLIC_APP_URL value was the stale pre-move
  // vercel.app domain in production (see the Dec 12 Connect fix),
  // which made every success/cancel return URL 404. An explicit
  // appUrl from a caller still wins; the env value no longer can
  // mint a dead return URL.
  const appUrl = (input.appUrl ?? resolveAppUrl(process.env.NEXT_PUBLIC_APP_URL)).replace(/\/$/, "");
  const successPath = safePath(input.successPath, "/portal?checkout=success");
  const cancelPath = safePath(input.cancelPath, "/portal?checkout=cancelled");
  const successUrl =
    input.successUrl ??
    `${appUrl}${successPath}${successPath.includes("?") ? "&" : "?"}session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = input.cancelUrl ?? `${appUrl}${cancelPath}`;

  const metadata: Record<string, string> = {
    ...(input.metadataExtra ?? {}),
    price_id: prices.map((p) => p.priceId).join(","),
    price_key: prices.map((p) => p.key).join(","),
    plan: effectivePlan,
    total_cents: String(totalCents),
  };
  // 30-day free trial: the webhook reads trial:"true" to record the
  // subscription as 'trialing' (not 'active') with the Stripe trial
  // end as current_period_end.
  if (trialRequested) {
    metadata.trial = "true";
    metadata.trial_days = String(TRIAL_DAYS);
  }
  // Professional pricing (Dec 4, 2026): the audit trail for a
  // session that charges the professional's own prices — which
  // items, at what amounts. The webhook + fulfillment re-derive
  // the same amounts from the stored cart; this metadata only
  // records why the session total differs from the locked sum.
  if (customItems.length > 0) {
    metadata.professional_pricing = "own";
    metadata.custom_total_cents = String(
      customItems.reduce((s, c) => s + c.amountCents, 0)
    );
    metadata.custom_items = customItems
      .map((c) => `${c.label}:${c.amountCents}`)
      .join(";")
      .slice(0, 500);
  }
  // FIX (Nov 28, 2026): the webhook needs to know WHICH form a
  // payment was for, so it can write invoices.form_code and the
  // diy_unlocks row. Before this fix no form_code ever reached the
  // webhook: body.formCode was only used for the already-paid
  // check above. Record it here — a validated DIY registry code
  // first, else the single Price's locked formCode (e.g. I-485).
  // Never a client-invented string: the webhook re-validates it
  // against the locked map before trusting it.
  if (
    typeof input.formCode === "string" &&
    DIY_FORM_CODES.includes(input.formCode)
  ) {
    metadata.form_code = input.formCode;
  } else if (single?.formCode) {
    metadata.form_code = single.formCode;
  }
  if (accountId) metadata.account_id = accountId;
  if (caseId) metadata.case_id = caseId;
  // Bundle form selection (Dec 11, 2026): the webhook and the case
  // record read WHICH forms were ticked from these keys — the
  // billable forms the client chose, the bundle they belong to,
  // and whether the charge was the bundle's full-set Price or
  // per-form lines.
  if (bundleSel) {
    metadata.bundle_slug = bundleSel.slug;
    metadata.bundle_forms = bundleSel.billableCodes.join(",");
    metadata.bundle_selection_mode = bundleSel.mode;
  }
  // The chosen METHOD rides in the metadata (Dec 11, 2026) so the
  // webhook / case record can show how this form is being prepared
  // ("I-765 — Prepared For You — $450").
  if (method) metadata.method = method;
  // The client's stated state + its research tier ride with the
  // order (Dec 12, 2026 — the state geo-gate): the case record
  // can show which regime the order was taken under. Tier 2
  // carries the rider state honestly: pending_signature — the
  // riders addendum is drafted, not adopted.
  if (gate.state) {
    metadata.client_state = gate.state;
    metadata.geo_tier = String(gate.tier);
    if (gate.tier === 2) metadata.state_rider_status = "pending_signature";
  }

  try {
    // --- Pay in 3: charge Instalment 1 only, as a custom amount ---------
    // Stripe has no native Pay-in-3. The locked Price is NOT charged in
    // full here; the first split instalment (see lib/stripe.ts
    // splitInvoices — $999 splits $333.00 / $333.00 / $333.00) is
    // charged now, and instalments 2–3 are collected on the days the
    // client picked through a Stripe Subscription Schedule created
    // by the webhook (lib/payIn3Schedule.ts). The card is saved at
    // checkout (payment_method_options.card.setup_future_usage,
    // above) so the schedule can charge it.
    // A cart charged entirely at the professional's own prices has
    // no locked Price at all (single is null) — the instalment is
    // still split from installmentBaseCents, and the product name
    // falls back to the first custom item's label.
    if (effectivePlan === "installments_3" && (single || customItems.length > 0)) {
      const splits = splitInvoices(installmentBaseCents, "installments_3");
      const first = splits[0];
      const warnings: string[] = [];
      let paymentPlanRecorded = false;
      // DOUBLE-RECORD PREVENTION (Dec 3, 2026): the order step
      // (confirm-intake-order / popup-onboarding) already inserted
      // the payment_plans row for this case+plan — with the correct
      // prep total (tier + speed) and the provider id. Inserting
      // here would create a SECOND row (provider_id null, total =
      // the single Price amount, i.e. WITHOUT the speed fee), and
      // the webhook's Pay-in-3 paid_cents update (which matches on
      // case_id + pay_choice, no limit) would then hit both rows.
      // Callers that already recorded the plan pass
      // skipPaymentPlanInsert: true. The plain /api/checkout
      // caller passes nothing, so its behaviour is unchanged.
      if (input.skipPaymentPlanInsert) {
        // No insert, no warning — the order's row is the record.
      } else if (caseId && accountId) {
        const admin = input.admin ?? getServiceClient();
        if (admin) {
          const { error } = await admin.from("payment_plans").insert({
            case_id: caseId,
            client_id: accountId,
            provider_id: null,
            total_service_fee_cents: installmentBaseCents,
            pay_choice: "installments_3",
            installment_amounts_cents: splits.map((s) => s.amountCents),
            paid_cents: 0,
            status: "active",
          });
          if (error) warnings.push(`Payment plan could not be recorded in the database: ${error.message}. Instalments 2–3 are still owed before filing.`);
          else paymentPlanRecorded = true;
        } else {
          warnings.push("Supabase is not configured, so the Pay-in-3 plan was not recorded in the database — instalments 2–3 must be tracked manually.");
        }
      } else {
        warnings.push("No case/account was supplied, so the Pay-in-3 plan was not recorded in the database — instalments 2–3 must be tracked manually.");
      }
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer_email: email || undefined,
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: first.amountCents,
              product_data: { name: `${single?.label ?? customItems[0].label} — Instalment 1 of 3` },
            },
            quantity: 1,
          },
        ],
        // Pay-in-3 scheduling (Dec 4, 2026): save the card the
        // client pays with, so the webhook can charge instalments
        // 2 and 3 automatically on the days the client picked
        // (Stripe Subscription Schedule — lib/payIn3Schedule.ts).
        // Without this, no card is saved and the schedule cannot
        // charge; a card that cannot be saved off-session falls
        // back to payment links (the webhook handles it).
        payment_method_options: {
          card: { setup_future_usage: "off_session" },
        },
        metadata: { ...metadata, installment: "1_of_3", installment_amount_cents: String(first.amountCents) },
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      // A null session.url is passed through as-is (the old
      // /api/checkout behaviour); the popup route treats null as
      // a 502 and never redirects to it.
      return {
        ok: true,
        url: session.url,
        sessionId: session.id,
        mode: "payment",
        plan: "installments_3",
        priceId: single?.priceId ?? "custom",
        chargedNowCents: first.amountCents,
        totalCents: installmentBaseCents,
        remainingInstalments: splits.slice(1).map((s) => ({ label: s.label, amountCents: s.amountCents, dueDate: s.dueDate })),
        note: "Pay in 3: only Instalment 1 is charged at checkout. Instalments 2 and 3 are charged automatically on the days the client picked, to the card used here (Stripe Subscription Schedule, created by the webhook after payment). If no card can be saved for automatic charging, payment links are emailed instead. The 50% missed-payment rule is handled manually; Stripe cannot enforce it.",
        warnings,
        paymentPlanSkipped: Boolean(input.skipPaymentPlanInsert),
        paymentPlanRecorded,
        ...(gate.notice ? { stateNotice: gate.notice } : {}),
      };
    }

    // --- Pay in Full (one or several one-time Prices) / Subscription -----
    // Locked Prices ride as price IDs; a professional's own prices
    // ride beside them as inline price_data (the same shape the
    // Pay-in-3 branch already uses for Instalment 1).
    // 30-day free trial: subscription_data.trial_period_days = 30
    // (Stripe charges nothing at checkout) and
    // payment_method_collection "always" (the card IS collected and
    // saved — that is the point of the trial: it is charged
    // automatically at day 30 unless the professional cancels).
    const session = await stripe.checkout.sessions.create({
      mode: isSubscription ? "subscription" : "payment",
      customer_email: email || undefined,
      line_items: [
        ...prices.map((p) => ({
          price: p.priceId,
          quantity: (p as LockedStripePrice & { quantity?: number }).quantity ?? 1,
        })),
        ...customItems.map((c) => ({
          price_data: {
            currency: "usd",
            unit_amount: c.amountCents,
            product_data: { name: c.label },
          },
          quantity: 1,
        })),
      ],
      ...(trialRequested
        ? {
            subscription_data: { trial_period_days: TRIAL_DAYS },
            payment_method_collection: "always" as const,
          }
        : {}),
      metadata,
      success_url: successUrl,
      cancel_url: cancelUrl,
    });
    // A null session.url is passed through as-is (the old
    // /api/checkout behaviour); the popup route treats null as
    // a 502 and never redirects to it.
    const note = trialRequested
      ? `30-day free trial — $0 due today. ${TRIAL_CARD_NOTICE} After the trial, ${single?.label ?? "your subscription"} continues at the locked monthly price until you cancel. Your directory listing activates once verification is approved — a trial alone never lists an unverified professional.`
      : isSubscription
        ? "Recurring subscription — open-ended (no cycle stop). Cancel anytime."
        : customItems.length > 0
          ? "Pay in Full — one payment for the full amount, including this professional's own price for one or more services. USCIS government fees are separate and are never part of this payment."
          : "Pay in Full — one payment for the full locked amount. USCIS government fees are separate and are never part of this payment.";

    return {
      ok: true,
      url: session.url,
      sessionId: session.id,
      mode: isSubscription ? "subscription" : "payment",
      plan: effectivePlan,
      priceId:
        single?.priceId ??
        (customItems.length > 0 && prices.length === 0
          ? "custom"
          : prices.map((p) => p.priceId).join(",")),
      totalCents,
      note,
      warnings: [],
      paymentPlanSkipped: false,
      paymentPlanRecorded: false,
      ...(trialRequested ? { trial: true as const } : {}),
      ...(gate.notice ? { stateNotice: gate.notice } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: `Stripe could not create a Checkout Session: ${err instanceof Error ? err.message : "unknown error"}. Nothing was charged.`,
    };
  }
}
