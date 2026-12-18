// POST /api/fee-calculator-purchase — signed-in client purchase
// from the Fee Calculator / cart (Dec 3, 2026).
//
// The public Fee Calculator and the cart hand a selection to the
// portal buy page (/buy). That page signs the client in first
// (or sends them to /login?returnTo=...), then POSTs here with
// the session Bearer token. This route is the thin wrapper that
// feeds the selection into the ONE intake-order code path — the
// same validateIntakeOrder + createIntakeOrder +
// createCheckoutSession the popup onboarding and the guided
// intake use. No second checkout exists. Stripe Prices are
// resolved here from the FLAT locked map (lib/stripePrices.ts):
// we_file_it_form per billable prep item, bundle_family for the
// full Family Bundle, speed_rush / speed_express for the speed fee.
//
// Contract (JSON):
//   POST /api/fee-calculator-purchase
//   Authorization: Bearer <Supabase access token> (required)
//   {
//     "items": [{ "kind": "form"|"bundle", "form": "I-485"|"BUNDLE" }],
//       // FLAT MODEL (Dec 10, 2026): no tiers. A legacy "tier" /
//       // "companionTier" field is accepted and IGNORED — pricing
//       // is the one flat price per form, derived server-side.
//     "speed": "standard"|"rush"|"express",
//     "paymentPlan": "full_upfront"|"installments_3",  // Monthly is NOT offered
//       (founder Dec 4, 2026 ~4:55 AM) — a monthly value is rejected
//       fail-closed below, before anything is created.
//     "filingMethod": "online"|"paper",
//     "providerSlug": "" | "<slug>",   // empty = founder default
//     "spouseMedicalFlag": false,     // optional
//     "userDirection": "yes"          // required
//     "bundleSelectedForms": ["I-130", ...] | null,  // bundle only:
//       the family-bundle forms the client picked (Dec 4, 2026);
//       absent or all 7 = the whole bundle at the locked price,
//       a subset is priced form-by-form (server re-validates).
//     "installmentDueDates": ["YYYY-MM-DD", "YYYY-MM-DD"] | null,
//       // Pay in 3 only: the days the client picked for instalments
//       // 2 and 3 (Dec 4, 2026); absent = system monthly dates.
//   }
//
// What it does, in order:
//   (a) Resolves the caller from the Bearer token
//       (resolveDiyCaller — never an account id from the body).
//       No token → 401. No account → 403.
//   (b) Loads the caller's accounts row and requires role
//       "client": this checkout buys a service for the caller's
//       OWN account. A preparer / attorney / admin cannot buy a
//       client service into their own professional account here.
//   (c) Requires userDirection === "yes" (missing or anything
//       else → 400, NOTHING created).
//   (d) Exactly ONE service item (kind form|bundle) per request:
//       each purchase creates exactly ONE case + ONE order +
//       ONE invoice set. A cart with several services is bought
//       one service at a time from the buy page. DIY / Review /
//       RFE / quoted items are NOT intake orders → 400 with the
//       plain next step.
//   (e) Maps the form to its intake goal (lib/feeCalculator-
//       Purchase.ts). A form with no goal (I-130 / I-485 / I-864
//       alone, I-730) → 400 with the honest next step.
//   (f) Validates with the shared validateIntakeOrder
//       (providerSlug defaults to the founder). Nothing is
//       pre-selected: a missing speed / plan / method is
//       rejected, never defaulted.
//   (g) Resolves the selection to locked Stripe Price(s) BEFORE
//       creating anything — a selection that cannot be charged
//       this way (e.g. Pay in 3 on TPS, or a monthly plan value —
//       Monthly is not offered, founder Dec 4, 2026 ~4:55 AM)
//       fails here with 400 and creates nothing.
//   (h) Creates the order via the shared lib (real case +
//       service order + draft invoices + payment plan + lead +
//       lifecycle + checklist). The order is created under the
//       CALLER's own account: createIntakeOrder finds the client
//       by the caller's email, and the caller IS that account —
//       no duplicate account is ever created for an email that
//       already has one, and a stranger cannot buy into someone
//       else's account by typing their email (the email comes
//       from the verified session, never from the request body).
//   (i) Logs the User Direction to audit_log
//       (action "fee_calculator_purchase_user_direction",
//       ids/codes only — NEVER PII, NEVER money; a failed audit
//       insert never fails the order).
//   (j) Creates the Stripe Checkout Session via the shared lib
//       (metadata = the /api/checkout metadata PLUS
//       source:"fee_calculator_purchase" and invoice_id =
//       firstInvoiceId, so the webhook marks THAT draft invoice
//       paid instead of inventing a second paid row; the payment
//       plan is NOT recorded twice — skipPaymentPlanInsert).
//       Success/cancel URLs come from the REQUEST ORIGIN so the
//       client lands back on the real portal:
//       <origin>/onboarding/popup-success?session_id={CHECKOUT_SESSION_ID}&caseId=<id>
//       <origin>/onboarding/popup-cancelled?caseId=<id>
//       (the popup success page verifies the Stripe session
//       itself, so it is safe to reuse here.)
//
// On failure the response is JSON { error } — never a fake
// success. If session creation fails AFTER the order was
// created, the order is deliberately KEPT (the case is real;
// the founder sends a payment link for the first draft
// invoice) and the error says so plainly, with the caseId.
// No migration: existing tables/columns only.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  validateIntakeOrder,
  type FilingMethod,
  type PaymentPlanType,
  type SpeedId,
} from "@/lib/intakeCalculator";
import { createIntakeOrder } from "@/lib/intakeOrder";
import { createCheckoutSession, type CheckoutPlan } from "@/lib/checkoutSession";
import {
  getLockedPriceByKey,
  type LockedStripePrice,
} from "@/lib/stripePrices";
import type { IntakeDetermination } from "@/lib/intakeCalculator";
import { resolveBuyItemOrder, type BuyItemKind } from "@/lib/feeCalculatorPurchase";
import { resolveDiyCaller } from "@/lib/diy";
import { writeAuditLog } from "@/lib/auditLog";
import { getStripe } from "@/lib/stripeClient";
import type { LanguageCode } from "@/lib/i18n";

export const runtime = "nodejs";

const LANGUAGE_CODES: readonly string[] = ["en", "es", "ht", "fr", "pt", "zh", "ar"];
const OFFICE_PHONE = "(772) 971-6129";

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Price-resolution failure with the HTTP status to return.
 *  400 = the selection cannot be charged this way; 500 = a
 *  locked price is missing server-side. */
class FlatPriceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function lockedPriceOrThrow(key: string): LockedStripePrice {
  const price = getLockedPriceByKey(key);
  if (!price) {
    throw new FlatPriceError(
      500,
      `No locked Stripe Price exists for "${key}" — the price list is incomplete, so nothing was charged. Please call the office at (772) 971-6129.`
    );
  }
  return price;
}

interface FlatPriceResolution {
  prices: LockedStripePrice[];
  plan: CheckoutPlan;
  /** Pay-in-3 only: the prep total (forms + speed) instalment 1
   *  is split from. */
  installmentBaseCents?: number;
}

/**
 * Resolve a validated flat-model order to locked Stripe Prices.
 * The charged total always equals prepTotalCents: for Pay in Full
 * the item amounts sum to it (checked here); for Pay in 3 the
 * base is it. Pay in 3 is one service at a time (TPS, with two
 * prep items, is Pay in Full only here); a bundle SUBSET is one
 * service (the family bundle bought in part) and may use Pay in
 * 3 — the full bundle never reaches here on Pay in 3 because
 * validateIntakeOrder refuses it (bundles are Pay in Full only).
 */
function resolveFlatPrices(args: {
  determination: IntakeDetermination;
  paymentPlan: PaymentPlanType;
  speed: SpeedId;
  prepTotalCents: number;
}): FlatPriceResolution {
  const { determination, paymentPlan, speed, prepTotalCents } = args;
  const items = determination.prepItems;

  if (paymentPlan === "installments_3") {
    if (!determination.isBundleSubset && items.length !== 1) {
      throw new FlatPriceError(
        400,
        "Pay in 3 applies to one service at a time — this selection has more than one service. Choose Pay in Full, or pay for one service at a time. Nothing was created and nothing was charged."
      );
    }
    if (items.some((i) => i.key === "family-adjustment-bundle")) {
      throw new FlatPriceError(
        400,
        "Bundles are Pay in Full only — no Pay in 3 on a bundle. Nothing was created and nothing was charged."
      );
    }
    // One representative one-time Price; the AMOUNT charged is
    // the order total via installmentBaseCents, never the
    // representative price's own amount.
    return {
      prices: [lockedPriceOrThrow("we_file_it_form")],
      plan: "installments_3",
      installmentBaseCents: prepTotalCents,
    };
  }

  // Pay in Full: one flat Price per billable prep item ($0 items
  // — I-130A free with I-130, I-693 the doctor charges — add no
  // line) + the speed Price when not Standard.
  const prices: LockedStripePrice[] = [];
  for (const item of items) {
    if (item.key === "family-adjustment-bundle") {
      prices.push(lockedPriceOrThrow("bundle_family"));
    } else if (item.flatPriceUsd === 0) {
      continue;
    } else if (item.flatPriceUsd !== null) {
      prices.push(lockedPriceOrThrow("we_file_it_form"));
    } else {
      throw new FlatPriceError(
        500,
        `No locked Stripe Price exists for "${item.key}" — the price list is incomplete, so nothing was charged. Please call the office at (772) 971-6129.`
      );
    }
  }
  if (speed === "rush") prices.push(lockedPriceOrThrow("speed_rush"));
  if (speed === "express") prices.push(lockedPriceOrThrow("speed_express"));
  const sumCents = prices.reduce((sum, p) => sum + p.amountCents, 0);
  if (sumCents !== prepTotalCents) {
    throw new FlatPriceError(
      500,
      `The locked prices for this selection add up to ${sumCents} cents but the order total is ${prepTotalCents} cents — the amounts do not match, so nothing was charged. Please call the office at (772) 971-6129.`
    );
  }
  return { prices, plan: "full" };
}

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "Checkout is not configured yet — the office has not connected the case system. No account, case or payment was created. Please call or text (772) 971-6129.",
        notConfigured: true,
      },
      { status: 501 }
    );
  }
  if (!getStripe()) {
    return NextResponse.json(
      {
        error:
          "Payment is not configured yet — the office has not connected Stripe. No account, case or payment was created. Please call or text (772) 971-6129.",
        notConfigured: true,
      },
      { status: 501 }
    );
  }

  // (a) The caller is the verified session — never an id from the body.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // (b) The caller's own accounts row — this checkout buys for
  // the caller's OWN client account only.
  const { data: accountRow, error: accountError } = await admin
    .from("accounts")
    .select("id, role, full_name, email, preferred_language")
    .eq("id", caller.accountId)
    .maybeSingle();
  const account = accountRow as unknown as {
    id: string;
    role: string;
    full_name: string | null;
    email: string | null;
    preferred_language: string | null;
  } | null;
  if (accountError || !account) {
    return NextResponse.json(
      { error: "No Immigration account exists for this login. Nothing was created." },
      { status: 403 }
    );
  }
  if (account.role !== "client") {
    return NextResponse.json(
      {
        error:
          "This checkout is for a client buying a service for their own account. Professionals buy nothing here — a preparer, attorney or admin account cannot buy a client service into itself. Nothing was created.",
      },
      { status: 403 }
    );
  }
  const clientEmail = (account.email ?? caller.email ?? "").trim();
  const clientName = (account.full_name ?? "").trim();
  if (!clientEmail || !clientName) {
    return NextResponse.json(
      {
        error:
          "Your account is missing a name or email — finish your profile first, then buy. Nothing was created.",
      },
      { status: 400 }
    );
  }
  const preferredLanguage: LanguageCode =
    account.preferred_language && LANGUAGE_CODES.includes(account.preferred_language)
      ? (account.preferred_language as LanguageCode)
      : "en";

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  // (c) User Direction is mandatory and comes FIRST.
  if (asString(body.userDirection) !== "yes") {
    return NextResponse.json(
      {
        error:
          "To continue, confirm your direction: check the box that says you direct us to prepare your forms. Nothing was created and nothing was charged.",
      },
      { status: 400 }
    );
  }

  // (d) Exactly ONE service item per request — one purchase, one case.
  const items = Array.isArray(body.items) ? (body.items as unknown[]) : [];
  if (items.length !== 1) {
    return NextResponse.json(
      {
        error:
          "Buy one service at a time — each purchase creates one case. Pick the service to buy first; the others stay in your cart. Nothing was created and nothing was charged.",
      },
      { status: 400 }
    );
  }
  const item = (items[0] ?? {}) as Record<string, unknown>;
  const kind = asString(item.kind) as BuyItemKind;
  if (kind !== "form" && kind !== "bundle") {
    return NextResponse.json(
      {
        error:
          "That cart item is not a service order — DIY ($25) and Review ($150) are paid from your case page after your case is created, and quoted items are priced by your preparer. Buy a form or the bundle here. Nothing was created and nothing was charged.",
      },
      { status: 400 }
    );
  }
  const form = asString(item.form).toUpperCase();
  // Flat model: a legacy `tier` on the item (or `companionTier`
  // on the body) from an old cart link is accepted and IGNORED —
  // never priced from. TPS needs no companion pick: both of its
  // forms are priced flat by the intake engine.
  if (!form) {
    return NextResponse.json(
      { error: "Pick a form first — nothing is pre-selected. Nothing was created and nothing was charged." },
      { status: 400 }
    );
  }

  // Buy-page picker (Dec 4, 2026): the family-bundle forms the
  // client checked off, and the days they picked for Pay-in-3
  // instalments 2 and 3. Both are re-validated server-side by
  // validateIntakeOrder (subset ⊆ the 7 bundle forms; dates after
  // today, second after first, within a year) — a bad value is a
  // 400 there, before anything is created.
  const bundleSelectedFormsRaw = Array.isArray(body.bundleSelectedForms)
    ? (body.bundleSelectedForms as unknown[])
        .map((v) => asString(v).toUpperCase())
        .filter(Boolean)
    : null;
  const bundleSelectedForms =
    bundleSelectedFormsRaw && bundleSelectedFormsRaw.length > 0
      ? bundleSelectedFormsRaw
      : null;
  const installmentDueDatesRaw = Array.isArray(body.installmentDueDates)
    ? (body.installmentDueDates as unknown[]).map((v) => asString(v))
    : null;
  const installmentDueDates =
    installmentDueDatesRaw && installmentDueDatesRaw.length === 2
      ? (installmentDueDatesRaw as [string, string])
      : null;

  // (e) Form → goal. A form with no goal fails here, plainly.
  let mapping;
  try {
    mapping = resolveBuyItemOrder({ form, bundleSelectedForms });
  } catch (e) {
    return NextResponse.json(
      { error: `${e instanceof Error ? e.message : "That form cannot be bought online yet."} Nothing was created and nothing was charged.` },
      { status: 400 }
    );
  }

  // (f) Shared validation (providerSlug defaults to the founder).
  const speed = asString(body.speed) as SpeedId;
  const paymentPlan = asString(body.paymentPlan) as PaymentPlanType;
  // Monthly is NOT offered (founder, Dec 4, 2026 ~4:55 AM): Pay in
  // Full or Pay in 3 only. A monthly value — including one from a
  // stale cart link — is rejected fail-closed here, before any
  // validation or creation, so a monthly subscription is never
  // created through this route.
  if (paymentPlan === "monthly_6" || paymentPlan === "monthly_12") {
    return NextResponse.json(
      {
        error:
          "Monthly payment plans are not offered — choose Pay in Full or Pay in 3. Nothing was created and nothing was charged.",
      },
      { status: 400 }
    );
  }
  const filingMethod = asString(body.filingMethod) as FilingMethod;
  let validated;
  try {
    validated = validateIntakeOrder({
      providerSlug: asString(body.providerSlug),
      goal: mapping.goal,
      beneficiaryLocation: mapping.beneficiaryLocation,
      filingMethod,
      speed,
      paymentPlan,
      premiumProcessing: false,
      clientName,
      clientEmail,
      clientPhone: undefined,
      preferredLanguage,
      installmentDueDates,
      bundleSelectedForms,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error: `Validation failed: ${e instanceof Error ? e.message : "invalid order."} Nothing was created and nothing was charged.`,
      },
      { status: 400 }
    );
  }
  if (validated.prep.prepFeeCents === null) {
    return NextResponse.json(
      {
        error:
          "The order cannot be priced yet — a prep item has no locked flat price yet. Nothing was created and nothing was charged.",
      },
      { status: 400 }
    );
  }
  const prepTotalCents = validated.prep.prepFeeCents;

  // (g) Resolve to locked Stripe Price(s) BEFORE creating anything.
  let resolution;
  try {
    resolution = resolveFlatPrices({
      determination: validated.determination,
      paymentPlan,
      speed,
      prepTotalCents,
    });
  } catch (e) {
    if (e instanceof FlatPriceError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json(
      { error: "The payment for this selection could not be prepared. Nothing was created and nothing was charged." },
      { status: 500 }
    );
  }

  // (h) Create the real order under the CALLER's own account.
  // createIntakeOrder finds the client by the caller's email —
  // the caller IS that account, so no duplicate is created.
  // Dec 18, 2026: createIntakeOrder THROWS on a failed database
  // write; unguarded, the throw escaped this handler as a raw 500
  // the buy page could not read. It is now a plain JSON error.
  let order: Awaited<ReturnType<typeof createIntakeOrder>>;
  try {
    order = await createIntakeOrder(admin, {
    providerSlug: asString(body.providerSlug),
    goal: mapping.goal,
    beneficiaryLocation: mapping.beneficiaryLocation,
    filingMethod,
    speed,
    paymentPlan,
    premiumProcessing: false,
    clientName,
    clientEmail,
    clientPhone: null,
    preferredLanguage,
    qualifierResultId: null,
    spouseMedicalFlag: body.spouseMedicalFlag === true,
    installmentDueDates,
    bundleSelectedForms,
  });
  } catch (e) {
    return NextResponse.json(
      {
        error: `Your order could not be created: ${e instanceof Error ? e.message : "unknown error"}. Nothing was created and nothing was charged — please try again, or contact the office and we will take your order directly.`,
      },
      { status: 500 }
    );
  }
  if (!order.ok) {
    return NextResponse.json({ error: `${order.error} Nothing was charged.` }, { status: order.status });
  }

  // (i) Log the User Direction — ids/codes only, NEVER PII, NEVER money.
  await writeAuditLog(admin, {
    actorId: order.clientAccountId,
    action: "fee_calculator_purchase_user_direction",
    entityType: "case",
    entityId: order.caseId,
    caseId: order.caseId,
    detail: {
      source: "fee_calculator_purchase",
      goal: validated.determination.goal,
      language: preferredLanguage,
    },
  });

  // (j) Stripe Checkout Session via the shared lib. Success/cancel
  // URLs come from the REQUEST ORIGIN so the client lands back on
  // the real portal.
  const origin = new URL(req.url).origin;
  const checkout = await createCheckoutSession({
    email: clientEmail,
    accountId: order.clientAccountId,
    caseId: order.caseId,
    // State geo-gate (Dec 12, 2026): the /buy form asks the
    // client's state once; the shared lib enforces the tiers.
    clientState: asString(body.clientState),
    items:
      resolution.prices.length > 1
        ? resolution.prices.map((p) => ({ priceId: p.priceId }))
        : undefined,
    priceKey: resolution.prices.length === 1 ? resolution.prices[0].key : undefined,
    plan: resolution.plan,
    metadataExtra: {
      source: "fee_calculator_purchase",
      ...(order.firstInvoiceId ? { invoice_id: order.firstInvoiceId } : {}),
    },
    skipPaymentPlanInsert: true,
    installmentBaseCents:
      resolution.plan === "installments_3" ? resolution.installmentBaseCents : undefined,
    successUrl: `${origin}/onboarding/popup-success?session_id={CHECKOUT_SESSION_ID}&caseId=${order.caseId}`,
    cancelUrl: `${origin}/onboarding/popup-cancelled?caseId=${order.caseId}`,
  });
  if (!checkout.ok || !checkout.url) {
    // The order is deliberately KEPT: the case is real, the
    // invoices are drafts, and the founder can send a payment
    // link for the first invoice. Say so plainly.
    return NextResponse.json(
      {
        error: `${checkout.ok ? "Stripe created a checkout session but returned no payment page" : checkout.error} — nothing was charged. Your case was still created (case ${order.caseId}) — the office will send you a payment link for your first invoice, or call/text ${OFFICE_PHONE} and we will help you pay.`,
        caseId: order.caseId,
      },
      { status: checkout.ok ? 502 : checkout.status }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      checkoutUrl: checkout.url,
      caseId: order.caseId,
      orderId: order.orderId,
      clientAccountId: order.clientAccountId,
      clientCreated: order.clientCreated,
      providerSlug: order.providerSlug,
      routedToFounder: order.routedToFounder,
      packageTitle: order.packageTitle,
      orderedForms: order.orderedForms,
      prepTotalCents: order.prepTotalCents,
      speedFeeCents: order.speedFeeCents,
      lockedGovFeeCents: order.lockedGovFeeCents,
      tbcGovFees: order.tbcGovFees,
      paymentPlan: order.paymentPlan,
      installments: order.installments,
      invoiceNumbers: order.invoiceNumbers,
      firstInvoiceId: order.firstInvoiceId,
      invoiceStatus: "draft",
      redirectUrl: order.redirectUrl,
      paymentNote:
        "No payment was taken by this order — invoices are drafts until Stripe confirms the payment. Government fees are paid separately, directly to USCIS / the Department of State.",
    },
    { status: 201 }
  );
}
