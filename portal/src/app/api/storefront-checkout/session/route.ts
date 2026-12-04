// GET /api/storefront-checkout/session — on-demand fulfillment
// for the storefront success page (Dec 4, 2026).
//
// The success page polls this route until the paid order is
// fulfilled. It verifies the Stripe session ITSELF (the session
// must be a storefront_checkout session, paid, with a lead_id),
// then runs fulfillStorefrontCheckout — which is safe to call
// twice (the webhook may already have fulfilled it; the claim
// marker makes the second call return the recorded outcome).
// Nothing is ever presented as paid until Stripe says paid.
//
//   GET /api/storefront-checkout/session?session_id=cs_test_...
//   → 200 { ok: true, outcome: FulfillOutcome }
//   → 400 missing session_id / wrong source / not paid yet
//   → 404 session not found · 501 Stripe/Supabase not configured
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getStripe } from "@/lib/stripeClient";
import { fulfillStorefrontCheckout } from "@/lib/storefrontCheckout";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const sessionId = (url.searchParams.get("session_id") ?? "").trim();
  if (!sessionId) {
    return NextResponse.json(
      { error: "session_id is required." },
      { status: 400 }
    );
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      { error: "Stripe is not configured — the payment cannot be verified yet. Check again in a minute, or call the office." },
      { status: 501 }
    );
  }
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      { error: "The order store is not configured — the payment cannot be verified yet. Check again in a minute, or call the office." },
      { status: 501 }
    );
  }

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return NextResponse.json(
      { error: "That checkout session could not be found — check the link, or call the office." },
      { status: 404 }
    );
  }
  const meta = session.metadata ?? {};
  if (meta.source !== "storefront_checkout") {
    return NextResponse.json(
      { error: "That checkout session is not a storefront order." },
      { status: 400 }
    );
  }
  const leadId = (meta.lead_id ?? "").trim();
  if (!leadId) {
    return NextResponse.json(
      { error: "That checkout session has no order attached — call the office." },
      { status: 400 }
    );
  }
  if (session.payment_status !== "paid") {
    return NextResponse.json(
      {
        ok: true,
        outcome: {
          status: "unpaid",
          sessionId: session.id,
          leadId,
          cases: [],
          failed: [],
          leadOnly: [],
          emailSent: false,
          warnings: ["This payment has not completed yet — if you just paid, wait a moment and check again. No case has been created."],
        },
      },
      { status: 200 }
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const outcome = await fulfillStorefrontCheckout({
    admin,
    session: {
      id: session.id,
      payment_status: session.payment_status,
      subscription:
        typeof session.subscription === "string" ? session.subscription : null,
      customer: typeof session.customer === "string" ? session.customer : null,
      metadata: meta,
    },
    leadId,
  });
  return NextResponse.json({ ok: true, outcome }, { status: 200 });
}
