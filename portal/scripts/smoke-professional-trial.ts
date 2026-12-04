// Smoke test for the 30-day professional free trial (Dec 4, 2026) — run with:
//   npx -y tsx scripts/smoke-professional-trial.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Stripe network call ever
// succeeds, no Supabase call is made, nothing is charged, no real
// key is used:
//   1. trial.ts pure functions: exact card notice + reminder
//      sentences, reminder days (21 -> 9 left, 28 -> 2 left),
//      listing tiers (full / free / hidden), trial days remaining,
//      one-trial-ever eligibility (founder 400, wrong price 400,
//      no account 400, email mismatch 400, wrong role 400, prior
//      trial any status 409, profile already trialing/active 409,
//      clean account eligible).
//   2. Webhook trial checkout: a trial Checkout Session writes ONE
//      subscriptions row ('trialing', current_period_end = Stripe
//      trial end), sets the profile to 'trialing', flips
//      is_published ONLY when the account is already verified, and
//      reports trialStarted true. Replaying the same event writes
//      NOTHING twice (trialStarted false, still one row).
//   3. Webhook subscription sync: customer.subscription.updated
//      trialing -> active flips the row + profile to 'active' (the
//      first payment after a trial); updated -> canceled sets the
//      profile 'canceled' but NEVER touches is_published (the free
//      listing stays visible). invoice.paid with no invoices row
//      still flips a trialing subscription to 'active' and reports
//      trialActivated. invoice.payment_failed on a matched
//      subscription sets row + profile 'past_due', is_published
//      untouched; on an UNMATCHED subscription (a Pay-in-3
//      schedule) it changes NOTHING.
//   4. Paywall: a 'trialing' subscription unlocks only while its
//      trial end is in the future (the period check is the safety
//      net when the webhook lags); 'past_due' / 'canceled' never
//      unlock.
//   5. The locked price map is still 132 Prices — no price or
//      Price ID was changed by this build.
import assert from "node:assert/strict";
import {
  LOCKED_STRIPE_PRICE_COUNT,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";
import {
  recordCheckoutCompleted,
  recordInvoicePaid,
  recordSubscriptionUpdated,
  recordSubscriptionPaymentFailed,
  mapStripeSubscriptionStatus,
  type AdminClient,
  type DbResult,
  type WebhookSession,
} from "../src/lib/webhookRecords";
import { decidePaidAccess, type PaidAccessEvidence } from "../src/lib/paywall";
import {
  TRIAL_CARD_NOTICE,
  TRIAL_PRICE_KEYS,
  checkTrialEligibility,
  isTrialPriceKey,
  listingTierForStatus,
  trialDaysLeftAtReminderDay,
  trialDaysRemaining,
  trialPriceForKey,
  trialReminderText,
} from "../src/lib/trial";
import { trialReminderDue } from "../src/lib/trialReminders";

// ---------------------------------------------------------------------------
// In-memory fake Supabase admin client (same shape as the minimal
// AdminClient the webhook-records module needs — copied from
// scripts/smoke-webhook-fix.ts).
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;
let idCounter = 0;

class FakeQuery {
  private op: "insert" | "update" | "select" | null = null;
  private insertRows: Row[] = [];
  private updateValues: Row = {};
  private filters: [string, unknown][] = [];
  private singleMode: "single" | "maybeSingle" | null = null;
  private limitN: number | null = null;

  constructor(
    private store: Record<string, Row[]>,
    private table: string
  ) {}

  insert(rows: Row | Row[]): this {
    this.op = "insert";
    this.insertRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(values: Row): this {
    this.op = "update";
    this.updateValues = values;
    return this;
  }
  select(_columns?: string): this {
    if (this.op !== "update") this.op = "select";
    return this;
  }
  eq(column: string, value: unknown): this {
    this.filters.push([column, value]);
    return this;
  }
  single(): this {
    this.singleMode = "single";
    return this;
  }
  maybeSingle(): this {
    this.singleMode = "maybeSingle";
    return this;
  }
  limit(n: number): this {
    this.limitN = n;
    return this;
  }
  then<TResult1 = DbResult, TResult2 = never>(
    onfulfilled?: ((value: DbResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }

  private run(): DbResult {
    const rows = this.store[this.table] ?? (this.store[this.table] = []);
    const match = (r: Row) =>
      this.filters.every(([c, v]) => r[c] === v);
    // Rows are returned as COPIES, like the real Supabase client
    // (fresh JSON per query). Returning the live store objects
    // would let a later update() in the same call mutate a row
    // already read (recordInvoicePaid reads subRow.status AFTER
    // its update — with live references the status would already
    // read 'active' and trialActivated would never be set).
    const copy = (r: Row): Row => ({ ...r });
    if (this.op === "insert") {
      const inserted = this.insertRows.map((r) => ({
        ...r,
        id: r.id ?? `fake-${++idCounter}`,
      }));
      rows.push(...inserted);
      return { data: inserted.map(copy), error: null };
    }
    if (this.op === "update") {
      const targets = rows.filter(match);
      for (const t of targets) Object.assign(t, this.updateValues);
      return { data: targets.map(copy), error: null };
    }
    let out = rows.filter(match);
    if (this.limitN !== null) out = out.slice(0, this.limitN);
    if (this.singleMode === "single") {
      return out.length === 1
        ? { data: copy(out[0]), error: null }
        : { data: null, error: { message: "single row expected" } };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: out[0] ? copy(out[0]) : null, error: null };
    }
    return { data: out.map(copy), error: null };
  }
}

function fakeAdmin(store: Record<string, Row[]>): AdminClient {
  return {
    from: (table: string) => new FakeQuery(store, table) as never,
  };
}

const PREPARER_ID = "55555555-5555-5555-5555-555555555555";
const PREPARER_VERIFIED_ID = "66666666-6666-6666-6666-666666666666";
const STUDENT_ID = "33333333-3333-3333-3333-333333333333";

function baseStore(): Record<string, Row[]> {
  return {
    accounts: [
      { id: PREPARER_ID, verification_status: "not_required", role: "preparer" },
      { id: PREPARER_VERIFIED_ID, verification_status: "verified", role: "preparer" },
      { id: STUDENT_ID, verification_status: "not_required", role: "law_student" },
    ],
    professional_profiles: [
      { account_id: PREPARER_ID, subscription_plan: "free_draft", subscription_status: "none", is_published: false },
      { account_id: PREPARER_VERIFIED_ID, subscription_plan: "free_draft", subscription_status: "none", is_published: false },
    ],
    student_profiles: [
      { account_id: STUDENT_ID, subscription_plan: "law_student_35", subscription_status: "none" },
    ],
    invoices: [],
    diy_unlocks: [],
    subscriptions: [],
    payment_plans: [],
    translation_orders: [],
  };
}

function trialSession(overrides: Partial<WebhookSession> = {}): WebhookSession {
  const trialEndSeconds = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60;
  return {
    id: "cs_trial_1",
    mode: "subscription",
    payment_status: "paid",
    subscription: "sub_trial_1",
    invoice: null,
    customer: "cus_fake",
    metadata: {
      price_id: getLockedPriceByKey("subscription_preparer")?.priceId ?? "",
      price_key: "subscription_preparer",
      plan: "full",
      total_cents: "0",
      account_id: PREPARER_VERIFIED_ID,
      trial: "true",
      trial_days: "30",
    },
    trialEnd: trialEndSeconds,
    ...overrides,
  };
}

async function main() {
  let passed = 0;
  function ok(name: string, cond: boolean) {
    assert.equal(cond, true, name);
    passed += 1;
    console.log(`  PASS ${name}`);
  }

  // 0) Locked prices unchanged by this build.
  console.log("locked prices");
  ok("LOCKED_STRIPE_PRICE_COUNT is still 132", LOCKED_STRIPE_PRICE_COUNT === 132);
  ok(
    "subscription_preparer is still $49 / subscription_attorney is still $99",
    getLockedPriceByKey("subscription_preparer")?.amountCents === 4900 &&
      getLockedPriceByKey("subscription_attorney")?.amountCents === 9900
  );
  ok(
    "DOJ 50% off still $24.50 / $49.50, law student still $35, employer still $49",
    getLockedPriceByKey("subscription_doj_standard")?.amountCents === 2450 &&
      getLockedPriceByKey("subscription_doj_full")?.amountCents === 4950 &&
      getLockedPriceByKey("subscription_law_student")?.amountCents === 3500 &&
      getLockedPriceByKey("subscription_employer")?.amountCents === 4900
  );

  // 1) trial.ts pure functions.
  console.log("trial.ts pure functions");
  ok(
    "card notice is the exact founder-approved wording",
    TRIAL_CARD_NOTICE ===
      "Your card is saved now. You pay nothing for 30 days. If you do not cancel before day 30, your card is charged automatically."
  );
  ok(
    "reminder day 21 says 9 days, day 28 says 2 days, exact sentences",
    trialReminderText(9) ===
      "Your free trial ends in 9 days. Cancel anytime before then and you will not be charged." &&
      trialReminderText(2) ===
        "Your free trial ends in 2 days. Cancel anytime before then and you will not be charged."
  );
  ok(
    "reminder days map 21 -> 9 left, 28 -> 2 left",
    trialDaysLeftAtReminderDay(21) === 9 && trialDaysLeftAtReminderDay(28) === 2
  );
  ok(
    "trialReminderDue fires only at exactly 9 / 2 days left",
    trialReminderDue({ trialEndsAt: new Date(Date.now() + 9 * 86400000).toISOString() }) === 21 &&
      trialReminderDue({ trialEndsAt: new Date(Date.now() + 2 * 86400000).toISOString() }) === 28 &&
      trialReminderDue({ trialEndsAt: new Date(Date.now() + 10 * 86400000).toISOString() }) === null &&
      trialReminderDue({ trialEndsAt: new Date(Date.now() + 1 * 86400000).toISOString() }) === null
  );
  ok(
    "all six trial price keys are recognised, diy/member are not",
    TRIAL_PRICE_KEYS.length === 6 &&
      isTrialPriceKey("subscription_preparer") &&
      isTrialPriceKey("subscription_attorney") &&
      isTrialPriceKey("subscription_doj_standard") &&
      isTrialPriceKey("subscription_doj_full") &&
      isTrialPriceKey("subscription_law_student") &&
      isTrialPriceKey("subscription_employer") &&
      !isTrialPriceKey("diy_form") &&
      !isTrialPriceKey("member_monthly")
  );
  ok(
    "listing tiers: active/trialing published+verified = full, canceled = free, unpublished = hidden",
    listingTierForStatus({ isPublished: true, subscriptionStatus: "active", isVerifiedOrPreparer: true }) === "full" &&
      listingTierForStatus({ isPublished: true, subscriptionStatus: "trialing", isVerifiedOrPreparer: true }) === "full" &&
      listingTierForStatus({ isPublished: true, subscriptionStatus: "canceled", isVerifiedOrPreparer: true }) === "free" &&
      listingTierForStatus({ isPublished: true, subscriptionStatus: "past_due", isVerifiedOrPreparer: true }) === "free" &&
      listingTierForStatus({ isPublished: false, subscriptionStatus: "active", isVerifiedOrPreparer: true }) === "hidden" &&
      listingTierForStatus({ isPublished: true, subscriptionStatus: "active", isVerifiedOrPreparer: false }) === "hidden"
  );
  ok(
    "trialDaysRemaining: 30 days from now is 30, a past end is 0",
    trialDaysRemaining(new Date(Date.now() + 30 * 86400000).toISOString()) === 30 &&
      trialDaysRemaining(new Date(Date.now() - 1000).toISOString()) === 0 &&
      trialDaysRemaining(null) === 0
  );
  ok(
    "trialPriceForKey returns the locked label + amount, unknown key null",
    trialPriceForKey("subscription_preparer")?.amountCents === 4900 &&
      typeof trialPriceForKey("subscription_preparer")?.label === "string" &&
      trialPriceForKey("not_a_locked_price") === null
  );

  // 1b) One-trial-ever eligibility.
  console.log("one-trial-ever eligibility");
  const cleanInput = {
    priceKey: "subscription_preparer",
    accountId: PREPARER_ID,
    accountEmail: "prep@example.com",
    email: "prep@example.com",
    accountRole: "preparer",
    priorSubscriptions: [] as { price_key: string }[],
    profileSubscriptionStatus: "none",
    founderExempt: false,
  };
  ok("clean account is eligible", checkTrialEligibility(cleanInput).eligible === true);
  ok(
    "founder is refused 400 (never trialed, never charged)",
    checkTrialEligibility({ ...cleanInput, founderExempt: true }).eligible === false &&
      (checkTrialEligibility({ ...cleanInput, founderExempt: true }) as { status: number }).status === 400
  );
  ok(
    "wrong price key is refused 400",
    (checkTrialEligibility({ ...cleanInput, priceKey: "diy_form" }) as { status: number }).status === 400
  );
  ok(
    "no account id is refused 400",
    (checkTrialEligibility({ ...cleanInput, accountId: "" }) as { status: number }).status === 400
  );
  ok(
    "email mismatch is refused 400",
    (checkTrialEligibility({ ...cleanInput, email: "someone-else@example.com" }) as { status: number }).status === 400
  );
  ok(
    "wrong role for the price is refused 400",
    (checkTrialEligibility({ ...cleanInput, accountRole: "attorney" }) as { status: number }).status === 400
  );
  ok(
    "a prior trial row in ANY status is refused 409 — even canceled",
    (checkTrialEligibility({ ...cleanInput, priorSubscriptions: [{ price_key: "subscription_preparer" }] }) as { status: number }).status === 409 &&
      (checkTrialEligibility({
        ...cleanInput,
        priorSubscriptions: [{ price_key: "subscription_preparer" }],
        profileSubscriptionStatus: "canceled",
      }) as { status: number }).status === 409
  );
  ok(
    "profile already trialing is refused 409",
    (checkTrialEligibility({ ...cleanInput, profileSubscriptionStatus: "trialing" }) as { status: number }).status === 409
  );

  // 2) Webhook trial checkout.
  console.log("webhook trial checkout");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    const result = await recordCheckoutCompleted(admin, trialSession());
    ok("trial checkout reports trialStarted true with a trial end + price key", result.trialStarted === true && result.trialPriceKey === "subscription_preparer" && typeof result.trialEndsAtIso === "string");
    ok("exactly one subscriptions row, status trialing", store.subscriptions.length === 1 && store.subscriptions[0].status === "trialing");
    ok(
      "subscriptions row carries the Stripe trial end as current_period_end",
      typeof store.subscriptions[0].current_period_end === "string" &&
        new Date(store.subscriptions[0].current_period_end as string).getTime() > Date.now()
    );
    ok(
      "verified preparer profile is trialing AND published",
      store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.subscription_status === "trialing" &&
        store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.is_published === true
    );
    ok("no invoice row was invented for a subscription checkout", store.invoices.length === 0);
    // Replay the same event.
    const replay = await recordCheckoutCompleted(admin, trialSession());
    ok("replay writes nothing twice (still one row, trialStarted false)", store.subscriptions.length === 1 && replay.trialStarted === false);
  }
  {
    // Unverified preparer: trial starts, listing stays OFF.
    const store = baseStore();
    const admin = fakeAdmin(store);
    const result = await recordCheckoutCompleted(
      admin,
      trialSession({ metadata: { ...trialSession().metadata, account_id: PREPARER_ID } })
    );
    ok("unverified preparer trial starts (trialStarted true)", result.trialStarted === true);
    ok(
      "unverified preparer profile is trialing but NOT published",
      store.professional_profiles.find((p) => p.account_id === PREPARER_ID)?.subscription_status === "trialing" &&
        store.professional_profiles.find((p) => p.account_id === PREPARER_ID)?.is_published === false
    );
  }

  // 3) Webhook subscription sync.
  console.log("webhook subscription sync");
  {
    const store = baseStore();
    const admin = fakeAdmin(store);
    await recordCheckoutCompleted(admin, trialSession());
    // Trial ends, first payment succeeds: trialing -> active.
    const activated = await recordSubscriptionUpdated(admin, {
      id: "sub_trial_1",
      status: "active",
      current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400,
    });
    ok("subscription.updated trialing -> active matches", activated.matched === true && activated.status === "active");
    ok(
      "profile flipped to active, is_published stays true",
      store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.subscription_status === "active" &&
        store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.is_published === true
    );
    // Cancel: profile canceled, is_published NEVER touched.
    const cancelled = await recordSubscriptionUpdated(admin, {
      id: "sub_trial_1",
      status: "canceled",
      current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400,
    });
    ok("subscription.updated -> canceled matches", cancelled.matched === true && cancelled.status === "canceled");
    ok(
      "cancelled profile is 'canceled' but is_published stays true (free listing)",
      store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.subscription_status === "canceled" &&
        store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.is_published === true
    );
    ok(
      "mapStripeSubscriptionStatus: incomplete -> past_due, incomplete_expired -> canceled, unknown -> null",
      mapStripeSubscriptionStatus("incomplete") === "past_due" &&
        mapStripeSubscriptionStatus("incomplete_expired") === "canceled" &&
        mapStripeSubscriptionStatus("bogus_status") === null
    );
  }
  {
    // invoice.paid with NO invoices row still flips a trialing
    // subscription to active (trialActivated).
    const store = baseStore();
    const admin = fakeAdmin(store);
    await recordCheckoutCompleted(admin, trialSession());
    const paid = await recordInvoicePaid(admin, {
      id: "in_first_payment",
      subscription: "sub_trial_1",
      period_end: Math.floor(Date.now() / 1000) + 30 * 86400,
    });
    ok("invoice.paid with no invoices row reports trialActivated", paid.trialActivated === true && paid.markedPaid === false);
    ok(
      "trialing subscription flipped to active by invoice.paid",
      store.subscriptions[0].status === "active" &&
        store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.subscription_status === "active"
    );
  }
  {
    // invoice.payment_failed: matched -> past_due, is_published
    // untouched; unmatched (Pay-in-3 schedule) -> nothing.
    const store = baseStore();
    const admin = fakeAdmin(store);
    await recordCheckoutCompleted(admin, trialSession());
    const failed = await recordSubscriptionPaymentFailed(admin, {
      id: "in_failed_1",
      subscription: "sub_trial_1",
    });
    ok("payment_failed on a matched subscription reports past_due", failed.matched === true && failed.status === "past_due");
    ok(
      "failed payment sets row + profile past_due, is_published untouched",
      store.subscriptions[0].status === "past_due" &&
        store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.subscription_status === "past_due" &&
        store.professional_profiles.find((p) => p.account_id === PREPARER_VERIFIED_ID)?.is_published === true
    );
    const unmatched = await recordSubscriptionPaymentFailed(admin, {
      id: "in_pay3_instalment_2",
      subscription: "sub_pay3_schedule_9",
    });
    ok("payment_failed on an unmatched (Pay-in-3) subscription changes nothing", unmatched.matched === false);
    ok(
      "the trialing-turned-past_due row is still the only subscriptions row",
      store.subscriptions.length === 1 && store.subscriptions[0].status === "past_due"
    );
  }

  // 4) Paywall with trialing evidence.
  console.log("paywall trialing");
  const futureEnd = new Date(Date.now() + 10 * 86400000).toISOString();
  const pastEnd = new Date(Date.now() - 86400000).toISOString();
  function trialingEvidence(periodEnd: string): PaidAccessEvidence {
    return {
      role: "preparer",
      professionalSubscriptionStatus: "trialing",
      subscriptionCurrentPeriodEnd: periodEnd,
      subscriptionStatus: "trialing",
      studentSubscriptionStatus: null,
      paidInvoiceCount: 0,
      accountVerified: true,
    };
  }
  ok(
    "trialing with a future trial end unlocks",
    decidePaidAccess(trialingEvidence(futureEnd), "interview_prep").allowed === true
  );
  ok(
    "trialing with a PAST trial end denies (webhook-lag safety net)",
    decidePaidAccess(trialingEvidence(pastEnd), "interview_prep").allowed === false
  );
  ok(
    "past_due never unlocks",
    decidePaidAccess({ ...trialingEvidence(futureEnd), professionalSubscriptionStatus: "past_due", subscriptionStatus: "past_due" }, "interview_prep").allowed === false
  );
  ok(
    "canceled never unlocks",
    decidePaidAccess({ ...trialingEvidence(futureEnd), professionalSubscriptionStatus: "canceled", subscriptionStatus: "canceled" }, "interview_prep").allowed === false
  );

  console.log(`\nprofessional-trial smoke: ${passed} passed`);
}

main().catch((err) => {
  console.error("SMOKE FAILED", err);
  process.exit(1);
});
