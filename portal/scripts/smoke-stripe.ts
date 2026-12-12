// Code-level smoke test for the Stripe wiring — run with:
//   npx -y tsx scripts/smoke-stripe.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only. No Stripe network call ever succeeds here: the key used
// is FAKE, so every real Stripe call fails with 401 / network error
// and is asserted as a 502 from the route. Nothing is charged, no
// customer/subscription is created, no real key is used.)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  LOCKED_STRIPE_PRICE_COUNT,
  LOCKED_PRICE_BY_KEY,
  getLockedPriceById,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";
import { applyMonthlyStop } from "../src/lib/stripeClient";
import { buildInvoiceCheckoutParams } from "../src/lib/invoiceCheckout";
import { buildPayEarlyCheckoutParams } from "../src/lib/payIn3EarlyPayoff";
import { POST as checkoutPost, GET as checkoutGet } from "../src/app/api/checkout/route";
import { POST as webhookPost } from "../src/app/api/stripe/webhook/route";

process.env.STRIPE_SECRET_KEY = "";
process.env.STRIPE_WEBHOOK_SECRET = "";

async function main() {
const VAWA_NOT_OFFERED_MESSAGE =
  "There is no flat VAWA price — VAWA is priced by the forms you select, starting at $250. Start from the VAWA bundle page: /app/bundles/humanitarian-vawa. No checkout session was created and nothing was charged.";
let passed = 0;
function ok(name: string, cond: boolean) {
  assert.equal(cond, true, name);
  passed += 1;
  console.log(`  PASS ${name}`);
}

// 1) Locked price map: 59 Prices (flat model, Dec 10, 2026; method
// ladder Dec 11, 2026 — Prepared For You $450 added), all
// real-looking, no duplicates. Tier prices, bundle-monthly prices,
// the $9.80/$98 member prices, the $99/$399 review prices and the
// $399 RFE prices are RETIRED from the map — checkout rejects them.
// The original Nov 24 batch IDs start with price_1Uf; the Prices
// created Dec 10, 2026 for the flat model start with price_1Ul.
// Both batches live on the same account, so every ID must carry the
// account fragment Pfd9SRUcvh — that, not the batch prefix, is the
// invariant.
console.log("price map");
ok("LOCKED_STRIPE_PRICE_COUNT is 59", LOCKED_STRIPE_PRICE_COUNT === 59);
const ids = Object.values(LOCKED_PRICE_BY_KEY).map((p) => p.priceId);
ok("every Price ID is on the immigration account (Pfd9SRUcvh)", ids.every((id) => id.startsWith("price_1U") && id.includes("Pfd9SRUcvh")));
ok("no duplicate Price IDs", new Set(ids).size === ids.length);
ok(
  "Prepared With You shared price is $250 with the Dec 10 price-book ID",
  getLockedPriceByKey("we_file_it_form")?.priceId === "price_1Ul9khPfd9SRUcvhFq9MLk9V" &&
    getLockedPriceByKey("we_file_it_form")?.amountCents === 25000 &&
    getLockedPriceByKey("we_file_it_form")?.label === "Prepared With You — Per Form"
);
ok(
  "Prepared For You shared price is $450 with the Dec 11 price-book ID",
  getLockedPriceByKey("prepared_for_you_form")?.priceId === "price_1UlYQgPfd9SRUcvh458C6RyH" &&
    getLockedPriceByKey("prepared_for_you_form")?.amountCents === 45000
);
ok(
  "Rush is the NEW $199 price, not the old Speed price",
  getLockedPriceByKey("speed_rush")?.priceId === "price_1Ul9tRPfd9SRUcvh1Kn9INMT" &&
    getLockedPriceById("price_1UfSHTPfd9SRUcvhYC3naZZh") === undefined
);
ok(
  "membership is $10/mo and $100/yr",
  getLockedPriceByKey("member_monthly")?.amountCents === 1000 &&
    getLockedPriceByKey("member_yearly")?.amountCents === 10000
);
ok(
  "review is $150 / bundle $499",
  getLockedPriceByKey("review_form")?.amountCents === 15000 &&
    getLockedPriceByKey("review_bundle")?.amountCents === 49900
);
ok(
  "Guided DIY is wired but NOT offered at launch",
  getLockedPriceByKey("guided_diy_form")?.amountCents === 7500 &&
    getLockedPriceByKey("guided_diy_form")?.offered === false
);
ok(
  "VAWA flat $750 Price stays in the map but is NOT offered — VAWA is priced by selection only (Dec 12, 2026)",
  getLockedPriceByKey("bundle_humanitarian_vawa")?.priceId === "price_1UlAy2Pfd9SRUcvh4mUYd2Tl" &&
    getLockedPriceByKey("bundle_humanitarian_vawa")?.amountCents === 75000 &&
    getLockedPriceByKey("bundle_humanitarian_vawa")?.offered === false &&
    getLockedPriceByKey("bundle_humanitarian_vawa")?.notOfferedMessage === VAWA_NOT_OFFERED_MESSAGE &&
    getLockedPriceById("price_1UlAy2Pfd9SRUcvh4mUYd2Tl")?.key === "bundle_humanitarian_vawa"
);
ok(
  "retired keys are gone from the map",
  ["bundle_monthly_basic_6", "bundle_standard", "bundle_premium", "review_human", "rfe_basic"].every(
    (k) => getLockedPriceByKey(k) === undefined
  )
);
ok("unknown key returns undefined", getLockedPriceByKey("nope_not_real") === undefined);
ok("unknown Price ID returns undefined", getLockedPriceById("price_1UfNOTREAL") === undefined);

// 2) Checkout without a key → 501.
console.log("checkout — missing key");
{
  const res = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfROkPfd9SRUcvhACVlMQdq" }),
    })
  );
  ok("missing key returns 501", res.status === 501);
  const data = (await res.json()) as { error?: string };
  ok("501 message names STRIPE_SECRET_KEY", (data.error ?? "").includes("STRIPE_SECRET_KEY"));
}

// 3) Checkout with a FAKE key: unknown Price ID → 400 (rejected before any Stripe call).
console.log("checkout — fake key, unknown Price ID");
process.env.STRIPE_SECRET_KEY = "sk_test_FAKE_000000000000000000000000";
{
  const res = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfNOTREAL" }),
    })
  );
  ok("unknown Price ID returns 400", res.status === 400);
  const data = (await res.json()) as { error?: string };
  ok("400 message says a locked Price is required", (data.error ?? "").includes("locked Price"));
}

// 4) Checkout with a FAKE key: locked one-time Price → 502 (reaches Stripe, fake key rejected).
// (Dec 12, 2026 — the state geo-gate: this Price is a bundle, a
// PREPARER service, so the request now carries the client's stated
// state like every real buy surface sends. FL is Tier 1 — the gate
// proceeds and the Stripe plumbing below is exercised unchanged.)
console.log("checkout — fake key, locked Price");
{
  const res = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfROkPfd9SRUcvhACVlMQdq", plan: "full", clientState: "FL" }),
    })
  );
  ok("locked Price with fake key returns 502 (Stripe call attempted, rejected)", res.status === 502);
}

// 5) Checkout with a FAKE key: flat-model plan rules.
// Single forms: Pay in Full or Pay in 3. Bundles: Pay in Full ONLY.
// Monthly plans and not-offered prices are rejected (400) before any
// Stripe call.
console.log("checkout — flat-model plan rules");
{
  const res = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1Ul9khPfd9SRUcvhFq9MLk9V", plan: "installments_3", clientState: "FL" }),
    })
  );
  ok("Pay in 3 on a single form passes validation (502 with fake key)", res.status === 502);
  const res2 = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfROkPfd9SRUcvhACVlMQdq", plan: "installments_3" }),
    })
  );
  ok("Pay in 3 on a BUNDLE is rejected — bundles are Pay in Full only (400)", res2.status === 400);
  const res3 = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1Ul9khPfd9SRUcvhFq9MLk9V", plan: "monthly_6" }),
    })
  );
  ok("a monthly plan is rejected — retired from sale (400)", res3.status === 400);
  const res4 = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1Ul9yQPfd9SRUcvhTbcJ7vlf", plan: "full" }),
    })
  );
  ok("Guided DIY is rejected — wired but not offered at launch (400)", res4.status === 400);
}

// 5b) The VAWA hole (closed Dec 12, 2026, founder approved): the
// legacy flat $750 VAWA Price (bundle_humanitarian_vawa) is offered
// on NO page and the bundle selector never charges it — VAWA prices
// by selection only (I-360 core $250 + Stage 2 forms $250 each).
// But the generic checkout resolves ANY locked map entry, so the
// entry now carries `offered: false` and every crafted shape —
// priceKey, Price ID, or the Price riding inside an items[] cart,
// all at Pay in Full — must be refused 400 BEFORE any Stripe call.
// The refusal itself must tell the truth (founder, Dec 12, 2026):
// VAWA IS offered — priced by selection from $250 — so the entry
// carries its own refusal message and the generic "is not offered
// yet" sentence must never be returned for it. All three shapes
// assert the EXACT override message.
console.log("checkout — VAWA flat $750 hole closed in every shape");
{
  const post = (body: unknown) =>
    checkoutPost(
      new Request("http://localhost/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    );
  const resKey = await post({ priceKey: "bundle_humanitarian_vawa", plan: "full" });
  ok("VAWA by priceKey is rejected — no flat VAWA price exists (400)", resKey.status === 400);
  const dataKey = (await resKey.json()) as { error?: string };
  ok(
    "priceKey refusal is the exact truthful VAWA message",
    dataKey.error === VAWA_NOT_OFFERED_MESSAGE
  );
  const resId = await post({ priceId: "price_1UlAy2Pfd9SRUcvh4mUYd2Tl", plan: "full" });
  ok("VAWA by Price ID is rejected — no flat VAWA price exists (400)", resId.status === 400);
  const dataId = (await resId.json()) as { error?: string };
  ok(
    "Price ID refusal is the exact truthful VAWA message",
    dataId.error === VAWA_NOT_OFFERED_MESSAGE
  );
  const resItems = await post({
    items: [{ priceId: "price_1UlAy2Pfd9SRUcvh4mUYd2Tl" }],
    plan: "full",
  });
  ok("VAWA inside an items[] cart is rejected — no flat VAWA price exists (400)", resItems.status === 400);
  const dataItems = (await resItems.json()) as { error?: string };
  ok(
    "items[] refusal is the exact truthful VAWA message",
    dataItems.error === VAWA_NOT_OFFERED_MESSAGE
  );
}

// 6) Webhook without a secret → 501; with a bad signature → 400.
console.log("webhook — missing secret / bad signature");
{
  const res = await webhookPost(new Request("http://localhost/api/stripe/webhook", { method: "POST", body: "{}" }));
  ok("missing webhook secret returns 501", res.status === 501);
}
process.env.STRIPE_WEBHOOK_SECRET = "whsec_FAKE_000000000000000000000000";
{
  const res = await webhookPost(
    new Request("http://localhost/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "t=1,v1=deadbeef" },
      body: "{}",
    })
  );
  ok("bad signature returns 400", res.status === 400);
  const data = (await res.json()) as { error?: string };
  ok("400 message says signature verification failed", (data.error ?? "").includes("signature verification failed"));
}

// 7) Monthly stop: fake Stripe client records the schedule params.
// `iterations` was removed in the 2026-02-25 API version (stripe-node
// 20.4.1); the replacement is `duration: {interval: "month",
// interval_count: cycles}` — equal to the old iterations count for
// the monthly-billed bundle plans this is ever called with.
console.log("monthly stop — Subscription Schedule duration");
{
  const calls: unknown[] = [];
  const fake = {
    subscriptions: {
      retrieve: async () => ({
        items: { data: [{ price: { id: "price_1UfSJfPfd9SRUcvhrjImjfrS" }, quantity: 1 }] },
        current_period_end: 1790000000,
        customer: "cus_fake",
      }),
    },
    subscriptionSchedules: {
      create: async () => ({ id: "sub_sched_fake" }),
      update: async (_id: string, params: unknown) => {
        calls.push(params);
        return { id: "sub_sched_fake" };
      },
    },
  } as never;
  const r6 = await applyMonthlyStop("sub_fake", 6, fake);
  ok("6-cycle stop returns a schedule id", !("error" in r6) && r6.scheduleId === "sub_sched_fake");
  const p6 = calls[0] as { phases?: { duration?: { interval?: string; interval_count?: number }; end_date?: number }[]; end_behavior?: string };
  ok("6-cycle schedule has duration 6 months", p6.phases?.[0]?.duration?.interval === "month" && p6.phases?.[0]?.duration?.interval_count === 6);
  ok("6-cycle schedule sets no end_date", p6.phases?.[0]?.end_date === undefined);
  ok("6-cycle schedule end_behavior is cancel", p6.end_behavior === "cancel");
  const r12 = await applyMonthlyStop("sub_fake", 12, fake);
  ok("12-cycle stop returns a schedule id", !("error" in r12));
  const p12 = calls[1] as { phases?: { duration?: { interval?: string; interval_count?: number } }[] };
  ok("12-cycle schedule has duration 12 months", p12.phases?.[0]?.duration?.interval === "month" && p12.phases?.[0]?.duration?.interval_count === 12);
}

// 8) Live Stripe status (Dec 3, 2026 — Item 5 fix): GET /api/checkout
// reports ONLY a boolean — the registration page (CheckoutSummary)
// reads it on mount instead of hardcoding "returns 501". No key
// material ever appears in the response.
console.log("checkout status — GET returns a boolean only");
{
  // Fake key is still set from §3–§5 above, so status is true here.
  const resTrue = await checkoutGet();
  ok("GET with a key set returns 200", resTrue.status === 200);
  const dataTrue = (await resTrue.json()) as { stripeConfigured?: unknown };
  ok("GET with a key set reports stripeConfigured true", dataTrue.stripeConfigured === true);
  ok(
    "GET response carries no key material",
    !JSON.stringify(dataTrue).includes("sk_test_FAKE") && !JSON.stringify(dataTrue).includes("STRIPE_SECRET_KEY")
  );
  process.env.STRIPE_SECRET_KEY = "";
  const resFalse = await checkoutGet();
  ok("GET with no key returns 200", resFalse.status === 200);
  const dataFalse = (await resFalse.json()) as { stripeConfigured?: unknown };
  ok("GET with no key reports stripeConfigured false", dataFalse.stripeConfigured === false);
  ok(
    "GET false response carries no key material either",
    !JSON.stringify(dataFalse).includes("sk_")
  );
}

// 9) CheckoutSummary reads the live status (source check — the page
// must never again hardcode the 501 claim).
console.log("CheckoutSummary — live status read, no hardcoded 501 claim");
{
  const summary = readFileSync(
    new URL("../src/components/onboarding/CheckoutSummary.tsx", import.meta.url),
    "utf8"
  );
  ok(
    "CheckoutSummary fetches the live checkout status",
    summary.includes('fetch(apiUrl("/api/checkout")') ||
      summary.includes('fetch("/api/checkout")')
  );
  ok("CheckoutSummary shows the connected state", summary.includes("Stripe checkout is connected"));
  ok(
    "CheckoutSummary no longer hardcodes the old 501 claim",
    !summary.includes("is not set in Vercel / .env.local yet, so checkout returns 501")
  );
  ok("CheckoutSummary has no CHECKOUT_MESSAGE constant left", !summary.includes("CHECKOUT_MESSAGE"));
}

// 10) Payment methods — NO card-only pin (Dec 12, 2026; founder
// delegated the setup: "let the payment your ways and easy for
// client, you decide the set up"). The expert setup is ONE door —
// Stripe Checkout on the immigration account — presenting every
// method the account enables in the Stripe Dashboard (cards,
// Link, Apple Pay, Google Pay, Cash App Pay, ACH bank debit).
// Checkout does that ONLY when the session params OMIT
// `payment_method_types`: pinning it (e.g. ["card"]) would hide
// every other method no matter what the Dashboard enables. No
// session builder in the portal may pin it, and no off-Stripe
// manual method (Zelle handle, manual Cash App) may be added —
// order opening, the signed agreement and the tracker all key
// off Stripe-confirmed payment. Proven two ways:
//   (a) the two PURE params builders are called with fixtures and
//       their returned params objects are asserted directly —
//       no pin, mode "payment", USD, and the exact server-side
//       total as the single line item;
//   (b) checkoutSession.ts builds its params inline behind the
//       route, so each `checkout.sessions.create` params block is
//       extracted (brace-matched) and asserted pin-free, and the
//       whole session surface is asserted to name the key nowhere.
console.log("payment methods — no card-only pin anywhere");
{
  const invoiceParams = buildInvoiceCheckoutParams(
    {
      id: "inv_fixture",
      case_id: "case_fixture",
      client_id: "acct_fixture",
      provider_id: null,
      description: "Fixture invoice",
      service_fee_cents: 25000,
      uscis_fee_cents: 0,
      status: "open",
    },
    "https://immigration.niptei.com/app"
  );
  ok(
    "invoice checkout params carry no payment_method_types pin (automatic payment methods)",
    !("payment_method_types" in invoiceParams)
  );
  ok("invoice checkout params are mode payment", invoiceParams.mode === "payment");
  const invItem = invoiceParams.line_items?.[0] as
    | { price_data?: { currency?: string; unit_amount?: number }; quantity?: number }
    | undefined;
  ok(
    "invoice checkout builds one line item at the exact invoice total in USD",
    invItem?.price_data?.currency === "usd" &&
      invItem?.price_data?.unit_amount === 25000 &&
      invItem?.quantity === 1
  );

  const earlyParams = buildPayEarlyCheckoutParams({
    caseId: "case_fixture",
    accountId: "acct_fixture",
    customerEmail: null,
    instalments: [
      { number: 2, invoiceId: "inv_2", amountCents: 33300, dueDate: "2027-01-15" },
      { number: 3, invoiceId: "inv_3", amountCents: 33300, dueDate: "2027-02-15" },
    ],
    totalCents: 66600,
    appUrl: "https://immigration.niptei.com/app",
  });
  ok(
    "pay-early checkout params carry no payment_method_types pin (automatic payment methods)",
    !("payment_method_types" in earlyParams)
  );
  ok("pay-early checkout params are mode payment", earlyParams.mode === "payment");
  const earlyItem = earlyParams.line_items?.[0] as
    | { price_data?: { currency?: string; unit_amount?: number }; quantity?: number }
    | undefined;
  ok(
    "pay-early checkout builds one line item at the exact remaining total in USD",
    earlyItem?.price_data?.currency === "usd" &&
      earlyItem?.price_data?.unit_amount === 66600 &&
      earlyItem?.quantity === 1
  );

  const sessionSrc = readFileSync(
    new URL("../src/lib/checkoutSession.ts", import.meta.url),
    "utf8"
  );
  const invoiceSrc = readFileSync(
    new URL("../src/lib/invoiceCheckout.ts", import.meta.url),
    "utf8"
  );
  const payEarlySrc = readFileSync(
    new URL("../src/lib/payIn3EarlyPayoff.ts", import.meta.url),
    "utf8"
  );
  ok(
    "no session builder names payment_method_types at all",
    !sessionSrc.includes("payment_method_types") &&
      !invoiceSrc.includes("payment_method_types") &&
      !payEarlySrc.includes("payment_method_types")
  );
  // Brace-match each checkout.sessions.create({...}) params block.
  const blocks: string[] = [];
  {
    const needle = "stripe.checkout.sessions.create(";
    let idx = 0;
    for (;;) {
      const start = sessionSrc.indexOf(needle, idx);
      if (start < 0) break;
      const open = sessionSrc.indexOf("{", start);
      let depth = 0;
      let end = open;
      for (; end < sessionSrc.length; end++) {
        if (sessionSrc[end] === "{") depth += 1;
        else if (sessionSrc[end] === "}") {
          depth -= 1;
          if (depth === 0) {
            end += 1;
            break;
          }
        }
      }
      blocks.push(sessionSrc.slice(open, end));
      idx = end;
    }
  }
  ok("checkoutSession builds exactly two session-create calls", blocks.length === 2);
  ok(
    "neither session-create params block pins payment_method_types",
    blocks.every((b) => !b.includes("payment_method_types"))
  );
  const payIn3Block = blocks.find((b) => b.includes("Instalment 1 of 3")) ?? "";
  const fullBlock =
    blocks.find((b) => b !== payIn3Block) ?? "";
  ok(
    "Pay in 3 session charges Instalment 1 as a USD custom amount (first split only)",
    payIn3Block.includes('currency: "usd"') &&
      payIn3Block.includes("unit_amount: first.amountCents")
  );
  ok(
    "Pay in 3 session saves the card for off-session instalments 2–3",
    payIn3Block.includes('setup_future_usage: "off_session"')
  );
  ok(
    "Pay in Full session rides the locked Prices as price IDs (server-side totals)",
    fullBlock.includes("price: p.priceId")
  );
}

console.log(`\nSMOKE STRIPE: ${passed} assertions passed.`);
}

main().catch((err) => {
  console.error("SMOKE STRIPE FAILED:", err);
  process.exit(1);
});
