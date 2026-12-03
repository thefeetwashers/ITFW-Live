// Invoice → platform-Checkout links (Dec 3, 2026, founder-routing
// Step 7 rail (a)).
//
// A preparer creates invoices (drafts) for a case; the client pays
// one through the PLATFORM Stripe account (acct_1UVh7DPfd9SRUcvh,
// the account the founder owns) via a one-time Checkout Session.
// This is NOT the preparer's own Stripe Connect account — that is
// rail (b) (src/lib/stripeConnect.ts, locked money rule: the
// platform never holds client money and never takes a cut of
// professional fees; a connected professional's clients pay the
// professional directly). Rail (a) is for the founder's own
// preparer invoices until her Connect onboarding is complete, and
// for any preparer whose clients pay through the platform.
//
// The amount is the invoice's own total — service_fee_cents +
// uscis_fee_cents from the invoices row, integer cents — never a
// client-supplied amount, never a guessed price. Intake invoices
// carry uscis_fee_cents 0 (government fees are shown separately
// and are never added to the service total by the checkout route),
// so in practice the total is the service fee.
//
// The Checkout Session metadata carries invoice_id so the webhook
// (src/lib/webhookRecords.ts recordCheckoutCompleted) marks THAT
// invoice paid instead of inventing a second invoice row. The
// generic case_id/account_id invoice insert is skipped for these
// sessions — see webhookRecords step 1.
//
// SERVER-ONLY: the Stripe client is injected (tests pass a fake);
// production callers pass getStripe(). Nothing is charged by this
// module — Stripe Checkout collects the payment; the webhook
// records the result.
import type Stripe from "stripe";

/** Minimal invoices row shape the checkout needs. */
export interface InvoiceCheckoutRow {
  id: string;
  case_id: string;
  client_id: string;
  provider_id: string | null;
  description: string | null;
  service_fee_cents: number;
  uscis_fee_cents: number;
  status: string;
}

/** The invoice's total, integer cents, from the row itself. */
export function invoiceTotalCents(invoice: InvoiceCheckoutRow): number {
  return (
    (invoice.service_fee_cents || 0) + (invoice.uscis_fee_cents || 0)
  );
}

/**
 * Pure pre-checks the route applies before creating a session.
 * Returns the error message to show, or null when the invoice
 * may be paid. An already-paid invoice is never charged twice;
 * a non-positive total never creates a session.
 */
export function validateInvoiceForCheckout(
  invoice: InvoiceCheckoutRow
): string | null {
  if (invoice.status === "paid") {
    return "This invoice is already paid — no second checkout session was created. You will not be charged again.";
  }
  const totalCents = invoiceTotalCents(invoice);
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    return `This invoice has no positive total (${totalCents} cents) — no checkout session was created.`;
  }
  return null;
}

export type InvoiceCheckoutCaller = {
  accountId: string;
  role: string;
};

/**
 * Who may create a payment link for this invoice: the invoice
 * owner (the client, client_id), the assigned professional
 * (provider_id), or an admin. Anyone else gets 403. The caller is
 * resolved server-side from their Bearer token — never from a
 * client-supplied accountId.
 */
export function resolveInvoiceCheckoutAccess(
  caller: InvoiceCheckoutCaller,
  invoice: InvoiceCheckoutRow
): { ok: true } | { ok: false; status: number; error: string } {
  if (caller.role === "admin") return { ok: true };
  if (invoice.client_id === caller.accountId) return { ok: true };
  if (invoice.provider_id && invoice.provider_id === caller.accountId)
    return { ok: true };
  return {
    ok: false,
    status: 403,
    error:
      "This invoice belongs to another client — only the client, their preparer, or an admin can create a payment link for it.",
  };
}

/**
 * Build the Checkout Session params for one invoice. One-time
 * payment (mode "payment"), custom price_data for the invoice
 * total — the total is a real invoice amount, not one of the 132
 * locked Prices, the same price_data shape /api/checkout uses
 * for a Pay-in-3 first instalment.
 */
export function buildInvoiceCheckoutParams(
  invoice: InvoiceCheckoutRow,
  appUrl: string
): Stripe.Checkout.SessionCreateParams {
  const totalCents = invoiceTotalCents(invoice);
  return {
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency: "usd",
          unit_amount: totalCents,
          product_data: {
            name: `Invoice — ${invoice.description ?? "Immigration services"}`,
          },
        },
        quantity: 1,
      },
    ],
    metadata: {
      case_id: invoice.case_id,
      account_id: invoice.client_id,
      invoice_id: invoice.id,
      invoice: "invoice_checkout",
      total_cents: String(totalCents),
    },
    success_url: `${appUrl}/portal?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${appUrl}/portal?checkout=cancelled`,
  };
}

export type InvoiceCheckoutStripe = Pick<
  Stripe,
  "checkout"
> & {
  checkout: {
    sessions: {
      create(
        params: Stripe.Checkout.SessionCreateParams
      ): Promise<{ id: string; url: string | null }>;
    };
  };
};

/** Create the session. Returns the hosted Checkout URL. */
export async function createInvoiceCheckoutSession(
  stripe: InvoiceCheckoutStripe,
  invoice: InvoiceCheckoutRow,
  appUrl: string
): Promise<{ url: string; sessionId: string }> {
  const session = await stripe.checkout.sessions.create(
    buildInvoiceCheckoutParams(invoice, appUrl)
  );
  if (!session.url) {
    throw new Error(
      "Stripe created the Checkout Session but returned no URL — nothing was charged."
    );
  }
  return { url: session.url, sessionId: session.id };
}
