// Invoice email senders (Dec 4, 2026, prof-missing-pieces build —
// email-consistency audit §6, milestones M1 + M2 only).
//
// M1 (invoice + payment-link email): did not exist — POST /api/invoices
// sent a bare "Your invoice" note with NO payment link. M1 creates a
// real Stripe Checkout Session for THIS invoice (server-side, via the
// same validateInvoiceForCheckout + createInvoiceCheckoutSession the
// checkout route uses) and includes its URL, or says honestly that no
// link was created when Stripe is not configured or the session could
// not be created. No money in the subject. No DOB / A-Number / SSN /
// passport anywhere.
//
// M2 (paid confirmation email): did not exist on either the generic
// or the invoice rail. The webhook calls sendInvoicePaidEmail after
// an invoice is marked paid. Idempotency: notification_logs, one row
// per invoice + recipient, stage_key 'invoice_paid_email' — a second
// call for the same invoice returns { sent: false, alreadySent: true }
// instead of emailing twice. The bundle-selection email is NOT sent
// here: the webhook already sends it on checkout.session.completed
// (paid-only, idempotent itself) and on invoice.paid — this helper
// sends only the paid confirmation, so a storefront order is never
// double-mailed.
//
// Copy comes from src/lib/emailCopy.ts (the scanner-email standard).
// Languages follow the CLIENT's preferred_language
// (accounts.preferred_language): EN / ES / HT full; FR / PT / ZH / AR
// get the English body + TRANSLATION_PENDING_NOTE.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "./email";
import {
  buildInvoiceEmail,
  buildInvoicePaidEmail,
  emailLang,
} from "./emailCopy";
import {
  createInvoiceCheckoutSession,
  validateInvoiceForCheckout,
} from "./invoiceCheckout";
import { getStripe } from "./stripeClient";

// Same APP_URL pattern as src/app/api/invoices/[id]/checkout/route.ts.
const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL || "https://immigration.niptei.com/app";

function firstNameOf(fullName: string | null, fallback: string): string {
  const first = (fullName ?? "").trim().split(/\s+/)[0];
  return first || fallback;
}

/**
 * M1 — send (or re-send) the invoice email for one invoice, WITH the
 * payment link when a real Checkout Session can be created.
 * Returns { sent, paymentLinkIncluded, reason } — never throws for a
 * mail/session failure; the caller decides what to tell the user.
 */
export async function sendInvoiceEmailWithLink(
  admin: SupabaseClient | null,
  args: { invoiceId: string }
): Promise<{
  sent: boolean;
  paymentLinkIncluded: boolean;
  reason: string;
}> {
  if (!admin) return { sent: false, paymentLinkIncluded: false, reason: "no_supabase" };
  const { data: invoice, error: invoiceErr } = await admin
    .from("invoices")
    .select(
      "id, case_id, client_id, provider_id, description, form_code, service_fee_cents, uscis_fee_cents, status, due_at"
    )
    .eq("id", args.invoiceId)
    .maybeSingle();
  if (invoiceErr || !invoice) {
    return { sent: false, paymentLinkIncluded: false, reason: "invoice_not_found" };
  }
  const checkoutErr = validateInvoiceForCheckout(invoice);
  if (checkoutErr) {
    // A paid / void / zero / cancelled invoice is never (re-)mailed
    // with a payment link.
    return {
      sent: false,
      paymentLinkIncluded: false,
      reason: `not_payable:${checkoutErr}`,
    };
  }
  const { data: client } = await admin
    .from("accounts")
    .select("full_name, email, preferred_language")
    .eq("id", invoice.client_id)
    .maybeSingle();
  const to = (client?.email ?? "").trim();
  if (!to) return { sent: false, paymentLinkIncluded: false, reason: "no_client_email" };

  // Real payment link when Stripe is configured; otherwise the email
  // says honestly to ask the office for a link. Same call the
  // checkout route makes (stripe, invoice row, appUrl) — the session
  // carries invoice_id in its metadata, so the webhook marks THIS
  // invoice paid.
  let paymentUrl: string | null = null;
  let sessionWarning = "";
  const stripe = getStripe();
  if (!stripe) {
    sessionWarning = "stripe_not_configured";
  } else {
    try {
      const session = await createInvoiceCheckoutSession(
        stripe,
        invoice as Parameters<typeof createInvoiceCheckoutSession>[1],
        APP_URL
      );
      paymentUrl = session.url;
    } catch (err) {
      sessionWarning = err instanceof Error ? err.message : "unknown error";
    }
  }

  const { lang, pendingNote } = emailLang(client?.preferred_language);
  const { subject, text } = buildInvoiceEmail({
    firstName: firstNameOf(client?.full_name ?? null, "there"),
    lang,
    pendingNote,
    officeName: "Immigration with NIPTEI",
    description: invoice.description,
    formCode: invoice.form_code,
    serviceFeeCents: invoice.service_fee_cents,
    uscisFeeCents: invoice.uscis_fee_cents,
    dueDate: invoice.due_at
      ? new Date(invoice.due_at).toLocaleDateString()
      : null,
    paymentUrl,
  });
  const mailed = await sendEmail({ to, subject, text });
  if (!mailed.ok) {
    return {
      sent: false,
      paymentLinkIncluded: false,
      reason: `email_failed:${mailed.code}`,
    };
  }
  return {
    sent: true,
    paymentLinkIncluded: paymentUrl !== null,
    reason: paymentUrl
      ? "sent_with_link"
      : `sent_without_link:${sessionWarning || "stripe_not_configured"}`,
  };
}

/**
 * M2 — paid confirmation email for one invoice. Idempotent via
 * notification_logs (migration 0010: case_id + recipient_account_id +
 * stage_key 'invoice_paid_email' + status 'sent'). A second call for
 * the same invoice returns { sent: false, alreadySent: true }.
 * notification_logs.case_id is NOT NULL, so an invoice with no case
 * still gets its email but cannot be logged — the reason string says
 * so honestly ("sent_no_case_log") instead of pretending it was.
 */
export async function sendInvoicePaidEmail(
  admin: SupabaseClient | null,
  args: { invoiceId: string }
): Promise<{ sent: boolean; alreadySent: boolean; reason: string }> {
  if (!admin) return { sent: false, alreadySent: false, reason: "no_supabase" };
  const { data: invoice, error: invoiceErr } = await admin
    .from("invoices")
    .select(
      "id, case_id, client_id, description, form_code, service_fee_cents, uscis_fee_cents, status, paid_at"
    )
    .eq("id", args.invoiceId)
    .maybeSingle();
  if (invoiceErr || !invoice) {
    return { sent: false, alreadySent: false, reason: "invoice_not_found" };
  }
  if (invoice.status !== "paid") {
    return {
      sent: false,
      alreadySent: false,
      reason: `not_paid:${invoice.status}`,
    };
  }
  const { data: client } = await admin
    .from("accounts")
    .select("full_name, email, preferred_language")
    .eq("id", invoice.client_id)
    .maybeSingle();
  const to = (client?.email ?? "").trim();
  if (!to) return { sent: false, alreadySent: false, reason: "no_client_email" };

  // Idempotency: one paid-confirmation per invoice + recipient.
  // (Only when the invoice has a case — notification_logs.case_id is
  // NOT NULL, migration 0010.)
  if (invoice.case_id) {
    const { data: prior } = await admin
      .from("notification_logs")
      .select("id")
      .eq("case_id", invoice.case_id)
      .eq("recipient_account_id", invoice.client_id)
      .eq("stage_key", "invoice_paid_email")
      .eq("status", "sent")
      .limit(1);
    if (prior && prior.length > 0) {
      return { sent: false, alreadySent: true, reason: "already_sent" };
    }
  }

  const { lang, pendingNote } = emailLang(client?.preferred_language);
  const { subject, text } = buildInvoicePaidEmail({
    firstName: firstNameOf(client?.full_name ?? null, "there"),
    lang,
    pendingNote,
    description: invoice.description,
    formCode: invoice.form_code,
    amountPaidCents: invoice.service_fee_cents + invoice.uscis_fee_cents,
    dashboardUrl: `${APP_URL}/portal`,
  });
  const mailed = await sendEmail({ to, subject, text });
  if (!mailed.ok) {
    return {
      sent: false,
      alreadySent: false,
      reason: `email_failed:${mailed.code}`,
    };
  }
  if (!invoice.case_id) {
    return { sent: true, alreadySent: false, reason: "sent_no_case_log" };
  }
  // Log the send so a retry / duplicate webhook event cannot re-mail.
  // Best-effort: a log-write failure must not fail a mail that already
  // went out.
  try {
    await admin.from("notification_logs").insert({
      case_id: invoice.case_id,
      recipient_account_id: invoice.client_id,
      channel: "email",
      stage_key: "invoice_paid_email",
      language: lang,
      status: "sent",
      sent_at: new Date().toISOString(),
    });
  } catch {
    // Best-effort only.
  }
  return { sent: true, alreadySent: false, reason: "sent" };
}
