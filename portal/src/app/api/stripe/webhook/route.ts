// POST /api/stripe/webhook — real Stripe webhook handler.
//
// Verifies the Stripe signature with STRIPE_WEBHOOK_SECRET before
// trusting ANYTHING in the payload. An unverified payload is rejected
// with 400 and changes nothing. Returns 501 when the secret is not set
// (no key, no verification, no unlock).
//
// Events handled:
//   * checkout.session.completed —
//       - Bundle Monthly (metadata plan monthly_6 / monthly_12):
//         applies the 6/12-payment stop via a Subscription Schedule
//         (iterations = cycles, end_behavior cancel) using
//         src/lib/stripeClient.ts applyMonthlyStop(). Until this runs,
//         a monthly subscription would run forever by default.
//       - Records the paid invoice in public.invoices (migration 0001:
//         case_id, client_id, description, service_fee_cents, status,
//         stripe_invoice_id) when the session metadata carries a
//         case_id + account_id. Without them, no invoice row is invented.
//         FIX (Nov 28, 2026, migration 0037): the invoice row now
//         carries form_code (from session metadata, else from the
//         locked Price's formCode) — before this fix it was never
//         written, so a paid single-form payment could not prove
//         WHICH form was paid for.
//       - DIY purchase (diy_form / diy_bundle): writes a diy_unlocks
//         row (migration 0024) — client + case + form_code (NULL =
//         case-scoped / bundle) + is_bundle + price + Stripe
//         checkout session id, status 'paid'. Idempotent on the
//         checkout session id: a replayed event never creates a
//         second unlock.
//       - Subscription purchase (Member / Law Student / Preparer /
//         Attorney / DOJ / Employer): writes a subscriptions row
//         (migration 0037) — account + locked price key/id + plan +
//         status 'active' + Stripe subscription / customer /
//         checkout ids. Idempotent on stripe_subscription_id. This
//         is the record the paywall reads for a payer with no case
//         (a Member / Law Student checkout carries no case_id, so
//         no invoices row can exist for them). professional_profiles
//         .subscription_plan + subscription_status are set to
//         'active' for professional prices, and
//         student_profiles.subscription_status to 'active' for the
//         Law Student price. is_published flips to true ONLY when
//         accounts.verification_status is already 'verified'.
//         Listing never turns on from payment alone.
//       - Pay in 3: marks Instalment 1 as paid on the payment_plans
//         row the checkout route created.
//       - Pay in 3 early payoff (Dec 4, 2026): a session with
//         metadata early_payoff=true is handled before the generic
//         record — it marks instalments 2/3 paid and cancels the
//         Pay-in-3 schedule (see src/lib/payIn3EarlyPayoff.ts).
//   * checkout.session.completed with metadata.translation_order_id —
//     flips that translation_orders row (migration 0033)
//     payment_status to 'paid'. Order status stays 'pending' until a
//     real translation is delivered — payment is not delivery.
//   * invoice.paid — marks the matching public.invoices row (by
//     stripe_invoice_id) 'paid' with paid_at. If no row matches, the
//     event is acknowledged with a warning — no row is invented. A
//     matching subscriptions row is also flipped to 'active' (a
//     renewal payment on an existing subscription) — and the
//     professional / student profile with it, so the first payment
//     after a 30-day trial flips the whole account from 'trialing'
//     to 'active' and the "trial ended — subscription active" email
//     goes out. Pay in 3 (Dec 4, 2026): a schedule invoice
//     (instalment 2 or 3) is matched FIRST, by the Price metadata
//     the schedule wrote — it marks the payment_plans row + the
//     arrangement paid, and the normal invoice path is skipped
//     for it.
//   * customer.subscription.updated / .deleted (Dec 4, 2026, trial
//     build) — syncs the Stripe subscription status into the
//     subscriptions row + the professional / student profile.
//     A cancellation drops the account to the FREE LISTING
//     (published, visible with name/role/languages/service area
//     only) — is_published is NEVER flipped false. A trial
//     cancellation also sends the "trial cancelled — you will not
//     be charged" email, once.
//   * invoice.payment_failed (Dec 4, 2026, trial build) — when the
//     failed invoice belongs to a professional subscription (a
//     subscriptions row matches the Stripe subscription id), the
//     row + profile go to 'past_due' and the update-card email
//     goes out. A failed Pay-in-3 instalment invoice has no
//     subscriptions row and is ignored here — it never flips a
//     professional's status.
//   * customer.subscription.trial_will_end (Dec 4, 2026, trial
//     build) — safety-net reminder 3 days before the trial ends
//     (the daily cron sends the exact day-21 / day-28 wordings;
//     this fires only if the cron has not run). Same sentence
//     shape, honest day count.
//   * checkout.session.async_payment_succeeded (Dec 12, 2026) —
//     an async payment (ACH Direct Debit) that settled days
//     after the session completed unpaid. The session now reads
//     payment_status 'paid' and runs through the SAME
//     completed-event pipeline below (record, Pay-in-3 schedule,
//     receipts, emails) — webhookRecords flips the open invoice
//     row the unpaid event wrote instead of inserting a second
//     one. Two deliberate exceptions: the Bundle Monthly stop is
//     NOT re-applied (applyMonthlyStop creates a new schedule
//     per call — it already ran on the completed event), and the
//     storefront / early-payoff early-return blocks keep their
//     own responses (their fulfillment is claim/transition
//     idempotent with a manual-office fallback, so a Stripe
//     retry could not change their outcome).
//   * checkout.session.async_payment_failed (Dec 12, 2026) —
//     the async payment did not settle.
//     recordCheckoutAsyncPaymentFailed voids the checkout's
//     open invoice row (never a named invoice — that bill is
//     still owed) and touches nothing else: no unlock exists
//     pre-settlement, and no Pay-in-3 schedule can exist either
//     (schedules are created only under payment_status 'paid').
//   * charge.refunded (Dec 12, 2026, back-office #4) — a refund
//     reaches the books the day it happens: recordChargeRefunded
//     writes the refund DELTA to refund_records (migration 0065)
//     and flips the matched invoice to 'refunded' on a full
//     refund. Delta-keyed and replay-safe.
//   * Everything else: acknowledged, ignored.
//
// The database writes live in src/lib/webhookRecords.ts so they can
// be tested without Stripe or Supabase (see
// scripts/smoke-webhook-fix.ts — an in-memory fake admin client).
// This route only verifies the signature, applies the monthly stop
// (which needs the Stripe client), and delegates the writes.
//
// The 50% missed-payment rule has NO Stripe setting and is NOT enforced
// here — it is displayed to the client and handled manually.
// FAILURE SEMANTICS (Dec 12, 2026): the record functions report
// writeFailed when a database write was attempted and returned
// an error. For those events this route now answers 500 so
// Stripe RETRIES delivery — every write on the record path is
// guarded or a SET (never an increment), so the retry is
// absorbed and cannot double-apply (proven by
// scripts/smoke-webhook-async.ts). Successful processing,
// replay notices, expected no-matches and deliberately ignored
// events still return 200; an unconfigured database (warnings,
// no writes attempted) also stays 200, as before. Signature
// failures return 400; an unset webhook secret returns 501.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { applyMonthlyStop, getStripe } from "@/lib/stripeClient";
import {
  dispatchWhatsAppCaseUpdate,
} from "@/lib/whatsappCaseUpdates";
import {
  recordChargeRefunded,
  recordCheckoutAsyncPaymentFailed,
  recordCheckoutCompleted,
  recordInvoicePaid,
  recordSubscriptionPaymentFailed,
  recordSubscriptionUpdated,
  type AdminClient,
  type WebhookCharge,
} from "@/lib/webhookRecords";
import { sendBundleSelectionEmail } from "@/lib/bundleSelectionEmail";
import { sendInvoicePaidEmail } from "@/lib/invoiceEmails";
import {
  sendTrialCancelledEmail,
  sendTrialEndedChargedEmail,
  sendTrialPaymentFailedEmail,
  sendTrialReminderEmail,
  sendTrialStartedEmail,
  type TrialEmailAccount,
} from "@/lib/trialEmails";
import { trialDaysRemaining, trialPriceForKey } from "@/lib/trial";
import { fulfillStorefrontCheckout } from "@/lib/storefrontCheckout";
import {
  maybeSchedulePayIn3,
  recordPayIn3ScheduleInvoicePaid,
} from "@/lib/payIn3Schedule";
import { recordPayIn3EarlyPayoff } from "@/lib/payIn3EarlyPayoff";

export const runtime = "nodejs";

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Read the account a trial email goes to — email + language +
 *  first name + role, from the database only. Null when the
 *  account cannot be read: the caller reports it and sends
 *  nothing to a guessed address. */
async function readTrialAccount(
  admin: ReturnType<typeof getServiceClient>,
  accountId: string
): Promise<(TrialEmailAccount & { role: string }) | null> {
  if (!admin || !accountId) return null;
  try {
    const { data } = await admin
      .from("accounts")
      .select("id, email, full_name, preferred_language, role")
      .eq("id", accountId)
      .maybeSingle();
    const row = (data ?? null) as {
      id?: unknown;
      email?: unknown;
      full_name?: unknown;
      preferred_language?: unknown;
      role?: unknown;
    } | null;
    if (!row || typeof row.email !== "string" || !row.email) return null;
    return {
      id: typeof row.id === "string" ? row.id : accountId,
      email: row.email,
      full_name: typeof row.full_name === "string" ? row.full_name : null,
      preferred_language:
        typeof row.preferred_language === "string"
          ? row.preferred_language
          : null,
      role: typeof row.role === "string" ? row.role : "",
    };
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json(
      {
        error:
          "Stripe webhook not configured — STRIPE_WEBHOOK_SECRET is not set. No invoice was updated and nothing was unlocked.",
      },
      { status: 501 }
    );
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      { error: "Stripe not configured — STRIPE_SECRET_KEY is not set." },
      { status: 501 }
    );
  }
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing Stripe signature header." }, { status: 400 });
  }

  let event: ReturnType<typeof stripe.webhooks.constructEvent>;
  try {
    const rawBody = await req.text();
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch (err) {
    return NextResponse.json(
      {
        error: `Webhook signature verification failed — payload not trusted, nothing was changed: ${err instanceof Error ? err.message : "unknown error"}`,
      },
      { status: 400 }
    );
  }

  const warnings: string[] = [];
  const admin = getServiceClient();

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object as {
      id: string;
      mode?: string;
      payment_status?: string;
      subscription?: string | null;
      invoice?: string | null;
      customer?: string | null;
      amount_total?: number | null;
      metadata?: Record<string, string> | null;
    };
    const meta = session.metadata ?? {};
    const plan = meta.plan ?? "";
    // ASYNC (Dec 12, 2026): async_payment_succeeded is the same
    // session, settled — its payment_status reads 'paid', so
    // every paid gate below opens exactly as it would have for
    // an instantly-paid completed event. The one block that
    // must NOT run twice is the monthly stop.
    const isAsyncSuccess =
      event.type === "checkout.session.async_payment_succeeded";
    if (
      isAsyncSuccess &&
      (plan === "monthly_6" || plan === "monthly_12") &&
      session.subscription
    ) {
      warnings.push(
        "Monthly stop is not re-applied on the async success event — it was applied by checkout.session.completed (applyMonthlyStop creates a new schedule per call, so re-applying would double-apply it)."
      );
    }

    // 1) Bundle Monthly: apply the 6/12-payment stop.
    if (
      event.type === "checkout.session.completed" &&
      (plan === "monthly_6" || plan === "monthly_12") &&
      session.subscription
    ) {
      const cycles = plan === "monthly_6" ? 6 : 12;
      const result = await applyMonthlyStop(session.subscription, cycles as 6 | 12);
      if ("error" in result) {
        warnings.push(
          `Monthly stop NOT applied for subscription ${session.subscription}: ${result.error}. The subscription will keep billing until the stop is applied manually (Stripe Dashboard → Subscriptions → Duration → ${cycles} cycles).`
        );
      } else {
        warnings.push(
          `Monthly stop applied: subscription ${session.subscription} now ends after ${cycles} payments (schedule ${result.scheduleId}).`
        );
      }
    }

    // 1b) Storefront checkout (Dec 4, 2026): the session carries
    // no case_id / invoice_id yet — the case is created ON
    // payment, by fulfillStorefrontCheckout (one real case per
    // payable cart item, each invoice marked paid, bundle email +
    // WhatsApp receipt per case, one paid email for the order).
    // The generic recordCheckoutCompleted + WhatsApp + bundle-email
    // blocks below are SKIPPED for storefront sessions (the
    // fulfillment does all three per case). The monthly-stop block
    // above still runs first for every session — it is now unused
    // for storefront sessions (Monthly is not offered, founder
    // Dec 4, 2026 ~4:55 AM) and harmless.
    if (meta.source === "storefront_checkout") {
      const leadId = (meta.lead_id ?? "").trim();
      if (!admin) {
        warnings.push(
          "Storefront order could not be fulfilled — the order store is not configured. The payment was received; the office will create the cases manually."
        );
      } else if (session.payment_status !== "paid") {
        warnings.push(
          "Storefront checkout session is not marked paid — no case was created."
        );
      } else if (!leadId) {
        warnings.push(
          "Storefront checkout session has no order attached — no case was created. The payment was received; the office will create the cases manually."
        );
      } else {
        const outcome = await fulfillStorefrontCheckout({
          admin,
          session: {
            id: session.id,
            mode: session.mode,
            payment_status: session.payment_status,
            subscription: session.subscription,
            invoice: session.invoice,
            customer: session.customer,
            metadata: meta,
          },
          leadId,
        });
        warnings.push(
          `Storefront order ${outcome.status}: ${outcome.cases.length} case(s) created, ${outcome.failed.length} failed, paid email ${outcome.emailSent ? "sent" : "not sent"}.`
        );
        warnings.push(...outcome.warnings);
        // Pay in 3 (Dec 4, 2026): schedule instalments 2–3 for
        // each case on the days the client picked (stored on the
        // case's payment_arrangements by the order). The helper
        // self-gates on the payment_plans row, so a Pay-in-Full
        // case is a no-op. Best-effort — a scheduling failure
        // never fails the webhook; the warning tells the office.
        for (const c of outcome.cases) {
          if (c.plan !== "installments_3") continue;
          try {
            const sched = await maybeSchedulePayIn3(admin, getStripe(), {
              caseId: c.caseId,
              sessionId: session.id,
              customerId:
                typeof session.customer === "string" ? session.customer : null,
            });
            warnings.push(
              sched.scheduled
                ? `Pay in 3 scheduled for case ${c.caseId} (instalments 2–3 on the days the client picked).`
                : `Pay in 3 NOT scheduled for case ${c.caseId} — the office must collect instalments 2–3 manually.`
            );
            warnings.push(...sched.warnings);
          } catch (err) {
            warnings.push(
              `Pay in 3 scheduling could not be attempted for case ${c.caseId}: ${err instanceof Error ? err.message : "unknown error"}`
            );
          }
        }
      }
      return NextResponse.json({ received: true, event: event.type, warnings });
    }

    // 1c) Pay in 3 — pay the remaining balance early (Dec 4,
    // 2026): the session carries early_payoff=true. It is handled
    // HERE, before the generic recordCheckoutCompleted below —
    // otherwise the generic path would invent a SECOND invoice row
    // for this payment. The helper marks the unpaid instalment
    // invoices paid, marks their arrangements paid, adds the
    // amount to payment_plans.paid_cents, and cancels the active
    // Pay-in-3 schedule so Stripe never charges those instalments
    // again. The bundle-selection email was already sent when
    // Instalment 1 was paid, so it is not re-sent here.
    if (
      meta.early_payoff === "true" &&
      session.payment_status === "paid" &&
      meta.case_id
    ) {
      const early = await recordPayIn3EarlyPayoff(
        admin,
        getStripe(),
        {
          id: session.id,
          customer:
            typeof session.customer === "string" ? session.customer : null,
          payment_status: session.payment_status,
          invoice:
            typeof session.invoice === "string" ? session.invoice : null,
          metadata: meta,
          amount_total:
            typeof session.amount_total === "number"
              ? session.amount_total
              : null,
        }
      );
      warnings.push(...early.warnings);
      if (admin && early.caseId && early.amountCents > 0) {
        try {
          const wa = await dispatchWhatsAppCaseUpdate(admin, {
            caseId: early.caseId,
            event: "payment_received",
            vars: {
              amount: `$${(early.amountCents / 100).toFixed(2)}`,
            },
          });
          warnings.push(
            `WhatsApp payment update: ${wa.channel ?? "none"} — ${wa.reason}`
          );
        } catch (err) {
          warnings.push(
            `WhatsApp payment update could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      }
      return NextResponse.json({ received: true, event: event.type, warnings });
    }

    // 2) Database records — invoice (with form_code), Pay-in-3,
    //    translation order, DIY unlock, subscription record.
    //    See src/lib/webhookRecords.ts. When Supabase is not
    //    configured the helper records a warning and writes nothing.
    //
    // 30-DAY FREE TRIAL (Dec 4, 2026): a trial checkout carries
    // metadata trial:"true". The trial end is read here from the
    // retrieved Stripe subscription (never from the client) and
    // passed in, so the record is 'trialing' with
    // current_period_end = the real trial end. When the retrieve
    // fails, the record falls back to signup + 30 days and warns
    // (customer.subscription.updated corrects it later).
    let trialEnd: number | null = null;
    if (meta.trial === "true" && session.subscription) {
      try {
        const sub = await stripe.subscriptions.retrieve(session.subscription);
        if (typeof sub.trial_end === "number" && sub.trial_end > 0) {
          trialEnd = sub.trial_end;
        }
      } catch (err) {
        warnings.push(
          `Trial end could not be read from Stripe for subscription ${session.subscription}: ${err instanceof Error ? err.message : "unknown error"}. The trial is recorded as ending 30 days from signup.`
        );
      }
    }
    const recorded = await recordCheckoutCompleted(
      admin as unknown as AdminClient | null,
      { ...session, trialEnd }
    );
    warnings.push(...recorded.warnings);
    // Trial started (Dec 4, 2026): the confirmation email goes out
    // ONLY when a NEW trial row was recorded — never on a replayed
    // event. It carries the exact card notice ("Your card is saved
    // now. You pay nothing for 30 days...") and the trial end date.
    if (recorded.trialStarted && recorded.trialPriceKey && meta.account_id) {
      const trialAccount = await readTrialAccount(admin, meta.account_id);
      const trialPrice = trialPriceForKey(recorded.trialPriceKey);
      if (!trialAccount) {
        warnings.push(
          "Trial-started email not sent: the account could not be read. Nothing was sent to a guessed address."
        );
      } else if (!trialPrice) {
        warnings.push(
          `Trial-started email not sent: locked price ${recorded.trialPriceKey} is not in the price map.`
        );
      } else {
        try {
          const email = await sendTrialStartedEmail({
            account: trialAccount,
            role: trialAccount.role,
            planLabel: trialPrice.label,
            amountCents: trialPrice.amountCents,
            trialEndsAt: recorded.trialEndsAtIso ?? "",
            cardLast4: null,
          });
          warnings.push(
            email.sent
              ? "Trial-started confirmation email sent to the professional."
              : `Trial-started email not sent: ${email.reason}`
          );
        } catch (err) {
          warnings.push(
            `Trial-started email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      }
    }
    // Pay in 3 (Dec 4, 2026): after the first instalment is
    // recorded, schedule instalments 2–3 on the days the client
    // picked (a Stripe Subscription Schedule on the saved card,
    // or payment links if the card cannot be saved). The helper
    // self-gates on the payment_plans row. Best-effort — a
    // scheduling failure never fails the webhook; the warning
    // tells the office, and the schedule is shown on the case
    // page either way.
    if (plan === "installments_3" && session.payment_status === "paid" && meta.case_id) {
      try {
        const sched = await maybeSchedulePayIn3(admin, getStripe(), {
          caseId: meta.case_id,
          sessionId: session.id,
          customerId:
            typeof session.customer === "string" ? session.customer : null,
        });
        warnings.push(
          sched.scheduled
            ? "Pay in 3 scheduled (instalments 2–3 on the days the client picked)."
            : "Pay in 3 NOT scheduled — the office must collect instalments 2–3 manually."
        );
        warnings.push(...sched.warnings);
      } catch (err) {
        warnings.push(
          `Pay in 3 scheduling could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
        );
      }
    }
    // WhatsApp payment receipt (Stream 1, Dec 3, 2026) —
    // best-effort, NEVER fails the webhook (Stripe must still get
    // its 200). Fires only for a real paid checkout tied to a case,
    // with a known amount: the amount is the session metadata
    // total_cents the checkout route wrote (never a guessed price).
    // No amount on file -> no receipt update (a receipt with no
    // amount would be a lie). The dispatcher checks explicit
    // per-case WhatsApp consent itself and falls back to SMS, then
    // SES email, honestly labelled.
    if (admin && session.payment_status === "paid" && meta.case_id && meta.account_id) {
      const totalCents = Number(meta.total_cents ?? "0") || 0;
      if (totalCents > 0) {
        try {
          const wa = await dispatchWhatsAppCaseUpdate(admin, {
            caseId: meta.case_id,
            event: "payment_received",
            vars: {
              ...(recorded.formCode ? { service: recorded.formCode } : {}),
              amount: `$${(totalCents / 100).toFixed(2)}`,
            },
          });
          warnings.push(
            `WhatsApp payment update: ${wa.channel ?? "none"} — ${wa.reason}`
          );
        } catch (err) {
          warnings.push(
            `WhatsApp payment update could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      } else {
        warnings.push(
          "WhatsApp payment update skipped — no amount in the checkout metadata, so no receipt amount could be stated."
        );
      }
      // Bundle selection email (Stream 4, Addition B — founder Dec 3,
      // 2026 ~4:29 PM, paid-only correction ~4:31 PM): after payment
      // confirmed, email the client the written record of what they
      // selected and what we are going to file. Best-effort, NEVER
      // fails the webhook (Stripe must still get its 200). The sender
      // itself enforces paid-only + idempotency, and email failure
      // never blocks the case.
      try {
        const email = await sendBundleSelectionEmail(admin, {
          caseId: meta.case_id,
        });
        warnings.push(
          email.sent
            ? "Bundle selection email sent to the client."
            : `Bundle selection email not sent: ${email.reason}`
        );
      } catch (err) {
        warnings.push(
          `Bundle selection email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
        );
      }
      // M2 — paid confirmation email (Dec 4, 2026,
      // prof-missing-pieces build, email-consistency audit §6):
      // only when the generic record marked THAT invoice paid
      // (rail (a), metadata invoice_id). Best-effort, NEVER fails
      // the webhook. Idempotent via notification_logs — a duplicate
      // webhook event re-sends nothing. This email confirms the
      // payment only; the bundle list above went out separately,
      // and M2 never lists forms that were not paid.
      if (recorded.markedInvoicePaid && recorded.invoiceId) {
        try {
          const paid = await sendInvoicePaidEmail(admin, {
            invoiceId: recorded.invoiceId,
          });
          warnings.push(
            paid.sent
              ? "Invoice paid confirmation email sent to the client."
              : `Invoice paid confirmation email not sent: ${paid.reason}`
          );
        } catch (err) {
          warnings.push(
            `Invoice paid confirmation email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      }
    }
    // FAILURE SEMANTICS (Dec 12, 2026): a fulfillment write
    // failed — answer 500 so Stripe retries. The side-effect
    // blocks above already ran (their senders are DB-gated or
    // deduped, so the retry cannot double-send), and every
    // record write is guarded or a SET, so the retry cannot
    // double-apply.
    if (recorded.writeFailed) {
      return NextResponse.json(
        {
          received: false,
          error:
            "Fulfillment recording failed — Stripe will retry this event; the record path is idempotent, so the retry writes nothing twice.",
          event: event.type,
          warnings,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ received: true, event: event.type, warnings });
  }

  if (event.type === "invoice.paid") {
    const invoice = event.data.object as {
      id: string;
      subscription?: string | null;
      period_end?: number | null;
    };
    // Pay in 3 (Dec 4, 2026): a schedule invoice (instalment 2 or
    // 3) is matched FIRST, by the Price metadata the schedule
    // wrote. If it matched, the normal recordInvoicePaid is
    // skipped — it would warn "no matching invoice" (schedule
    // invoices have no public.invoices row) — and the WhatsApp
    // receipt uses the matched amount, not the full total.
    const schedulePaid = await recordPayIn3ScheduleInvoicePaid(
      admin,
      getStripe(),
      invoice.id
    );
    warnings.push(...schedulePaid.warnings);
    if (schedulePaid.matched) {
      if (admin && schedulePaid.caseId && schedulePaid.amountCents > 0) {
        try {
          const wa = await dispatchWhatsAppCaseUpdate(admin, {
            caseId: schedulePaid.caseId,
            event: "payment_received",
            vars: { amount: `$${(schedulePaid.amountCents / 100).toFixed(2)}` },
          });
          warnings.push(
            `WhatsApp payment update: ${wa.channel ?? "none"} — ${wa.reason}`
          );
        } catch (err) {
          warnings.push(
            `WhatsApp payment update could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      }
      return NextResponse.json({ received: true, event: event.type, warnings });
    }
    const recorded = await recordInvoicePaid(
      admin as unknown as AdminClient | null,
      invoice
    );
    warnings.push(...recorded.warnings);
    // Trial ended + first payment succeeded (Dec 4, 2026): the
    // subscription flipped from 'trialing' to 'active'. The
    // "trial ended — subscription active" email goes out once.
    if (recorded.trialActivated && recorded.trialAccountId && recorded.trialPriceKey) {
      const trialAccount = await readTrialAccount(admin, recorded.trialAccountId);
      const trialPrice = trialPriceForKey(recorded.trialPriceKey);
      if (!trialAccount) {
        warnings.push(
          "Trial-ended email not sent: the account could not be read. Nothing was sent to a guessed address."
        );
      } else if (!trialPrice) {
        warnings.push(
          `Trial-ended email not sent: locked price ${recorded.trialPriceKey} is not in the price map.`
        );
      } else {
        try {
          const email = await sendTrialEndedChargedEmail({
            account: trialAccount,
            role: trialAccount.role,
            planLabel: trialPrice.label,
            amountCents: trialPrice.amountCents,
            cardLast4: null,
          });
          warnings.push(
            email.sent
              ? "Trial-ended confirmation email sent to the professional (first payment succeeded, subscription active)."
              : `Trial-ended email not sent: ${email.reason}`
          );
        } catch (err) {
          warnings.push(
            `Trial-ended email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      }
    }
    // WhatsApp payment receipt for a paid invoice (Stream 1) —
    // same best-effort rule as above. The amount is the platform's
    // own invoices row (service + USCIS fees), looked up by the
    // Stripe invoice id — never guessed. A checkout that already
    // fired payment_received for the same payment is deduped by
    // the dispatcher (one update per case + event + channel + day).
    if (admin && recorded.markedPaid) {
      try {
        const { data: invRow } = await admin
          .from("invoices")
          .select("id, case_id, service_fee_cents, uscis_fee_cents")
          .eq("stripe_invoice_id", invoice.id)
          .maybeSingle();
        const inv = (invRow ?? {}) as Record<string, unknown>;
        const invoiceId = typeof inv.id === "string" ? inv.id : "";
        const caseId = typeof inv.case_id === "string" ? inv.case_id : "";
        const amountCents =
          (typeof inv.service_fee_cents === "number" ? inv.service_fee_cents : 0) +
          (typeof inv.uscis_fee_cents === "number" ? inv.uscis_fee_cents : 0);
        if (caseId && amountCents > 0) {
          const wa = await dispatchWhatsAppCaseUpdate(admin, {
            caseId,
            event: "payment_received",
            vars: { amount: `$${(amountCents / 100).toFixed(2)}` },
          });
          warnings.push(
            `WhatsApp payment update: ${wa.channel ?? "none"} — ${wa.reason}`
          );
        }
        // M2 — paid confirmation email (Dec 4, 2026,
        // prof-missing-pieces build, email-consistency audit §6):
        // this invoice was paid through Stripe Billing, not
        // through Checkout, so checkout.session.completed never
        // fired for it — the bundle-selection email also goes out
        // here (paid-only, idempotent itself). Best-effort, never
        // fails the webhook.
        if (invoiceId) {
          try {
            const paid = await sendInvoicePaidEmail(admin, { invoiceId });
            warnings.push(
              paid.sent
                ? "Invoice paid confirmation email sent to the client."
                : `Invoice paid confirmation email not sent: ${paid.reason}`
            );
          } catch (err) {
            warnings.push(
              `Invoice paid confirmation email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
            );
          }
        }
        if (caseId) {
          try {
            const email = await sendBundleSelectionEmail(admin, { caseId });
            warnings.push(
              email.sent
                ? "Bundle selection email sent to the client."
                : `Bundle selection email not sent: ${email.reason}`
            );
          } catch (err) {
            warnings.push(
              `Bundle selection email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
            );
          }
        }
      } catch (err) {
        warnings.push(
          `WhatsApp payment update could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
        );
      }
    }
    // FAILURE SEMANTICS (Dec 12, 2026): as in the checkout
    // branch — a failed record write answers 500 so Stripe
    // retries; recordInvoicePaid's writes are SETs keyed by
    // Stripe ids, so the retry cannot double-apply.
    if (recorded.writeFailed) {
      return NextResponse.json(
        {
          received: false,
          error:
            "Fulfillment recording failed — Stripe will retry this event; the record path is idempotent, so the retry writes nothing twice.",
          event: event.type,
          warnings,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ received: true, event: event.type, warnings });
  }

  if (
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const sub = event.data.object as {
      id: string;
      status: string;
      current_period_end?: number | null;
      customer?: string | null;
    };
    const synced = await recordSubscriptionUpdated(
      admin as unknown as AdminClient | null,
      {
        id: sub.id,
        status: sub.status,
        current_period_end:
          typeof sub.current_period_end === "number" ? sub.current_period_end : null,
        customer: typeof sub.customer === "string" ? sub.customer : null,
      }
    );
    warnings.push(...synced.warnings);
    // Trial cancelled (Dec 4, 2026): the subscription was trialing
    // and is now canceled — the professional is on the free listing
    // and will not be charged. One email, once.
    if (synced.matched && synced.status === "canceled" && synced.wasTrialing && synced.accountId && synced.priceKey) {
      const trialAccount = await readTrialAccount(admin, synced.accountId);
      const trialPrice = trialPriceForKey(synced.priceKey);
      if (!trialAccount) {
        warnings.push(
          "Trial-cancelled email not sent: the account could not be read. Nothing was sent to a guessed address."
        );
      } else if (!trialPrice) {
        warnings.push(
          `Trial-cancelled email not sent: locked price ${synced.priceKey} is not in the price map.`
        );
      } else {
        try {
          const email = await sendTrialCancelledEmail({
            account: trialAccount,
            role: trialAccount.role,
            planLabel: trialPrice.label,
            amountCents: trialPrice.amountCents,
            trialEndsAt: "",
            cardLast4: null,
          });
          warnings.push(
            email.sent
              ? "Trial-cancelled email sent to the professional (no charge, free listing)."
              : `Trial-cancelled email not sent: ${email.reason}`
          );
        } catch (err) {
          warnings.push(
            `Trial-cancelled email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      }
    }
    // FAILURE SEMANTICS (Dec 12, 2026): a failed sync write
    // answers 500 so Stripe retries; the sync's writes are
    // SETs keyed by the Stripe subscription id.
    if (synced.writeFailed) {
      return NextResponse.json(
        {
          received: false,
          error:
            "Fulfillment recording failed — Stripe will retry this event; the record path is idempotent, so the retry writes nothing twice.",
          event: event.type,
          warnings,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ received: true, event: event.type, warnings });
  }

  if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as {
      id: string;
      subscription?: string | null;
    };
    const failed = await recordSubscriptionPaymentFailed(
      admin as unknown as AdminClient | null,
      invoice
    );
    warnings.push(...failed.warnings);
    // The card could not be charged (trial end or renewal) — the
    // account drops to the free listing and the professional is
    // told to update the card. One email, once per matched
    // subscription.
    if (failed.matched && failed.accountId && failed.priceKey) {
      const trialAccount = await readTrialAccount(admin, failed.accountId);
      const trialPrice = trialPriceForKey(failed.priceKey);
      if (!trialAccount) {
        warnings.push(
          "Payment-failed email not sent: the account could not be read. Nothing was sent to a guessed address."
        );
      } else if (!trialPrice) {
        warnings.push(
          `Payment-failed email not sent: locked price ${failed.priceKey} is not in the price map.`
        );
      } else {
        try {
          const email = await sendTrialPaymentFailedEmail({
            account: trialAccount,
            role: trialAccount.role,
            planLabel: trialPrice.label,
            amountCents: trialPrice.amountCents,
          });
          warnings.push(
            email.sent
              ? "Payment-failed email sent to the professional (update the card to keep the subscription)."
              : `Payment-failed email not sent: ${email.reason}`
          );
        } catch (err) {
          warnings.push(
            `Payment-failed email could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
          );
        }
      }
    }
    // FAILURE SEMANTICS (Dec 12, 2026): a failed past_due
    // write answers 500 so Stripe retries; the writes are
    // SETs keyed by the Stripe subscription id.
    if (failed.writeFailed) {
      return NextResponse.json(
        {
          received: false,
          error:
            "Fulfillment recording failed — Stripe will retry this event; the record path is idempotent, so the retry writes nothing twice.",
          event: event.type,
          warnings,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ received: true, event: event.type, warnings });
  }

  if (event.type === "checkout.session.async_payment_failed") {
    const session = event.data.object as {
      id: string;
      mode?: string;
      payment_status?: string;
      subscription?: string | null;
      invoice?: string | null;
      customer?: string | null;
      metadata?: Record<string, string> | null;
    };
    // The async payment did not settle. The record function
    // voids the checkout's open invoice row (never a named
    // invoice) and touches nothing else — no unlock or Pay-in-3
    // schedule can exist before settlement, so there is
    // nothing to unwind. A recorded failure is a SUCCESSFUL
    // processing (200); only a failed void write answers 500.
    const failedAsync = await recordCheckoutAsyncPaymentFailed(
      admin as unknown as AdminClient | null,
      session
    );
    warnings.push(...failedAsync.warnings);
    if (failedAsync.writeFailed) {
      return NextResponse.json(
        {
          received: false,
          error:
            "Fulfillment recording failed — Stripe will retry this event; the record path is idempotent, so the retry writes nothing twice.",
          event: event.type,
          warnings,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ received: true, event: event.type, warnings });
  }

  if (event.type === "charge.refunded") {
    // A refund (back-office #4, Dec 12, 2026) — including one the
    // founder issues by hand in the Stripe Dashboard — is recorded
    // in the refund ledger the day it happens; a full refund also
    // flips the matched platform invoice to 'refunded'. The
    // record path is delta-based and idempotent (see
    // recordChargeRefunded): a replay writes nothing twice. Only
    // a failed ledger write answers 500, so Stripe retries inside
    // its delivery window instead of the refund vanishing.
    const charge = event.data.object as WebhookCharge;
    const refund = await recordChargeRefunded(
      admin as unknown as AdminClient | null,
      charge
    );
    warnings.push(...refund.warnings);
    if (refund.writeFailed) {
      return NextResponse.json(
        {
          received: false,
          error:
            "Refund recording failed — Stripe will retry this event; the record path is idempotent, so the retry writes nothing twice.",
          event: event.type,
          warnings,
        },
        { status: 500 }
      );
    }
    return NextResponse.json({ received: true, event: event.type, warnings });
  }

  if (event.type === "customer.subscription.trial_will_end") {
    const sub = event.data.object as {
      id: string;
      trial_end?: number | null;
      customer?: string | null;
    };
    // Safety-net reminder, 3 days before the trial ends (the daily
    // cron sends the exact day-21 / day-28 wordings; this fires
    // only if the cron has not run). Same sentence shape, honest
    // day count. Stripe sends this event once per trial.
    const daysLeft =
      typeof sub.trial_end === "number"
        ? trialDaysRemaining(new Date(sub.trial_end * 1000).toISOString())
        : 0;
    if (daysLeft > 0 && admin) {
      let accountId: string | null = null;
      let priceKey: string | null = null;
      try {
        const { data } = await admin
          .from("subscriptions")
          .select("account_id, price_key")
          .eq("stripe_subscription_id", sub.id)
          .maybeSingle();
        const row = (data ?? null) as {
          account_id?: unknown;
          price_key?: unknown;
        } | null;
        accountId = typeof row?.account_id === "string" ? row.account_id : null;
        priceKey = typeof row?.price_key === "string" ? row.price_key : null;
      } catch {
        accountId = null;
        priceKey = null;
      }
      if (accountId && priceKey) {
        const trialAccount = await readTrialAccount(admin, accountId);
        const trialPrice = trialPriceForKey(priceKey);
        if (!trialAccount) {
          warnings.push(
            "Trial-ending reminder not sent: the account could not be read. Nothing was sent to a guessed address."
          );
        } else if (!trialPrice) {
          warnings.push(
            `Trial-ending reminder not sent: locked price ${priceKey} is not in the price map.`
          );
        } else {
          try {
            const email = await sendTrialReminderEmail({
              account: trialAccount,
              role: trialAccount.role,
              daysLeft,
              planLabel: trialPrice.label,
              amountCents: trialPrice.amountCents,
              trialEndsAt:
                typeof sub.trial_end === "number"
                  ? new Date(sub.trial_end * 1000).toISOString()
                  : "",
            });
            warnings.push(
              email.sent
                ? `Trial-ending reminder sent to the professional (${daysLeft} days left).`
                : `Trial-ending reminder not sent: ${email.reason}`
            );
          } catch (err) {
            warnings.push(
              `Trial-ending reminder could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`
            );
          }
        }
      } else {
        warnings.push(
          `Trial-ending reminder not sent: subscription ${sub.id} has no subscriptions row.`
        );
      }
    } else if (daysLeft <= 0) {
      warnings.push(
        "trial_will_end arrived with no days left — no reminder was sent."
      );
    }
    return NextResponse.json({ received: true, event: event.type, warnings });
  }

  return NextResponse.json({ received: true, event: event.type, ignored: true, warnings });
}
