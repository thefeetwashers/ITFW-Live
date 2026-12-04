// Pay in 3 — pay the remaining balance early (Dec 4, 2026).
//
// Founder decision (Dec 4, 2026 ~7:59 AM): a Pay-in-3 client can
// pay off instalments 2 and/or 3 early, in one click, and unlock
// packet release ahead of schedule.
//
// HOW IT WORKS — on the REAL Pay-in-3 architecture, nothing new
// invented:
//   * The button (PayRemainingEarlyButton, on the case page) calls
//     POST /api/cases/[id]/pay-early, which creates ONE Stripe
//     Checkout Session for the remaining instalment invoices'
//     total — the amount comes from the invoices rows, never from
//     the browser. Metadata carries early_payoff=true so the
//     webhook can tell this session apart from a first-instalment
//     checkout.
//   * The webhook (checkout.session.completed) branches on that
//     metadata BEFORE the generic recordCheckoutCompleted —
//     otherwise the generic path would invent a SECOND invoice row
//     for the same payment. recordPayIn3EarlyPayoff marks the
//     unpaid instalment invoices paid, marks their
//     payment_arrangements paid, adds the amount to
//     payment_plans.paid_cents, and cancels the active Pay-in-3
//     Subscription Schedule so Stripe never charges those
//     instalments again on their days.
//   * The schedule is found WITHOUT a new column: Stripe keeps
//     the schedule id only in the case thread note, so the cancel
//     helper lists the client's Stripe customers by email and
//     their schedules, and cancels the one whose metadata says
//     case_id = this case and whose status is active/not_started.
//     No schedule found is a warning, not an error (payment-link
//     cases have no schedule at all).
//   * Idempotent by construction: only invoices that are unpaid
//     when this runs are marked paid, and paid_cents grows only by
//     the amount of the invoices transitioned in this call. A
//     replayed webhook finds nothing unpaid and writes nothing
//     twice.
//
// What this is NOT: it is not the pasted
// /api/checkout/pay-remaining (that code wrote to profiles/cases
// tables the platform does not use, invented a filing_unlocked
// column and a case_payments table, and priced everything from
// made-up numbers). Every table/column here is verified against
// the repo migrations (invoices 0001, payment_plans 0002,
// service_orders 0006, payment_arrangements 0009, messages 0001).
// The 50% missed-payment rule stays MANUAL — no Stripe setting,
// no penalty price; the wording is shown wherever the schedule
// is shown.
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { insertCaseThreadMessage } from "./caseStatusSync";

/** Instalment invoice states that still owe money. The
 *  instalment invoices are "draft" until paid (see
 *  maybeSchedulePayIn3); "open"/"pending"/"past_due" are the
 *  other unpaid states in the invoice_status enum (0001). */
const UNPAID_INVOICE_STATUSES = ["draft", "open", "pending", "past_due"];

export interface PayIn3UnpaidInstalment {
  number: 2 | 3;
  invoiceId: string;
  amountCents: number;
  dueDate: string;
}

type InvoiceRow = {
  id: string;
  description: string | null;
  service_fee_cents: number;
  uscis_fee_cents: number;
  status: string;
  due_at: string | null;
};

function instalmentNumberOf(description: string | null): 2 | 3 | null {
  // The platform spells it "Instalment" (one l) in invoice
  // descriptions (see maybeSchedulePayIn3) and "installment"
  // (two l's) in code — normalise both before matching, or a
  // real row would never be recognised.
  const d = (description ?? "").toLowerCase().replace(/instalments?/g, "installment");
  if (d.includes("installment 2 of 3")) return 2;
  if (d.includes("installment 3 of 3")) return 3;
  return null;
}

/** Pure: the unpaid Pay-in-3 instalment invoices in a set of
 *  invoice rows for one case. Amount is the invoice's own total
 *  (service + USCIS fee — instalment invoices carry USCIS 0, so
 *  in practice the service fee). */
export function remainingPayIn3Instalments(
  invoices: InvoiceRow[]
): PayIn3UnpaidInstalment[] {
  const out: PayIn3UnpaidInstalment[] = [];
  for (const row of invoices) {
    const number = instalmentNumberOf(row.description);
    if (!number) continue;
    if (!UNPAID_INVOICE_STATUSES.includes(row.status)) continue;
    const amountCents =
      (typeof row.service_fee_cents === "number" ? row.service_fee_cents : 0) +
      (typeof row.uscis_fee_cents === "number" ? row.uscis_fee_cents : 0);
    if (amountCents <= 0) continue;
    out.push({
      number,
      invoiceId: row.id,
      amountCents,
      dueDate: typeof row.due_at === "string" ? row.due_at.slice(0, 10) : "",
    });
  }
  out.sort((a, b) => a.number - b.number);
  return out;
}

/** The one-line Checkout item for an early payoff. */
export function payEarlyLineName(
  instalments: PayIn3UnpaidInstalment[]
): string {
  if (instalments.length === 1) {
    return `Pay in 3 — remaining balance (Instalment ${instalments[0].number} of 3)`;
  }
  return "Pay in 3 — remaining balance (Instalments 2 and 3)";
}

/** Build the Checkout Session params for paying the remaining
 *  Pay-in-3 balance early. Pure — no Stripe call. The amount is
 *  the invoices' total, passed in by the route (never by the
 *  browser). No `plan: installments_3` in metadata: the webhook
 *  must NOT run maybeSchedulePayIn3 for this session (there is
 *  nothing left to schedule). */
export function buildPayEarlyCheckoutParams(args: {
  caseId: string;
  accountId: string;
  customerEmail: string | null;
  instalments: PayIn3UnpaidInstalment[];
  totalCents: number;
  appUrl: string;
}): Stripe.Checkout.SessionCreateParams {
  const params: Stripe.Checkout.SessionCreateParams = {
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency: "usd",
          unit_amount: args.totalCents,
          product_data: {
            name: payEarlyLineName(args.instalments),
            description:
              "Pays the remaining Pay in 3 instalments early. Your final packet is released for mailing once the balance is paid.",
          },
        },
        quantity: 1,
      },
    ],
    metadata: {
      case_id: args.caseId,
      account_id: args.accountId,
      pay_choice: "installments_3",
      early_payoff: "true",
      installments: args.instalments.map((i) => String(i.number)).join(","),
      total_cents: String(args.totalCents),
    },
    success_url: `${args.appUrl}/portal?checkout=success&session_id={CHECKOUT_SESSION_ID}&paid_early=1`,
    cancel_url: `${args.appUrl}/portal?checkout=cancelled`,
  };
  if (args.customerEmail) {
    // Pre-fills the email Stripe already knows for this client,
    // so the payment links to the same Stripe customer record
    // the Pay-in-3 schedule was created on.
    params.customer_email = args.customerEmail;
  }
  return params;
}

/** Narrow Stripe shape the schedule-cancel helper needs. The
 *  real Stripe client satisfies it; tests pass a fake. */
export interface PayIn3CancelStripe {
  customers: {
    list(params: {
      email: string;
      limit: number;
    }): Promise<{ data: Array<{ id: string }> }>;
  };
  subscriptionSchedules: {
    list(params: {
      customer: string;
      limit: number;
    }): Promise<{
      data: Array<{
        id: string;
        status: string;
        metadata?: Record<string, string> | null;
      }>;
    }>;
    cancel(
      id: string
    ): Promise<{ id: string; status: string }>;
  };
}

/** Find the active Pay-in-3 Subscription Schedule for this case
 *  and cancel it, so Stripe never charges instalments 2/3 again
 *  on their days. Best-effort: a failure to find or cancel is a
 *  warning (the office must cancel it in the Stripe Dashboard),
 *  never a thrown error — the payment itself is already recorded
 *  by then. */
export async function cancelPayIn3ScheduleForCase(
  stripe: PayIn3CancelStripe,
  args: { caseId: string; clientEmail: string | null }
): Promise<{ cancelled: string[]; warnings: string[] }> {
  const warnings: string[] = [];
  if (!args.clientEmail) {
    warnings.push(
      "The Pay-in-3 schedule could not be looked up — the client has no email on file. If a schedule is still active in Stripe, cancel it in the Stripe Dashboard so instalments 2 and 3 are not charged again."
    );
    return { cancelled: [], warnings };
  }
  let customers: Array<{ id: string }> = [];
  try {
    const listed = await stripe.customers.list({
      email: args.clientEmail,
      limit: 10,
    });
    customers = Array.isArray(listed.data) ? listed.data : [];
  } catch (err) {
    warnings.push(
      `The Pay-in-3 schedule could not be looked up in Stripe (${err instanceof Error ? err.message : "unknown error"}). If a schedule is still active, cancel it in the Stripe Dashboard so instalments 2 and 3 are not charged again.`
    );
    return { cancelled: [], warnings };
  }
  if (customers.length === 0) {
    warnings.push(
      "No Stripe customer was found for the client's email, so there was no Pay-in-3 schedule to cancel."
    );
    return { cancelled: [], warnings };
  }
  const cancelled: string[] = [];
  for (const customer of customers) {
    let schedules: Array<{
      id: string;
      status: string;
      metadata?: Record<string, string> | null;
    }> = [];
    try {
      const listed = await stripe.subscriptionSchedules.list({
        customer: customer.id,
        limit: 10,
      });
      schedules = Array.isArray(listed.data) ? listed.data : [];
    } catch {
      continue;
    }
    for (const schedule of schedules) {
      if (
        schedule.metadata?.case_id !== args.caseId ||
        (schedule.status !== "active" && schedule.status !== "not_started")
      ) {
        continue;
      }
      try {
        await stripe.subscriptionSchedules.cancel(schedule.id);
        cancelled.push(schedule.id);
      } catch (err) {
        warnings.push(
          `Pay-in-3 schedule ${schedule.id} could not be cancelled in Stripe (${err instanceof Error ? err.message : "unknown error"}) — cancel it in the Stripe Dashboard so instalments 2 and 3 are not charged again.`
        );
      }
    }
  }
  if (cancelled.length === 0 && warnings.length === 0) {
    warnings.push(
      "No active Pay-in-3 schedule was found in Stripe — nothing was left to cancel (this case may have used payment links instead of a schedule)."
    );
  }
  return { cancelled, warnings };
}

export interface PayIn3EarlyPayoffSession {
  id: string;
  customer?: string | null;
  payment_status?: string;
  invoice?: string | null;
  metadata?: Record<string, string> | null;
  amount_total?: number | null;
}

/** Webhook hook — record a paid early-payoff Checkout Session.
 *  Runs BEFORE the generic recordCheckoutCompleted (which would
 *  invent a second invoice row for this payment). Self-gating:
 *  a session without early_payoff metadata is a silent no-op.
 *  Idempotent: only invoices unpaid at call time are marked
 *  paid, and paid_cents grows only by the amount of the invoices
 *  transitioned here. Best-effort throughout — a failure is
 *  reported in warnings, never thrown (Stripe must still get
 *  its 200). */
export async function recordPayIn3EarlyPayoff(
  admin: SupabaseClient | null,
  stripe: PayIn3CancelStripe | null,
  session: PayIn3EarlyPayoffSession
): Promise<{
  matched: boolean;
  caseId: string;
  amountCents: number;
  cancelledSchedules: string[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const meta = session.metadata ?? {};
  if (meta.early_payoff !== "true") {
    return { matched: false, caseId: "", amountCents: 0, cancelledSchedules: [], warnings };
  }
  const caseId = (meta.case_id ?? "").trim();
  if (!caseId) {
    warnings.push(
      "Early payoff could not be recorded — the Checkout Session has no case_id. The payment was received; the office will mark the instalments paid manually."
    );
    return { matched: true, caseId: "", amountCents: 0, cancelledSchedules: [], warnings };
  }
  if (!admin) {
    warnings.push(
      "Early payoff could not be recorded — the case system is not configured. The payment was received; the office will mark the instalments paid manually."
    );
    return { matched: true, caseId, amountCents: 0, cancelledSchedules: [], warnings };
  }
  try {
    // (1) The unpaid instalment invoices for this case — the
    // record of what this payment covers. Paid already means a
    // replay: nothing is written twice.
    const { data: invoiceRows } = await admin
      .from("invoices")
      .select("id, description, service_fee_cents, uscis_fee_cents, status, due_at")
      .eq("case_id", caseId)
      .limit(100);
    const unpaid = remainingPayIn3Instalments(
      (Array.isArray(invoiceRows) ? invoiceRows : []) as InvoiceRow[]
    );
    const paidNowCents = unpaid.reduce((s, i) => s + i.amountCents, 0);
    const amountCents =
      typeof session.amount_total === "number" && session.amount_total > 0
        ? session.amount_total
        : paidNowCents;
    if (unpaid.length === 0) {
      warnings.push(
        "Early payoff was already recorded — the remaining instalments were already marked paid, so nothing was written twice."
      );
    } else {
      const nowIso = new Date().toISOString();
      for (const inst of unpaid) {
        const { error } = await admin
          .from("invoices")
          .update({
            status: "paid",
            paid_at: nowIso,
            ...(session.invoice ? { stripe_invoice_id: session.invoice } : {}),
          })
          .eq("id", inst.invoiceId);
        if (error) {
          warnings.push(
            `Instalment ${inst.number} invoice could not be marked paid: ${error.message}.`
          );
        }
      }
      // (2) Arrangements + running paid total — the same rows
      // the schedule-invoice path updates, so the case page
      // stops showing these instalments as still to pay.
      const { data: orderRows } = await admin
        .from("service_orders")
        .select("id")
        .eq("case_id", caseId)
        .order("created_at", { ascending: true })
        .limit(1);
      const orderId =
        Array.isArray(orderRows) && orderRows.length > 0
          ? String((orderRows[0] as Record<string, unknown>).id ?? "")
          : "";
      if (orderId) {
        for (const inst of unpaid) {
          const { error: arrangementError } = await admin
            .from("payment_arrangements")
            .update({ status: "paid", paid_at: nowIso })
            .eq("order_id", orderId)
            .eq("installment_number", inst.number);
          if (arrangementError) {
            warnings.push(
              `Instalment ${inst.number} arrangement could not be marked paid: ${arrangementError.message}.`
            );
          }
        }
      }
      const { data: planRows } = await admin
        .from("payment_plans")
        .select("id, paid_cents")
        .eq("case_id", caseId)
        .eq("pay_choice", "installments_3")
        .eq("status", "active")
        .limit(1);
      const planRow =
        Array.isArray(planRows) && planRows.length > 0
          ? (planRows[0] as Record<string, unknown>)
          : null;
      if (planRow && typeof planRow.id === "string") {
        const current =
          typeof planRow.paid_cents === "number" ? planRow.paid_cents : 0;
        const { error } = await admin
          .from("payment_plans")
          .update({ paid_cents: current + paidNowCents })
          .eq("id", planRow.id);
        if (error) {
          warnings.push(
            `The early payment could not be added to the paid total: ${error.message}.`
          );
        }
      }
      warnings.push(
        `Early payoff recorded: Instalment${unpaid.length > 1 ? "s" : ""} ${unpaid.map((i) => i.number).join(" and ")} of 3 marked paid — the final packet is released for mailing once the packet audit is 100%.`
      );
    }

    // (3) Cancel the schedule so Stripe never charges these
    // instalments again on their days. Needs the client email
    // to find the Stripe customer.
    let cancelledSchedules: string[] = [];
    let clientEmail: string | null = null;
    const { data: caseRow } = await admin
      .from("cases")
      .select("client_id, assigned_provider_id, assigned_provider_role")
      .eq("id", caseId)
      .maybeSingle();
    const caseRec = (caseRow ?? {}) as Record<string, unknown>;
    const clientId =
      typeof caseRec.client_id === "string" ? caseRec.client_id : "";
    const providerId =
      typeof caseRec.assigned_provider_id === "string"
        ? caseRec.assigned_provider_id
        : "";
    const providerRole =
      caseRec.assigned_provider_role === "attorney" ||
      caseRec.assigned_provider_role === "nonprofit" ||
      caseRec.assigned_provider_role === "preparer"
        ? (caseRec.assigned_provider_role as
            | "preparer"
            | "attorney"
            | "nonprofit")
        : "admin";
    if (clientId) {
      const { data: clientRow } = await admin
        .from("accounts")
        .select("full_name, email")
        .eq("id", clientId)
        .maybeSingle();
      const clientRec = (clientRow ?? {}) as Record<string, unknown>;
      clientEmail =
        typeof clientRec.email === "string" ? clientRec.email : null;
    }
    if (stripe && clientEmail) {
      const cancelled = await cancelPayIn3ScheduleForCase(stripe, {
        caseId,
        clientEmail,
      });
      cancelledSchedules = cancelled.cancelled;
      warnings.push(...cancelled.warnings);
      if (cancelled.cancelled.length > 0) {
        warnings.push(
          `Pay-in-3 schedule cancelled in Stripe (${cancelled.cancelled.join(", ")}) — instalments 2 and 3 will not be charged again.`
        );
      }
    } else if (!stripe) {
      warnings.push(
        "The Pay-in-3 schedule could not be checked — Stripe is not configured. If a schedule is still active, cancel it in the Stripe Dashboard so instalments 2 and 3 are not charged again."
      );
    }
    // (4) Case thread note — the client sees the early payment
    // in their case, in-app, next to the schedule.
    if (unpaid.length > 0 || cancelledSchedules.length > 0) {
      const money = (cents: number) =>
        `$${(cents / 100).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
      await insertCaseThreadMessage(admin, {
        caseId,
        senderId: providerId || clientId,
        senderRole: providerRole,
        recipientId: clientId,
        recipientRole: "client",
        body:
          `Pay in 3 — paid early: the remaining balance (${money(amountCents)}) is paid, so your final packet is released for mailing once the packet audit is 100%. The automatic charges on the days you picked are cancelled — nothing more will be charged for this case.`,
      }).catch(() => undefined);
    }
    return {
      matched: true,
      caseId,
      amountCents,
      cancelledSchedules,
      warnings,
    };
  } catch (err) {
    warnings.push(
      `Early payoff could not be recorded: ${err instanceof Error ? err.message : "unknown error"}. The payment was received; the office will mark the instalments paid manually.`
    );
    return { matched: true, caseId, amountCents: 0, cancelledSchedules: [], warnings };
  }
}
