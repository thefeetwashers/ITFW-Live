// Pay in 3 — scheduled collection (Dec 4, 2026).
//
// Founder decision (Dec 4, 2026 ~5:43 AM): the client pays
// Instalment 1 at checkout and picks the day for instalments 2
// and 3; those two are COLLECTED on the chosen days — not left as
// invoices nobody chases. This replaces the old invoiced model
// (see the note in lib/checkoutSession.ts). Founder, Dec 9, 2026:
// this auto-charge model wins EVERYWHERE — /buy and the
// storefront alike; no Pay in 3 offer may claim otherwise.
//
// MECHANISM — Stripe Subscription Schedule (the same pattern the
// monthly 6/12 stop uses in lib/stripeClient.ts applyMonthlyStop):
// after checkout.session.completed, the webhook saves the card the
// client paid with (Checkout was told setup_future_usage:
// "off_session" — see lib/checkoutSession.ts) and creates ONE
// schedule for the case:
//   * two phases, one per remaining instalment, each starting on
//     the day the client picked (phase 1 starts at the schedule's
//     start_date = instalment 2's day; phase 1 ends = phase 2
//     starts = instalment 3's day; phase 2 ends 7 days later and
//     end_behavior "cancel" ends the subscription — it never runs
//     past the last payment);
//   * each phase bills its instalment amount once, automatically,
//     to the saved card (collection_method charge_automatically +
//     default_payment_method);
//   * each phase's Price is created at schedule time from the
//     LOCKED split amounts (the split comes from lib/stripe.ts
//     splitInvoices — the same amounts on the draft invoices), with
//     metadata { case_id, pay_choice: "installments_3", installment }
//     so the invoice.paid webhook can map the Stripe invoice back
//     to our invoice row. These runtime Prices are NOT part of the
//     132 locked catalog prices (they carry custom amounts); they
//     are marked source "pay_in_3_schedule" and never reused for
//     checkout. Their recurring interval is "year" so a phase never
//     bills twice — the schedule ends (cancel) before a year passes.
//
// FALLBACK — when no card could be saved (the client paid with a
// payment method that cannot be charged off-session, or Stripe
// refused the schedule): Stripe Payment Links, one per remaining
// instalment, stored on payment_arrangements.stripe_payment_link
// and emailed to the client with the due dates. The case page
// shows the links; the 48-hour overdue reminder sweep
// (/api/reminders) chases them once migration 0055 runs live.
//
// The 50% missed-payment rule stays MANUAL (Stripe cannot enforce
// it) — the wording is kept wherever the schedule is shown.
//
// No migration: existing tables/columns only (payment_plans,
// invoices, payment_arrangements.stripe_payment_link, cases,
// service_orders, messages). A Stripe client may be injected
// (tests pass a fake); production callers pass getStripe().
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { sendEmail } from "./email";
import { insertCaseThreadMessage } from "./caseStatusSync";

const OFFICE_PHONE = "(772) 971-6129";

export interface PayIn3Installment {
  /** 2 or 3. */
  number: 2 | 3;
  amountCents: number;
  /** YYYY-MM-DD — the day the client picked. */
  dueDate: string;
}

export interface PayIn3ScheduleInput {
  customerId: string;
  paymentMethodId: string;
  caseId: string;
  /** Package title for the Stripe line items (never invented). */
  label: string;
  installments: [PayIn3Installment, PayIn3Installment];
}

export type PayIn3ScheduleResult =
  | { mode: "schedule"; scheduleId: string; subscriptionId: string | null }
  | { mode: "failed"; reason: string };

/** YYYY-MM-DD → Unix seconds at 00:00 UTC (Stripe phase dates). */
export function payIn3DateToUnix(dateStr: string): number {
  return Math.floor(new Date(`${dateStr}T00:00:00.000Z`).getTime() / 1000);
}

/** Create the Subscription Schedule that collects instalments 2
 *  and 3 on their chosen days. Pure Stripe — no database writes.
 *  The caller (webhook) has already verified this case is a
 *  Pay-in-3 case with two unpaid draft instalments. */
export async function createPayIn3Schedule(
  stripe: Stripe,
  input: PayIn3ScheduleInput
): Promise<PayIn3ScheduleResult> {
  const [second, third] = input.installments;
  try {
    // The card the client paid with becomes the customer's
    // default, so the schedule charges it automatically.
    await stripe.customers.update(input.customerId, {
      invoice_settings: { default_payment_method: input.paymentMethodId },
    });
    // One Price per instalment, from the locked split amounts,
    // metadata-tagged so invoice.paid maps back to the case.
    const prices: Stripe.Price[] = [];
    for (const inst of [second, third]) {
      const price = await stripe.prices.create({
        currency: "usd",
        unit_amount: inst.amountCents,
        recurring: { interval: "year" },
        product_data: {
          name: `${input.label} — Instalment ${inst.number} of 3`,
        },
        metadata: {
          case_id: input.caseId,
          pay_choice: "installments_3",
          installment: String(inst.number),
          source: "pay_in_3_schedule",
        },
      });
      prices.push(price);
    }
    const start2 = payIn3DateToUnix(second.dueDate);
    const start3 = payIn3DateToUnix(third.dueDate);
    const schedule = await stripe.subscriptionSchedules.create({
      customer: input.customerId,
      start_date: start2,
      end_behavior: "cancel",
      default_settings: {
        collection_method: "charge_automatically",
        default_payment_method: input.paymentMethodId,
      },
      phases: [
        {
          items: [{ price: prices[0].id, quantity: 1 }],
          end_date: start3,
        },
        {
          items: [{ price: prices[1].id, quantity: 1 }],
          // Phase 2 ends a week after it bills — the schedule then
          // cancels the subscription (end_behavior above). The
          // charge happens at the phase START, so the end date
          // never delays a payment.
          end_date: start3 + 7 * 24 * 60 * 60,
        },
      ],
      metadata: {
        case_id: input.caseId,
        pay_choice: "installments_3",
        source: "pay_in_3_schedule",
      },
    });
    const subscriptionId =
      typeof schedule.subscription === "string" ? schedule.subscription : null;
    return { mode: "schedule", scheduleId: schedule.id, subscriptionId };
  } catch (err) {
    return {
      mode: "failed",
      reason: `The Pay-in-3 schedule could not be created: ${err instanceof Error ? err.message : "unknown error"}.`,
    };
  }
}

export type PayIn3LinksResult =
  | {
      mode: "payment_links";
      links: { installment: 2 | 3; url: string }[];
    }
  | { mode: "failed"; reason: string };

/** Fallback: one Stripe Payment Link per remaining instalment.
 *  Pure Stripe — the caller stores the URLs on the
 *  payment_arrangements rows and emails them to the client. */
export async function createPayIn3PaymentLinks(
  stripe: Stripe,
  input: Omit<PayIn3ScheduleInput, "customerId" | "paymentMethodId">
): Promise<PayIn3LinksResult> {
  try {
    const links: { installment: 2 | 3; url: string }[] = [];
    for (const inst of input.installments) {
      const link = await stripe.paymentLinks.create({
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: inst.amountCents,
              product_data: {
                name: `${input.label} — Instalment ${inst.number} of 3`,
              },
            },
            quantity: 1,
          },
        ],
        metadata: {
          case_id: input.caseId,
          pay_choice: "installments_3",
          installment: String(inst.number),
          source: "pay_in_3_payment_link",
        },
      });
      links.push({ installment: inst.number, url: link.url });
    }
    return { mode: "payment_links", links };
  } catch (err) {
    return {
      mode: "failed",
      reason: `The Pay-in-3 payment links could not be created: ${err instanceof Error ? err.message : "unknown error"}.`,
    };
  }
}

/** Webhook hook — run once per paid Pay-in-3 case, after the
 *  generic recordCheckoutCompleted (or after storefront
 *  fulfillment). Self-gating: a case with no active
 *  installments_3 payment_plans row is a silent no-op.
 *  Idempotent: when a schedule already exists for the case in
 *  Stripe it is NOT created twice. Best-effort throughout — a
 *  failure here never fails the webhook (Stripe must still get
 *  its 200); the failure is reported in the warnings and the
 *  fallback (payment links + email) is attempted instead. */
export async function maybeSchedulePayIn3(
  admin: SupabaseClient | null,
  stripe: Stripe | null,
  args: { caseId: string; sessionId: string; customerId: string | null }
): Promise<{ scheduled: boolean; warnings: string[] }> {
  const warnings: string[] = [];
  const { caseId, sessionId } = args;
  if (!admin) {
    warnings.push(
      "Pay-in-3 schedule not created — the case system is not configured. Instalments 2 and 3 are still owed before filing."
    );
    return { scheduled: false, warnings };
  }
  if (!stripe) {
    warnings.push(
      "Pay-in-3 schedule not created — Stripe is not configured. Instalments 2 and 3 are still owed before filing."
    );
    return { scheduled: false, warnings };
  }
  try {
    // (1) Is this a Pay-in-3 case? The payment_plans row is the
    // record — no row, no schedule, no warning.
    const { data: planRows } = await admin
      .from("payment_plans")
      .select("id")
      .eq("case_id", caseId)
      .eq("pay_choice", "installments_3")
      .eq("status", "active")
      .limit(1);
    if (!Array.isArray(planRows) || planRows.length === 0) {
      return { scheduled: false, warnings };
    }
    // (2) The two remaining draft invoices — amounts + the days
    // the client picked (or the system monthly dates for orders
    // that came through the popup / guided intake).
    const { data: invoiceRows } = await admin
      .from("invoices")
      .select("id, description, service_fee_cents, due_at, status")
      .eq("case_id", caseId)
      .eq("status", "draft")
      .order("due_at", { ascending: true });
    const drafts = (Array.isArray(invoiceRows) ? invoiceRows : []) as Record<
      string,
      unknown
    >[];
    const findInstalment = (n: 2 | 3) =>
      drafts.find((r) =>
        String(r.description ?? "").includes(`Installment ${n} of 3`)
      );
    const secondRow = findInstalment(2);
    const thirdRow = findInstalment(3);
    if (!secondRow || !thirdRow) {
      warnings.push(
        "Pay-in-3 schedule not created — the two remaining instalment invoices could not be found for this case. Instalments 2 and 3 are still owed before filing; the office will send payment links."
      );
      return { scheduled: false, warnings };
    }
    const installments: [PayIn3Installment, PayIn3Installment] = [
      {
        number: 2,
        amountCents:
          typeof secondRow.service_fee_cents === "number"
            ? secondRow.service_fee_cents
            : 0,
        dueDate: String(secondRow.due_at ?? "").slice(0, 10),
      },
      {
        number: 3,
        amountCents:
          typeof thirdRow.service_fee_cents === "number"
            ? thirdRow.service_fee_cents
            : 0,
        dueDate: String(thirdRow.due_at ?? "").slice(0, 10),
      },
    ];
    if (
      installments[0].amountCents <= 0 ||
      installments[1].amountCents <= 0 ||
      !installments[0].dueDate ||
      !installments[1].dueDate
    ) {
      warnings.push(
        "Pay-in-3 schedule not created — the remaining instalments have no amount or due date on file. Instalments 2 and 3 are still owed before filing; the office will send payment links."
      );
      return { scheduled: false, warnings };
    }
    // (3) Package title + client, for the line items, the thread
    // note and the fallback email.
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
    const { data: orderRows } = await admin
      .from("service_orders")
      .select("id, package_title")
      .eq("case_id", caseId)
      .order("created_at", { ascending: true })
      .limit(1);
    const orderRec = (
      Array.isArray(orderRows) && orderRows.length > 0
        ? (orderRows[0] as Record<string, unknown>)
        : {}
    ) as Record<string, unknown>;
    const label =
      typeof orderRec.package_title === "string" && orderRec.package_title
        ? orderRec.package_title
        : "Immigration service";
    const orderId =
      typeof orderRec.id === "string" ? orderRec.id : "";
    const { data: clientRow } = clientId
      ? await admin
          .from("accounts")
          .select("full_name, email")
          .eq("id", clientId)
          .maybeSingle()
      : { data: null };
    const clientRec = (clientRow ?? {}) as Record<string, unknown>;
    const clientEmail =
      typeof clientRec.email === "string" ? clientRec.email : "";
    const clientName =
      typeof clientRec.full_name === "string" ? clientRec.full_name : "";
    const money = (cents: number) =>
      `$${(cents / 100).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;

    // (4) Idempotency: a schedule already exists for this case.
    const customerId = args.customerId;
    if (customerId) {
      try {
        const existing = await stripe.subscriptionSchedules.list({
          customer: customerId,
          limit: 10,
        });
        const dup = existing.data.find(
          (s) =>
            s.metadata?.case_id === caseId &&
            (s.status === "not_started" || s.status === "active")
        );
        if (dup) {
          warnings.push(
            `Pay-in-3 schedule already exists for this case (${dup.id}) — nothing was created twice.`
          );
          return { scheduled: false, warnings };
        }
      } catch {
        // The list check is belt-and-braces; a failure here never
        // blocks the schedule creation below.
      }
    }

    // (5) The card the client paid with, from the Checkout session.
    let paymentMethodId: string | null = null;
    let sessionCustomerId: string | null = customerId;
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId, {
        expand: ["payment_method"],
      });
      // The SDK type does not declare payment_method on the
      // Session (it only appears when expanded) — read it
      // structurally.
      const sessionRec = session as unknown as Record<string, unknown>;
      const pm = sessionRec.payment_method as
        | string
        | { id?: string }
        | null
        | undefined;
      paymentMethodId =
        typeof pm === "string" ? pm : pm && typeof pm.id === "string" ? pm.id : null;
      const cust = session.customer;
      if (!sessionCustomerId) {
        sessionCustomerId =
          typeof cust === "string"
            ? cust
            : cust && typeof cust.id === "string"
              ? cust.id
              : null;
      }
    } catch (err) {
      warnings.push(
        `Pay-in-3 schedule: the Checkout session could not be read (${err instanceof Error ? err.message : "unknown error"}) — falling back to payment links.`
      );
    }

    // (6) Schedule when a card was saved; payment links otherwise.
    if (paymentMethodId && sessionCustomerId) {
      const created = await createPayIn3Schedule(stripe, {
        customerId: sessionCustomerId,
        paymentMethodId,
        caseId,
        label,
        installments,
      });
      if (created.mode === "schedule") {
        const note =
          `Pay in 3 — scheduled: Instalment 1 is paid. Instalment 2 (${money(installments[0].amountCents)}) will be charged automatically on ${installments[0].dueDate} and Instalment 3 (${money(installments[1].amountCents)}) on ${installments[1].dueDate}, to the card you paid with. Stripe schedule ${created.scheduleId}. If you miss a payment, 50% is added to the total amount.`;
        await insertCaseThreadMessage(admin, {
          caseId,
          senderId: providerId || clientId,
          senderRole: providerRole,
          recipientId: clientId,
          recipientRole: "client",
          body: note,
        }).catch(() => undefined);
        warnings.push(
          `Pay-in-3 schedule created (${created.scheduleId}): Instalment 2 ${money(installments[0].amountCents)} on ${installments[0].dueDate}, Instalment 3 ${money(installments[1].amountCents)} on ${installments[1].dueDate}, charged automatically to the saved card.`
        );
        return { scheduled: true, warnings };
      }
      warnings.push(
        `${created.reason} Falling back to payment links.`
      );
    } else {
      warnings.push(
        "Pay-in-3 schedule: no card could be saved from this checkout, so the remaining instalments cannot be charged automatically. Falling back to payment links."
      );
    }

    // (7) Fallback: payment links, stored on the arrangements and
    // emailed to the client with the due dates.
    const links = await createPayIn3PaymentLinks(stripe, {
      caseId,
      label,
      installments,
    });
    if (links.mode === "failed") {
      warnings.push(
        `${links.reason} Instalments 2 and 3 are still owed before filing — the office will send payment links manually.`
      );
      return { scheduled: false, warnings };
    }
    if (orderId) {
      for (const link of links.links) {
        // Best-effort: the link is also in the email + the case
        // thread note below, so a failed store never loses it.
        const { error: linkError } = await admin
          .from("payment_arrangements")
          .update({ stripe_payment_link: link.url })
          .eq("order_id", orderId)
          .eq("installment_number", link.installment);
        if (linkError) {
          warnings.push(
            `Pay-in-3 Instalment ${link.installment} payment link could not be saved on the case (${linkError.message}) — it is in the email to the client.`
          );
        }
      }
    }
    const linkLines = links.links
      .map((l, i) => `Instalment ${l.installment} — ${money(installments[i].amountCents)} due ${installments[i].dueDate}: ${l.url}`)
      .join("\n");
    if (clientEmail) {
      const sent = await sendEmail({
        to: clientEmail,
        subject: "Your remaining Pay in 3 payments — Immigration with NIPTEI",
        text: [
          `Hi ${clientName || "there"},`,
          "",
          "Thank you for your first Pay in 3 payment. The card you paid with could not be charged automatically for the remaining payments, so here are your payment links — please pay each one on its day:",
          "",
          linkLines,
          "",
          "If you miss a payment, 50% is added to the total amount.",
          "Government fees are separate — they are paid directly to USCIS, never to us.",
          "",
          `Questions? Call or text ${OFFICE_PHONE}.`,
          "Immigration with NIPTEI — document preparation only, not a law firm and not affiliated with USCIS.",
        ].join("\n"),
      }).catch(() => ({ ok: false as const }));
      warnings.push(
        sent.ok
          ? "Pay-in-3 payment links emailed to the client (no card could be saved for automatic charging)."
          : "Pay-in-3 payment links created, but the email to the client could not be sent — the links are on the case page and the office will follow up."
      );
    } else {
      warnings.push(
        "Pay-in-3 payment links created, but the client has no email on file — the links are on the case page and the office will follow up."
      );
    }
    await insertCaseThreadMessage(admin, {
      caseId,
      senderId: providerId || clientId,
      senderRole: providerRole,
      recipientId: clientId,
      recipientRole: "client",
      body:
        `Pay in 3 — payment links (no card could be saved for automatic charging):\n${linkLines}\nIf you miss a payment, 50% is added to the total amount.`,
    }).catch(() => undefined);
    return { scheduled: false, warnings };
  } catch (err) {
    warnings.push(
      `Pay-in-3 schedule could not be set up: ${err instanceof Error ? err.message : "unknown error"}. Instalments 2 and 3 are still owed before filing.`
    );
    return { scheduled: false, warnings };
  }
}

/** invoice.paid mapping for a Pay-in-3 schedule invoice (Dec 4,
 *  2026). A schedule invoice's Stripe invoice id is NOT in our
 *  invoices table (only the draft instalment invoices are), so
 *  recordInvoicePaid finds no match. This maps it by the Price
 *  metadata the schedule wrote ({ case_id, installment }) and
 *  marks our instalment invoice paid, the arrangement paid, and
 *  adds the amount to payment_plans.paid_cents. Returns matched
 *  false when the Stripe invoice is not a Pay-in-3 schedule
 *  invoice — the caller then runs the normal recordInvoicePaid. */
export async function recordPayIn3ScheduleInvoicePaid(
  admin: SupabaseClient | null,
  stripe: Stripe | null,
  invoiceId: string
): Promise<{
  matched: boolean;
  caseId: string;
  amountCents: number;
  warnings: string[];
}> {
  const warnings: string[] = [];
  if (!admin || !stripe) return { matched: false, caseId: "", amountCents: 0, warnings };
  try {
    const invoice = await stripe.invoices.retrieve(invoiceId, {
      expand: ["lines.data.price"],
    });
    const lines = invoice.lines?.data ?? [];
    // The SDK's InvoiceLineItem type does not declare `price`
    // (lines can be subscription or invoice items) — read it
    // structurally; the expand above fetches it.
    const line = lines.find((l) => {
      const lineRec = l as unknown as Record<string, unknown>;
      const price = lineRec.price as Record<string, unknown> | null;
      const meta = (price?.metadata ?? {}) as Record<string, unknown>;
      return (
        meta.pay_choice === "installments_3" &&
        typeof meta.case_id === "string" &&
        (meta.installment === "2" || meta.installment === "3")
      );
    });
    if (!line) return { matched: false, caseId: "", amountCents: 0, warnings };
    const lineRec = line as unknown as Record<string, unknown>;
    const price = lineRec.price as Record<string, unknown>;
    const meta = (price.metadata ?? {}) as Record<string, unknown>;
    const caseId = String(meta.case_id);
    const installment = meta.installment === "2" ? 2 : 3;
    const amountCents =
      typeof line.amount === "number" ? line.amount : 0;
    // Our draft instalment invoice for this case + number.
    const { data: ours } = await admin
      .from("invoices")
      .select("id, status, service_fee_cents")
      .eq("case_id", caseId)
      .ilike("description", `%Installment ${installment} of 3%`)
      .order("due_at", { ascending: true })
      .limit(1);
    const oursRow = (
      Array.isArray(ours) && ours.length > 0
        ? (ours[0] as Record<string, unknown>)
        : null
    ) as Record<string, unknown> | null;
    if (!oursRow || typeof oursRow.id !== "string") {
      warnings.push(
        `Pay-in-3 schedule invoice ${invoiceId} (Instalment ${installment}) could not be matched to a case invoice — the payment was received by Stripe; the office will mark it paid manually.`
      );
      return { matched: true, caseId, amountCents, warnings };
    }
    if (oursRow.status !== "paid") {
      const { error } = await admin
        .from("invoices")
        .update({
          status: "paid",
          paid_at: new Date().toISOString(),
          stripe_invoice_id: invoiceId,
        })
        .eq("id", oursRow.id);
      if (error) {
        warnings.push(`Instalment ${installment} invoice could not be marked paid: ${error.message}.`);
      }
    }
    // Arrangement + running paid total.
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
      // Best-effort: the invoice + plan rows above are the record.
      const { error: arrangementError } = await admin
        .from("payment_arrangements")
        .update({ status: "paid" })
        .eq("order_id", orderId)
        .eq("installment_number", installment);
      if (arrangementError) {
        warnings.push(`Instalment ${installment} arrangement could not be marked paid: ${arrangementError.message}.`);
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
        .update({ paid_cents: current + amountCents })
        .eq("id", planRow.id);
      if (error) {
        warnings.push(`Instalment ${installment} could not be added to the paid total: ${error.message}.`);
      }
    }
    warnings.push(
      `Pay-in-3 Instalment ${installment} paid via the schedule (${invoiceId}) — case invoice marked paid.`
    );
    return { matched: true, caseId, amountCents, warnings };
  } catch (err) {
    warnings.push(
      `Pay-in-3 schedule invoice ${invoiceId} could not be checked: ${err instanceof Error ? err.message : "unknown error"}.`
    );
    return { matched: false, caseId: "", amountCents: 0, warnings };
  }
}
