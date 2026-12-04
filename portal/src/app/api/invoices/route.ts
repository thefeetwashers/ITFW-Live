// /api/invoices — professional invoice list + send-via-SES.
// GET  ?providerId=<account id> — that professional's invoices
//        (invoices, 0001), newest first, with the locked missed-payment
//        rule shown per open/past-due invoice ("If you miss a payment,
//        50% is added to the total amount" — src/lib/order.ts).
// POST { invoiceId, toEmail } — send the invoice by platform AWS SES
//        (src/lib/email.ts) WITH its payment link — M1 (Dec 4, 2026,
//        email-consistency audit §6, src/lib/invoiceEmails.ts). When
//        SES is not configured this returns 501 and the invoice is
//        NOT sent — nothing is ever claimed sent. No DOB / A-Number /
//        SSN / passport number in the subject or body; only the
//        invoice description and amounts from the row. The email goes
//        only to the client on file for the invoice. The platform
//        never charges here — sending an invoice is not a payment,
//        and payment is confirmed only by the Stripe webhook.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import { isEmailConfigured } from "@/lib/email";
import { sendInvoiceEmailWithLink } from "@/lib/invoiceEmails";
import {
  invoiceSendBlockedReason,
  listProfessionalInvoices,
} from "@/lib/businessTools";

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function GET(req: Request) {
  const providerId = new URL(req.url).searchParams.get("providerId");
  if (!providerId) {
    return NextResponse.json({ error: "providerId is required." }, { status: 400 });
  }
  const supabase = getSupabase();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Invoices not configured — Supabase env vars are not set, so no invoices were read.",
        invoices: [],
      },
      { status: 501 }
    );
  }
  const { data, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("provider_id", providerId)
    .order("created_at", { ascending: false });
  if (error) {
    return NextResponse.json(
      { error: `Could not read invoices: ${error.message}. Migration 0001 may not have run yet.` },
      { status: 500 }
    );
  }
  const invoices = listProfessionalInvoices(
    (data ?? []) as Parameters<typeof listProfessionalInvoices>[0],
    providerId
  );
  return NextResponse.json({
    invoices,
    isEmpty: invoices.length === 0,
    emptyMessage:
      invoices.length === 0
        ? "No invoices yet. Invoices you create for your clients will appear here."
        : undefined,
    emailConfigured: isEmailConfigured(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const invoiceId = typeof body.invoiceId === "string" ? body.invoiceId : "";
  const toEmail = typeof body.toEmail === "string" ? body.toEmail.trim() : "";
  if (!invoiceId || !toEmail || !toEmail.includes("@")) {
    return NextResponse.json(
      { error: "invoiceId and a valid toEmail are required." },
      { status: 400 }
    );
  }
  const blocked = invoiceSendBlockedReason(isEmailConfigured());
  if (blocked) {
    return NextResponse.json({ error: blocked, sent: false }, { status: 501 });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Invoices not configured — Supabase env vars are not set, so the invoice was NOT sent.", sent: false },
      { status: 501 }
    );
  }
  const { data, error } = await admin
    .from("invoices")
    .select("id,client_id,description,form_code,service_fee_cents,uscis_fee_cents,status,due_at")
    .eq("id", invoiceId)
    .single();
  if (error || !data) {
    return NextResponse.json({ error: "Invoice not found.", sent: false }, { status: 404 });
  }
  // M1 (Dec 4, 2026, prof-missing-pieces build, email-consistency
  // audit §6): the invoice email WITH its payment link, in the
  // client's preferred language, via the shared scanner standard
  // (src/lib/invoiceEmails.ts + src/lib/emailCopy.ts). The old bare
  // "Your invoice — {description}" note with NO payment link is
  // gone. The email goes ONLY to the client on file for this
  // invoice — a payment link must never be sent to an arbitrary
  // address typed into this endpoint.
  const { data: clientRow } = await admin
    .from("accounts")
    .select("email")
    .eq("id", data.client_id)
    .maybeSingle();
  const clientEmail = ((clientRow as { email?: unknown } | null)?.email ?? "").toString().trim().toLowerCase();
  if (!clientEmail || clientEmail !== toEmail.toLowerCase()) {
    return NextResponse.json(
      { error: "The invoice email goes to the client on file for this invoice. No email was sent.", sent: false },
      { status: 400 }
    );
  }
  const mailed = await sendInvoiceEmailWithLink(admin, { invoiceId });
  if (!mailed.sent) {
    return NextResponse.json(
      { error: `The invoice email could not be sent (${mailed.reason}). No email was sent.`, sent: false },
      { status: 501 }
    );
  }
  return NextResponse.json({
    sent: true,
    paymentLinkIncluded: mailed.paymentLinkIncluded,
    reason: mailed.reason,
  });
}
