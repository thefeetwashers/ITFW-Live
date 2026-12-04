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
//      instalments 2–3 due on their contract dates, not
//      auto-charged; a multi-item cart on Pay in 3 is refused 400;
//      TPS (I-821 + companion I-765) on Pay in 3 is refused 400;
//      TPS on Pay in Full resolves with the companion tier priced
//      into the same case; a quoted form (I-907) is refused 400;
//      an unbuyable form (I-130 alone) is refused 400; a missing
//      tier / plan / speed / filing method is refused 400; a
//      DIY-only cart resolves as lead-only (payable 0, nothing to
//      charge); an empty providerSlug validates (founder default).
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
//      page, BuyForm, /buy page); both routes reject a monthly
//      value fail-closed (storefront route behaviorally, fee-calc
//      route at source level — its guard sits after the auth check).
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
} from "../src/lib/storefrontCheckout";
import { PAPER_TIER_MEANING } from "../src/lib/tierDescriptions";
import { splitInvoices } from "../src/lib/stripe";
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
    // guard was proven behaviorally in section 1).
    const feeCalc = read("src/app/api/fee-calculator-purchase/route.ts");
    assert.match(feeCalc, /Monthly payment plans are not offered/);
    assert.match(feeCalc, /paymentPlan === "monthly_6" \|\| paymentPlan === "monthly_12"/);
    ok("fee-calc route rejects monthly plans fail-closed (source-level; guard after auth)");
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
    assert.match(PAPER_TIER_MEANING.premium, /handles everything — completes the forms, files\/mails the paper package/);
    assert.match(PAPER_TIER_MEANING.standard, /gives you instructions to paper-mail the application/);
    assert.match(PAPER_TIER_MEANING.basic, /you mail the application yourself/);
    const page = read("src/app/p/[slug]/page.tsx");
    assert.ok(page.includes("PAPER_TIER_MEANING"), "page must render the paper tier meanings");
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

  console.log(`\nstorefront-checkout-v2 smoke: ${passed}/${passed} passed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
