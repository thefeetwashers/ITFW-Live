// POST /api/checkout — create a Stripe Checkout Session.
//
// Thin wrapper over createCheckoutSession() in
// src/lib/checkoutSession.ts (Dec 3, 2026 — popup onboarding
// extraction). The session-creation body lives in the shared lib
// now; this route only parses the JSON body and maps the shared
// result to the response. Validation, responses, status codes and
// messages are EXACTLY as before.
//
// Wired to the 132 LOCKED Stripe Prices (src/lib/stripePrices.ts,
// created Nov 24, 2026, account acct_1UVh7DPfd9SRUcvh, LIVE mode).
// The Price ID (or every Price ID in `items`) MUST be in the locked
// map — an unknown Price ID is rejected with 400. Never accept an
// arbitrary price from the client, never invent a Price ID, never
// charge without a session.
//
// Plans:
//   * "full" (default for one-time Prices): one Checkout payment for the
//     full locked amount. `items` (several one-time Prices, e.g. a form
//     tier + speed fee) is allowed only with plan "full".
//   * "installments_3" (one-time Prices only): Stripe Checkout has NO
//     native Pay-in-3. Checkout charges Instalment 1 only, as a custom
//     one-time amount (price_data — the locked Price is NOT charged in
//     full). Instalments 2–3 are recorded in public.payment_plans
//     (migration 0002, widened by 0003) when caseId + accountId are
//     supplied, and are charged automatically on the days the client
//     picked through a Stripe Subscription Schedule the webhook
//     creates (lib/payIn3Schedule.ts; the card is saved at checkout
//     via setup_future_usage "off_session"). When no card can be
//     saved, payment links are emailed instead. The response says
//     this in plain text. (Founder, Dec 9, 2026 — auto-charge wins
//     everywhere, /buy and storefront alike.)
//   * "monthly_6" / "monthly_12": RETIRED from sale (Dec 10, 2026).
//     checkoutSession.ts rejects them — Pay in Full / Pay in 3 only
//     (bundles Pay in Full only). The webhook still services legacy
//     monthly subscriptions created before the retirement.
//   * Subscriptions (Member / Preparer / Attorney / DOJ / Law Student /
//     Employer): Checkout in subscription mode, open-ended (no cycle
//     stop — these are real monthly/annual memberships).
//
// The 50% missed-payment rule is NOT enforced here and has no Stripe
// setting — it is displayed to the client and handled manually.
//
// Returns 501 "Stripe not configured" when STRIPE_SECRET_KEY is not set.
// Nothing is charged by this route itself — Stripe Checkout collects the
// payment; the webhook records the result.
import { NextResponse } from "next/server";
import { getStripe } from "@/lib/stripeClient";
import { createCheckoutSession } from "@/lib/checkoutSession";

export const runtime = "nodejs";

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

export async function GET() {
  // Live Stripe status — boolean ONLY, never a key or any secret.
  // The registration page (CheckoutSummary) reads this on mount so
  // it reports what the deployment actually has, instead of a
  // hardcoded "returns 501" claim. POST below is still the only
  // route that creates a Checkout Session.
  return NextResponse.json({ stripeConfigured: getStripe() !== null });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const result = await createCheckoutSession({
    email: asString(body.email),
    accountId: asString(body.accountId),
    caseId: asString(body.caseId),
    priceId: asString(body.priceId),
    priceKey: asString(body.priceKey),
    items: Array.isArray(body.items)
      ? (body.items as Record<string, unknown>[]).map((item) => ({
          priceId: asString(item?.priceId),
          quantity:
            typeof item?.quantity === "number" && item.quantity > 0
              ? Math.floor(item.quantity)
              : 1,
        }))
      : undefined,
    plan: asString(body.plan),
    method: asString(body.method),
    // State geo-gate (Dec 12, 2026): the client's OWN stated
    // state, asked once at checkout for service orders. The
    // shared lib decides (lib/stateGate.ts) — a Tier 3 state
    // refuses a paid preparer service, Tier 2 proceeds with the
    // rider notice, open services are never gated.
    clientState: asString(body.clientState),
    // Bundle form selection (Dec 11, 2026): slug + ticked form
    // codes; the total is recomputed server-side and the client's
    // displayed total is only compared against it.
    bundleSelection:
      body.bundleSelection &&
      typeof body.bundleSelection === "object" &&
      !Array.isArray(body.bundleSelection)
        ? {
            slug: asString(
              (body.bundleSelection as Record<string, unknown>).slug
            ),
            forms: Array.isArray(
              (body.bundleSelection as Record<string, unknown>).forms
            )
              ? ((body.bundleSelection as Record<string, unknown>)
                  .forms as unknown[]).map((f) => asString(f))
              : [],
          }
        : undefined,
    expectedTotalCents:
      typeof body.expectedTotalCents === "number"
        ? Math.floor(body.expectedTotalCents)
        : undefined,
    formCode: typeof body.formCode === "string" ? body.formCode : undefined,
    successPath: typeof body.successPath === "string" ? body.successPath : undefined,
    cancelPath: typeof body.cancelPath === "string" ? body.cancelPath : undefined,
    // 30-day free trial (Dec 4, 2026): one trial per professional
    // account ever, card saved at checkout, auto-charged at day 30
    // unless cancelled. Enforced inside createCheckoutSession.
    trial: body.trial === true,
  });

  if (!result.ok) {
    const failure: Record<string, unknown> = { error: result.error };
    if (result.founderExempt) failure.founderExempt = true;
    if (result.geoGate) failure.geoGate = result.geoGate;
    if (result.trialAlreadyUsed) failure.trialAlreadyUsed = true;
    if (result.alreadyPaid) {
      failure.alreadyPaid = true;
      failure.unlockedBy = result.unlockedBy ?? null;
    }
    return NextResponse.json(failure, { status: result.status });
  }

  if (result.plan === "installments_3") {
    return NextResponse.json({
      ok: true,
      url: result.url,
      sessionId: result.sessionId,
      mode: "payment",
      plan: "installments_3",
      priceId: result.priceId,
      chargedNowCents: result.chargedNowCents,
      totalCents: result.totalCents,
      remainingInstalments: result.remainingInstalments,
      note: result.note,
      warnings: result.warnings,
      ...(result.stateNotice ? { stateNotice: result.stateNotice } : {}),
    });
  }

  return NextResponse.json({
    ok: true,
    url: result.url,
    sessionId: result.sessionId,
    mode: result.mode,
    plan: result.plan,
    priceId: result.priceId,
    totalCents: result.totalCents,
    note: result.note,
    ...(result.trial ? { trial: true as const } : {}),
    ...(result.stateNotice ? { stateNotice: result.stateNotice } : {}),
  });
}
