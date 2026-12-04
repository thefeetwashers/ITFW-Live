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
//     132 locked map — an unknown Price ID is rejected with 400.
//     Never accept an arbitrary price, never invent a Price ID.
//   * Plans: "full" (default for one-time Prices; `items` 1–10
//     allowed ONLY with plan "full"); "installments_3" (one-time
//     Prices only — Stripe has NO native Pay-in-3, so Checkout
//     charges Instalment 1 only as a custom one-time amount and
//     instalments 2–3 are collected on the days the client picked
//     through a Stripe Subscription Schedule created by the webhook
//     (lib/payIn3Schedule.ts) — the card is saved at checkout via
//     setup_future_usage "off_session"; when no card can be saved,
//     payment links are emailed instead);
//     "monthly_6" / "monthly_12" (bundle monthly Prices only —
//     the 6/12-payment stop is applied by the webhook via a
//     Subscription Schedule on checkout.session.completed).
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
import { isFounderExempt } from "./founderExemption";
import {
  getLockedPriceById,
  getLockedPriceByKey,
  type LockedStripePrice,
} from "./stripePrices";
import { splitInvoices } from "./stripe";
import {
  DIY_FORM_CODES,
  diyAlreadyPaidNotice,
  getDiyUnlockForCase,
} from "./diy";

export type CheckoutPlan = "full" | "installments_3" | "monthly_6" | "monthly_12";

const PLANS: CheckoutPlan[] = ["full", "installments_3", "monthly_6", "monthly_12"];

export interface CheckoutSessionItemInput {
  priceId: string;
  quantity?: number;
}

export interface CreateCheckoutSessionInput {
  email?: string;
  accountId?: string;
  caseId?: string;
  priceId?: string;
  priceKey?: string;
  items?: CheckoutSessionItemInput[];
  plan?: string;
  formCode?: string;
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
  /** True when the installments_3 payment_plans insert was skipped
   *  because the order already recorded the plan row. */
  paymentPlanSkipped: boolean;
  /** True when this call inserted a payment_plans row. */
  paymentPlanRecorded: boolean;
}

export interface CheckoutSessionFailure {
  ok: false;
  status: number;
  error: string;
  founderExempt?: boolean;
  alreadyPaid?: boolean;
  unlockedBy?: string | null;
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
  if (Array.isArray(input.items)) {
    if (input.items.length === 0 || input.items.length > 10) {
      return { ok: false, status: 400, error: "items must list 1–10 locked Prices." };
    }
    for (const item of input.items as unknown as Record<string, unknown>[]) {
      const price = getLockedPriceById(asString(item?.priceId));
      if (!price) {
        return {
          ok: false,
          status: 400,
          error: `Unknown Price ID "${asString(item?.priceId)}" — not one of the 132 locked Stripe Prices. No checkout session was created.`,
        };
      }
      const qty =
        typeof item?.quantity === "number" && item.quantity > 0
          ? Math.floor(item.quantity)
          : 1;
      prices.push({ ...price, quantity: qty } as LockedStripePrice & { quantity: number });
    }
  } else {
    const price =
      getLockedPriceById(asString(input.priceId)) ??
      getLockedPriceByKey(asString(input.priceKey));
    if (!price) {
      return {
        ok: false,
        status: 400,
        error:
          "A locked Price ID (or priceKey) is required — it must be one of the 132 locked Stripe Prices. No checkout session was created.",
      };
    }
    prices = [price];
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
  const requestedPlan: CheckoutPlan =
    plan && PLANS.includes(plan) ? plan : single?.cycles ? `monthly_${single.cycles}` as CheckoutPlan : "full";
  // A bundle monthly Price is always a fixed-cycle plan, even if the
  // caller passed "full" — otherwise the webhook would never know to
  // apply the 6/12-payment stop.
  const effectivePlan: CheckoutPlan =
    single?.cycles && requestedPlan === "full"
      ? (`monthly_${single.cycles}` as CheckoutPlan)
      : requestedPlan;
  if (prices.length > 1 && effectivePlan !== "full") {
    return {
      ok: false,
      status: 400,
      error: "Pay in 3 and Monthly plans apply to one Price at a time — multi-item checkout is Pay in Full only.",
    };
  }
  if (single?.kind === "one_time" && effectivePlan !== "full" && effectivePlan !== "installments_3") {
    return {
      ok: false,
      status: 400,
      error: `Plan "${effectivePlan}" does not apply to one-time Price ${single.priceId}. Use "full" or "installments_3".`,
    };
  }
  if (single?.kind !== "one_time" && effectivePlan !== "full") {
    // Recurring Prices: "full" means "start the subscription".
    // monthly_6/12 is only valid on a bundle monthly Price with cycles.
    if (!(single?.cycles && effectivePlan === `monthly_${single.cycles}`)) {
      return {
        ok: false,
        status: 400,
        error: `Plan "${effectivePlan}" does not apply to recurring Price ${single?.priceId}.`,
      };
    }
  }
  if (single?.cycles && effectivePlan !== `monthly_${single.cycles}`) {
    return {
      ok: false,
      status: 400,
      error: `Bundle monthly Price ${single.priceId} is a ${single.cycles}-payment plan — use plan "monthly_${single.cycles}", not "${effectivePlan}".`,
    };
  }

  const isSubscription =
    (single && single.kind !== "one_time") || effectivePlan === "monthly_6" || effectivePlan === "monthly_12";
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
    effectivePlan === "installments_3" && single
      ? installmentBaseCents
      : prices.reduce(
          (sum, p) => sum + p.amountCents * ((p as LockedStripePrice & { quantity?: number }).quantity ?? 1),
          0
        );

  const appUrl =
    (input.appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://immigration.niptei.com/app").replace(/\/$/, "");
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
  if (single?.cycles) {
    metadata.cycles = String(single.cycles);
    metadata.bundle_total_cents = String(single.totalCents ?? single.amountCents * single.cycles);
    if (single.monthlyDriftCents !== undefined && single.monthlyDriftCents !== 0) {
      metadata.monthly_drift_cents = String(single.monthlyDriftCents);
    }
  }

  try {
    // --- Pay in 3: charge Instalment 1 only, as a custom amount ---------
    // Stripe has no native Pay-in-3. The locked Price is NOT charged in
    // full here; the first split instalment (see lib/stripe.ts
    // splitInvoices — $1,799 splits $599.67 / $599.67 / $599.66) is
    // charged now, and instalments 2–3 are collected on the days the
    // client picked through a Stripe Subscription Schedule created
    // by the webhook (lib/payIn3Schedule.ts). The card is saved at
    // checkout (payment_method_options.card.setup_future_usage,
    // above) so the schedule can charge it.
    if (effectivePlan === "installments_3" && single) {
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
              product_data: { name: `${single.label} — Instalment 1 of 3` },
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
        priceId: single.priceId,
        chargedNowCents: first.amountCents,
        totalCents: installmentBaseCents,
        remainingInstalments: splits.slice(1).map((s) => ({ label: s.label, amountCents: s.amountCents, dueDate: s.dueDate })),
        note: "Pay in 3: only Instalment 1 is charged at checkout. Instalments 2 and 3 are charged automatically on the days the client picked, to the card used here (Stripe Subscription Schedule, created by the webhook after payment). If no card can be saved for automatic charging, payment links are emailed instead. The 50% missed-payment rule is handled manually; Stripe cannot enforce it.",
        warnings,
        paymentPlanSkipped: Boolean(input.skipPaymentPlanInsert),
        paymentPlanRecorded,
      };
    }

    // --- Pay in Full (one or several one-time Prices) / Subscription -----
    const session = await stripe.checkout.sessions.create({
      mode: isSubscription ? "subscription" : "payment",
      customer_email: email || undefined,
      line_items: prices.map((p) => ({
        price: p.priceId,
        quantity: (p as LockedStripePrice & { quantity?: number }).quantity ?? 1,
      })),
      metadata,
      success_url: successUrl,
      cancel_url: cancelUrl,
    });
    // A null session.url is passed through as-is (the old
    // /api/checkout behaviour); the popup route treats null as
    // a 502 and never redirects to it.
    const note =
      isSubscription && single?.cycles
        ? `Monthly plan: $${(single.amountCents / 100).toFixed(2)}/mo for ${single.cycles} payments, total $${((single.totalCents ?? single.amountCents * single.cycles) / 100).toFixed(2)}${single.monthlyDriftCents ? ` — Standard monthly totals drift ${single.monthlyDriftCents > 0 ? "+" : ""}${single.monthlyDriftCents}c vs the $1,799 bundle total (founder's exact monthly amounts, not changed).` : ""} The ${single.cycles}-payment stop is applied by the webhook (Subscription Schedule, ${single.cycles} iterations) when checkout completes — until then the subscription would run forever by default.`
        : isSubscription
          ? "Recurring subscription — open-ended (no cycle stop). Cancel anytime."
          : "Pay in Full — one payment for the full locked amount. USCIS government fees are separate and are never part of this payment.";

    return {
      ok: true,
      url: session.url,
      sessionId: session.id,
      mode: isSubscription ? "subscription" : "payment",
      plan: effectivePlan,
      priceId: single?.priceId ?? prices.map((p) => p.priceId).join(","),
      totalCents,
      note,
      warnings: [],
      paymentPlanSkipped: false,
      paymentPlanRecorded: false,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: `Stripe could not create a Checkout Session: ${err instanceof Error ? err.message : "unknown error"}. Nothing was charged.`,
    };
  }
}
