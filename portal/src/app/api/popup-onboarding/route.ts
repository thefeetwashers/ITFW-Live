// POST /api/popup-onboarding — REAL onboarding popup (Dec 3, 2026).
//
// The public site's popup (static-site/index.html, owned by a
// second agent) POSTs a real HTML form here. The request contract
// is FIXED — the popup codes against the same contract:
//
//   POST /api/popup-onboarding
//   Content-Type: application/x-www-form-urlencoded (or multipart/form-data)
//   fullName (required), email (required, valid), phone (required),
//   preferredLanguage (en|es|ht|fr|pt|zh|ar, default en),
//   goal (required, one of the 10 intake goals),
//   beneficiaryLocation (required iff goal=family: inside_us|outside_us),
//   filingMethod (required: online|paper),
//   speed (required: standard|rush|express),
//   tiers / tierSelections (LEGACY, optional: older popups send
//     tier picks — accepted and IGNORED in the flat model; there
//     are no tiers and nothing is ever priced from them),
//   paymentPlan (required: full_upfront|installments_3 — Monthly
//     6 / 12 are retired and are refused),
//   userDirection (required, must be "yes"),
//   additionalForms (optional, JSON string of form codes),
//   providerSlug (optional; empty = founder default),
//   qualifierResultId (optional UUID)
//
// What it does, in order:
//   (a) Parses the form (JSON-decodes `additionalForms`; the
//       legacy `tiers` field is ignored, never parsed).
//       Any SSN / A-Number / passport field that ever arrives is
//       REJECTED with 400 — the popup collects none of those, and
//       this route never stores them.
//   (b) Requires userDirection === "yes" (missing or anything else
//       → 400, plain message, NOTHING created).
//   (c) Validates with the shared validateIntakeOrder (providerSlug
//       defaults to the founder). Nothing is pre-selected: a missing
//       plan / speed is rejected, never defaulted.
//   (d) Validates additionalForms against known form codes
//       (the known single forms + bundle forms) — unknown
//       codes → 400. They are stored as codes only in the lead
//       notes and cases.pathfinder_route.additional_forms, so the
//       founder sees them as follow-ups. They are NEVER charged.
//   (e) Resolves the selection to locked Stripe Price(s) BEFORE
//       creating anything — a selection that cannot be charged
//       this way (e.g. a Monthly plan, Pay in 3 on TPS or on a
//       bundle) fails here with 400 and creates nothing. (Monthly
//       never reaches here: it is rejected fail-closed in (b2)
//       below.)
//   (f) Creates the order via the shared lib (real client via
//       Auth invite + accounts row, real case, service order,
//       draft invoices, payment plan, lead, lifecycle, checklist).
//   (g) Logs the User Direction to audit_log
//       (action "popup_user_direction", ids/codes only — NEVER
//       PII, NEVER money; a failed audit insert never fails the
//       order).
//   (h) Creates the Stripe Checkout Session via the shared lib
//       (metadata = the /api/checkout metadata PLUS
//       source:"popup_onboarding" and invoice_id = firstInvoiceId,
//       so the webhook marks THAT draft invoice paid instead of
//       inventing a second paid row — see
//       src/lib/webhookRecords.ts step 1b). The payment plan is
//       NOT recorded twice: the order step already inserted the
//       payment_plans row, so the checkout lib's installments_3
//       insert is skipped (see lib/checkoutSession.ts).
//   (i) On success responds 303 redirect to the Stripe Checkout
//       URL. Success/cancel URLs are built from the REQUEST ORIGIN
//       (not NEXT_PUBLIC_APP_URL) plus the /app base path, so the
//       client lands back on the real portal:
//       <origin>/app/onboarding/popup-success?session_id={CHECKOUT_SESSION_ID}&caseId=<id>
//       <origin>/app/onboarding/popup-cancelled?caseId=<id>
//
// On failure the response is JSON when the request Accepts
// application/json, else a minimal styled HTML error page (honest
// message + call/text (772) 971-6129 + link back to
// immigration.niptei.com) — never a bare JSON blob for a browser
// navigation, never a fake success.
//
// Order note: Stripe + Supabase are both checked BEFORE the order
// is created, so a popup that cannot reach payment creates nothing.
// If session creation fails AFTER the order was created, the order
// is deliberately KEPT (the case is real; the founder sends a
// payment link for the first draft invoice) and the error page
// says so plainly. No migration: existing tables/columns only.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  validateIntakeOrder,
  type IntakeGoal,
  type BeneficiaryLocation,
  type FilingMethod,
  type SpeedId,
  type PaymentPlanType,
} from "@/lib/intakeCalculator";
import { createIntakeOrder } from "@/lib/intakeOrder";
import { createCheckoutSession } from "@/lib/checkoutSession";
import {
  PopupPriceError,
  resolvePopupPrices,
  validateAdditionalFormCodes,
} from "@/lib/popupOnboarding";
import { writeAuditLog } from "@/lib/auditLog";
import { getStripe } from "@/lib/stripeClient";
import type { LanguageCode } from "@/lib/i18n";
import { APP_BASE_PATH } from "@/lib/apiPath";

export const runtime = "nodejs";

const LANGUAGE_CODES: readonly string[] = ["en", "es", "ht", "fr", "pt", "zh", "ar"];
const OFFICE_PHONE = "(772) 971-6129";
const PUBLIC_SITE_URL = "https://immigration.niptei.com";

/** Field names that must never arrive here: the popup collects no
 *  SSN, A-Number or passport number, and this route never stores
 *  them. Any such field is rejected outright. */
const FORBIDDEN_FIELD_RE = /(ssn|social.?security|a[-_ ]?number|alien.?number|passport)/i;

function asString(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wantsJson(req: Request): boolean {
  return (req.headers.get("accept") ?? "").includes("application/json");
}

/** Failure response: JSON for API callers, a minimal styled HTML
 *  error page for a browser navigation. Never a bare JSON blob
 *  for the browser, never a fake success. */
function errorResponse(req: Request, message: string, status: number): NextResponse {
  if (wantsJson(req)) {
    return NextResponse.json({ error: message }, { status });
  }
  const safe = escapeHtml(message);
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Immigration with NIPTEI — onboarding</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;padding:2rem 1rem}main{max-width:34rem;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:0.75rem;padding:2rem}h1{font-size:1.25rem;margin:0 0 0.75rem}p{font-size:0.95rem;line-height:1.6;margin:0 0 0.75rem}a{color:#1d4ed8}.phone{font-weight:600}</style>
</head><body><main>
<h1>We could not start your onboarding</h1>
<p>${safe}</p>
<p>No payment was taken. If you already have a case with us, nothing about it changed.</p>
<p>Call or text us at <span class="phone">${OFFICE_PHONE}</span> and we will help you finish this.</p>
<p><a href="${PUBLIC_SITE_URL}">Back to immigration.niptei.com</a></p>
</main></body></html>`;
  return new NextResponse(html, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

function parseJsonList(raw: string, field: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new PopupPriceError(
      400,
      `${field} must be a JSON list. Nothing was created and nothing was charged.`
    );
  }
  if (!Array.isArray(parsed)) {
    throw new PopupPriceError(
      400,
      `${field} must be a JSON list. Nothing was created and nothing was charged.`
    );
  }
  return parsed;
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return errorResponse(
      req,
      "The form could not be read. Nothing was created and nothing was charged.",
      400
    );
  }

  // (a) Forbidden fields: SSN / A-Number / passport are never
  // collected by the popup and never stored here.
  for (const key of Array.from(form.keys())) {
    if (FORBIDDEN_FIELD_RE.test(key)) {
      return errorResponse(
        req,
        "This form does not ask for that information — do not send an SSN, A-Number or passport number here. Nothing was created and nothing was charged.",
        400
      );
    }
  }

  // (b) User Direction is mandatory and comes FIRST: missing (or
  // anything but "yes") → 400, plain message, nothing created.
  const userDirection = asString(form.get("userDirection"));
  if (userDirection !== "yes") {
    return errorResponse(
      req,
      "To continue, confirm your direction: check the box that says you direct us to prepare your forms. Nothing was created and nothing was charged.",
      400
    );
  }

  // (b2) Monthly is NOT offered (founder, Dec 4, 2026 ~4:55 AM):
  // Pay in Full or Pay in 3 only. A monthly value — including one
  // from a stale popup — is rejected fail-closed here, before any
  // validation or creation, so a monthly subscription is never
  // created through this route. Same pattern as the monthly guard
  // in the fee-calculator-purchase route. No Stripe price is
  // deleted or archived; the Monthly Subscription Schedule
  // webhook handling stays in code, unused.
  const paymentPlanEarly = asString(form.get("paymentPlan"));
  if (paymentPlanEarly === "monthly_6" || paymentPlanEarly === "monthly_12") {
    return errorResponse(
      req,
      "Monthly payment plans are not offered — choose Pay in Full or Pay in 3. Nothing was created and nothing was charged.",
      400
    );
  }

  const fullName = asString(form.get("fullName"));
  const email = asString(form.get("email"));
  const phone = asString(form.get("phone"));
  if (!phone) {
    return errorResponse(
      req,
      "A phone number is required so your preparer can reach you. Nothing was created and nothing was charged.",
      400
    );
  }
  const preferredLanguageRaw = asString(form.get("preferredLanguage"));
  const preferredLanguage: LanguageCode = LANGUAGE_CODES.includes(preferredLanguageRaw)
    ? (preferredLanguageRaw as LanguageCode)
    : "en";

  // Legacy tier fields (`tiers` / `tierSelections`): older popups
  // still send tier picks. They are accepted and IGNORED — the
  // flat model has no tiers and nothing is priced from them, so
  // they are not even parsed.
  let additionalFormsRaw: unknown[] | null = null;
  try {
    const additionalRaw = asString(form.get("additionalForms"));
    if (additionalRaw) additionalFormsRaw = parseJsonList(additionalRaw, "additionalForms");
  } catch (e) {
    if (e instanceof PopupPriceError) return errorResponse(req, e.message, e.status);
    return errorResponse(req, "The form selections could not be read. Nothing was created and nothing was charged.", 400);
  }

  // (c) Shared validation (providerSlug defaults to the founder).
  // Nothing is pre-selected: a missing plan / speed is
  // rejected here, never defaulted.
  let validated;
  try {
    validated = validateIntakeOrder({
      providerSlug: asString(form.get("providerSlug")),
      goal: asString(form.get("goal")) as IntakeGoal,
      beneficiaryLocation: (asString(form.get("beneficiaryLocation")) || null) as BeneficiaryLocation | null,
      filingMethod: asString(form.get("filingMethod")) as FilingMethod,
      speed: asString(form.get("speed")) as SpeedId,
      paymentPlan: asString(form.get("paymentPlan")) as PaymentPlanType,
      premiumProcessing: false,
      clientName: fullName,
      clientEmail: email,
      clientPhone: phone,
      preferredLanguage,
    });
  } catch (e) {
    return errorResponse(
      req,
      `Validation failed: ${e instanceof Error ? e.message : "invalid intake order."} Nothing was created and nothing was charged.`,
      400
    );
  }
  if (validated.prep.prepFeeCents === null) {
    return errorResponse(
      req,
      "The order cannot be priced yet — a prep item has no locked flat price. Nothing was created and nothing was charged.",
      400
    );
  }
  const prepTotalCents = validated.prep.prepFeeCents;
  const paymentPlan = asString(form.get("paymentPlan")) as PaymentPlanType;
  const speed = asString(form.get("speed")) as SpeedId;

  // (d) Additional forms: validated codes only, follow-ups only.
  let additionalForms: string[] = [];
  try {
    additionalForms = validateAdditionalFormCodes(
      additionalFormsRaw,
      validated.determination.forms
    );
  } catch (e) {
    if (e instanceof PopupPriceError) return errorResponse(req, e.message, e.status);
    return errorResponse(req, "The additional forms could not be read. Nothing was created and nothing was charged.", 400);
  }

  // (e) Resolve the selection to locked Stripe Price(s) BEFORE
  // creating anything — a selection that cannot be charged this
  // way fails here and creates nothing.
  let resolution;
  try {
    resolution = resolvePopupPrices({
      determination: validated.determination,
      paymentPlan,
      speed,
      prepTotalCents,
    });
  } catch (e) {
    if (e instanceof PopupPriceError) return errorResponse(req, e.message, e.status);
    return errorResponse(req, "The payment for this selection could not be prepared. Nothing was created and nothing was charged.", 500);
  }

  // Fail fast when payment or the database cannot run — before
  // the order is created, so a popup that cannot reach payment
  // creates nothing.
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return errorResponse(
      req,
      "Onboarding is not configured yet — the office has not connected the case system. No account, case or payment was created. Please call or text (772) 971-6129.",
      501
    );
  }
  if (!getStripe()) {
    return errorResponse(
      req,
      "Payment is not configured yet — the office has not connected Stripe. No account, case or payment was created. Please call or text (772) 971-6129.",
      501
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // (f) Create the real order (client + case + invoices + plan +
  // lead + lifecycle + checklist) via the shared lib.
  // Dec 18, 2026: createIntakeOrder THROWS on a failed database
  // write (it does not return { ok: false } for those). Unguarded,
  // the throw escaped this handler and the browser landed on the
  // raw framework 500 page — the "error message" a customer
  // reported that day. A failed order creation is now answered
  // with the same human error page as every other failure here.
  let order: Awaited<ReturnType<typeof createIntakeOrder>>;
  try {
    order = await createIntakeOrder(admin, {
    providerSlug: asString(form.get("providerSlug")),
    goal: asString(form.get("goal")) as IntakeGoal,
    beneficiaryLocation: (asString(form.get("beneficiaryLocation")) || null) as BeneficiaryLocation | null,
    filingMethod: asString(form.get("filingMethod")) as FilingMethod,
    speed,
    paymentPlan,
    premiumProcessing: false,
    clientName: fullName,
    clientEmail: email,
    clientPhone: phone,
    preferredLanguage,
    qualifierResultId:
      typeof form.get("qualifierResultId") === "string"
        ? asString(form.get("qualifierResultId"))
        : null,
    additionalForms,
    });
  } catch (e) {
    return errorResponse(
      req,
      `Your order could not be created: ${e instanceof Error ? e.message : "unknown error"}. Nothing was charged — please try again, or call or text ${OFFICE_PHONE} and we will take your order directly.`,
      500
    );
  }
  if (!order.ok) {
    return errorResponse(req, `${order.error} Nothing was charged.`, order.status);
  }

  // (g) Log the User Direction to audit_log — ids/codes only
  // (case id, goal code, language code), NEVER PII, NEVER money.
  // A failed audit insert never fails the order.
  await writeAuditLog(admin, {
    actorId: order.clientAccountId,
    action: "popup_user_direction",
    entityType: "case",
    entityId: order.caseId,
    caseId: order.caseId,
    detail: {
      source: "popup_onboarding",
      goal: validated.determination.goal,
      language: preferredLanguage,
    },
  });

  // (h) Stripe Checkout Session via the shared lib. Success/cancel
  // URLs come from the REQUEST ORIGIN — not NEXT_PUBLIC_APP_URL,
  // which points at the public site — so the client lands back on
  // the real portal. invoice_id = first draft invoice, so the
  // webhook marks THAT invoice paid (webhookRecords step 1b)
  // instead of inventing a second paid row. The payment plan is
  // NOT recorded twice: the order step already inserted the
  // payment_plans row, so skipPaymentPlanInsert is set.
  const origin = new URL(req.url).origin;
  // Aggregate repeated Price IDs into quantities (a multi-form
  // order charges the ONE shared Prepared With You Price once per form).
  const aggregatedItems = Array.from(
    resolution.prices
      .reduce((m, pr) => m.set(pr.priceId, (m.get(pr.priceId) ?? 0) + 1), new Map<string, number>())
      .entries()
  ).map(([priceId, quantity]) => ({ priceId, quantity }));
  const checkout = await createCheckoutSession({
    email,
    accountId: order.clientAccountId,
    caseId: order.caseId,
    // State geo-gate (Dec 12, 2026): the popup form asks the
    // client's state once (the poForm clientState field); the
    // shared lib enforces the tiers. A Tier 3 refusal lands in
    // the existing branch below — the order is kept and the
    // office sends a payment link / routes the client onward.
    clientState: asString(form.get("clientState")),
    items: aggregatedItems.length > 1 || (aggregatedItems[0]?.quantity ?? 1) > 1 ? aggregatedItems : undefined,
    priceKey: aggregatedItems.length === 1 && (aggregatedItems[0]?.quantity ?? 1) === 1 ? resolution.prices[0].key : undefined,
    plan: resolution.plan,
    formCode: validated.determination.forms[0],
    metadataExtra: {
      source: "popup_onboarding",
      ...(order.firstInvoiceId ? { invoice_id: order.firstInvoiceId } : {}),
    },
    skipPaymentPlanInsert: true,
    installmentBaseCents:
      resolution.plan === "installments_3" ? resolution.installmentBaseCents : undefined,
    successUrl: `${origin}${APP_BASE_PATH}/onboarding/popup-success?session_id={CHECKOUT_SESSION_ID}&caseId=${order.caseId}`,
    cancelUrl: `${origin}${APP_BASE_PATH}/onboarding/popup-cancelled?caseId=${order.caseId}`,
  });
  if (!checkout.ok) {
    // The order is deliberately KEPT: the case is real, the
    // invoices are drafts, and the founder can send a payment
    // link for the first invoice. Say so plainly.
    return errorResponse(
      req,
      `${checkout.error} Your case was still created (no payment was taken) — the office will send you a payment link for your first invoice, or call/text ${OFFICE_PHONE} and we will help you pay.`,
      checkout.status
    );
  }
  if (!checkout.url) {
    return errorResponse(
      req,
      `Stripe created a checkout session but returned no payment page — nothing was charged. Your case was still created — the office will send you a payment link for your first invoice, or call/text ${OFFICE_PHONE} and we will help you pay.`,
      502
    );
  }

  // (i) 303 redirect to Stripe Checkout.
  return NextResponse.redirect(checkout.url, 303);
}
