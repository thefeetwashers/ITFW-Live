// Stripe webhook record-keeping — what a verified Stripe event
// writes to the database.
//
// FIX (Nov 28, 2026): before this module, /api/stripe/webhook wrote
// NO invoices.form_code and NO diy_unlocks row, and NO subscription
// record for a payer with no case — so a paid DIY form could not
// prove WHICH form was paid for, and a paying Member ($10/mo) or
// Law Student ($35/mo) was invisible to the paywall and could be
// denied after paying. This module is the fix, and it is written so
// it can be tested WITHOUT Stripe or Supabase: every function takes
// a minimal admin client (see AdminClient), and
// scripts/smoke-webhook-fix.ts drives it with an in-memory fake.
//
// What is written, per verified event (signature already checked by
// the route — nothing in this file trusts an unverified payload):
//   * checkout.session.completed, paid, with case_id + account_id:
//     an invoices row WITH form_code (from session metadata, else
//     from the locked Price's formCode), service_fee_cents, status
//     'paid', stripe_invoice_id when Stripe supplies one.
//     Idempotent: a paid invoice with the same case + client +
//     description + amount is never written twice (Stripe replays
//     events), and a stripe_invoice_id that already exists is
//     never inserted again (the column is unique).
//   * checkout.session.completed, paid, DIY price (diy_form /
//     diy_bundle): a diy_unlocks row (migration 0024) — client +
//     case + form_code (NULL = case-scoped / bundle) + is_bundle +
//     price_key + price_id + amount + stripe_checkout_session_id,
//     status 'paid'. Idempotent on stripe_checkout_session_id:
//     a replayed event never creates a second unlock.
//   * checkout.session.completed, subscription mode: a
//     subscriptions row (migration 0037) — account + locked price
//     key/id + plan + status 'active' + Stripe subscription /
//     customer / checkout ids. Idempotent on
//     stripe_subscription_id (upsert, never a duplicate row).
//     professional_profiles.subscription_plan + subscription_status
//     are set to 'active' for preparer/attorney/nonprofit/employer
//     prices, and student_profiles.subscription_status to 'active'
//     for the Law Student price. is_published flips to true ONLY
//     when accounts.verification_status is already 'verified' —
//     payment alone never lists anyone.
//   * invoice.paid: the matching invoices row (by stripe_invoice_id)
//     is marked 'paid'. If no row matches, NO row is invented. A
//     matching subscriptions row is also flipped to 'active'.
//   * checkout.session.completed, paid, with invoice_id metadata
//     (invoice-checkout link, rail (a), Dec 3, 2026): THAT
//     invoices row is marked 'paid'. The generic case_id /
//     account_id invoice insert is SKIPPED for these sessions —
//     otherwise paying one invoice would invent a second paid
//     invoice row for the same case + amount. If the id matches
//     no row, NO row is invented.
//   * FOUNDER EXEMPTION (Dec 3, 2026, lib/founderExemption.ts):
//     a subscription event for the founder's account never
//     rewrites her professional_profiles row — her listing comes
//     from the exemption, not from payment. Her row is re-asserted
//     (subscription_status 'active', is_published true when
//     verified) instead. Every other professional keeps the
//     behaviour above.
//   * ASYNC PAYMENTS (Dec 12, 2026 — ACH Direct Debit): an async
//     method (ACH debit) completes the session with
//     payment_status 'unpaid'. The unpaid completed event writes
//     the invoice row 'open' and defers every paid effect (DIY
//     unlock, Instalment-1 marking, translation flip, named-
//     invoice marking). Days later Stripe sends
//     checkout.session.async_payment_succeeded (the session now
//     reads payment_status 'paid') or
//     checkout.session.async_payment_failed. The route runs the
//     succeeded session through recordCheckoutCompleted EXACTLY
//     like a paid completed event; step 1 below FLIPS this
//     checkout's open invoice row to 'paid' instead of inserting
//     a second row, so the whole sequence — completed(unpaid) →
//     succeeded → succeeded again → completed again — lands on
//     ONE invoice row, ONE unlock, ONE schedule (every write on
//     the path is guarded or a SET, never an increment).
//     recordCheckoutAsyncPaymentFailed closes the failed side:
//     the checkout's open invoice row is voided (the platform's
//     dead-invoice state — never 'paid', never left 'open' as a
//     false pending). An invoice the session NAMES (invoice_id,
//     rail (a)) is never voided — that bill is still owed; only
//     the payment attempt failed. No Pay-in-3 schedule can exist
//     before settlement (the route creates schedules only under
//     payment_status 'paid', and maybeSchedulePayIn3 self-gates),
//     and Instalment-1 marking is paid-gated, so a failure has
//     no schedule to cancel and payment_plans is never touched.
//   * WRITE-FAILURE SIGNAL (Dec 12, 2026): every record function
//     returns writeFailed — true ONLY when a database write was
//     attempted and returned an error. Replay notices ("already
//     recorded"), expected no-matches ("no row was invented")
//     and an unconfigured database (admin null — a deployment
//     state, warned loudly, unchanged from the original design)
//     are NOT write failures. The route returns 500 when
//     writeFailed is set so Stripe retries delivery; the
//     idempotency guards above absorb the retry.

//
// What is NOT written here: the monthly 6/12 stop (that needs the
// Stripe client and stays in the route), Pay-in-3 instalment
// marking (kept here — it is a database write), translation-order
// payment flips (kept here). No row is ever invented without a
// verified Stripe event behind it. No real Stripe call is made
// here — the Stripe client is never touched.

import { getLockedPriceById, getLockedPriceByKey } from "./stripePrices";
import { DIY_FORM_CODES } from "./diy";
import { isFullRefund, refundDeltaCents } from "./books";
import {
  assertFounderListingActive,
  isFounderExempt,
} from "./founderExemption";

export interface DbResult {
  data: unknown;
  error: { message: string } | null;
}

/** Minimal Supabase client shape this module needs. The real
 *  service-role client satisfies it (the route casts it); the
 *  smoke test passes an in-memory fake with the same shape. */
export interface AdminQuery {
  insert(
    rows: Record<string, unknown> | Record<string, unknown>[]
  ): Promise<DbResult>;
  update(values: Record<string, unknown>): AdminQuery;
  select(columns?: string): AdminQuery;
  eq(column: string, value: unknown): AdminQuery;
  single(): Promise<DbResult>;
  maybeSingle(): Promise<DbResult>;
  limit(n: number): AdminQuery;
  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?:
      | ((value: DbResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2>;
}

export interface AdminClient {
  from(table: string): AdminQuery;
}

export interface WebhookSession {
  id: string;
  mode?: string;
  payment_status?: string;
  subscription?: string | null;
  invoice?: string | null;
  customer?: string | null;
  metadata?: Record<string, string> | null;
  /** Stripe trial end (unix seconds) for a trial Checkout Session.
   *  Read by the route from the retrieved subscription — never
   *  from the client — and used to record the subscription as
   *  'trialing' with current_period_end = trial end. */
  trialEnd?: number | null;
}

export interface WebhookInvoice {
  id: string;
  subscription?: string | null;
  /** Stripe invoice period end (unix seconds), when the event
   *  carries it — the next period end for a renewed subscription. */
  period_end?: number | null;
}

/** A Stripe subscription object, as the webhook syncs it
 *  (customer.subscription.updated / .deleted). Only the fields the
 *  sync reads — never the whole object. */
export interface WebhookSubscription {
  id: string;
  status: string;
  current_period_end?: number | null;
  customer?: string | null;
}

/** Locked price key → professional_profiles.subscription_plan enum
 *  value. Member has NO enum value (there is no 'member' value in
 *  the subscription_plan enum) — a Member subscription is recorded
 *  in public.subscriptions only, never by forcing a wrong enum
 *  value onto a profile. Law Student maps to 'law_student_35'
 *  (added to the enum by migration 0003). */
export const SUBSCRIPTION_PLAN_BY_PRICE_KEY: Record<string, string> = {
  subscription_preparer: "preparer_pro_49",
  subscription_attorney: "attorney_pro_99",
  subscription_doj_standard: "nonprofit_standard_24_50",
  subscription_doj_full: "nonprofit_full_49_50",
  subscription_employer: "employer_49",
  subscription_law_student: "law_student_35",
};

/**
 * Resolve the USCIS form code a Checkout Session paid for.
 * Order: (1) metadata.form_code — written by /api/checkout from
 * the caller's formCode when it is a real DIY registry code, or
 * from the single Price's formCode; accepted only when it is a
 * real form code (a DIY registry code or a locked Price's
 * formCode), never a client-invented string. (2) The locked
 * Price's formCode for the first price_key / price_id in the
 * session (single-form tier prices carry formCode, e.g. I-485).
 * (3) null — bundle / DIY-bundle / subscription purchases have
 * no single form; a null form_code means case-scoped (DIY) or
 * not-a-form (subscription), never a guessed form.
 */
export function resolveCheckoutFormCode(
  meta: Record<string, string>,
  priceKeys: string[],
  priceIds: string[]
): string | null {
  const claimed = (meta.form_code ?? "").trim();
  if (claimed) {
    const isDiyForm = DIY_FORM_CODES.includes(claimed);
    const isLockedForm = priceKeys
      .map((k) => getLockedPriceByKey(k)?.formCode)
      .includes(claimed);
    const isLockedFormById = priceIds
      .map((id) => getLockedPriceById(id)?.formCode)
      .includes(claimed);
    if (isDiyForm || isLockedForm || isLockedFormById) return claimed;
    // A claimed form_code that matches nothing locked is ignored,
    // not trusted — fall through to the locked Price.
  }
  for (const key of priceKeys) {
    const formCode = getLockedPriceByKey(key)?.formCode;
    if (formCode) return formCode;
  }
  for (const id of priceIds) {
    const formCode = getLockedPriceById(id)?.formCode;
    if (formCode) return formCode;
  }
  return null;
}

/** One row of public.subscriptions, as the trial sync helpers read
 *  it (account + price key + status only). Named so the casts below
 *  keep the type — `as typeof subRow` on a `let` initialised to
 *  null collapses to `never` under tsc. */
export type SubscriptionRowLite = {
  account_id?: string;
  price_key?: string;
  status?: string;
} | null;

export interface CheckoutRecordResult {
  warnings: string[];
  wroteInvoice: boolean;
  wroteDiyUnlock: boolean;
  wroteSubscription: boolean;
  /** True when a database write was attempted and returned an
   *  error (Dec 12, 2026). The route answers 500 so Stripe
   *  retries; replay notices and expected no-matches leave this
   *  false. See the module header. */
  writeFailed: boolean;
  /** True when step 1 flipped THIS checkout's open invoice row
   *  (written by the unpaid completed event of an async payment)
   *  to 'paid' instead of inserting a second row. */
  flippedOpenInvoice: boolean;
  formCode: string | null;
  /** True when a checkout for a specific invoice (metadata
   *  invoice_id, rail (a)) marked THAT invoices row paid. */
  markedInvoicePaid: boolean;
  /** The invoice_id from the session metadata, or null. */
  invoiceId: string | null;
  /** True when this checkout started a NEW 30-day trial (a new
   *  subscriptions row with status 'trialing'). The route sends
   *  the trial-started confirmation email only when this is true
   *  — never on a replayed event. */
  trialStarted: boolean;
  /** The Stripe trial end (ISO) for a trial checkout, or null. */
  trialEndsAtIso: string | null;
  /** The trial's locked price key, or null when not a trial. */
  trialPriceKey: string | null;
}

/**
 * Record a verified checkout.session.completed in the database —
 * and, since Dec 12, 2026, a verified
 * checkout.session.async_payment_succeeded, which the route
 * passes through this SAME function with the session's
 * payment_status now 'paid' (never a forked fulfillment path).
 * Best-effort per write: a failed write adds a warning, sets
 * writeFailed and never throws — the route turns writeFailed
 * into a 500 so Stripe retries, and the idempotency guards make
 * the retry safe. When admin is null (Supabase not configured)
 * nothing is written and the warning says so.
 */
export async function recordCheckoutCompleted(
  admin: AdminClient | null,
  session: WebhookSession
): Promise<CheckoutRecordResult> {
  const result: CheckoutRecordResult = {
    warnings: [],
    wroteInvoice: false,
    wroteDiyUnlock: false,
    wroteSubscription: false,
    writeFailed: false,
    flippedOpenInvoice: false,
    formCode: null,
    markedInvoicePaid: false,
    invoiceId: null,
    trialStarted: false,
    trialEndsAtIso: null,
    trialPriceKey: null,
  };
  if (!admin) {
    result.warnings.push(
      "Supabase is not configured — no invoice, unlock or subscription was recorded in the database."
    );
    return result;
  }

  const meta = session.metadata ?? {};
  const priceKeys = (meta.price_key ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const priceIds = (meta.price_id ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const firstPrice =
    getLockedPriceByKey(priceKeys[0] ?? "") ??
    getLockedPriceById(priceIds[0] ?? "") ??
    null;
  const formCode = resolveCheckoutFormCode(meta, priceKeys, priceIds);
  result.formCode = formCode;

  const plan = meta.plan ?? "";
  const caseId = meta.case_id ?? "";
  const accountId = meta.account_id ?? "";
  // Invoice-checkout sessions (POST /api/invoices/[id]/checkout,
  // rail (a)) carry the specific invoice to mark paid. The generic
  // invoice insert in step 1 is SKIPPED for them — otherwise paying
  // one invoice would invent a SECOND paid invoice row for the same
  // case + amount. Step 1b marks the named row instead.
  const invoiceId = (meta.invoice_id ?? "").trim();
  result.invoiceId = invoiceId || null;
  const totalCents = Number(meta.total_cents ?? "0") || 0;
  const paid = session.payment_status === "paid";
  const isDiy = priceKeys.includes("diy_form") || priceKeys.includes("diy_bundle");
  const isBundle = priceKeys.includes("diy_bundle");
  const diyPriceKey = isBundle ? "diy_bundle" : "diy_form";
  const diyPrice = getLockedPriceByKey(diyPriceKey);
  // The DIY amount is the locked Price amount, never the session
  // total (a session total can include other items).
  const diyAmountCents = diyPrice?.amountCents ?? totalCents;

  // --- 1) Invoice (only with a real case + account) -------------------
  // invoices.case_id is NOT NULL, so a purchase with no case (a
  // Member / Law Student subscription checkout) records NO invoice
  // row — the subscriptions row in step 3 is its record instead.
  // Skipped when the session names a specific invoice (invoice_id):
  // step 1b marks that row paid instead of inventing a second row.
  if (caseId && accountId && !invoiceId) {
    const description = `${priceKeys.join(",") || "service"} — ${plan}`;
    let alreadyRecorded = false;
    // ASYNC (Dec 12, 2026): the open invoice row THIS checkout's
    // unpaid completed event wrote (an async payment, e.g. ACH,
    // settling later). Matched on the guard keys PLUS the amount,
    // so only this checkout's own pending row can ever be flipped.
    let openInvoiceId: string | null = null;
    try {
      const { data: existing } = await admin
        .from("invoices")
        .select("id")
        .eq("case_id", caseId)
        .eq("client_id", accountId)
        .eq("description", description)
        .eq("status", "paid")
        .limit(1);
      alreadyRecorded = Array.isArray(existing) && existing.length > 0;
      if (!alreadyRecorded && session.invoice) {
        const { data: byStripeId } = await admin
          .from("invoices")
          .select("id")
          .eq("stripe_invoice_id", session.invoice)
          .limit(1);
        alreadyRecorded = Array.isArray(byStripeId) && byStripeId.length > 0;
      }
      if (!alreadyRecorded) {
        const { data: openRows } = await admin
          .from("invoices")
          .select("id")
          .eq("case_id", caseId)
          .eq("client_id", accountId)
          .eq("description", description)
          .eq("status", "open")
          .eq("service_fee_cents", totalCents)
          .limit(1);
        if (Array.isArray(openRows) && openRows.length > 0) {
          const first = openRows[0] as { id?: unknown };
          openInvoiceId = typeof first.id === "string" ? first.id : null;
        }
      }
    } catch {
      alreadyRecorded = false;
      openInvoiceId = null;
    }
    if (alreadyRecorded) {
      result.warnings.push(
        "Invoice was already recorded for this checkout — the replayed event wrote nothing twice."
      );
    } else if (paid && openInvoiceId) {
      // The async payment settled: flip THIS checkout's open row
      // to paid — never insert a second row for the same payment.
      const { error } = await admin
        .from("invoices")
        .update({
          status: "paid",
          paid_at: new Date().toISOString(),
          ...(session.invoice
            ? { stripe_invoice_id: session.invoice }
            : {}),
        })
        .eq("id", openInvoiceId);
      if (error) {
        result.warnings.push(
          `Invoice could not be marked paid: ${error.message}.`
        );
        result.writeFailed = true;
      } else {
        result.wroteInvoice = true;
        result.flippedOpenInvoice = true;
      }
    } else if (!paid && openInvoiceId) {
      // A replayed UNPAID completed event: the pending row this
      // checkout already wrote is its record — write nothing twice.
      result.warnings.push(
        "Invoice is already recorded as awaiting this checkout's payment — the replayed event wrote nothing twice."
      );
    } else {
      const { error } = await admin.from("invoices").insert({
        case_id: caseId,
        client_id: accountId,
        provider_id: null,
        description,
        // FIX (Nov 28, 2026): form_code was never written before.
        form_code: formCode,
        service_fee_cents: totalCents,
        uscis_fee_cents: 0,
        status: paid ? "paid" : "open",
        stripe_invoice_id: session.invoice ?? null,
        stripe_checkout_url: null,
        paid_at: paid ? new Date().toISOString() : null,
      });
      if (error) {
        result.warnings.push(`Invoice could not be recorded: ${error.message}.`);
        result.writeFailed = true;
      } else {
        result.wroteInvoice = true;
      }
    }

    // Pay in 3: mark Instalment 1 as paid on the payment_plans row
    // the checkout route created (paid_cents was 0 at session
    // creation — nothing is paid until Stripe confirms it here).
    if (paid && meta.installment === "1_of_3") {
      const firstCents = Number(meta.installment_amount_cents ?? "0") || 0;
      const { error: planError } = await admin
        .from("payment_plans")
        .update({ paid_cents: firstCents })
        .eq("case_id", caseId)
        .eq("pay_choice", "installments_3")
        .eq("status", "active");
      if (planError) {
        result.warnings.push(`Instalment 1 could not be marked paid: ${planError.message}.`);
        result.writeFailed = true;
      }
    }
  } else if (!caseId) {
    result.warnings.push(
      "No case_id in the Checkout Session metadata — no invoice row was recorded (a subscription purchase without a case is recorded as a subscriptions row instead)."
    );
  }

  // --- 1b) Invoice-checkout session: mark THE named invoice paid ---
  // Rail (a) (POST /api/invoices/[id]/checkout) writes invoice_id
  // into the session metadata. On a paid session, flip that one
  // invoices row to 'paid' — and invent NO row when the id matches
  // nothing. Idempotent: a row already 'paid' is left alone, so a
  // replayed event never double-marks it.
  if (invoiceId && paid) {
    let existingInvoice: { id: string; status?: string } | null = null;
    try {
      const { data } = await admin
        .from("invoices")
        .select("id, status")
        .eq("id", invoiceId)
        .maybeSingle();
      existingInvoice = (data as { id: string; status?: string } | null) ?? null;
    } catch {
      existingInvoice = null;
    }
    if (!existingInvoice) {
      result.warnings.push(
        `Invoice ${invoiceId} was paid in Stripe but has no matching public.invoices row — no row was invented.`
      );
    } else if (existingInvoice.status === "paid") {
      result.markedInvoicePaid = true;
      result.warnings.push(
        "Invoice was already marked paid for this checkout — the replayed event wrote nothing twice."
      );
    } else {
      const { error } = await admin
        .from("invoices")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .eq("id", invoiceId);
      if (error) {
        result.warnings.push(
          `Invoice ${invoiceId} could not be marked paid: ${error.message}.`
        );
        result.writeFailed = true;
      } else {
        result.markedInvoicePaid = true;
      }
    }
  }

  // --- 1c) Pay in 3 on an invoice-named session (popup onboarding) ---
  // Step 1 above is SKIPPED when the session names a specific
  // invoice (invoice_id), so the Instalment-1 paid_cents update
  // that lives there never runs for a popup Pay-in-3 checkout:
  // the invoice is marked paid (1b) but the payment_plans row
  // still shows paid_cents 0, so the case looks unpaid. Apply
  // it here instead. The update SETS paid_cents (never
  // increments), so a replayed event writes the same value
  // twice and never double-counts.
  if (invoiceId && paid && meta.installment === "1_of_3" && caseId) {
    const firstCents = Number(meta.installment_amount_cents ?? "0") || 0;
    const { error: planError } = await admin
      .from("payment_plans")
      .update({ paid_cents: firstCents })
      .eq("case_id", caseId)
      .eq("pay_choice", "installments_3")
      .eq("status", "active");
    if (planError) {
      result.warnings.push(`Instalment 1 could not be marked paid: ${planError.message}.`);
      result.writeFailed = true;
    }
  }

  // --- 2) Translation order payment (migration 0033) ------------------
  if (meta.translation_order_id && paid) {
    const { error: trError } = await admin
      .from("translation_orders")
      .update({ payment_status: "paid", stripe_checkout_session_id: session.id })
      .eq("id", meta.translation_order_id);
    if (trError) {
      result.warnings.push(
        `Translation order ${meta.translation_order_id} could not be marked paid: ${trError.message}.`
      );
      result.writeFailed = true;
    }
  }

  // --- 3) DIY unlock (migration 0024) — FIX (Nov 28, 2026) -----------
  // Written for the first time here: before this fix the webhook
  // never wrote diy_unlocks, so a paid DIY form relied on the
  // case-scoped invoices fallback and could not prove its form.
  if (paid && isDiy && caseId && accountId) {
    let alreadyUnlocked = false;
    try {
      const { data: existing } = await admin
        .from("diy_unlocks")
        .select("id")
        .eq("stripe_checkout_session_id", session.id)
        .limit(1);
      alreadyUnlocked = Array.isArray(existing) && existing.length > 0;
    } catch {
      alreadyUnlocked = false;
    }
    if (alreadyUnlocked) {
      result.warnings.push(
        "DIY unlock was already recorded for this checkout — the replayed event wrote nothing twice."
      );
    } else {
      const { error } = await admin.from("diy_unlocks").insert({
        case_id: caseId,
        client_id: accountId,
        // diy_bundle unlocks every form: form_code NULL, is_bundle
        // true. diy_form unlocks one form — the resolved form_code,
        // or NULL (case-scoped) when no form could be resolved.
        form_code: isBundle ? null : formCode,
        is_bundle: isBundle,
        price_key: diyPriceKey,
        price_id: firstPrice?.priceId ?? diyPrice?.priceId ?? "",
        amount_cents: diyAmountCents,
        stripe_checkout_session_id: session.id,
        status: "paid",
        paid_at: new Date().toISOString(),
      });
      if (error) {
        result.warnings.push(`DIY unlock could not be recorded: ${error.message}.`);
        result.writeFailed = true;
      } else {
        result.wroteDiyUnlock = true;
      }
    }
  }

  // --- 4) Subscription record — FIX (Nov 28, 2026) --------------------
  // A subscription checkout (Member / Law Student / Preparer /
  // Attorney / DOJ / Employer) carries no case_id, so step 1 wrote
  // no invoice. The subscriptions row (migration 0037) is the
  // durable record the paywall reads — without it a paying
  // member/student was denied after paying.
  //
  // 30-DAY FREE TRIAL (Dec 4, 2026): a checkout with metadata
  // trial:"true" is recorded as status 'trialing' with
  // current_period_end = the Stripe trial end (session.trialEnd,
  // read by the route from the retrieved subscription — never from
  // the client). The paywall treats 'trialing' like 'active' only
  // while current_period_end is in the future, so the trial
  // expires on its own even if no later webhook arrives. When the
  // route could not retrieve the trial end, the fallback is signup
  // + 30 days (the trial Stripe was told to create); the
  // customer.subscription.updated event corrects it with Stripe's
  // real current_period_end when it arrives.
  if (accountId && session.mode === "subscription" && session.subscription) {
    const subscriptionPriceKey = priceKeys[0] ?? "";
    const subscriptionPrice =
      getLockedPriceByKey(subscriptionPriceKey) ?? firstPrice;
    const isTrial = meta.trial === "true";
    const trialEndSeconds =
      typeof session.trialEnd === "number" && session.trialEnd > 0
        ? session.trialEnd
        : null;
    const trialEndsAtIso = isTrial
      ? new Date(
          trialEndSeconds !== null
            ? trialEndSeconds * 1000
            : Date.now() + 30 * 24 * 60 * 60 * 1000
        ).toISOString()
      : null;
    const trialEndsInFuture = isTrial
      ? new Date(trialEndsAtIso as string).getTime() > Date.now()
      : false;
    const subStatus = isTrial && trialEndsInFuture ? "trialing" : "active";
    if (isTrial) {
      result.trialEndsAtIso = trialEndsAtIso;
      result.trialPriceKey = subscriptionPriceKey;
      if (trialEndSeconds === null) {
        result.warnings.push(
          "The Stripe trial end could not be read, so the trial is recorded as ending 30 days from signup — customer.subscription.updated will correct it with Stripe's real date."
        );
      }
    }
    let alreadyRecorded = false;
    try {
      const { data: existing } = await admin
        .from("subscriptions")
        .select("id")
        .eq("stripe_subscription_id", session.subscription)
        .limit(1);
      alreadyRecorded = Array.isArray(existing) && existing.length > 0;
    } catch {
      alreadyRecorded = false;
    }
    if (alreadyRecorded) {
      const { error: updateError } = await admin
        .from("subscriptions")
        .update({
          status: subStatus,
          price_key: subscriptionPriceKey,
          price_id: subscriptionPrice?.priceId ?? "",
          stripe_checkout_session_id: session.id,
          ...(trialEndsAtIso ? { current_period_end: trialEndsAtIso } : {}),
          paid_at: new Date().toISOString(),
        })
        .eq("stripe_subscription_id", session.subscription);
      if (updateError) {
        result.warnings.push(
          `Subscription could not be re-confirmed: ${updateError.message}.`
        );
        result.writeFailed = true;
      } else {
        result.wroteSubscription = true;
      }
    } else {
      const { error } = await admin.from("subscriptions").insert({
        account_id: accountId,
        price_key: subscriptionPriceKey,
        price_id: subscriptionPrice?.priceId ?? "",
        plan: subscriptionPriceKey,
        status: subStatus,
        stripe_subscription_id: session.subscription,
        stripe_customer_id: session.customer ?? null,
        stripe_checkout_session_id: session.id,
        current_period_end: trialEndsAtIso,
        paid_at: new Date().toISOString(),
      });
      if (error) {
        result.warnings.push(`Subscription could not be recorded: ${error.message}.`);
        result.writeFailed = true;
      } else {
        result.wroteSubscription = true;
        // A NEW trial row: the route sends the trial-started
        // confirmation email only for this case — never on replay.
        if (subStatus === "trialing") result.trialStarted = true;
      }
    }

    // FOUNDER EXEMPTION (Dec 3, 2026): the founder's listing comes
    // from the exemption, never from a subscription payment — so a
    // subscription event for her account must NEVER rewrite her
    // professional_profiles row to a paid plan or flip it by
    // payment status. Skip the plan/status update below and
    // re-assert her listing from the exemption instead (active +
    // published when verified). Every other preparer keeps the
    // exact behaviour below.
    if (isFounderExempt(accountId)) {
      const asserted = await assertFounderListingActive(admin);
      if (asserted.warning) {
        result.warnings.push(asserted.warning);
        result.writeFailed = true;
      }
    } else {
      // Professional profile: plan + status. is_published flips to
      // true ONLY when the account is already verified — payment
      // alone never lists anyone. Law Students have no
      // professional_profiles row, so this block is skipped for
      // them (their status is written to student_profiles below).
      const planEnum = SUBSCRIPTION_PLAN_BY_PRICE_KEY[subscriptionPriceKey];
      if (planEnum && subscriptionPriceKey !== "subscription_law_student") {
        const { data: account } = await admin
          .from("accounts")
          .select("verification_status, role")
          .eq("id", accountId)
          .maybeSingle();
        const verified =
          (account as { verification_status?: string } | null)
            ?.verification_status === "verified";
        const { error } = await admin
          .from("professional_profiles")
          .update({
            subscription_plan: planEnum,
            subscription_status: subStatus,
            ...(trialEndsAtIso ? { current_period_end: trialEndsAtIso } : {}),
            ...(verified ? { is_published: true } : {}),
          })
          .eq("account_id", accountId);
        if (error) {
          result.warnings.push(
            `Subscription status could not be recorded: ${error.message}.`
          );
          result.writeFailed = true;
        } else if (!verified) {
          result.warnings.push(
            subStatus === "trialing"
              ? "Trial started, but the directory listing stays OFF until verification is approved."
              : "Subscription is active, but the directory listing stays OFF until verification is approved."
          );
        }
      }
    }

    // Law Student: student_profiles has no professional_profiles
    // row, so the step above is a no-op for students. Their status
    // lives on student_profiles.subscription_status (migration
    // 0037) — the column the paywall gap note said was missing.
    if (subscriptionPriceKey === "subscription_law_student") {
      const { error: studentError } = await admin
        .from("student_profiles")
        .update({ subscription_status: subStatus })
        .eq("account_id", accountId);
      if (studentError) {
        result.warnings.push(
          `Law Student subscription status could not be recorded: ${studentError.message}.`
        );
        result.writeFailed = true;
      }
    }
  }

  return result;
}

export interface CheckoutAsyncFailedResult {
  warnings: string[];
  /** True when a database write was attempted and returned an
   *  error — the route answers 500 so Stripe retries. */
  writeFailed: boolean;
  /** True when THIS checkout's open invoice row was voided. */
  voidedInvoice: boolean;
  /** The invoice_id from the session metadata, or null. For a
   *  named invoice the row is NEVER voided (see below). */
  invoiceId: string | null;
}

/**
 * Record a verified checkout.session.async_payment_failed —
 * an async payment (e.g. an ACH debit) that did not settle.
 * The honest end state, per surface:
 *   * Generic session (no invoice_id): the open invoice row the
 *     unpaid completed event wrote is VOIDED — invoice_status
 *     'void' is the platform's dead-invoice state (excluded from
 *     what a case owes and from what it has paid), so the client
 *     portal shows neither 'paid' nor a false 'open' pending.
 *     A row already 'paid' is never touched (a failure can only
 *     follow an unpaid completion for the same session, but the
 *     guard holds even if events arrive out of order).
 *   * Invoice-named session (invoice_id, rail (a)): the named
 *     invoices row is NOT touched — that bill predates the
 *     checkout attempt and is still owed; only the attempt
 *     failed. No row is voided, none invented.
 *   * DIY unlocks: none can exist (they are written only for a
 *     paid session), and none is written here.
 *   * Pay in 3: Instalment-1 marking is paid-gated and schedules
 *     are created by the route only under payment_status
 *     'paid' (maybeSchedulePayIn3 self-gates on top of that),
 *     so NO schedule can exist before settlement — there is
 *     nothing to cancel, and payment_plans is never touched.
 *   * Subscription-mode sessions: no subscription row is
 *     touched here — a failed first subscription payment is
 *     owned by the invoice.payment_failed / subscription-sync
 *     lane (past_due), which already exists.
 * Idempotent: a replayed failure finds no open row and changes
 * nothing. Returns warnings only — never throws.
 */
export async function recordCheckoutAsyncPaymentFailed(
  admin: AdminClient | null,
  session: WebhookSession
): Promise<CheckoutAsyncFailedResult> {
  const result: CheckoutAsyncFailedResult = {
    warnings: [],
    writeFailed: false,
    voidedInvoice: false,
    invoiceId: null,
  };
  if (!admin) {
    result.warnings.push(
      "Supabase is not configured — the failed payment was not recorded in the database."
    );
    return result;
  }
  const meta = session.metadata ?? {};
  const invoiceId = (meta.invoice_id ?? "").trim();
  result.invoiceId = invoiceId || null;
  if (invoiceId) {
    result.warnings.push(
      `The payment attempt for invoice ${invoiceId} did not go through — the invoice itself is unchanged and is still owed. No row was voided.`
    );
    return result;
  }
  if (session.mode === "subscription") {
    result.warnings.push(
      "Async payment failed for a subscription checkout — no subscription row was changed here; the failed first payment is recorded by the invoice.payment_failed lane (past_due)."
    );
    return result;
  }
  const priceKeys = (meta.price_key ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const plan = meta.plan ?? "";
  const caseId = meta.case_id ?? "";
  const accountId = meta.account_id ?? "";
  const totalCents = Number(meta.total_cents ?? "0") || 0;
  if (!caseId || !accountId) {
    result.warnings.push(
      "Async payment failed for a checkout with no case or account in its metadata — no invoice row was waiting on it, so nothing was changed."
    );
    return result;
  }
  const description = `${priceKeys.join(",") || "service"} — ${plan}`;
  let paidExists = false;
  let openInvoiceId: string | null = null;
  try {
    const { data: paidRows } = await admin
      .from("invoices")
      .select("id")
      .eq("case_id", caseId)
      .eq("client_id", accountId)
      .eq("description", description)
      .eq("status", "paid")
      .limit(1);
    paidExists = Array.isArray(paidRows) && paidRows.length > 0;
    if (!paidExists) {
      const { data: openRows } = await admin
        .from("invoices")
        .select("id")
        .eq("case_id", caseId)
        .eq("client_id", accountId)
        .eq("description", description)
        .eq("status", "open")
        .eq("service_fee_cents", totalCents)
        .limit(1);
      if (Array.isArray(openRows) && openRows.length > 0) {
        const first = openRows[0] as { id?: unknown };
        openInvoiceId = typeof first.id === "string" ? first.id : null;
      }
    }
  } catch {
    paidExists = false;
    openInvoiceId = null;
  }
  if (paidExists) {
    result.warnings.push(
      "This checkout is already recorded as paid — the failure notice changed nothing."
    );
    return result;
  }
  if (!openInvoiceId) {
    result.warnings.push(
      "Async payment failed, and no open invoice row was waiting on this checkout — nothing was changed."
    );
    return result;
  }
  const { error } = await admin
    .from("invoices")
    .update({ status: "void" })
    .eq("id", openInvoiceId);
  if (error) {
    result.warnings.push(
      `The unpaid invoice for this checkout could not be closed: ${error.message}.`
    );
    result.writeFailed = true;
  } else {
    result.voidedInvoice = true;
  }
  return result;
}

/**
 * Record a verified invoice.paid event. Marks the matching
 * invoices row (by stripe_invoice_id) 'paid'. If no row matches,
 * NO row is invented. A matching subscriptions row is also
 * flipped to 'active' (a renewal payment on an existing
 * subscription) — and the professional / student profile with it,
 * so a first payment after a trial flips the whole account from
 * 'trialing' to 'active' in one event. trialActivated is true only
 * when the flipped subscription row was 'trialing': the route
 * sends the "trial ended — subscription active" email then.
 * Returns warnings only — never throws.
 */
export async function recordInvoicePaid(
  admin: AdminClient | null,
  invoice: WebhookInvoice
): Promise<{
  warnings: string[];
  /** True when a database write was attempted and returned an
   *  error — the route answers 500 so Stripe retries (the
   *  updates here are SETs keyed by Stripe ids, so a retry
   *  cannot double-apply). A paid invoice with NO matching row
   *  is an expected no-match, not a write failure. */
  writeFailed: boolean;
  markedPaid: boolean;
  trialActivated: boolean;
  trialAccountId: string | null;
  trialPriceKey: string | null;
}> {
  const warnings: string[] = [];
  const out = {
    warnings,
    writeFailed: false,
    markedPaid: false,
    trialActivated: false,
    trialAccountId: null as string | null,
    trialPriceKey: null as string | null,
  };
  if (!admin) {
    warnings.push(
      "Supabase is not configured — no invoice was marked paid in the database."
    );
    return out;
  }
  const { data, error } = await admin
    .from("invoices")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("stripe_invoice_id", invoice.id)
    .select("id");
  if (error) {
    warnings.push(`Invoice ${invoice.id} could not be marked paid: ${error.message}.`);
    out.writeFailed = true;
  } else if (!data || (Array.isArray(data) && data.length === 0)) {
    warnings.push(
      `Invoice ${invoice.id} was paid in Stripe but has no matching public.invoices row — no row was invented.`
    );
  } else {
    out.markedPaid = true;
  }
  // Subscription flip — runs EVEN when no invoices row matched. A
  // subscription renewal (or the first payment after a trial) has
  // no public.invoices row: the invoice lives in Stripe Billing
  // only, and returning early here would never flip a trialing
  // subscription to active when its first payment succeeds. The
  // flip is keyed to the subscriptions row, never to the invoice
  // row, so it cannot invent an invoice.
  if (invoice.subscription) {
    // Read the row first: its account + price key + whether it was
    // a trial (trialing → active is the trial-ending payment).
    let subRow: SubscriptionRowLite = null;
    try {
      const { data: existing } = await admin
        .from("subscriptions")
        .select("account_id, price_key, status")
        .eq("stripe_subscription_id", invoice.subscription)
        .maybeSingle();
      subRow = (existing ?? null) as SubscriptionRowLite;
    } catch {
      subRow = null;
    }
    const periodEndIso =
      typeof invoice.period_end === "number" && invoice.period_end > 0
        ? new Date(invoice.period_end * 1000).toISOString()
        : null;
    const { error: subError } = await admin
      .from("subscriptions")
      .update({
        status: "active",
        ...(periodEndIso ? { current_period_end: periodEndIso } : {}),
      })
      .eq("stripe_subscription_id", invoice.subscription);
    if (subError) {
      warnings.push(
        `Subscription ${invoice.subscription} could not be re-confirmed: ${subError.message}.`
      );
      out.writeFailed = true;
    } else if (subRow) {
      if (subRow.status === "trialing") {
        out.trialActivated = true;
        out.trialAccountId =
          typeof subRow.account_id === "string" ? subRow.account_id : null;
        out.trialPriceKey =
          typeof subRow.price_key === "string" ? subRow.price_key : null;
      }
      // The profile follows the subscription: a paid invoice means
      // the account is active, trial or not. The founder's row is
      // never rewritten by payment — re-asserted from the exemption.
      const accountId =
        typeof subRow.account_id === "string" ? subRow.account_id : "";
      const priceKey =
        typeof subRow.price_key === "string" ? subRow.price_key : "";
      if (accountId && !isFounderExempt(accountId)) {
        const { error: profileError } = await admin
          .from("professional_profiles")
          .update({
            subscription_status: "active",
            ...(periodEndIso ? { current_period_end: periodEndIso } : {}),
          })
          .eq("account_id", accountId);
        if (profileError) {
          warnings.push(
            `Professional subscription status could not be re-confirmed: ${profileError.message}.`
          );
          out.writeFailed = true;
        }
        if (priceKey === "subscription_law_student") {
          const { error: studentError } = await admin
            .from("student_profiles")
            .update({ subscription_status: "active" })
            .eq("account_id", accountId);
          if (studentError) {
            warnings.push(
              `Law Student subscription status could not be re-confirmed: ${studentError.message}.`
            );
            out.writeFailed = true;
          }
        }
      } else if (accountId) {
        const asserted = await assertFounderListingActive(admin);
        if (asserted.warning) {
          warnings.push(asserted.warning);
          out.writeFailed = true;
        }
      }
    }
  }
  return out;
}

/**
 * Map a Stripe subscription status to the platform's
 * subscription_status enum. 'incomplete' (payment failed at
 * signup) behaves as past_due; 'incomplete_expired' behaves as
 * canceled. Anything unmapped returns null — the caller keeps the
 * existing status and warns, never invents a status.
 */
export function mapStripeSubscriptionStatus(
  stripeStatus: string
): "trialing" | "active" | "past_due" | "canceled" | "unpaid" | null {
  switch ((stripeStatus ?? "").toLowerCase()) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "past_due":
      return "past_due";
    case "canceled":
      return "canceled";
    case "unpaid":
      return "unpaid";
    case "incomplete":
      return "past_due";
    case "incomplete_expired":
      return "canceled";
    default:
      return null;
  }
}

export interface SubscriptionSyncResult {
  warnings: string[];
  /** True when a database write was attempted and returned an
   *  error — the route answers 500 so Stripe retries (every
   *  write here is a SET keyed by the Stripe subscription id,
   *  so a retry cannot double-apply). */
  writeFailed: boolean;
  /** True when a subscriptions row was found and synced. */
  matched: boolean;
  /** The platform status the row was set to, or null. */
  status: string | null;
  accountId: string | null;
  priceKey: string | null;
  /** True when the row was 'trialing' before this sync. */
  wasTrialing: boolean;
}

/**
 * Sync a verified customer.subscription.updated / .deleted event
 * into the database. The subscriptions row is found by
 * stripe_subscription_id — when NO row matches, nothing is
 * invented and nothing is synced (a Pay-in-3 Subscription
 * Schedule's subscription is not a professional subscription and
 * must never land here). The professional / student profile
 * follows the subscription status. is_published is NEVER touched
 * — a cancelled or failed subscription drops to the FREE LISTING
 * (published, visible with name/role/languages/service area
 * only), never to hidden. The founder's row is never rewritten
 * by payment — re-asserted from the exemption.
 */
export async function recordSubscriptionUpdated(
  admin: AdminClient | null,
  sub: WebhookSubscription
): Promise<SubscriptionSyncResult> {
  const out: SubscriptionSyncResult = {
    warnings: [],
    writeFailed: false,
    matched: false,
    status: null,
    accountId: null,
    priceKey: null,
    wasTrialing: false,
  };
  if (!admin) {
    out.warnings.push(
      "Supabase is not configured — the subscription change was not recorded."
    );
    return out;
  }
  const mapped = mapStripeSubscriptionStatus(sub.status);
  if (!mapped) {
    out.warnings.push(
      `Subscription ${sub.id} has Stripe status "${sub.status}" — no platform status matches, so nothing was changed.`
    );
    return out;
  }
  let subRow: SubscriptionRowLite = null;
  try {
    const { data } = await admin
      .from("subscriptions")
      .select("account_id, price_key, status")
      .eq("stripe_subscription_id", sub.id)
      .maybeSingle();
    subRow = (data ?? null) as SubscriptionRowLite;
  } catch {
    subRow = null;
  }
  if (!subRow) {
    out.warnings.push(
      `Subscription ${sub.id} has no subscriptions row — no row was invented (a Pay-in-3 schedule subscription is not a professional subscription).`
    );
    return out;
  }
  const accountId =
    typeof subRow.account_id === "string" ? subRow.account_id : "";
  const priceKey = typeof subRow.price_key === "string" ? subRow.price_key : "";
  out.matched = true;
  out.status = mapped;
  out.accountId = accountId || null;
  out.priceKey = priceKey || null;
  out.wasTrialing = subRow.status === "trialing";
  const periodEndIso =
    typeof sub.current_period_end === "number" && sub.current_period_end > 0
      ? new Date(sub.current_period_end * 1000).toISOString()
      : null;
  const { error: subError } = await admin
    .from("subscriptions")
    .update({
      status: mapped,
      ...(periodEndIso ? { current_period_end: periodEndIso } : {}),
    })
    .eq("stripe_subscription_id", sub.id);
  if (subError) {
    out.warnings.push(
      `Subscription ${sub.id} could not be synced: ${subError.message}.`
    );
    out.writeFailed = true;
    return out;
  }
  if (!accountId) return out;
  if (isFounderExempt(accountId)) {
    const asserted = await assertFounderListingActive(admin);
    if (asserted.warning) {
      out.warnings.push(asserted.warning);
      out.writeFailed = true;
    }
    return out;
  }
  const { error: profileError } = await admin
    .from("professional_profiles")
    .update({
      subscription_status: mapped,
      ...(periodEndIso ? { current_period_end: periodEndIso } : {}),
    })
    .eq("account_id", accountId);
  if (profileError) {
    out.warnings.push(
      `Professional subscription status could not be synced: ${profileError.message}.`
    );
    out.writeFailed = true;
  }
  if (priceKey === "subscription_law_student") {
    const { error: studentError } = await admin
      .from("student_profiles")
      .update({ subscription_status: mapped })
      .eq("account_id", accountId);
    if (studentError) {
      out.warnings.push(
        `Law Student subscription status could not be synced: ${studentError.message}.`
      );
      out.writeFailed = true;
    }
  }
  return out;
}

/**
 * Sync a verified invoice.payment_failed event for a professional
 * subscription. The subscriptions row is found by the invoice's
 * stripe_subscription_id — when NO row matches, nothing is done
 * (a failed Pay-in-3 instalment invoice has no subscriptions row
 * and must never flip a professional's status). When it matches,
 * the row + profile go to 'past_due': Stripe retries per its
 * default, and the account drops to the FREE LISTING (published,
 * visible with name/role/languages/service area only) until a
 * payment succeeds. is_published is NEVER touched. The caller
 * sends the update-card email when matched is true.
 */
export async function recordSubscriptionPaymentFailed(
  admin: AdminClient | null,
  invoice: WebhookInvoice
): Promise<SubscriptionSyncResult> {
  const out: SubscriptionSyncResult = {
    warnings: [],
    writeFailed: false,
    matched: false,
    status: "past_due",
    accountId: null,
    priceKey: null,
    wasTrialing: false,
  };
  if (!admin) {
    out.warnings.push(
      "Supabase is not configured — the failed payment was not recorded."
    );
    return out;
  }
  if (!invoice.subscription) {
    out.warnings.push(
      `Invoice ${invoice.id} failed with no subscription — nothing was changed.`
    );
    return out;
  }
  let subRow: SubscriptionRowLite = null;
  try {
    const { data } = await admin
      .from("subscriptions")
      .select("account_id, price_key, status")
      .eq("stripe_subscription_id", invoice.subscription)
      .maybeSingle();
    subRow = (data ?? null) as SubscriptionRowLite;
  } catch {
    subRow = null;
  }
  if (!subRow) {
    out.warnings.push(
      `Invoice ${invoice.id} failed for subscription ${invoice.subscription}, which has no subscriptions row — nothing was changed (a Pay-in-3 instalment failure is not a professional subscription failure).`
    );
    return out;
  }
  const accountId =
    typeof subRow.account_id === "string" ? subRow.account_id : "";
  const priceKey = typeof subRow.price_key === "string" ? subRow.price_key : "";
  out.matched = true;
  out.accountId = accountId || null;
  out.priceKey = priceKey || null;
  out.wasTrialing = subRow.status === "trialing";
  const { error: subError } = await admin
    .from("subscriptions")
    .update({ status: "past_due" })
    .eq("stripe_subscription_id", invoice.subscription);
  if (subError) {
    out.warnings.push(
      `Subscription ${invoice.subscription} could not be marked past_due: ${subError.message}.`
    );
    out.writeFailed = true;
    return out;
  }
  if (!accountId) return out;
  if (isFounderExempt(accountId)) {
    const asserted = await assertFounderListingActive(admin);
    if (asserted.warning) {
      out.warnings.push(asserted.warning);
      out.writeFailed = true;
    }
    return out;
  }
  const { error: profileError } = await admin
    .from("professional_profiles")
    .update({ subscription_status: "past_due" })
    .eq("account_id", accountId);
  if (profileError) {
    out.warnings.push(
      `Professional subscription status could not be marked past_due: ${profileError.message}.`
    );
    out.writeFailed = true;
  }
  if (priceKey === "subscription_law_student") {
    const { error: studentError } = await admin
      .from("student_profiles")
      .update({ subscription_status: "past_due" })
      .eq("account_id", accountId);
    if (studentError) {
      out.warnings.push(
        `Law Student subscription status could not be marked past_due: ${studentError.message}.`
      );
      out.writeFailed = true;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// charge.refunded (back-office #4, Dec 12, 2026): a refund issued at
// Stripe — including one the founder issues by hand in the Stripe
// Dashboard — reaches the books the day it happens.
//
// Stripe reports amount_refunded CUMULATIVELY on the charge. The
// ledger (refund_records, migration 0065) stores the DELTA this
// event added plus the cumulative after it, keyed unique on
// (stripe_charge_id, cumulative): a replayed event computes delta
// 0 and writes nothing; a partial refund followed by the rest
// writes two honest rows. When the cumulative reaches the full
// charge amount, the matched platform invoice (by
// stripe_invoice_id, when the charge carries one) flips to
// 'refunded' — the status that has existed since migration 0001
// and that nothing wrote until now.
//
// A charge with no matching platform invoice is still recorded
// (invoice_id null): the money left the business either way, and
// the books say so with the match honestly missing. Until
// migration 0065 runs, the write fails and the route answers 500
// so Stripe keeps retrying inside its delivery window — the
// refund is never silently dropped.
// ---------------------------------------------------------------------------

export interface WebhookCharge {
  id: string;
  invoice?: string | null;
  payment_intent?: string | null;
  amount?: number | null;
  amount_refunded?: number | null;
  created?: number | null;
}

export interface ChargeRefundResult {
  warnings: string[];
  writeFailed: boolean;
  /** True when a NEW refund_records row was written by this event. */
  recorded: boolean;
  /** The platform invoices row matched (and possibly flipped). */
  invoiceId: string | null;
  /** True when the invoice flipped to 'refunded' on a full refund. */
  flippedInvoice: boolean;
}

export async function recordChargeRefunded(
  admin: AdminClient | null,
  charge: WebhookCharge
): Promise<ChargeRefundResult> {
  const result: ChargeRefundResult = {
    warnings: [],
    writeFailed: false,
    recorded: false,
    invoiceId: null,
    flippedInvoice: false,
  };
  if (!admin) {
    result.warnings.push(
      "Supabase is not configured — the refund was not recorded in the books."
    );
    return result;
  }
  const cumulative = charge.amount_refunded ?? 0;
  const chargeAmount = charge.amount ?? 0;
  if (!charge.id || cumulative <= 0 || chargeAmount <= 0) {
    result.warnings.push(
      "charge.refunded carried no refund amount — nothing was recorded."
    );
    return result;
  }

  // Previous cumulative for this charge (the ledger's own rows).
  let previousCumulative = 0;
  {
    const { data, error } = await admin
      .from("refund_records")
      .select("cumulative_refunded_cents")
      .eq("stripe_charge_id", charge.id);
    if (error) {
      result.warnings.push(
        `The refund could not be recorded: ${error.message}. If migration 0065 (refund_records) has not been run yet, the refund is real at Stripe but the books cannot see it until it is.`
      );
      result.writeFailed = true;
      return result;
    }
    const rows = (data ?? []) as Array<{ cumulative_refunded_cents?: unknown }>;
    previousCumulative = rows.reduce<number>(
      (max, r) =>
        typeof r.cumulative_refunded_cents === "number"
          ? Math.max(max, r.cumulative_refunded_cents)
          : max,
      0
    );
  }

  const delta = refundDeltaCents(previousCumulative, cumulative);
  if (delta <= 0) {
    result.warnings.push(
      "This refund event adds nothing new (a replay, or an older cumulative than the books already hold) — nothing was written twice."
    );
    return result;
  }

  // Match the platform invoice when the charge names a Stripe
  // invoice — the books keep the refund beside the money it reverses.
  let invoiceRow: {
    id: string;
    case_id: string | null;
    provider_id: string | null;
    status: string;
  } | null = null;
  if (charge.invoice) {
    const { data } = await admin
      .from("invoices")
      .select("id, case_id, provider_id, status")
      .eq("stripe_invoice_id", charge.invoice)
      .limit(1);
    const rows = (data ?? []) as Array<{
      id?: unknown;
      case_id?: unknown;
      provider_id?: unknown;
      status?: unknown;
    }>;
    const first = rows[0];
    if (first && typeof first.id === "string") {
      invoiceRow = {
        id: first.id,
        case_id: typeof first.case_id === "string" ? first.case_id : null,
        provider_id: typeof first.provider_id === "string" ? first.provider_id : null,
        status: typeof first.status === "string" ? first.status : "",
      };
      result.invoiceId = invoiceRow.id;
    }
  }

  const full = isFullRefund(cumulative, chargeAmount);
  const { error: insertError } = await admin.from("refund_records").insert({
    invoice_id: invoiceRow?.id ?? null,
    case_id: invoiceRow?.case_id ?? null,
    provider_id: invoiceRow?.provider_id ?? null,
    stripe_charge_id: charge.id,
    stripe_payment_intent_id: charge.payment_intent ?? null,
    stripe_invoice_id: charge.invoice ?? null,
    amount_refunded_cents: delta,
    cumulative_refunded_cents: cumulative,
    charge_amount_cents: chargeAmount,
    full_refund: full,
    refunded_at: charge.created
      ? new Date(charge.created * 1000).toISOString()
      : new Date().toISOString(),
  });
  if (insertError) {
    // 23505 = the (charge, cumulative) unique key: a concurrent
    // delivery wrote this exact snapshot first. That is a replay,
    // not a failure.
    const code = (insertError as { code?: unknown }).code;
    if (code === "23505") {
      result.warnings.push(
        "This refund snapshot was already recorded by a concurrent delivery — nothing was written twice."
      );
      return result;
    }
    result.warnings.push(
      `The refund could not be recorded: ${insertError.message}.`
    );
    result.writeFailed = true;
    return result;
  }
  result.recorded = true;

  if (full && invoiceRow && invoiceRow.status === "paid") {
    const { error: flipError } = await admin
      .from("invoices")
      .update({ status: "refunded" })
      .eq("id", invoiceRow.id);
    if (flipError) {
      result.warnings.push(
        `The refund was recorded, but the invoice could not be marked refunded: ${flipError.message}.`
      );
      result.writeFailed = true;
    } else {
      result.flippedInvoice = true;
    }
  }
  if (!invoiceRow) {
    result.warnings.push(
      "The refund was recorded without a matching platform invoice (the charge names no Stripe invoice we hold) — it stands in the books as an unmatched refund, never hidden."
    );
  }
  return result;
}
