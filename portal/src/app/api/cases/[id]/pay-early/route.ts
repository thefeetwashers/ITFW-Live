// POST /api/cases/[id]/pay-early — pay the remaining Pay-in-3
// balance early, in one Checkout Session (Dec 4, 2026).
//
// The client pays instalments 2 and/or 3 early and unlocks packet
// release ahead of schedule. The amount is the remaining
// instalment invoices' total, read from the database — never a
// client-supplied amount, never a guessed price. Nothing is
// charged by this route itself — Stripe Checkout collects the
// payment; the webhook (recordPayIn3EarlyPayoff) marks the
// instalments paid and cancels the Pay-in-3 schedule, so Stripe
// never charges those instalments again on their days.
//
// Caller: resolved server-side from their Supabase Auth access
// token (Authorization: Bearer <token>) via verifyConnectCaller —
// never from a client-supplied accountId. Only the case owner
// (client), the assigned professional, or an admin may create
// the session.
//
// Responses:
//   200 { ok, url, sessionId, caseId, totalCents, installments }
//   400 not a Pay-in-3 case / nothing remaining to pay
//   401 no / invalid token — sign in first
//   403 not the case owner / preparer / admin
//   404 case not found
//   501 Stripe or Supabase not configured — fail closed
//   502 Stripe refused — nothing was charged
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getStripe } from "@/lib/stripeClient";
import { resolveAppUrl } from "@/lib/appUrl";
import { verifyConnectCaller } from "@/lib/stripeConnect";
import {
  buildPayEarlyCheckoutParams,
  remainingPayIn3Instalments,
} from "@/lib/payIn3EarlyPayoff";

export const runtime = "nodejs";

// Dec 18, 2026: canonical-pinned (lib/appUrl.ts) — the raw env
// value was the stale pre-move vercel.app domain in production,
// which made early-payoff checkout return URLs 404.
const APP_URL = resolveAppUrl(process.env.NEXT_PUBLIC_APP_URL);

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function POST(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const caseId = (params?.id ?? "").trim();
  if (!caseId) {
    return NextResponse.json(
      { error: "Case id is required." },
      { status: 400 }
    );
  }

  const caller = await verifyConnectCaller(_req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error, code: caller.code },
      { status: caller.status }
    );
  }

  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      {
        error:
          "Stripe checkout is not configured — STRIPE_SECRET_KEY is not set in Vercel / .env.local. No checkout session was created and nothing was charged.",
      },
      { status: 501 }
    );
  }

  const admin = getServiceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Cases are not configured — Supabase env vars are not set, so the case could not be read. No checkout session was created.",
      },
      { status: 501 }
    );
  }

  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }
  const c = caseRow as unknown as {
    id: string;
    client_id: string;
    assigned_provider_id: string | null;
  };
  const isOwner = c.client_id === caller.accountId;
  const isProvider =
    !!c.assigned_provider_id && c.assigned_provider_id === caller.accountId;
  if (caller.role !== "admin" && !isOwner && !isProvider) {
    return NextResponse.json(
      {
        error:
          "This case belongs to another client — only the client, their preparer, or an admin can pay its remaining balance early.",
      },
      { status: 403 }
    );
  }

  // Must be an active Pay-in-3 case — otherwise there is no
  // schedule to pay off early.
  const { data: planRows } = await admin
    .from("payment_plans")
    .select("id")
    .eq("case_id", caseId)
    .eq("pay_choice", "installments_3")
    .eq("status", "active")
    .limit(1);
  if (!Array.isArray(planRows) || planRows.length === 0) {
    return NextResponse.json(
      {
        error:
          "This case is not on Pay in 3 — there is no remaining Pay-in-3 balance to pay early.",
      },
      { status: 400 }
    );
  }

  const { data: invoiceRows } = await admin
    .from("invoices")
    .select(
      "id, description, service_fee_cents, uscis_fee_cents, status, due_at"
    )
    .eq("case_id", caseId)
    .limit(100);
  const remaining = remainingPayIn3Instalments(
    (Array.isArray(invoiceRows) ? invoiceRows : []) as Array<{
      id: string;
      description: string | null;
      service_fee_cents: number;
      uscis_fee_cents: number;
      status: string;
      due_at: string | null;
    }>
  );
  if (remaining.length === 0) {
    return NextResponse.json(
      {
        error:
          "There is no remaining Pay in 3 balance — instalments 2 and 3 are already paid. You will not be charged again.",
      },
      { status: 400 }
    );
  }
  const totalCents = remaining.reduce((s, i) => s + i.amountCents, 0);
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    return NextResponse.json(
      {
        error: `The remaining balance has no positive total (${totalCents} cents) — no checkout session was created.`,
      },
      { status: 400 }
    );
  }

  const { data: clientRow } = await admin
    .from("accounts")
    .select("email")
    .eq("id", c.client_id)
    .maybeSingle();
  const clientEmail =
    typeof (clientRow as { email?: unknown } | null)?.email === "string"
      ? ((clientRow as { email: string }).email ?? "")
      : "";

  let session: { id: string; url: string | null };
  try {
    session = await stripe.checkout.sessions.create(
      buildPayEarlyCheckoutParams({
        caseId,
        accountId: c.client_id,
        customerEmail: clientEmail || null,
        instalments: remaining,
        totalCents,
        appUrl: APP_URL,
      })
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: `Stripe refused the checkout session — nothing was charged: ${err instanceof Error ? err.message : "unknown error"}`,
      },
      { status: 502 }
    );
  }
  if (!session.url) {
    return NextResponse.json(
      {
        error:
          "Stripe created the Checkout Session but returned no URL — nothing was charged.",
      },
      { status: 502 }
    );
  }
  return NextResponse.json({
    ok: true,
    url: session.url,
    sessionId: session.id,
    caseId,
    totalCents,
    installments: remaining.map((i) => i.number),
    note: "Paying early cancels the automatic charges on the days you picked — nothing more will be charged for this case. Your final packet is released for mailing once the balance is paid and the packet audit is 100%.",
  });
}
