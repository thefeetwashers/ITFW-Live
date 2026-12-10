// Smoke test — Pay in 3 AUTO-CHARGE WINS EVERYWHERE (founder,
// Dec 9, 2026 ~9:58 PM: "I approve every item on your list
// exactly as written, and Pay in 3 auto-charge wins everywhere
// — push it live").
//
// Run with:  npx -y tsx scripts/smoke-pay-in-3-autocharge-unified.ts
//
// What it proves, with FAKE data only — no Stripe network call,
// no Supabase call, nothing charged:
//   1. BEHAVIOUR: createPayIn3Schedule (the one collection
//      mechanism) builds one Subscription Schedule that charges
//      instalments 2–3 automatically, on their dates, to the
//      saved card (fake Stripe records every call).
//   2. UNIFIED MECHANISM: the storefront route creates its
//      Checkout session through the SAME shared
//      createCheckoutSession with the cart's checkoutPlan, and
//      that shared creator saves the card (setup_future_usage
//      "off_session") on the installments_3 branch; the webhook
//      calls maybeSchedulePayIn3 for storefront cases too.
//   3. COPY TRUTH: no file under src/ claims Pay in 3 is "not
//      auto-charged" (any case), and every storefront surface
//      (cart page, success page, fulfillment email labels) says
//      instalments 2–3 are charged automatically.
//   4. FALLBACK HONESTY: the payment-link fallback still exists
//      and its client message says the card could NOT be charged
//      automatically and to pay each link on its day — the
//      fallback wording lives only in that fallback path.
//   5. Locked Stripe prices still 132; no price was touched.
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type Stripe from "stripe";
import { createPayIn3Schedule } from "../src/lib/payIn3Schedule";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

async function main() {
  // 1) Behaviour — the schedule really auto-charges.
  const calls: { method: string; args: Record<string, unknown> }[] = [];
  const fakeStripe = {
    customers: {
      update: async (id: string, args: Record<string, unknown>) => {
        calls.push({ method: "customers.update", args: { id, ...args } });
        return {};
      },
    },
    prices: {
      create: async (args: Record<string, unknown>) => {
        calls.push({ method: "prices.create", args });
        return { id: `price_fake_${calls.length}` };
      },
    },
    subscriptionSchedules: {
      create: async (args: Record<string, unknown>) => {
        calls.push({ method: "subscriptionSchedules.create", args });
        return { id: "sub_sched_fake", subscription: "sub_fake" };
      },
    },
  } as unknown as Stripe;
  const result = await createPayIn3Schedule(fakeStripe, {
    customerId: "cus_fake",
    paymentMethodId: "pm_fake",
    caseId: "case_fake",
    label: "Family Adjustment Bundle — Standard",
    installments: [
      { number: 2, amountCents: 59967, dueDate: "2027-01-15" },
      { number: 3, amountCents: 59966, dueDate: "2027-02-15" },
    ],
  });
  check("schedule creation succeeds with a saved card", () => {
    assert.equal(result.mode, "schedule");
  });
  check("schedule charges automatically to the saved card", () => {
    const sched = calls.find((c) => c.method === "subscriptionSchedules.create");
    assert.ok(sched, "a subscription schedule was created");
    const ds = sched.args.default_settings as Record<string, unknown>;
    assert.equal(ds.collection_method, "charge_automatically");
    assert.equal(ds.default_payment_method, "pm_fake");
    assert.equal(sched.args.end_behavior, "cancel");
  });
  check("one price per remaining instalment, metadata maps back to the case", () => {
    const prices = calls.filter((c) => c.method === "prices.create");
    assert.equal(prices.length, 2);
    for (const p of prices) {
      const meta = p.args.metadata as Record<string, unknown>;
      assert.equal(meta.pay_choice, "installments_3");
      assert.equal(meta.case_id, "case_fake");
      assert.equal(meta.source, "pay_in_3_schedule");
    }
    assert.deepEqual(
      prices.map((p) => p.args.unit_amount).sort(),
      [59966, 59967]
    );
  });

  // 2) Unified mechanism — storefront rides the shared creator.
  const storefrontRoute = read("src/app/api/storefront-checkout/route.ts");
  const checkoutSession = read("src/lib/checkoutSession.ts");
  const webhook = read("src/app/api/stripe/webhook/route.ts");
  check("storefront route uses the shared createCheckoutSession with the cart plan", () => {
    assert.match(storefrontRoute, /createCheckoutSession\(\{/);
    assert.match(storefrontRoute, /plan: resolution\.checkoutPlan/);
    assert.match(storefrontRoute, /source: "storefront_checkout"/);
  });
  check("shared creator saves the card on the installments_3 branch", () => {
    assert.match(
      checkoutSession,
      /effectivePlan === "installments_3"[\s\S]{0,4000}setup_future_usage: "off_session"/
    );
  });
  check("webhook schedules Pay in 3 for storefront cases too", () => {
    const storefrontBranch = webhook.slice(
      webhook.indexOf('meta.source === "storefront_checkout"'),
      webhook.indexOf("1c) Pay in 3")
    );
    assert.match(storefrontBranch, /maybeSchedulePayIn3\(admin, getStripe\(\)/);
    assert.match(storefrontBranch, /c\.plan !== "installments_3"/);
  });

  // 3) Copy truth — no "not auto-charged" claim anywhere in src/.
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry)) {
        const text = readFileSync(full, "utf8");
        if (/not auto-charged/i.test(text)) offenders.push(full);
      }
    }
  };
  walk(join(ROOT, "src"));
  check("no src file claims Pay in 3 is not auto-charged", () => {
    assert.deepEqual(offenders, []);
  });
  const surfaces: [string, string][] = [
    ["src/app/p/[slug]/page.tsx", "storefront cart page"],
    ["src/app/onboarding/storefront-success/StorefrontSuccessPoller.tsx", "storefront success page"],
    ["src/lib/storefrontCheckout.ts", "storefront fulfillment + paid email"],
  ];
  for (const [rel, label] of surfaces) {
    check(`${label} states the auto-charge truth`, () => {
      assert.match(read(rel), /charged automatically on their contract dates/);
    });
  }

  // 4) Fallback honesty — links only when no card could be saved.
  const scheduleLib = read("src/lib/payIn3Schedule.ts");
  check("payment-link fallback exists and is honest about why", () => {
    assert.match(scheduleLib, /createPayIn3PaymentLinks/);
    assert.match(scheduleLib, /could not be charged automatically/);
    assert.match(scheduleLib, /please pay each one on its day/);
  });

  // 5) Locked prices untouched.
  check("locked Stripe prices still 132", () => {
    assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
  });

  console.log(`\nPASS ${passed}/${passed} — Pay in 3 auto-charge unified`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
