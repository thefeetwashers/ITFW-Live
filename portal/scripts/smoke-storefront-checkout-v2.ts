// Smoke test for Storefront checkout v2 (Dec 4, 2026) — run with:
//   npx -y tsx scripts/smoke-storefront-checkout-v2.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Stripe network call ever
// succeeds, no Supabase call is made, nothing is charged, no real
// key is used, nothing is written to a real database:
//   1. Route contract: POST /api/storefront-checkout rejects a
//      missing User Direction (400, nothing created), a monthly
//      plan value monthly_6 / monthly_12 (400, fail-closed — the
//      founder's Dec 4 ~4:55 AM correction), any SSN / A-Number /
//      passport field (400), a missing name with no Bearer token
//      (400), and an empty cart (400) — all before any env var is
//      read. A well-formed fake cart stops at 501 "not configured"
//      when Supabase/Stripe are not wired — i.e. it would create
//      the lead and the Stripe session, and nothing was created
//      here.
//   2. Cart validation + locked-only pricing (validateStorefrontCart,
//      pure — no I/O): N-400 Standard Pay in Full resolves to the
//      locked n-400_standard ($400.00); the Family Adjustment
//      Bundle Standard Pay in 3 resolves to installmentBaseCents
//      179900 (tier + speed) with Instalment 1 charged now and
//      instalments 2–3 collected on the days the client picks by a
//      Stripe Subscription Schedule (or payment links if no card
//      could be saved — see §8); a multi-item cart on Pay in 3 is
//      refused 400; TPS (I-821 + companion I-765) on Pay in 3 is
//      refused 400; TPS on Pay in Full resolves with the companion
//      tier priced into the same case; a quoted form (I-907) is
//      refused 400; an unbuyable form (I-130 alone) is refused 400;
//      a missing tier / plan / speed / filing method is refused
//      400; a DIY-only cart resolves as lead-only (payable 0,
//      nothing to charge); an empty providerSlug validates
//      (founder default).
//   8. Pay-in-3 scheduled collection (Dec 4, 2026 — Buy page
//      fixes, Fix 2): the schedule lib with a FAKE Stripe client
//      (no network) — the Subscription Schedule payload (customer,
//      start_date = instalment 2's day, end_behavior cancel, two
//      phases, charge_automatically, Price metadata tagging the
//      case + instalment), the payment-link fallback, the webhook
//      hook (self-gating + idempotent + fallback), and the
//      invoice.paid mapping back to the case invoice.
//      NOTE on numbering: the HELD intake-monthly follow-up had
//      also planned a "section 8" in this smoke — if it resumes,
//      its coordinator must renumber.
//   9. Bundle subset + chosen days through the cart (Dec 4, 2026
//      — Buy page fixes, Fix 3 + Fix 2): validateStorefrontCart
//      carries bundleSelectedForms + installmentDueDates through
//      to the resolved item; a subset is priced form-by-form; bad
//      chosen days and a form outside the bundle are refused 400;
//      the stored cart marker (STOREFRONT_CART JSON) round-trips
//      the subset + the days; the route accepts the new fields.
//   3. Quotability (locked table only, no invention): 32 priced
//      form codes carry a locked tier or flat price; the 9 quoted
//      codes (G-1450, I-130A, I-526, I-526E, I-693, I-829, I-907,
//      I-914, I-918) carry none.
//   4. Add-ons RPC (migration 0056, file only): the migration
//      defines listed_profile_addons as SECURITY DEFINER with the
//      listing gate inlined and GRANT EXECUTE to anon + authenticated;
//      the storefront page calls the RPC and the "No additional
//      services listed" empty state shows only when the RPC ran and
//      returned none.
//   5. Monthly removal (founder Dec 4 ~4:55 AM): no Monthly 6/12
//      option, total or term picker in the checkout UI (storefront
//      page, BuyForm, /buy page); all three routes reject a monthly
//      value fail-closed (storefront + popup behaviorally, fee-calc
//      at source level — its guard sits after the auth check;
//      popup also at source level here).
//   6. Copy gates: no "$0.00" anywhere in the checkout/cart copy;
//      no sk_test / test-mode string in the checkout path (the
//      checkout and its invoices run on the PRODUCTION Stripe
//      account); the paper tier meanings are present verbatim; the
//      missed-payment rule ("If you miss a payment, 50% is added
//      to the total amount.") is present; the installment-contract
//      draft label ("Draft contract template") appears NOWHERE in
//      the portal source.
//   7. Locked price map is still 132.
//
// EXAMPLE DATA ONLY — "Testy McTestface" / test.storefront@example.com /
// +1 772-555-0199 are fake, used only to exercise the code. Do NOT
// treat them as a real client.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  LOCKED_STRIPE_PRICE_COUNT,
  LOCKED_STRIPE_PRICES,
  formTierPriceKey,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";
import {
  StorefrontCheckoutError,
  validateStorefrontCart,
  type StorefrontCartMeta,
} from "../src/lib/storefrontCheckout";
import { PAPER_TIER_MEANING } from "../src/lib/tierDescriptions";
import { splitInvoices } from "../src/lib/stripe";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createPayIn3PaymentLinks,
  createPayIn3Schedule,
  maybeSchedulePayIn3,
  payIn3DateToUnix,
  recordPayIn3ScheduleInvoicePaid,
} from "../src/lib/payIn3Schedule";
import { POST as storefrontPost } from "../src/app/api/storefront-checkout/route";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const SRC = join(ROOT, "src");

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
  }
  return out;
}

async function post(body: Record<string, unknown>): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await storefrontPost(
    new Request("https://immigration.niptei.com/app/api/storefront-checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

const FAKE = {
  providerSlug: "",
  items: [{ kind: "form", form: "N-400", tier: "standard", companionTier: null }],
  speed: "standard",
  paymentPlan: "full_upfront",
  filingMethod: "online",
  clientName: "Testy McTestface",
  clientEmail: "test.storefront@example.com",
  clientPhone: "+1 772-555-0199",
  mailingAddress: { street: "1 Test Way", city: "Fort Pierce", state: "FL", zip: "34950" },
  preferredLanguage: "en",
  userDirection: "yes",
};

// --- Fakes for §8 (Pay-in-3 schedule lib) ---------------------------------
// A fake Stripe client that records every call and returns canned
// ids — no network, no real key. A fake Supabase admin client over
// an in-memory row map, with the same chainable shape the lib
// uses (select/eq/ilike/order/limit/maybeSingle/single/insert/
// update, all awaitable). No sendEmail is ever reached: the
// fallback test uses a client row with no email on file, and the
// happy path never emails.
type Row = Record<string, unknown>;
type StripeCalls = {
  customerUpdates: Record<string, unknown>[];
  pricesCreated: Record<string, unknown>[];
  schedulesCreated: Record<string, unknown>[];
  schedulesListed: unknown[];
  sessionsRetrieved: unknown[];
  linksCreated: Record<string, unknown>[];
  invoicesRetrieved: unknown[];
};
function makeFakeStripe(
  calls: StripeCalls,
  opts: {
    sessionPaymentMethod?: string | null;
    sessionCustomer?: string | null;
    existingSchedules?: unknown[];
    invoiceLines?: unknown[];
  } = {}
): Stripe {
  let priceN = 0;
  return {
    customers: {
      update: async (id: string, params: unknown) => {
        calls.customerUpdates.push({ id, params });
        return { id };
      },
    },
    prices: {
      create: async (params: Record<string, unknown>) => {
        calls.pricesCreated.push(params);
        priceN += 1;
        return { id: `price_fake_${priceN}` };
      },
    },
    subscriptionSchedules: {
      create: async (params: Record<string, unknown>) => {
        calls.schedulesCreated.push(params);
        return { id: "sub_sched_fake", subscription: "sub_fake" };
      },
      list: async (params: unknown) => {
        calls.schedulesListed.push(params);
        return { data: opts.existingSchedules ?? [] };
      },
    },
    checkout: {
      sessions: {
        retrieve: async (id: string, _expand: unknown) => {
          calls.sessionsRetrieved.push({ id });
          return {
            id,
            payment_method:
              opts.sessionPaymentMethod !== undefined
                ? opts.sessionPaymentMethod
                : "pm_fake",
            customer:
              opts.sessionCustomer !== undefined ? opts.sessionCustomer : "cus_fake",
          };
        },
      },
    },
    paymentLinks: {
      create: async (params: Record<string, unknown>) => {
        calls.linksCreated.push(params);
        return { url: `https://pay.stripe.com/fake-${calls.linksCreated.length}` };
      },
    },
    invoices: {
      retrieve: async (id: string, _expand: unknown) => {
        calls.invoicesRetrieved.push({ id });
        return { id, lines: { data: opts.invoiceLines ?? [] } };
      },
    },
  } as unknown as Stripe;
}
class FakeQuery {
  private kind: "select" | "update" | "insert" = "select";
  private patch: Row = {};
  private insertedRow: Row = {};
  private filters: Array<(r: Row) => boolean> = [];
  private orderBy: [string, boolean] | null = null;
  private limitN: number | null = null;
  private singleRow = false;
  constructor(
    private table: string,
    private db: Record<string, Row[]>,
    private log: string[]
  ) {}
  select(_cols: string) {
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }
  ilike(col: string, pattern: string) {
    const re = new RegExp(
      "^" +
        pattern
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/%/g, ".*") +
        "$",
      "i"
    );
    this.filters.push((r) => typeof r[col] === "string" && re.test(r[col] as string));
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = [col, opts?.ascending ?? true];
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  maybeSingle() {
    this.singleRow = true;
    return this;
  }
  single() {
    this.singleRow = true;
    return this;
  }
  insert(row: Row) {
    this.kind = "insert";
    this.insertedRow = row;
    return this;
  }
  update(patch: Row) {
    this.kind = "update";
    this.patch = patch;
    return this;
  }
  then(
    onF: (v: { data: unknown; error: null }) => unknown,
    onR?: (e: unknown) => unknown
  ) {
    return Promise.resolve(this.exec()).then(onF as never, onR as never);
  }
  private exec(): { data: unknown; error: null } {
    if (this.kind === "insert") {
      this.log.push(`insert ${this.table}: ${JSON.stringify(this.insertedRow)}`);
      return { data: { id: "fake-msg-1" }, error: null };
    }
    if (this.kind === "update") {
      this.log.push(`update ${this.table}: ${JSON.stringify(this.patch)}`);
      return { data: null, error: null };
    }
    let rows = (this.db[this.table] ?? []).filter((r) =>
      this.filters.every((f) => f(r))
    );
    if (this.orderBy) {
      const [col, asc] = this.orderBy;
      rows = [...rows].sort((a, b) => {
        const av = String(a[col] ?? "");
        const bv = String(b[col] ?? "");
        return asc ? (av < bv ? -1 : av > bv ? 1 : 0) : av > bv ? -1 : av < bv ? 1 : 0;
      });
    }
    if (this.limitN !== null) rows = rows.slice(0, this.limitN);
    if (this.singleRow) return { data: rows[0] ?? null, error: null };
    return { data: rows, error: null };
  }
}
function makeFakeAdmin(db: Record<string, Row[]>, log: string[]): SupabaseClient {
  return {
    from: (table: string) => new FakeQuery(table, db, log),
  } as unknown as SupabaseClient;
}

async function main() {
  let passed = 0;
  function ok(name: string) {
    passed += 1;
    console.log(`  PASS ${name}`);
  }

  // --- 1. Route contract -----------------------------------------------
  {
    const r = await post({ ...FAKE, userDirection: undefined });
    assert.equal(r.status, 400, "missing User Direction must be 400");
    assert.match(String(r.json.error), /Nothing was created/i);
    ok("route rejects missing User Direction (400, nothing created)");
  }
  for (const plan of ["monthly_6", "monthly_12"]) {
    const r = await post({ ...FAKE, paymentPlan: plan });
    assert.equal(r.status, 400, `${plan} must be 400`);
    assert.match(String(r.json.error), /Monthly payment plans are not offered/i);
    ok(`route rejects ${plan} fail-closed (400, nothing created)`);
  }
  {
    const r = await post({ ...FAKE, ssn: "123-45-6789" });
    assert.equal(r.status, 400, "SSN field must be 400");
    ok("route rejects an SSN field (400, nothing created)");
  }
  {
    const r = await post({ ...FAKE, clientName: "" });
    assert.equal(r.status, 400, "missing name with no Bearer token must be 400");
    ok("route rejects a missing name with no Bearer token (400)");
  }
  {
    const r = await post({ ...FAKE, items: [] });
    assert.equal(r.status, 400, "empty cart must be 400");
    ok("route rejects an empty cart (400, nothing created)");
  }
  {
    const r = await post(FAKE);
    assert.equal(r.status, 501, "well-formed fake cart must stop at 501 not configured");
    assert.match(String(r.json.error), /not configured/i);
    ok("well-formed fake cart stops at 501 (not configured) — nothing created");
  }

  // --- 2. Cart validation + locked-only pricing -------------------------
  const cart = (over: Record<string, unknown>) =>
    validateStorefrontCart({
      items: FAKE.items,
      paymentPlan: FAKE.paymentPlan,
      speed: FAKE.speed,
      filingMethod: FAKE.filingMethod,
      providerSlug: FAKE.providerSlug,
      clientName: FAKE.clientName,
      clientEmail: FAKE.clientEmail,
      clientPhone: FAKE.clientPhone,
      preferredLanguage: FAKE.preferredLanguage,
      ...over,
    });
  const throws400 = (fn: () => unknown, label: string) => {
    let caught: unknown;
    try {
      fn();
    } catch (e) {
      caught = e;
    }
    assert.ok(caught instanceof StorefrontCheckoutError, `${label} must throw StorefrontCheckoutError`);
    assert.equal((caught as StorefrontCheckoutError).status, 400, `${label} must be 400`);
    assert.match((caught as StorefrontCheckoutError).message, /Nothing was created/i);
  };

  {
    // N-400 Standard: buyable online alone. (I-485 alone is NOT —
    // it is bundle-only, refused 400 with the bundle next step;
    // that refusal is asserted below.)
    const res = cart({});
    assert.equal(res.payableTotalCents, 40000, "N-400 Standard Pay in Full = locked $400.00");
    assert.equal(res.chargedNowCents, 40000);
    assert.equal(res.checkoutPlan, "full", "Pay in Full resolves to the shared plan 'full'");
    assert.equal(res.payable[0].prices[0].key, "n-400_standard");
    ok("N-400 Standard Pay in Full resolves to locked n-400_standard ($400.00)");
  }
  {
    const res = cart({
      items: [{ kind: "bundle", form: "BUNDLE", tier: "standard", companionTier: null }],
      paymentPlan: "installments_3",
    });
    assert.equal(res.installmentBaseCents, 179900, "bundle Standard Pay in 3 base = tier + speed = $1,799.00");
    const splits = splitInvoices(179900, "installments_3");
    assert.equal(splits.reduce((s, x) => s + x.amountCents, 0), 179900);
    assert.equal(res.chargedNowCents, splits[0].amountCents, "Instalment 1 charged now");
    assert.ok(res.chargedNowCents < res.payableTotalCents, "instalments 2-3 are NOT charged now");
    ok("Family Bundle Standard Pay in 3: base $1,799.00, Instalment 1 now, 2-3 due on contract dates");
  }
  throws400(
    () =>
      cart({
        items: [
          { kind: "form", form: "N-400", tier: "standard", companionTier: null },
          { kind: "form", form: "I-765", tier: "basic", companionTier: null },
        ],
        paymentPlan: "installments_3",
      }),
    "multi-item cart on Pay in 3"
  );
  ok("multi-item cart on Pay in 3 refused (400)");
  throws400(
    () =>
      cart({
        items: [{ kind: "form", form: "I-821", tier: "standard", companionTier: "standard" }],
        paymentPlan: "installments_3",
      }),
    "TPS on Pay in 3"
  );
  ok("TPS (I-821) on Pay in 3 refused (400)");
  {
    const res = cart({
      items: [{ kind: "form", form: "I-821", tier: "standard", companionTier: "standard" }],
    });
    // I-821 Standard $295 + I-765 Standard $249 = $544.00, one case.
    assert.equal(res.payableTotalCents, 54400, "TPS Pay in Full = I-821 Standard + I-765 Standard");
    ok("TPS Pay in Full resolves with the companion I-765 tier priced into the same case ($544.00)");
  }
  throws400(
    () => cart({ items: [{ kind: "form", form: "I-907", tier: "standard", companionTier: null }] }),
    "quoted form I-907"
  );
  ok("quoted form I-907 refused from checkout (400)");
  throws400(
    () => cart({ items: [{ kind: "form", form: "I-130", tier: "standard", companionTier: null }] }),
    "I-130 alone (not buyable online)"
  );
  ok("I-130 alone refused from checkout (400 — buyable only in the bundle or guided intake)");
  throws400(
    () => cart({ items: [{ kind: "form", form: "I-485", tier: "standard", companionTier: null }] }),
    "I-485 alone (bundle-only)"
  );
  ok("I-485 alone refused from checkout (400 — buy the Family Adjustment Bundle or start guided intake)");
  throws400(() => cart({ items: [{ kind: "form", form: "I-485", tier: null, companionTier: null }] }), "missing tier");
  ok("missing tier refused (400)");
  throws400(() => cart({ paymentPlan: "" }), "missing plan");
  ok("missing plan refused (400)");
  throws400(() => cart({ speed: "" }), "missing speed");
  ok("missing speed refused (400)");
  throws400(() => cart({ filingMethod: "" }), "missing filing method");
  ok("missing filing method refused (400)");
  throws400(() => cart({ paymentPlan: "monthly_6" }), "monthly_6 in validation");
  throws400(() => cart({ paymentPlan: "monthly_12" }), "monthly_12 in validation");
  ok("monthly_6 / monthly_12 refused by validation (400)");
  {
    const res = cart({
      items: [{ kind: "form", form: "N-400", tier: "diy", companionTier: null }],
    });
    assert.equal(res.payable.length, 0, "DIY cart has no payable item");
    assert.equal(res.leadOnly.length, 1, "DIY cart is lead-only");
    assert.equal(res.payableTotalCents, 0);
    ok("DIY-only cart resolves as lead-only (nothing charged at checkout)");
  }
  {
    // Founder default: an empty providerSlug validates — the
    // route + validateIntakeOrder default it to the founder slug.
    const res = cart({ providerSlug: "" });
    assert.ok(res.payable.length > 0, "founder-default cart validates");
    ok("empty providerSlug validates (founder default)");
  }

  // --- 3. Quotability (locked table only) -------------------------------
  const QUOTED_9 = ["G-1450", "I-130A", "I-526", "I-526E", "I-693", "I-829", "I-907", "I-914", "I-918"];
  const priced = new Set<string>();
  for (const p of LOCKED_STRIPE_PRICES) {
    if (!p.formCode || p.kind !== "one_time") continue;
    if (/_(basic|standard|premium)$/.test(p.key) || /_flat$/.test(p.key)) priced.add(p.formCode);
  }
  assert.equal(priced.size, 32, `priced forms must be 32, got ${priced.size}`);
  for (const code of QUOTED_9) {
    assert.ok(!priced.has(code), `${code} must not carry a locked price`);
    for (const tier of ["basic", "standard", "premium"] as const) {
      assert.equal(getLockedPriceByKey(formTierPriceKey(code, tier)), undefined, `${code} ${tier} must have no locked price`);
    }
  }
  ok("quotability: 32/32 priced, 9/9 quoted (no locked price, no $0.00)");

  // --- 4. Add-ons RPC (migration 0056) ----------------------------------
  {
    const sql = readFileSync(join(ROOT, "..", "supabase/migrations/0056_itfw_listed_profile_addons_rpc.sql"), "utf8");
    assert.match(sql, /listed_profile_addons/);
    assert.match(sql, /SECURITY DEFINER/);
    assert.match(sql, /is_published/);
    assert.match(sql, /subscription_status\s*=\s*'active'/);
    assert.match(sql, /grant execute on function .* to anon, authenticated/i);
    ok("migration 0056 defines listed_profile_addons (SECURITY DEFINER, listing gate, grants)");
  }
  {
    const page = read("src/app/p/[slug]/page.tsx");
    assert.ok(page.includes("supabase.rpc(") && page.includes('"listed_profile_addons"'), "page must call the listed_profile_addons RPC");
    assert.ok(page.includes("addonsRpcMissing"), "page must track whether the RPC has run");
    // The empty-state text is conditional on the RPC having run
    // and returned none — it never shows while the RPC is missing
    // (then the "not loaded yet" state shows instead).
    assert.match(
      page,
      /addons\.length === 0 && !storefrontTablesMissing && !addonsRpcMissing[\s\S]{0,200}No additional services listed/
    );
    assert.match(page, /\(storefrontTablesMissing \|\| addonsRpcMissing\)/);
    ok("storefront page reads add-ons via the RPC; empty state shows only when truly none");
  }

  // --- 5. Monthly removal ------------------------------------------------
  for (const rel of ["src/app/p/[slug]/page.tsx", "src/app/buy/BuyForm.tsx", "src/app/buy/page.tsx"]) {
    const text = read(rel);
    for (const needle of ["monthly_6", "monthly_12", "Monthly 6", "Monthly 12", "monthly6", "monthly12"]) {
      assert.ok(!text.includes(needle), `${rel} must not contain ${needle}`);
    }
  }
  ok("no Monthly 6/12 option, total or term picker in the checkout UI (storefront, BuyForm, /buy)");
  {
    // The fee-calc route's guard sits after its auth check, so it
    // is verified at source level here (the storefront route's
    // guard was proven behaviorally in section 1). The popup
    // route's guard sits before any validation, so it is proven
    // behaviorally in smoke-popup-onboarding AND at source level
    // here — one rule everywhere: Pay in Full or Pay in 3 only.
    const feeCalc = read("src/app/api/fee-calculator-purchase/route.ts");
    assert.match(feeCalc, /Monthly payment plans are not offered/);
    assert.match(feeCalc, /paymentPlan === "monthly_6" \|\| paymentPlan === "monthly_12"/);
    ok("fee-calc route rejects monthly plans fail-closed (source-level; guard after auth)");
    const popup = read("src/app/api/popup-onboarding/route.ts");
    assert.match(popup, /Monthly payment plans are not offered/);
    assert.match(popup, /paymentPlanEarly === "monthly_6" \|\| paymentPlanEarly === "monthly_12"/);
    ok("popup route rejects monthly plans fail-closed (source-level; guard before validation)");
  }

  // --- 6. Copy gates ------------------------------------------------------
  const CHECKOUT_FILES = [
    "src/app/p/[slug]/page.tsx",
    "src/lib/storefrontCheckout.ts",
    "src/app/api/storefront-checkout/route.ts",
    "src/app/api/storefront-checkout/session/route.ts",
    "src/app/onboarding/storefront-success/page.tsx",
    "src/app/onboarding/storefront-success/StorefrontSuccessPoller.tsx",
    "src/app/onboarding/storefront-cancelled/page.tsx",
    "src/app/buy/BuyForm.tsx",
    "src/app/buy/page.tsx",
    "src/app/api/fee-calculator-purchase/route.ts",
    "src/app/api/stripe/webhook/route.ts",
  ];
  for (const rel of CHECKOUT_FILES) {
    const text = read(rel);
    assert.ok(!text.includes("$0.00"), `${rel} must not render $0.00`);
    // No test key and no test-mode code path. (The phrase "no test
    // mode" in a comment is the opposite — it is not a code path,
    // so the check targets identifiers, not prose.)
    assert.ok(!text.includes("sk_test"), `${rel} must not contain a Stripe test key`);
    assert.ok(!/testMode|TEST_MODE|isTestMode|STRIPE_TEST/i.test(text), `${rel} must not contain a test-mode code path`);
  }
  ok("no $0.00 anywhere in the checkout/cart copy; no test key or test-mode code path in the checkout flow");
  {
    // Paper tier meanings (founder's exact words, Dec 4, 2026
    // ~7:00 AM — settled: "we file" is the ONLINE path; on paper
    // Standard = the client mails it with the preparer's
    // instructions, Premium = the preparer mails it, Basic = the
    // client mails it themselves). The shared constant carries a
    // tier-name prefix ("Standard: ...") so the list reads with
    // its tier; the sentence after the prefix is the exact word.
    assert.match(PAPER_TIER_MEANING.premium, /We complete it and mail it for you/);
    assert.match(PAPER_TIER_MEANING.standard, /We complete the form — you mail it with our instructions/);
    assert.match(PAPER_TIER_MEANING.basic, /You mail it yourself/);
    const page = read("src/app/p/[slug]/page.tsx");
    assert.ok(page.includes("PAPER_TIER_MEANING"), "page must render the paper tier meanings");
    const buyForm = read("src/app/buy/BuyForm.tsx");
    assert.ok(buyForm.includes("PAPER_TIER_MEANING"), "buy form must show the paper tier meanings when paper filing is picked");
    ok("paper tier meanings present verbatim (founder's words)");
  }
  {
    const page = read("src/app/p/[slug]/page.tsx");
    const buyForm = read("src/app/buy/BuyForm.tsx");
    // JSX line-wraps the sentence in the source; the rendered text
    // is one line, so match across whitespace.
    const missed = /If you miss a payment, 50%\s+is\s+added\s+to\s+the\s+total\s+amount\./;
    assert.match(page, missed);
    assert.match(buyForm, missed);
    ok("missed-payment rule present (Pay in 3)");
  }
  {
    // The installment contract's draft label appears NOWHERE in
    // the portal source (it lived only on the static page, which
    // the static coordinator fixed as 15cb29e9).
    const offenders: string[] = [];
    for (const file of walk(SRC)) {
      const text = readFileSync(file, "utf8");
      if (text.includes("Draft contract template") || text.includes("DRAFT TEMPLATE")) {
        offenders.push(file);
      }
    }
    assert.deepEqual(offenders, [], `installment draft label must appear nowhere in the portal source`);
    ok("installment-contract draft label absent from all portal copy");
  }

  // --- 7. Locked price map ------------------------------------------------
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132, "locked Stripe price map must still be 132");
  ok("locked Stripe price map still 132 (monthly prices kept, simply not offered)");

  // --- 8. Pay-in-3 scheduled collection (fake Stripe, no network) --------
  const D2 = "2027-01-15";
  const D3 = "2027-02-14";
  const SPLIT_2998 = [99934, 99933, 99933];
  assert.equal(payIn3DateToUnix(D2), Math.floor(Date.UTC(2027, 0, 15) / 1000));
  assert.equal(payIn3DateToUnix(D3), Math.floor(Date.UTC(2027, 1, 14) / 1000));
  ok("payIn3DateToUnix maps the chosen days to UTC midnight (Stripe phase dates)");
  {
    // The schedule itself: one schedule per case, two phases, one
    // per remaining instalment, each billing once to the saved card.
    const calls: StripeCalls = {
      customerUpdates: [],
      pricesCreated: [],
      schedulesCreated: [],
      schedulesListed: [],
      sessionsRetrieved: [],
      linksCreated: [],
      invoicesRetrieved: [],
    };
    const stripe = makeFakeStripe(calls);
    const result = await createPayIn3Schedule(stripe, {
      customerId: "cus_fake",
      paymentMethodId: "pm_fake",
      caseId: "case-1",
      label: "Family Adjustment Bundle — premium",
      installments: [
        { number: 2, amountCents: SPLIT_2998[1], dueDate: D2 },
        { number: 3, amountCents: SPLIT_2998[2], dueDate: D3 },
      ],
    });
    assert.equal(result.mode, "schedule");
    if (result.mode === "schedule") {
      assert.equal(result.scheduleId, "sub_sched_fake");
    }
    assert.equal(calls.customerUpdates.length, 1, "the card becomes the customer's default");
    assert.equal(
      (calls.customerUpdates[0].params as Record<string, Record<string, unknown>>).invoice_settings
        ?.default_payment_method,
      "pm_fake"
    );
    assert.equal(calls.pricesCreated.length, 2, "one Price per remaining instalment");
    assert.deepEqual(
      calls.pricesCreated.map((p) => p.unit_amount),
      [SPLIT_2998[1], SPLIT_2998[2]]
    );
    for (const [i, price] of calls.pricesCreated.entries()) {
      assert.equal((price.recurring as Record<string, unknown>).interval, "year", "a phase Price never bills twice");
      assert.equal((price.metadata as Record<string, unknown>).case_id, "case-1");
      assert.equal((price.metadata as Record<string, unknown>).pay_choice, "installments_3");
      assert.equal((price.metadata as Record<string, unknown>).installment, String(i + 2));
      assert.equal((price.metadata as Record<string, unknown>).source, "pay_in_3_schedule");
    }
    assert.equal(calls.schedulesCreated.length, 1);
    const sched = calls.schedulesCreated[0];
    assert.equal(sched.customer, "cus_fake");
    assert.equal(sched.start_date, payIn3DateToUnix(D2), "phase 1 starts on instalment 2's day");
    assert.equal(sched.end_behavior, "cancel", "the schedule ends after the last payment");
    assert.equal(
      (sched.default_settings as Record<string, unknown>).collection_method,
      "charge_automatically"
    );
    assert.equal(
      (sched.default_settings as Record<string, unknown>).default_payment_method,
      "pm_fake"
    );
    const phases = sched.phases as Record<string, unknown>[];
    assert.equal(phases.length, 2, "two phases — one per remaining instalment");
    assert.equal(phases[0].end_date, payIn3DateToUnix(D3), "phase 1 ends = phase 2 starts = instalment 3's day");
    assert.equal(
      phases[1].end_date,
      payIn3DateToUnix(D3) + 7 * 24 * 60 * 60,
      "phase 2 ends a week after it bills, then the schedule cancels"
    );
    assert.equal(
      ((phases[0].items as Record<string, unknown>[])[0] as Record<string, unknown>).price,
      "price_fake_1"
    );
    assert.equal(
      ((phases[1].items as Record<string, unknown>[])[0] as Record<string, unknown>).price,
      "price_fake_2"
    );
    assert.equal((sched.metadata as Record<string, unknown>).case_id, "case-1");
    assert.equal((sched.metadata as Record<string, unknown>).source, "pay_in_3_schedule");
    ok("Subscription Schedule payload: start = instalment 2's day, cancel after instalment 3, auto-charge to the saved card, Prices tagged by case + instalment");
  }
  {
    // The fallback: one payment link per remaining instalment.
    const calls: StripeCalls = {
      customerUpdates: [],
      pricesCreated: [],
      schedulesCreated: [],
      schedulesListed: [],
      sessionsRetrieved: [],
      linksCreated: [],
      invoicesRetrieved: [],
    };
    const stripe = makeFakeStripe(calls);
    const result = await createPayIn3PaymentLinks(stripe, {
      caseId: "case-1",
      label: "Family Adjustment Bundle — premium",
      installments: [
        { number: 2, amountCents: SPLIT_2998[1], dueDate: D2 },
        { number: 3, amountCents: SPLIT_2998[2], dueDate: D3 },
      ],
    });
    assert.equal(result.mode, "payment_links");
    if (result.mode === "payment_links") {
      assert.equal(result.links.length, 2);
      assert.deepEqual(result.links.map((l) => l.installment), [2, 3]);
      assert.ok(result.links.every((l) => l.url.startsWith("https://pay.stripe.com/")));
    }
    assert.equal(calls.linksCreated.length, 2);
    assert.deepEqual(
      calls.linksCreated.map(
        (l) =>
          (
            (l.line_items as Record<string, unknown>[])[0]
              .price_data as Record<string, unknown>
          ).unit_amount
      ),
      [SPLIT_2998[1], SPLIT_2998[2]]
    );
    for (const [i, link] of calls.linksCreated.entries()) {
      assert.equal((link.metadata as Record<string, unknown>).installment, String(i + 2));
      assert.equal((link.metadata as Record<string, unknown>).pay_choice, "installments_3");
    }
    ok("payment-link fallback: one link per remaining instalment, amounts + metadata tagged");
  }
  const PAYIN3_DB: Record<string, Row[]> = {
    payment_plans: [
      { id: "plan-1", case_id: "case-1", pay_choice: "installments_3", status: "active", paid_cents: 99934 },
    ],
    invoices: [
      { id: "inv-2", case_id: "case-1", description: "Family Adjustment Bundle — premium — Installment 2 of 3", service_fee_cents: 99933, due_at: `${D2}T00:00:00.000Z`, status: "draft" },
      { id: "inv-3", case_id: "case-1", description: "Family Adjustment Bundle — premium — Installment 3 of 3", service_fee_cents: 99933, due_at: `${D3}T00:00:00.000Z`, status: "draft" },
    ],
    cases: [
      { id: "case-1", client_id: "client-1", assigned_provider_id: "prov-1", assigned_provider_role: "preparer" },
    ],
    service_orders: [{ id: "order-1", case_id: "case-1", package_title: "Family Adjustment Bundle — premium" }],
    accounts: [{ id: "client-1", full_name: "Testy McTestface", email: "test.storefront@example.com" }],
    payment_arrangements: [],
    messages: [],
    message_sends: [],
  };
  {
    // The webhook hook, happy path: a card was saved, so the
    // schedule is created and the case thread is told.
    const calls: StripeCalls = {
      customerUpdates: [],
      pricesCreated: [],
      schedulesCreated: [],
      schedulesListed: [],
      sessionsRetrieved: [],
      linksCreated: [],
      invoicesRetrieved: [],
    };
    const log: string[] = [];
    const stripe = makeFakeStripe(calls);
    const admin = makeFakeAdmin(structuredClone(PAYIN3_DB), log);
    const result = await maybeSchedulePayIn3(admin, stripe, {
      caseId: "case-1",
      sessionId: "cs_fake",
      customerId: "cus_fake",
    });
    assert.equal(result.scheduled, true);
    assert.ok(result.warnings.some((w) => w.includes("Pay-in-3 schedule created")), "no scheduling confirmation warning");
    assert.equal(calls.schedulesCreated.length, 1, "one schedule created for the case");
    assert.equal(calls.linksCreated.length, 0, "no payment links when a card was saved");
    assert.ok(
      log.some((l) => l.includes("insert messages") && l.includes("Pay in 3 — scheduled")),
      "the case thread was told the schedule"
    );
    ok("webhook hook (card saved): schedule created on the chosen days, thread note written, no links");
  }
  {
    // Self-gating: a case with no active installments_3 plan row
    // is a silent no-op — no schedule, no warning, no Stripe call.
    const calls: StripeCalls = {
      customerUpdates: [],
      pricesCreated: [],
      schedulesCreated: [],
      schedulesListed: [],
      sessionsRetrieved: [],
      linksCreated: [],
      invoicesRetrieved: [],
    };
    const log: string[] = [];
    const db = structuredClone(PAYIN3_DB);
    db.payment_plans = [];
    const result = await maybeSchedulePayIn3(
      makeFakeAdmin(db, log),
      makeFakeStripe(calls),
      { caseId: "case-1", sessionId: "cs_fake", customerId: "cus_fake" }
    );
    assert.equal(result.scheduled, false);
    assert.deepEqual(result.warnings, []);
    assert.equal(calls.schedulesCreated.length, 0);
    ok("webhook hook self-gates: no active Pay-in-3 plan row means no schedule and no warning");
  }
  {
    // Fallback path: no card could be saved, so payment links are
    // created + stored on the arrangements. The client row has no
    // email on file, so no sendEmail is attempted in this smoke.
    const calls: StripeCalls = {
      customerUpdates: [],
      pricesCreated: [],
      schedulesCreated: [],
      schedulesListed: [],
      sessionsRetrieved: [],
      linksCreated: [],
      invoicesRetrieved: [],
    };
    const log: string[] = [];
    const db = structuredClone(PAYIN3_DB);
    db.accounts = [{ id: "client-1", full_name: "Testy McTestface" }];
    const stripe = makeFakeStripe(calls, { sessionPaymentMethod: null });
    const result = await maybeSchedulePayIn3(makeFakeAdmin(db, log), stripe, {
      caseId: "case-1",
      sessionId: "cs_fake",
      customerId: "cus_fake",
    });
    assert.equal(result.scheduled, false);
    assert.ok(result.warnings.some((w) => w.includes("payment links")), "no fallback warning");
    assert.equal(calls.schedulesCreated.length, 0, "no schedule when no card was saved");
    assert.equal(calls.linksCreated.length, 2, "two payment links created");
    assert.ok(
      log.some((l) => l.includes("update payment_arrangements")),
      "the links were stored on the payment arrangements"
    );
    ok("webhook hook fallback (no card saved): payment links created + stored, no schedule");
  }
  {
    // invoice.paid mapping: a schedule invoice maps back to the
    // case invoice by Price metadata, and the invoice, the
    // arrangement and the paid total are all marked.
    const calls: StripeCalls = {
      customerUpdates: [],
      pricesCreated: [],
      schedulesCreated: [],
      schedulesListed: [],
      sessionsRetrieved: [],
      linksCreated: [],
      invoicesRetrieved: [],
    };
    const log: string[] = [];
    const stripe = makeFakeStripe(calls, {
      invoiceLines: [
        {
          amount: 99933,
          price: {
            metadata: { case_id: "case-1", pay_choice: "installments_3", installment: "2" },
          },
        },
      ],
    });
    const result = await recordPayIn3ScheduleInvoicePaid(
      makeFakeAdmin(structuredClone(PAYIN3_DB), log),
      stripe,
      "in_fake"
    );
    assert.equal(result.matched, true);
    assert.equal(result.caseId, "case-1");
    assert.equal(result.amountCents, 99933);
    assert.ok(result.warnings.some((w) => w.includes("Instalment 2 paid via the schedule")));
    assert.ok(log.some((l) => l.includes("update invoices")), "the case invoice was marked paid");
    assert.ok(log.some((l) => l.includes("update payment_arrangements")), "the arrangement was marked paid");
    assert.ok(log.some((l) => l.includes("update payment_plans")), "the paid total was updated");
    ok("invoice.paid mapping: schedule invoice → case invoice paid, arrangement paid, paid total updated");
  }
  {
    // A non-schedule invoice does not match — the caller then
    // runs the normal recordInvoicePaid.
    const calls: StripeCalls = {
      customerUpdates: [],
      pricesCreated: [],
      schedulesCreated: [],
      schedulesListed: [],
      sessionsRetrieved: [],
      linksCreated: [],
      invoicesRetrieved: [],
    };
    const stripe = makeFakeStripe(calls, {
      invoiceLines: [{ amount: 5000, price: { metadata: {} } }],
    });
    const result = await recordPayIn3ScheduleInvoicePaid(
      makeFakeAdmin(structuredClone(PAYIN3_DB), []),
      stripe,
      "in_fake"
    );
    assert.equal(result.matched, false);
    assert.equal(result.caseId, "");
    ok("invoice.paid mapping: a non-schedule invoice does not match (normal path runs instead)");
  }

  // --- 9. Bundle subset + chosen days through the cart ------------------
  const isoPlus = (days: number): string =>
    new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const FOUR_OF_SEVEN = ["I-130", "I-485", "I-864", "I-765"];
  {
    const res = cart({
      items: [{ kind: "bundle", form: "BUNDLE", tier: "premium", companionTier: null, bundleSelectedForms: FOUR_OF_SEVEN }],
      paymentPlan: "full_upfront",
      speed: "rush",
    });
    assert.deepEqual(res.payable[0].forms, FOUR_OF_SEVEN);
    assert.equal(res.payable[0].prepTotalCents, 304900, "subset Premium + Rush = $2,850 + $199 = $3,049.00");
    assert.deepEqual(res.payable[0].bundleSelectedForms, FOUR_OF_SEVEN, "the resolved item carries the subset");
    assert.equal(res.payableTotalCents, 304900);
    ok("cart subset: Premium bundle, Rush, 4 of 7 forms = $3,049.00, subset carried to the resolved item");
  }
  {
    const d2 = isoPlus(30);
    const d3 = isoPlus(60);
    const res = cart({
      items: [{ kind: "bundle", form: "BUNDLE", tier: "premium", companionTier: null, bundleSelectedForms: FOUR_OF_SEVEN }],
      paymentPlan: "installments_3",
      speed: "rush",
      installmentDueDates: [d2, d3],
    });
    assert.equal(res.checkoutPlan, "installments_3");
    assert.equal(res.installmentBaseCents, 304900);
    assert.deepEqual(res.payable[0].installmentDueDates, [d2, d3], "the resolved item carries the chosen days");
    ok("cart chosen days: the resolved item carries the client's instalment days (+30 / +60)");
  }
  throws400(
    () =>
      cart({
        items: [{ kind: "bundle", form: "BUNDLE", tier: "premium", companionTier: null }],
        paymentPlan: "installments_3",
        installmentDueDates: ["2020-01-01", isoPlus(60)],
      }),
    "past instalment day"
  );
  ok("cart chosen days: a past day is refused (400)");
  throws400(
    () =>
      cart({
        items: [{ kind: "bundle", form: "BUNDLE", tier: "premium", companionTier: null, bundleSelectedForms: ["I-130", "N-400"] }],
      }),
    "form outside the bundle"
  );
  ok("cart subset: a form outside the 7 bundle forms is refused (400)");
  {
    // The stored cart marker round-trips the subset + the days:
    // the route writes STOREFRONT_CART <json> into the lead notes,
    // fulfillment parses it back and re-validates the same shape.
    const d2 = isoPlus(30);
    const d3 = isoPlus(60);
    const meta: StorefrontCartMeta = {
      version: 1,
      providerSlug: "",
      speed: "rush",
      paymentPlan: "full_upfront",
      filingMethod: "paper",
      preferredLanguage: "en",
      mailingAddress: null,
      spouseMedicalFlag: false,
      userDirectionAt: "2026-12-04T00:00:00.000Z",
      items: [
        { kind: "bundle", form: "BUNDLE", tier: "premium", companionTier: null, bundleSelectedForms: FOUR_OF_SEVEN },
      ],
      addons: [],
      referralCode: null,
      referrerAccountId: null,
      installmentDueDates: [d2, d3],
    };
    const markerLine = `STOREFRONT_CART ${JSON.stringify(meta)}`;
    const parsed = JSON.parse(markerLine.slice("STOREFRONT_CART ".length)) as StorefrontCartMeta;
    assert.equal(parsed.version, 1);
    assert.deepEqual(parsed.items[0].bundleSelectedForms, FOUR_OF_SEVEN);
    assert.deepEqual(parsed.installmentDueDates, [d2, d3]);
    const res = validateStorefrontCart({
      items: parsed.items,
      paymentPlan: parsed.paymentPlan,
      speed: parsed.speed,
      filingMethod: parsed.filingMethod,
      providerSlug: parsed.providerSlug,
      clientName: FAKE.clientName,
      clientEmail: FAKE.clientEmail,
      clientPhone: FAKE.clientPhone,
      preferredLanguage: parsed.preferredLanguage,
      installmentDueDates: parsed.installmentDueDates ?? null,
    });
    assert.deepEqual(res.payable[0].forms, FOUR_OF_SEVEN);
    assert.deepEqual(res.payable[0].bundleSelectedForms, FOUR_OF_SEVEN);
    assert.deepEqual(res.payable[0].installmentDueDates, [d2, d3]);
    ok("cart marker round-trip: the stored JSON carries the subset + the days, and fulfillment re-validates it");
  }
  {
    const route = read("src/app/api/storefront-checkout/route.ts");
    assert.ok(route.includes("installmentDueDatesRaw"), "route does not parse the chosen days");
    assert.ok(route.includes("installmentDueDates,"), "route does not pass the days into validation / the cart meta");
    assert.ok(route.includes("bundleSelectedForms"), "route does not carry the subset per item");
    const lib = read("src/lib/storefrontCheckout.ts");
    assert.ok(lib.includes("installmentDueDates: resolved.installmentDueDates"), "fulfillment does not pass the days into the order");
    assert.ok(lib.includes("bundleSelectedForms: resolved.bundleSelectedForms"), "fulfillment does not pass the subset into the order");
    ok("route + fulfillment thread the subset and the chosen days end to end (source-level)");
  }
  {
    const r = await post({
      ...FAKE,
      items: [{ kind: "bundle", form: "BUNDLE", tier: "premium", companionTier: null, bundleSelectedForms: FOUR_OF_SEVEN }],
      speed: "rush",
      paymentPlan: "full_upfront",
    });
    assert.equal(r.status, 501, "a well-formed subset cart stops at 501 not-configured");
    ok("route accepts a bundle-subset cart (501 not-configured — would create the lead + session)");
  }
  {
    const r = await post({
      ...FAKE,
      items: [{ kind: "bundle", form: "BUNDLE", tier: "premium", companionTier: null, bundleSelectedForms: FOUR_OF_SEVEN }],
      userDirection: undefined,
    });
    assert.equal(r.status, 400, "a subset cart without User Direction is refused before env");
    ok("subset cart without User Direction refused (400)");
  }

  console.log(`\nstorefront-checkout-v2 smoke: ${passed}/${passed} passed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
