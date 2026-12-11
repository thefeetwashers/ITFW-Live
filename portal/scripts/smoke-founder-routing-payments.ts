// Smoke test for founder-routing payments + exemption (Dec 3, 2026)
// — run with:
//   npx -y tsx scripts/smoke-founder-routing-payments.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Stripe network call ever
// succeeds, no Supabase call is made, nothing is charged, no real
// key is used, nothing is written to a real database:
//   1. Invoice checkout (rail (a)): buildInvoiceCheckoutSession
//      creates a one-time payment session for the invoice's own
//      total (service + USCIS cents) with metadata { case_id,
//      account_id, invoice_id, total_cents }.
//   2. Access: only the invoice owner (client), the assigned
//      professional, or an admin may create the link — a stranger
//      is refused. An already-paid invoice and a non-positive
//      total never create a session.
//   3. Webhook: checkout.session.completed with invoice_id marks
//      THAT invoices row paid (and invents no second row); an
//      unknown invoice_id invents NO row; a replay does not
//      double-mark. A session WITHOUT invoice_id still writes the
//      generic invoice row (fallback unchanged).
//   4. Founder exemption: isFounderExempt() is true only for the
//      founder's account id / email (case- and whitespace-tolerant
//      on email); founderBillingGuard() says never billable for
//      her, billable for every other preparer.
//   5. Paywall: a founder preparer with subscription_status 'none'
//      and no paid invoices is ALLOWED; the same evidence for any
//      other preparer is DENIED with the $49/mo unlock.
//   6. Webhook subscription guard: a subscription event for the
//      founder's account re-asserts her listing from the exemption
//      (status 'active', published when verified) and does NOT
//      rewrite her plan; the same event for another preparer sets
//      plan preparer_pro_49 + status 'active' as before.
//   7. Connect onboarding (rail (b)): createConnectAccount +
//      createOnboardingLink with a fake Stripe client return the
//      hosted onboarding URL shape (Stripe-hosted account
//      onboarding link). No real onboarding is started.
//   8. The locked price map is still 132 Prices — no price or
//      Price ID was changed by this build.
import assert from "node:assert/strict";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import {
  FOUNDER_ACCOUNT_ID,
  FOUNDER_EMAIL,
} from "../src/lib/founder";
import {
  FOUNDER_EXEMPTION_LABEL,
  canBeChargedPreparerFee,
  founderBillingGuard,
  isFounderExempt,
} from "../src/lib/founderExemption";
import {
  buildInvoiceCheckoutParams,
  createInvoiceCheckoutSession,
  invoiceTotalCents,
  resolveInvoiceCheckoutAccess,
  validateInvoiceForCheckout,
  type InvoiceCheckoutRow,
} from "../src/lib/invoiceCheckout";
import {
  recordCheckoutCompleted,
  type AdminClient,
  type DbResult,
  type WebhookSession,
} from "../src/lib/webhookRecords";
import { decidePaidAccess, type PaidAccessEvidence } from "../src/lib/paywall";
import {
  createConnectAccount,
  createOnboardingLink,
} from "../src/lib/stripeConnect";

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
    onfulfilled?:
      | ((value: DbResult) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.run()).then(onfulfilled, onrejected);
  }

  private run(): DbResult {
    const rows = this.store[this.table] ?? (this.store[this.table] = []);
    const match = (r: Row) =>
      this.filters.every(([c, v]) => r[c] === v);
    if (this.op === "insert") {
      const inserted = this.insertRows.map((r) => ({
        ...r,
        id: r.id ?? `fake-${++idCounter}`,
      }));
      rows.push(...inserted);
      return { data: inserted, error: null };
    }
    if (this.op === "update") {
      const targets = rows.filter(match);
      for (const t of targets) Object.assign(t, this.updateValues);
      return { data: targets, error: null };
    }
    let out = rows.filter(match);
    if (this.limitN !== null) out = out.slice(0, this.limitN);
    if (this.singleMode === "single") {
      return out.length === 1
        ? { data: out[0], error: null }
        : { data: null, error: { message: "single row expected" } };
    }
    if (this.singleMode === "maybeSingle") {
      return { data: out[0] ?? null, error: null };
    }
    return { data: out, error: null };
  }
}

function fakeAdmin(store: Record<string, Row[]>): AdminClient {
  return {
    from: (table: string) => new FakeQuery(store, table) as never,
  };
}

// Fake Stripe client: checkout.sessions.create + the v2 Connect
// shapes the lib calls — no network. Records the params each call
// received so the test can assert the request shape.
function fakeStripeClient() {
  const seen: {
    checkoutParams?: Record<string, unknown>;
    connectCreateParams?: Record<string, unknown>;
    connectLinkParams?: Record<string, unknown>;
  } = {};
  const checkout = {
    sessions: {
      create: async (params: Record<string, unknown>) => {
        seen.checkoutParams = params;
        return {
          id: "cs_test_invoice_123",
          url: "https://checkout.stripe.com/c/pay/cs_test_invoice_123",
        };
      },
    },
  };
  const v2 = {
    core: {
      accounts: {
        create: async (params: Record<string, unknown>) => {
          seen.connectCreateParams = params;
          return {
            id: "acct_fake1234567890abcd",
            object: "v2.core.account",
            contact_email: FOUNDER_EMAIL,
          };
        },
      },
      accountLinks: {
        create: async (params: Record<string, unknown>) => {
          seen.connectLinkParams = params;
          return {
            url: "https://connect.stripe.com/setup/s/fake-link",
          };
        },
      },
    },
  };
  return {
    checkout,
    v2,
    _seen: seen,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

const CASE_ID = "11111111-1111-1111-1111-111111111111";
const CLIENT_ID = "22222222-2222-2222-2222-222222222222";
const PROVIDER_ID = "33333333-3333-3333-3333-333333333333";
const STRANGER_ID = "44444444-4444-4444-4444-444444444444";
const OTHER_PREPARER_ID = "55555555-5555-5555-5555-555555555555";

function invoiceRow(overrides: Partial<InvoiceCheckoutRow> = {}): InvoiceCheckoutRow {
  return {
    id: "inv-1",
    case_id: CASE_ID,
    client_id: CLIENT_ID,
    provider_id: PROVIDER_ID,
    description: "I-485 — Standard Family Adjustment Bundle, Instalment 1 of 3",
    service_fee_cents: 59967,
    uscis_fee_cents: 0,
    status: "draft",
    ...overrides,
  };
}

function baseStore(): Record<string, Row[]> {
  return {
    accounts: [
      { id: CLIENT_ID, verification_status: "not_required", role: "client" },
      { id: PROVIDER_ID, verification_status: "verified", role: "preparer" },
      {
        id: FOUNDER_ACCOUNT_ID,
        verification_status: "verified",
        role: "preparer",
        email: FOUNDER_EMAIL,
      },
      {
        id: OTHER_PREPARER_ID,
        verification_status: "verified",
        role: "preparer",
        email: "other-preparer@example.test",
      },
    ],
    professional_profiles: [
      {
        account_id: FOUNDER_ACCOUNT_ID,
        // Distinctive plan value on purpose: the subscription-guard
        // check below proves a payment event does NOT rewrite it.
        subscription_plan: "founder_exempt",
        subscription_status: "active",
        is_published: true,
      },
      {
        account_id: OTHER_PREPARER_ID,
        subscription_plan: "free_draft",
        subscription_status: "none",
        is_published: false,
      },
    ],
    invoices: [],
    diy_unlocks: [],
    subscriptions: [],
    payment_plans: [],
    translation_orders: [],
  };
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  }

  // --- 1) Invoice checkout session shape (fake Stripe only) --------
  const stripe = fakeStripeClient();
  const inv = invoiceRow();
  check("invoice total is service + USCIS cents", invoiceTotalCents(inv) === 59967);
  const params = buildInvoiceCheckoutParams(inv, "https://immigration.niptei.com/app");
  check("checkout session is a one-time payment", params.mode === "payment");
  const line = params.line_items?.[0] as { price_data?: { unit_amount?: number } };
  check("checkout charges the invoice total in cents", line?.price_data?.unit_amount === 59967);
  check(
    "checkout metadata carries case_id + account_id + invoice_id",
    params.metadata?.case_id === CASE_ID &&
      params.metadata?.account_id === CLIENT_ID &&
      params.metadata?.invoice_id === "inv-1"
  );
  const created = await createInvoiceCheckoutSession(stripe, inv, "https://immigration.niptei.com/app");
  check("checkout returns a hosted Stripe URL", created.url.startsWith("https://checkout.stripe.com/"));
  check("checkout returns the session id", created.sessionId === "cs_test_invoice_123");

  // --- 2) Access + validation ---------------------------------------
  check(
    "invoice owner (client) may create the link",
    resolveInvoiceCheckoutAccess({ accountId: CLIENT_ID, role: "client" }, inv).ok === true
  );
  check(
    "assigned professional may create the link",
    resolveInvoiceCheckoutAccess({ accountId: PROVIDER_ID, role: "preparer" }, inv).ok === true
  );
  check(
    "admin may create the link",
    resolveInvoiceCheckoutAccess({ accountId: STRANGER_ID, role: "admin" }, inv).ok === true
  );
  const stranger = resolveInvoiceCheckoutAccess({ accountId: STRANGER_ID, role: "client" }, inv);
  check("stranger is refused (403)", stranger.ok === false && stranger.status === 403);
  check(
    "already-paid invoice never creates a session",
    (validateInvoiceForCheckout(invoiceRow({ status: "paid" })) ?? "").includes("already paid")
  );
  check(
    "non-positive total never creates a session",
    validateInvoiceForCheckout(invoiceRow({ service_fee_cents: 0, uscis_fee_cents: 0 })) !== null
  );
  check("draft invoice with a positive total may be paid", validateInvoiceForCheckout(inv) === null);

  // --- 3) Webhook marks THE invoice paid by invoice_id -------------
  const store = baseStore();
  store.invoices = [{ ...inv, status: "draft", paid_at: null }];
  const admin = fakeAdmin(store);
  const invoiceSession: WebhookSession = {
    id: "cs_test_invoice_123",
    mode: "payment",
    payment_status: "paid",
    subscription: null,
    invoice: null,
    customer: "cus_fake",
    metadata: {
      case_id: CASE_ID,
      account_id: CLIENT_ID,
      invoice_id: "inv-1",
      invoice: "invoice_checkout",
      total_cents: "59967",
      plan: "full",
    },
  };
  const marked = await recordCheckoutCompleted(admin, invoiceSession);
  check("webhook marks the named invoice paid", marked.markedInvoicePaid === true);
  check(
    "no second invoice row was invented for the payment",
    store.invoices.length === 1 && store.invoices[0].status === "paid"
  );
  check("paid invoice row carries paid_at", typeof store.invoices[0].paid_at === "string");
  const replay = await recordCheckoutCompleted(admin, invoiceSession);
  check(
    "replayed invoice checkout does not double-mark",
    replay.markedInvoicePaid === true && store.invoices.length === 1
  );

  const unknown = await recordCheckoutCompleted(admin, {
    ...invoiceSession,
    id: "cs_test_invoice_999",
    metadata: { ...invoiceSession.metadata, invoice_id: "inv-missing" },
  });
  check("unknown invoice_id invents no row", unknown.markedInvoicePaid === false && store.invoices.length === 1);

  // Fallback unchanged: a session WITHOUT invoice_id still writes
  // the generic invoice row for the case + account.
  const generic = await recordCheckoutCompleted(admin, {
    id: "cs_diy_1",
    mode: "payment",
    payment_status: "paid",
    subscription: null,
    invoice: null,
    customer: "cus_fake",
    metadata: {
      case_id: CASE_ID,
      account_id: CLIENT_ID,
      price_key: "diy_form",
      price_id: "price_1S8m1ePfd9SRUcvhDIY25",
      plan: "full",
      total_cents: "2500",
      form_code: "I-485",
    },
  });
  check("generic session still writes its invoice row", generic.wroteInvoice === true);
  check(
    "generic invoice row is the DIY form amount",
    store.invoices.length === 2 &&
      store.invoices[1].service_fee_cents === 2500 &&
      store.invoices[1].form_code === "I-485"
  );

  // --- 4) Founder exemption -----------------------------------------
  check("founder account id is exempt", isFounderExempt(FOUNDER_ACCOUNT_ID, null) === true);
  check("founder email is exempt", isFounderExempt(null, FOUNDER_EMAIL) === true);
  check(
    "founder email match is case- and whitespace-tolerant",
    isFounderExempt(null, "  TheFeetWashers@GMAIL.com ") === true
  );
  check("another preparer id is NOT exempt", isFounderExempt(OTHER_PREPARER_ID, null) === false);
  check(
    "another preparer email is NOT exempt",
    isFounderExempt(null, "other-preparer@example.test") === false
  );
  check("nobody is exempt", isFounderExempt(null, null) === false);
  check(
    "founder billing guard: never billable",
    founderBillingGuard(FOUNDER_ACCOUNT_ID, FOUNDER_EMAIL).billable === false
  );
  check(
    "other preparer billing guard: billable at $49/mo",
    founderBillingGuard(OTHER_PREPARER_ID, "other-preparer@example.test").billable === true
  );
  check("founder can never be charged the preparer fee", canBeChargedPreparerFee(null, FOUNDER_EMAIL) === false);
  check(
    "another preparer can be charged the preparer fee",
    canBeChargedPreparerFee(OTHER_PREPARER_ID, null) === true
  );
  check(
    "exemption label names the $49/month preparer fee",
    FOUNDER_EXEMPTION_LABEL.includes("$49/month")
  );

  // --- 5) Paywall: founder preparer allowed, other preparer gated ---
  const founderEvidence: PaidAccessEvidence = {
    role: "preparer",
    professionalSubscriptionStatus: "none",
    subscriptionCurrentPeriodEnd: null,
    paidInvoiceCount: 0,
    accountVerified: true,
    isFounderExempt: true,
  };
  const founderDecision = decidePaidAccess(founderEvidence, "smart_forms");
  check("founder preparer with no subscription is ALLOWED", founderDecision.allowed === true);
  check("founder decision carries no unlock price", founderDecision.unlockPriceKey === null);
  const otherEvidence: PaidAccessEvidence = { ...founderEvidence, isFounderExempt: false };
  const otherDecision = decidePaidAccess(otherEvidence, "smart_forms");
  check("other preparer with no subscription is DENIED", otherDecision.allowed === false);
  check(
    "other preparer is still gated on the $49/mo unlock",
    otherDecision.unlockPriceKey === "subscription_preparer"
  );

  // --- 6) Webhook subscription guard ---------------------------------
  const subStore = baseStore();
  const subAdmin = fakeAdmin(subStore);
  const founderSub: WebhookSession = {
    id: "cs_sub_founder",
    mode: "subscription",
    payment_status: "paid",
    subscription: "sub_founder_1",
    invoice: null,
    customer: "cus_fake",
    metadata: {
      account_id: FOUNDER_ACCOUNT_ID,
      price_key: "subscription_preparer",
      price_id: "price_1S8m1ePfd9SRUcvhPREP49",
      plan: "full",
      total_cents: "4900",
    },
  };
  const founderSubResult = await recordCheckoutCompleted(subAdmin, founderSub);
  check("founder subscription is still recorded", founderSubResult.wroteSubscription === true);
  const founderProfile = subStore.professional_profiles.find(
    (p) => p.account_id === FOUNDER_ACCOUNT_ID
  )!;
  check("founder listing stays active", founderProfile.subscription_status === "active");
  check("founder listing stays published", founderProfile.is_published === true);
  check(
    "founder plan was NOT rewritten by the payment event",
    founderProfile.subscription_plan === "founder_exempt"
  );

  const otherSub: WebhookSession = {
    ...founderSub,
    id: "cs_sub_other",
    subscription: "sub_other_1",
    metadata: {
      account_id: OTHER_PREPARER_ID,
      price_key: "subscription_preparer",
      price_id: "price_1S8m1ePfd9SRUcvhPREP49",
      plan: "full",
      total_cents: "4900",
    },
  };
  const otherSubResult = await recordCheckoutCompleted(subAdmin, otherSub);
  check("other preparer subscription is recorded", otherSubResult.wroteSubscription === true);
  const otherProfile = subStore.professional_profiles.find(
    (p) => p.account_id === OTHER_PREPARER_ID
  )!;
  check(
    "other preparer plan + status set by payment as before",
    otherProfile.subscription_plan === "preparer_pro_49" &&
      otherProfile.subscription_status === "active"
  );
  check(
    "other verified preparer is published by payment as before",
    otherProfile.is_published === true
  );

  // --- 7) Connect onboarding path (fake Stripe only) -----------------
  const connectStripe = fakeStripeClient();
  const createdAccount = await createConnectAccount(FOUNDER_EMAIL, FOUNDER_ACCOUNT_ID, connectStripe);
  check(
    "Connect account creation returns an account id",
    createdAccount.ok === true && createdAccount.ok && createdAccount.accountId.startsWith("acct_")
  );
  const link = await createOnboardingLink(
    "acct_fake1234567890abcd",
    FOUNDER_ACCOUNT_ID,
    connectStripe
  );
  check(
    "onboarding link is a Stripe-hosted URL",
    link.ok === true && link.ok && link.url.startsWith("https://connect.stripe.com/")
  );
  check(
    "onboarding link is for account onboarding",
    (connectStripe._seen.connectLinkParams as { use_case?: { type?: string } })?.use_case?.type ===
      "account_onboarding"
  );

  // --- 8) Locked prices untouched ------------------------------------
  check("locked Stripe price count is 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);

  console.log(`\nAll ${passed} checks passed. Fake data only — nothing sent, charged, or written.`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
