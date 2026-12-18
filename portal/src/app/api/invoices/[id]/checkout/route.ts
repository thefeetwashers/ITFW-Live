// POST /api/invoices/[id]/checkout — create a one-time Stripe
// Checkout Session (platform account) for one invoice, so the
// client can pay it through the portal.
//
// Founder-routing Step 7 rail (a) (Dec 3, 2026). The amount is the
// invoice's own total (service_fee_cents + uscis_fee_cents, integer
// cents, from the invoices row) — never a client-supplied amount.
// The session metadata carries invoice_id, so the webhook marks
// THAT invoice paid (src/lib/webhookRecords.ts) instead of
// inventing a second invoice row.
//
// Caller: resolved server-side from their Supabase Auth access
// token (Authorization: Bearer <token>) via verifyConnectCaller —
// never from a client-supplied accountId. Only the invoice owner
// (client), the assigned professional (provider_id), or an admin
// may create the link.
//
// Responses:
//   200 { ok, url, sessionId, invoiceId, totalCents, note }
//   400 invoice already paid / non-positive total
//   401 no / invalid token — sign in first
//   403 not the invoice owner / preparer / admin
//   404 invoice not found
//   501 Stripe or Supabase not configured — fail closed
//   502 Stripe refused — nothing was charged
// Nothing is charged by this route itself — Stripe Checkout
// collects the payment; the webhook records the result.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getStripe } from "@/lib/stripeClient";
import { resolveAppUrl } from "@/lib/appUrl";
import { verifyConnectCaller } from "@/lib/stripeConnect";
import {
  createInvoiceCheckoutSession,
  invoiceTotalCents,
  resolveInvoiceCheckoutAccess,
  validateInvoiceForCheckout,
  type InvoiceCheckoutRow,
} from "@/lib/invoiceCheckout";

export const runtime = "nodejs";

// Dec 18, 2026: canonical-pinned (lib/appUrl.ts) — the raw env
// value was the stale pre-move vercel.app domain in production,
// which made invoice checkout return URLs 404.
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
  const invoiceId = (params?.id ?? "").trim();
  if (!invoiceId) {
    return NextResponse.json(
      { error: "Invoice id is required." },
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
          "Stripe checkout not configured — STRIPE_SECRET_KEY is not set in Vercel / .env.local. No checkout session was created and nothing was charged.",
      },
      { status: 501 }
    );
  }

  const admin = getServiceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Invoices not configured — Supabase env vars are not set, so the invoice could not be read. No checkout session was created.",
      },
      { status: 501 }
    );
  }

  const { data, error } = await admin
    .from("invoices")
    .select(
      "id, case_id, client_id, provider_id, description, service_fee_cents, uscis_fee_cents, status"
    )
    .eq("id", invoiceId)
    .maybeSingle();
  if (error || !data) {
    return NextResponse.json(
      { error: "Invoice not found." },
      { status: 404 }
    );
  }
  const invoice = data as InvoiceCheckoutRow;

  const access = resolveInvoiceCheckoutAccess(caller, invoice);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status }
    );
  }

  const validationError = validateInvoiceForCheckout(invoice);
  if (validationError) {
    const alreadyPaid = invoice.status === "paid";
    return NextResponse.json(
      {
        error: validationError,
        ...(alreadyPaid ? { alreadyPaid: true } : {}),
      },
      { status: alreadyPaid ? 409 : 400 }
    );
  }

  const totalCents = invoiceTotalCents(invoice);

  let session: { url: string; sessionId: string };
  try {
    session = await createInvoiceCheckoutSession(stripe, invoice, APP_URL);
  } catch (err) {
    return NextResponse.json(
      {
        error: `Stripe could not create a Checkout Session: ${err instanceof Error ? err.message : "unknown error"}. Nothing was charged.`,
      },
      { status: 502 }
    );
  }

  // Best-effort: store the hosted URL on the invoice row so the
  // preparer can see / copy it later. A failed store never blocks
  // the link — the URL is returned in the response either way.
  const { error: storeError } = await admin
    .from("invoices")
    .update({ stripe_checkout_url: session.url })
    .eq("id", invoice.id);
  const warnings: string[] = [];
  if (storeError) {
    warnings.push(
      `The payment link was created, but it could not be saved on the invoice row (${storeError.message}) — copy the URL from this response.`
    );
  }

  return NextResponse.json({
    ok: true,
    url: session.url,
    sessionId: session.sessionId,
    invoiceId: invoice.id,
    totalCents,
    note: "Pay in full through Stripe Checkout (platform account). USCIS government fees are separate and are never part of this payment. The invoice is marked paid by the Stripe webhook once the payment completes — not by this link alone.",
    warnings,
  });
}
