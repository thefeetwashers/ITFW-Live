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
import { POST as checkoutPost, GET as checkoutGet } from "../src/app/api/checkout/route";
import { POST as webhookPost } from "../src/app/api/stripe/webhook/route";

process.env.STRIPE_SECRET_KEY = "";
process.env.STRIPE_WEBHOOK_SECRET = "";

async function main() {
let passed = 0;
function ok(name: string, cond: boolean) {
  assert.equal(cond, true, name);
  passed += 1;
  console.log(`  PASS ${name}`);
}

// 1) Locked price map: 132 Prices, all real-looking, no duplicates.
//    132 = the number of sale-price ENTRIES in stripePrices.ts. The
//    original Nov 24 batch IDs start with price_1Uf; the three Prices
//    created Dec 10, 2026 for the founder price changes (review_form
//    $75, review_bundle $398.90, ar-11_basic $20) start with price_1Ul.
//    Both batches live on the same account, so every ID must carry the
//    account fragment Pfd9SRUcvh — that, not the batch prefix, is the
//    invariant.
console.log("price map");
ok("LOCKED_STRIPE_PRICE_COUNT is 132", LOCKED_STRIPE_PRICE_COUNT === 132);
const ids = Object.values(LOCKED_PRICE_BY_KEY).map((p) => p.priceId);
ok("every Price ID is on the immigration account (Pfd9SRUcvh)", ids.every((id) => id.startsWith("price_1U") && id.includes("Pfd9SRUcvh")));
ok("no duplicate Price IDs", new Set(ids).size === ids.length);
ok(
  "bundle monthly prices carry cycles 6/12",
  ["bundle_monthly_basic_6", "bundle_monthly_basic_12", "bundle_monthly_standard_6", "bundle_monthly_standard_12", "bundle_monthly_premium_6", "bundle_monthly_premium_12"].every(
    (k) => getLockedPriceByKey(k)?.cycles === 6 || getLockedPriceByKey(k)?.cycles === 12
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
console.log("checkout — fake key, locked Price");
{
  const res = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfROkPfd9SRUcvhACVlMQdq", plan: "full" }),
    })
  );
  ok("locked Price with fake key returns 502 (Stripe call attempted, rejected)", res.status === 502);
}

// 5) Checkout with a FAKE key: Pay in 3 passes validation (502, not 400);
// bundle monthly is refused fail-closed (400 — founder correction Dec 4,
// 2026: Pay in Full or Pay in 3 ONLY; Monthly Prices stay in the catalog).
console.log("checkout — Pay in 3 passes, bundle monthly refused");
{
  const res = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfROkPfd9SRUcvhACVlMQdq", plan: "installments_3" }),
    })
  );
  ok("Pay in 3 passes validation (502 with fake key)", res.status === 502);
  const res2 = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfSJfPfd9SRUcvhrjImjfrS", plan: "monthly_6" }),
    })
  );
  ok("bundle monthly 6 is refused fail-closed (400, no longer offered)", res2.status === 400);
  const res3 = await checkoutPost(
    new Request("http://localhost/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ priceId: "price_1UfSJfPfd9SRUcvhrjImjfrS", plan: "monthly_12" }),
    })
  );
  ok("bundle monthly with the WRONG cycle count is rejected (400)", res3.status === 400);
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

console.log(`\nSMOKE STRIPE: ${passed} assertions passed.`);
}

main().catch((err) => {
  console.error("SMOKE STRIPE FAILED:", err);
  process.exit(1);
});
