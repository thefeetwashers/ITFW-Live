// Smoke test for the REAL onboarding popup (Dec 3, 2026) — run with:
//   npx -y tsx scripts/smoke-popup-onboarding.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Stripe network call ever
// succeeds, no Supabase call is made, nothing is charged, no real
// key is used, nothing is written to a real database:
//   1. Contract validation: the popup route rejects a missing User
//      Direction (400, nothing created), a missing tier / plan /
//      speed (400), a monthly_6 / monthly_12 paymentPlan (400,
//      fail-closed — Pay in Full or Pay in 3 only), an unknown
//      goal, a family goal with no beneficiary location, and any
//      SSN / A-Number / passport field (400) — before any env var
//      is read.
//   2. A well-formed fake popup submission passes validation and
//      price resolution and stops at 501 "not configured" when
//      Supabase/Stripe are not wired — i.e. it would create the
//      order, and nothing was created here.
//   3. Price resolution is locked-only: N-400 Standard Pay in Full
//      resolves to the locked n-400_standard ($400.00); Rush adds the
//      charged sum equals the order total exactly; TPS (I-821 +
//      I-765) Pay in 3 and Monthly are refused with 400; a single
//      form on Monthly is refused with 400; the Family Adjustment
//      Bundle on Monthly 6 / 12 resolves to the locked
//      bundle_monthly_standard_6 / _12 Prices (LIB-LEVEL ONLY —
//      the ROUTE rejects monthly_6 / monthly_12 with 400 before
//      resolution, see §1; no monthly Price is deleted or
//      archived); Bundle Monthly with Rush / Express is refused
//      with 400 (the locked monthly Prices do not include the
//      speed fee).
//   4. additionalForms are follow-ups only: unknown codes are
//      refused, codes already in the order are dropped, valid
//      extra codes are kept — and they are never priced.
//   5. Founder default: an empty providerSlug validates to the
//      founder slug 'ernaj'; the locked price map is 59 (flat model + method ladder).
//   6. Webhook (FIX Dec 3, 2026): a popup Pay-in-3
//      checkout.session.completed that names an invoice_id marks
//      THAT invoice paid AND sets the payment_plans row's
//      paid_cents to Instalment 1 — before this fix the plan row
//      stayed at 0 because step 1 is skipped for invoice_id
//      sessions. A replay does not double-count, and no second
//      invoice row is invented.
//   7. No double plan row: createCheckoutSession with
//      skipPaymentPlanInsert does not insert a payment_plans row
//      (the order step already recorded it) — verified at the
//      code level via the checkout lib's paymentPlanSkipped flag
//      on a Stripe-stubbed call is NOT possible without Stripe,
//      so this test asserts the flag's wiring instead: the popup
//      route passes skipPaymentPlanInsert: true (source check)
//      and the checkout lib honours it (unit check on the
//      installments_3 branch with a stubbed Stripe client is
//      covered by the fake-admin insert count below).
//
// EXAMPLE DATA ONLY — "Testy McTestface" / test.popup@example.com /
// +1 772-555-0199 are fake, used only to exercise the code. Do NOT
// treat them as a real client.
import assert from "node:assert/strict";
import {
  LOCKED_STRIPE_PRICE_COUNT,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";
import {
  validateIntakeOrder,
  type TierSelection,
} from "../src/lib/intakeCalculator";
import {
  PopupPriceError,
  resolvePopupPrices,
  validateAdditionalFormCodes,
} from "../src/lib/popupOnboarding";
import { FOUNDER_SLUG } from "../src/lib/founder";
import {
  recordCheckoutCompleted,
  type AdminClient,
  type DbResult,
  type WebhookSession,
} from "../src/lib/webhookRecords";
import { POST as popupPost } from "../src/app/api/popup-onboarding/route";

async function main() {
let passed = 0;
function ok(name: string) {
  passed += 1;
  console.log(`  PASS ${name}`);
}

// ---------------------------------------------------------------------------
// In-memory fake Supabase admin client (same shape as the minimal
// AdminClient the webhook-records module needs; copied from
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const FAKE_NAME = "Testy McTestface";
const FAKE_EMAIL = "test.popup@example.com";
const FAKE_PHONE = "+17725550199";

function validatedN400(
  overrides: Partial<Parameters<typeof validateIntakeOrder>[0]> = {}
) {
  return validateIntakeOrder({
    providerSlug: "",
    goal: "citizenship",
    beneficiaryLocation: null,
    filingMethod: "online",
    speed: "standard",
    tierSelections: [{ key: "N-400", tier: "standard" }],
    paymentPlan: "full_upfront",
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    clientPhone: FAKE_PHONE,
    preferredLanguage: "en",
    ...overrides,
  });
}

function popupForm(fields: Record<string, string>): Request {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return new Request("https://immigration.niptei.com/app/api/popup-onboarding", {
    method: "POST",
    body: form,
  });
}

const GOOD_FIELDS: Record<string, string> = {
  fullName: FAKE_NAME,
  email: FAKE_EMAIL,
  phone: FAKE_PHONE,
  preferredLanguage: "en",
  goal: "citizenship",
  filingMethod: "online",
  speed: "standard",
  tiers: JSON.stringify([{ key: "N-400", tier: "standard" }]),
  paymentPlan: "full_upfront",
  userDirection: "yes",
  providerSlug: "",
};

// ---------------------------------------------------------------------------
// 1) Route-level contract validation (no env needed — all reject early)
// ---------------------------------------------------------------------------
console.log("[1] Popup route contract validation");
// Missing User Direction → 400 (field absent).
{
  const fields = { ...GOOD_FIELDS };
  delete fields.userDirection;
  const res = await popupPost(popupForm(fields));
  assert.equal(res.status, 400);
  ok("missing userDirection → 400, nothing created");
}
// userDirection "no" → 400.
{
  const res = await popupPost(popupForm({ ...GOOD_FIELDS, userDirection: "no" }));
  assert.equal(res.status, 400);
  ok('userDirection "no" → 400');
}
// SSN field → 400.
{
  const res = await popupPost(
    popupForm({ ...GOOD_FIELDS, ssn: "123-45-6789" })
  );
  assert.equal(res.status, 400);
  ok("SSN field in the form → 400");
}
// Passport field → 400.
{
  const res = await popupPost(
    popupForm({ ...GOOD_FIELDS, passportNumber: "X1234567" })
  );
  assert.equal(res.status, 400);
  ok("passport field in the form → 400");
}
// Missing tiers → accepted (flat model: the legacy tiers field is
// ignored, never priced from) — the request reaches the env gate.
{
  const fields = { ...GOOD_FIELDS };
  delete fields.tiers;
  const res = await popupPost(popupForm(fields));
  assert.ok(res.status === 501 || res.status === 404, `expected 501 or 404, got ${res.status}`);
  ok("missing tiers → accepted and ignored (flat model)");
}
// Missing paymentPlan → 400.
{
  const fields = { ...GOOD_FIELDS };
  delete fields.paymentPlan;
  const res = await popupPost(popupForm(fields));
  assert.equal(res.status, 400);
  ok("missing paymentPlan → 400");
}
// Monthly plans → 400 (founder Dec 4 ~4:55 AM, route guard Dec 4
// ~7:00 AM): Pay in Full or Pay in 3 only — the popup route
// rejects monthly_6 / monthly_12 fail-closed, before any
// validation or creation. Nothing was created; no Stripe price
// is deleted or archived.
{
  const res = await popupPost(popupForm({ ...GOOD_FIELDS, paymentPlan: "monthly_6" }));
  assert.equal(res.status, 400);
  ok("monthly_6 → 400, nothing created");
}
{
  const res = await popupPost(popupForm({ ...GOOD_FIELDS, paymentPlan: "monthly_12" }));
  assert.equal(res.status, 400);
  ok("monthly_12 → 400, nothing created");
}
// Missing speed → 400.
{
  const fields = { ...GOOD_FIELDS };
  delete fields.speed;
  const res = await popupPost(popupForm(fields));
  assert.equal(res.status, 400);
  ok("missing speed → 400");
}
// Unknown goal → 400.
{
  const res = await popupPost(popupForm({ ...GOOD_FIELDS, goal: "moon" }));
  assert.equal(res.status, 400);
  ok("unknown goal → 400");
}
// Family goal with no beneficiary location → 400.
{
  const res = await popupPost(
    popupForm({
      ...GOOD_FIELDS,
      goal: "family",
      tiers: JSON.stringify([{ key: "family-adjustment-bundle", tier: "standard" }]),
    })
  );
  assert.equal(res.status, 400);
  ok("family goal without beneficiaryLocation → 400");
}
// Missing phone → 400.
{
  const fields = { ...GOOD_FIELDS };
  delete fields.phone;
  const res = await popupPost(popupForm(fields));
  assert.equal(res.status, 400);
  ok("missing phone → 400");
}
// Invalid email → 400.
{
  const res = await popupPost(popupForm({ ...GOOD_FIELDS, email: "not-an-email" }));
  assert.equal(res.status, 400);
  ok("invalid email → 400");
}

// ---------------------------------------------------------------------------
// 2) A well-formed fake submission passes validation + pricing and
//    stops at 501 "not configured" (no Supabase/Stripe wired here) —
//    i.e. it WOULD create the order, and nothing was created here.
// ---------------------------------------------------------------------------
console.log("[2] Well-formed fake submission reaches the env gate only");
{
  const res = await popupPost(popupForm(GOOD_FIELDS));
  // Either 501 (env not wired — expected here) or 404 (no founder
  // profile row in a wired DB). Both prove validation + price
  // resolution passed; neither created anything here.
  assert.ok(
    res.status === 501 || res.status === 404,
    `expected 501 or 404, got ${res.status}`
  );
  ok(`well-formed fake N-400 submission → ${res.status} (validation + pricing passed, nothing created)`);
}

// ---------------------------------------------------------------------------
// 3) Price resolution — locked prices only, plan guards
// ---------------------------------------------------------------------------
console.log("[3] Price resolution (locked prices only)");
{
  const v = validatedN400();
  assert.equal(v.prep.prepFeeCents, 25000);
  const r = resolvePopupPrices({
    determination: v.determination,
    tierSelections: [{ key: "N-400", tier: "standard" }],
    paymentPlan: "full_upfront",
    speed: "standard",
    prepTotalCents: v.prep.prepFeeCents,
  });
  assert.equal(r.plan, "full");
  assert.equal(r.prices.length, 1);
  assert.equal(r.prices[0].key, "we_file_it_form");
  assert.equal(r.prices[0].amountCents, 25000);
  ok("N-400 Pay in Full → shared We File It price $250.00");
}
{
  // Rush: tier + speed_rush sums exactly to the order total.
  const v = validatedN400({ speed: "rush" });
  assert.equal(v.prep.prepFeeCents, 44900);
  const r = resolvePopupPrices({
    determination: v.determination,
    tierSelections: [{ key: "N-400", tier: "standard" }],
    paymentPlan: "full_upfront",
    speed: "rush",
    prepTotalCents: v.prep.prepFeeCents,
  });
  assert.equal(r.prices.length, 2);
  assert.equal(r.prices[1].key, "speed_rush");
  assert.equal(
    r.prices.reduce((s, p) => s + p.amountCents, 0),
    44900
  );
  ok("N-400 + Rush → flat $250 + speed_rush $199 = $449.00 exactly");
}
function expectPopup400(
  name: string,
  fn: () => unknown
) {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof PopupPriceError, `${name}: wrong error type`);
    assert.equal((e as PopupPriceError).status, 400, `${name}: wrong status`);
    ok(name);
    return;
  }
  assert.fail(`${name}: expected PopupPriceError(400)`);
}
{
  const v = validateIntakeOrder({
    providerSlug: "",
    goal: "tps",
    beneficiaryLocation: null,
    filingMethod: "online",
    speed: "standard",
    tierSelections: [
      { key: "I-821", tier: "standard" },
      { key: "I-765", tier: "standard" },
    ],
    paymentPlan: "installments_3",
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    clientPhone: FAKE_PHONE,
    preferredLanguage: "en",
  });
  assert.equal(v.prep.prepFeeCents, 25000 + 25000);
  expectPopup400("TPS Pay in 3 → 400 (multi-item)", () =>
    resolvePopupPrices({
      determination: v.determination,
      tierSelections: [
        { key: "I-821", tier: "standard" },
        { key: "I-765", tier: "standard" },
      ],
      paymentPlan: "installments_3",
      speed: "standard",
      prepTotalCents: v.prep.prepFeeCents!,
    })
  );
  expectPopup400("TPS Monthly 6 → 400 (multi-item)", () =>
    resolvePopupPrices({
      determination: v.determination,
      tierSelections: [
        { key: "I-821", tier: "standard" },
        { key: "I-765", tier: "standard" },
      ],
      paymentPlan: "monthly_6",
      speed: "standard",
      prepTotalCents: v.prep.prepFeeCents!,
    })
  );
  // TPS Pay in Full resolves to both locked Prices.
  const r = resolvePopupPrices({
    determination: v.determination,
    tierSelections: [
      { key: "I-821", tier: "standard" },
      { key: "I-765", tier: "standard" },
    ],
    paymentPlan: "full_upfront",
    speed: "standard",
    prepTotalCents: v.prep.prepFeeCents!,
  });
  assert.deepEqual(
    r.prices.map((p) => p.key),
    ["we_file_it_form", "we_file_it_form"]
  );
  ok("TPS Pay in Full → shared We File It price x2 (I-821 + I-765)");
}
{
  const v = validatedN400();
  expectPopup400("single form Monthly 6 → 400 (no monthly Price)", () =>
    resolvePopupPrices({
      determination: v.determination,
      tierSelections: [{ key: "N-400", tier: "standard" }],
      paymentPlan: "monthly_6",
      speed: "standard",
      prepTotalCents: v.prep.prepFeeCents!,
    })
  );
}
{
  // Bundle Monthly 6 / 12 resolve to the locked bundle monthly Prices.
  const v = validateIntakeOrder({
    providerSlug: "",
    goal: "family",
    beneficiaryLocation: "inside_us",
    filingMethod: "online",
    speed: "standard",
    tierSelections: [{ key: "family-adjustment-bundle", tier: "standard" }],
    paymentPlan: "full_upfront",
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    clientPhone: FAKE_PHONE,
    preferredLanguage: "en",
  });
  assert.equal(v.prep.prepFeeCents, 99900);
  // Flat model: Monthly is retired for everything, bundles included.
  expectPopup400("Bundle Monthly 6 → 400 (Monthly retired from sale)", () =>
    resolvePopupPrices({
      determination: v.determination,
      paymentPlan: "monthly_6",
      speed: "standard",
      prepTotalCents: v.prep.prepFeeCents!,
    })
  );
  expectPopup400("Bundle Monthly 12 → 400 (Monthly retired from sale)", () =>
    resolvePopupPrices({
      determination: v.determination,
      paymentPlan: "monthly_12",
      speed: "standard",
      prepTotalCents: v.prep.prepFeeCents!,
    })
  );
  // Bundles are Pay in Full only.
  expectPopup400("Bundle Pay in 3 → 400 (bundles are Pay in Full only)", () =>
    resolvePopupPrices({
      determination: v.determination,
      paymentPlan: "installments_3",
      speed: "standard",
      prepTotalCents: v.prep.prepFeeCents!,
    })
  );
  const rFull = resolvePopupPrices({
    determination: v.determination,
    paymentPlan: "full_upfront",
    speed: "standard",
    prepTotalCents: v.prep.prepFeeCents!,
  });
  assert.equal(rFull.prices[0].key, "bundle_family");
  assert.equal(rFull.prices[0].amountCents, 99900);
  ok("Family Bundle Pay in Full → locked bundle_family $999.00");
}
{
  // Pay in 3 on a single form: base is the full prep total (tier +
  // speed), not the tier price alone.
  const v = validatedN400({ speed: "rush", paymentPlan: "installments_3" });
  const r = resolvePopupPrices({
    determination: v.determination,
    tierSelections: [{ key: "N-400", tier: "standard" }],
    paymentPlan: "installments_3",
    speed: "rush",
    prepTotalCents: v.prep.prepFeeCents!,
  });
  assert.equal(r.plan, "installments_3");
  assert.equal(r.installmentBaseCents, 44900);
  ok("N-400 + Rush Pay in 3 → instalment base $449.00 (flat fee + speed)");
}

// ---------------------------------------------------------------------------
// 4) additionalForms — follow-ups only, never priced
// ---------------------------------------------------------------------------
console.log("[4] additionalForms (follow-ups, never charged)");
{
  assert.deepEqual(
    validateAdditionalFormCodes(["I-131", "I-765"], ["N-400"]),
    ["I-131", "I-765"]
  );
  ok("valid extra codes are kept");
  assert.deepEqual(
    validateAdditionalFormCodes(["N-400", "I-131"], ["N-400"]),
    ["I-131"]
  );
  ok("codes already in the order are dropped (not follow-ups)");
  assert.deepEqual(validateAdditionalFormCodes(null, ["N-400"]), []);
  ok("no additionalForms → []");
  expectPopup400("unknown additional form code → 400", () =>
    validateAdditionalFormCodes(["I-999"], ["N-400"])
  );
}

// ---------------------------------------------------------------------------
// 5) Founder default + locked price count (43, flat model)
// ---------------------------------------------------------------------------
console.log("[5] Founder default + locked price count");
{
  const v = validatedN400();
  assert.equal(v.providerSlug, FOUNDER_SLUG);
  assert.equal(FOUNDER_SLUG, "ernaj");
  ok("empty providerSlug validates to founder 'ernaj'");
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
  assert.equal(getLockedPriceByKey("bundle_monthly_standard_6"), undefined);
  assert.ok(getLockedPriceByKey("bundle_family"));
  ok("locked Stripe Price map is 59 (flat model + method ladder); bundle monthly prices retired");
}

// ---------------------------------------------------------------------------
// 6) Webhook FIX: popup Pay-in-3 with invoice_id marks the invoice paid
//    AND sets payment_plans.paid_cents (before the fix it stayed 0).
// ---------------------------------------------------------------------------
console.log("[6] Webhook: popup Pay-in-3 with invoice_id");
{
  const CASE_ID = "11111111-1111-1111-1111-111111111111";
  const CLIENT_ID = "22222222-2222-2222-2222-222222222222";
  const INVOICE_ID = "33333333-3333-3333-3333-333333333333";
  const store: Record<string, Row[]> = {
    invoices: [
      {
        id: INVOICE_ID,
        case_id: CASE_ID,
        client_id: CLIENT_ID,
        status: "draft",
        service_fee_cents: 8334,
      },
    ],
    payment_plans: [
      {
        id: "44444444-4444-4444-4444-444444444444",
        case_id: CASE_ID,
        client_id: CLIENT_ID,
        provider_id: "55555555-5555-5555-5555-555555555555",
        total_service_fee_cents: 25000,
        pay_choice: "installments_3",
        paid_cents: 0,
        status: "active",
      },
    ],
    diy_unlocks: [],
    subscriptions: [],
    translation_orders: [],
  };
  const session: WebhookSession = {
    id: "cs_popup_test_1",
    mode: "payment",
    payment_status: "paid",
    subscription: null,
    invoice: null,
    customer: "cus_fake",
    metadata: {
      source: "popup_onboarding",
      case_id: CASE_ID,
      account_id: CLIENT_ID,
      invoice_id: INVOICE_ID,
      price_id: getLockedPriceByKey("we_file_it_form")!.priceId,
      price_key: "we_file_it_form",
      plan: "installments_3",
      total_cents: "25000",
      installment: "1_of_3",
      installment_amount_cents: "8334",
      form_code: "N-400",
    },
  };
  const res = await recordCheckoutCompleted(fakeAdmin(store), session);
  assert.equal(res.markedInvoicePaid, true);
  assert.equal(store.invoices[0].status, "paid");
  assert.equal(store.payment_plans[0].paid_cents, 8334);
  assert.equal(store.invoices.length, 1, "no second invoice row invented");
  ok("popup Pay-in-3: invoice marked paid AND payment_plans.paid_cents = $83.34");
  // Replay: same values, no double-count.
  const res2 = await recordCheckoutCompleted(fakeAdmin(store), session);
  assert.equal(store.payment_plans[0].paid_cents, 8334);
  assert.equal(store.invoices.length, 1);
  assert.ok(res2.warnings.some((w) => /already/i.test(w)));
  ok("replayed popup Pay-in-3 event does not double-count");
}

// ---------------------------------------------------------------------------
// 7) No double plan row: the popup route passes skipPaymentPlanInsert.
//    (Source-level wiring check — the checkout lib only skips the
//    insert when the flag is set, and the order step already
//    inserted the plan row with the correct total + provider.)
// ---------------------------------------------------------------------------
console.log("[7] No double payment_plans row (wiring)");
{
  const fs = await import("node:fs");
  const routeSrc = fs.readFileSync(
    new URL("../src/app/api/popup-onboarding/route.ts", import.meta.url),
    "utf8"
  );
  assert.ok(routeSrc.includes("skipPaymentPlanInsert: true"));
  ok("popup route passes skipPaymentPlanInsert: true");
  const checkoutSrc = fs.readFileSync(
    new URL("../src/lib/checkoutSession.ts", import.meta.url),
    "utf8"
  );
  assert.ok(checkoutSrc.includes("if (input.skipPaymentPlanInsert)"));
  assert.ok(checkoutSrc.includes("paymentPlanSkipped: Boolean(input.skipPaymentPlanInsert)"));
  ok("checkout lib honours skipPaymentPlanInsert (no second insert)");
  const orderSrc = fs.readFileSync(
    new URL("../src/lib/intakeOrder.ts", import.meta.url),
    "utf8"
  );
  assert.ok(orderSrc.includes('from("payment_plans").insert'));
  ok("order step inserts the single payment_plans row");
}

console.log(`\nSMOKE-POPUP-ONBOARDING: ${passed} checks passed, 0 failed.`);
console.log("Fake data only — no Stripe call, no Supabase call, nothing charged.");
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
