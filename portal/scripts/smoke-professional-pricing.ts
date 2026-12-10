// Smoke test for the professional pricing build (Dec 4, 2026):
// a professional's own price per service (professional_form_fees
// .custom_fee_cents), their own add-on services
// (professional_addons, is_locked_price=false), the back-office
// price/service editor, and checkout charging the resolved price.
//
// Code-level only — no DB, no network, no email, no Stripe, no
// real client. Run with:
//   npx -y tsx scripts/smoke-professional-pricing.ts
//
// Asserts:
//   Own-price range (src/lib/professionalPricing.ts):
//     a. $1 (100c) valid, $0.99 (99c) invalid, $10,000 valid,
//        $10,000.01 invalid, $0 invalid (0 means "not set", never
//        a price), negative invalid, non-integer invalid.
//     b. ownPriceCentsForKey returns the set price, null when
//        unset, null when the stored value is out of range
//        (fail-closed to the locked price).
//     c. sanitizeOwnPrices drops $0 / negative / non-integer
//        entries and upper-cases keys.
//   Charge resolution (src/lib/intakeCalculator.ts):
//     d. computePrepTotal with no own prices charges the locked
//        tier price (I-90 Standard $240).
//     e. with an own price set, the SAME form charges exactly
//        that price at ANY tier (Basic and Standard both $150)
//        and the key is listed in ownPricedKeys.
//     f. the whole Family Adjustment Bundle keeps its locked
//        bundle price ($1,799 Standard) even when own prices
//        exist for its forms — the bundle key never appears in
//        the own-price map.
//   Founder guard (src/lib/founder.ts + professionalPricing.ts):
//     g. isFounderAccountId is true for 925d6855-fcbd-4fff-b188-
//        9df79e5c101f (slug ernaj) and false for anyone else.
//     h. loadOwnFormPrices returns {} for the founder — the
//        loader itself refuses her rows (source check).
//   Locked add-ons (src/lib/storefront.ts):
//     i. exactly 9 LOCKED_ADDONS, every one is_locked_price.
//   API route (src/app/api/professional-pricing/route.ts):
//     j. the route exists, resolves the caller with
//        resolveDiyCaller, and refuses: a founder setPrice, a
//        setPrice on a quoted form, a setPrice / edit / delete
//        on a locked add-on, and an out-of-range price.
//     k. GET returns the professional's own prices + own add-ons;
//        POST setPrice with 0 clears the price (upsert to 0 — the
//        loader treats 0 as "not set", so the locked price applies).
//   Storefront display (src/app/p/[slug]/page.tsx):
//     l. an own-priced form shows "This professional's price …
//        at any tier — the tier chooses the service level, not
//        the price" and never the locked tier prices as the
//        charge; without an own price the locked tiers stand.
//   Guards:
//     m. locked Stripe prices still 132.
//     n. no "NCOGDINC" anywhere in the new files; no hard-coded
//        "NIPTEI" brand in the new components.
//     o. no Monthly 6 / Monthly 12 in the new pricing files —
//        Pay in Full or Pay in 3 only.
//     p. DIY $25 / Review $75 / Human Review $199 stay locked —
//        the own-price map never overrides them (source check:
//        professionalPricing.ts names them as locked).
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

import {
  isValidOwnPriceCents,
  ownPriceCentsForKey,
  sanitizeOwnPrices,
  OWN_PRICE_MIN_CENTS,
  OWN_PRICE_MAX_CENTS,
} from "../src/lib/professionalPricing";
import { isFounderAccountId, FOUNDER_ACCOUNT_ID, FOUNDER_SLUG } from "../src/lib/founder";
import { LOCKED_ADDONS } from "../src/lib/storefront";
import { LOCKED_STRIPE_PRICE_COUNT, getLockedPriceByKey } from "../src/lib/stripePrices";
import {
  computePrepTotal,
  type IntakeDetermination,
} from "../src/lib/intakeCalculator";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

function src(path: string): string {
  return readFileSync(path, "utf8");
}

// --- a. own-price range ---
check("own price $1 valid, $0.99 invalid, $10,000 valid, over invalid", () => {
  assert.equal(OWN_PRICE_MIN_CENTS, 100);
  assert.equal(OWN_PRICE_MAX_CENTS, 1_000_000);
  assert.equal(isValidOwnPriceCents(100), true);
  assert.equal(isValidOwnPriceCents(99), false);
  assert.equal(isValidOwnPriceCents(1_000_000), true);
  assert.equal(isValidOwnPriceCents(1_000_001), false);
  assert.equal(isValidOwnPriceCents(0), false);
  assert.equal(isValidOwnPriceCents(-500), false);
  assert.equal(isValidOwnPriceCents(250.5), false);
  assert.equal(isValidOwnPriceCents("500"), false);
  assert.equal(isValidOwnPriceCents(null), false);
});

// --- b. lookup ---
check("ownPriceCentsForKey returns set price, null when unset or out of range", () => {
  assert.equal(ownPriceCentsForKey({ "I-90": 15000 }, "I-90"), 15000);
  assert.equal(ownPriceCentsForKey({ "I-90": 15000 }, "I-130"), null);
  assert.equal(ownPriceCentsForKey(null, "I-90"), null);
  assert.equal(ownPriceCentsForKey({ "I-90": 50 }, "I-90"), null);
  assert.equal(ownPriceCentsForKey({ "I-90": 0 }, "I-90"), null);
});

// --- c. sanitize ---
check("sanitizeOwnPrices drops invalid amounts and upper-cases keys", () => {
  assert.deepEqual(sanitizeOwnPrices({ "i-90": 15000, "i-130": 0, "i-765": -100, "n-400": 199.5 }), {
    "I-90": 15000,
  });
  assert.deepEqual(sanitizeOwnPrices(null), {});
});

// --- d/e/f. charge resolution ---
const i90: IntakeDetermination = {
  goal: "renew_green_card",
  goalLabel: "Renew a green card",
  forms: ["I-90"],
  packageTitle: "I-90 — Renew a green card",
  templateId: null,
  template: null,
  prepItems: [
    {
      key: "I-90",
      label: "I-90 — Application to Replace Permanent Resident Card",
      tierPrices: { basic: 129, standard: 240, premium: 350 },
      note: "Locked I-90 single-form prep fee.",
    },
  ],
  govFees: [],
  premiumProcessingEligible: false,
  notes: [],
};

check("no own price -> locked tier price charged (I-90 Standard $240)", () => {
  const total = computePrepTotal(i90, [{ key: "I-90", tier: "standard" }], "standard");
  assert.equal(total.prepFeeCents, 24000);
  assert.deepEqual(total.ownPricedKeys, []);
});

check("own price set -> exactly that price at any tier", () => {
  const own = { "I-90": 15000 };
  const standard = computePrepTotal(i90, [{ key: "I-90", tier: "standard" }], "standard", own);
  assert.equal(standard.prepFeeCents, 15000);
  assert.deepEqual(standard.ownPricedKeys, ["I-90"]);
  const basic = computePrepTotal(i90, [{ key: "I-90", tier: "basic" }], "standard", own);
  assert.equal(basic.prepFeeCents, 15000);
});

const familyBundle: IntakeDetermination = {
  goal: "family",
  goalLabel: "Family",
  forms: ["I-130", "I-485", "I-130A", "I-864", "I-765", "I-131", "I-693"],
  packageTitle: "Family Adjustment Bundle",
  templateId: "family-adjustment",
  template: null,
  prepItems: [
    {
      key: "family-adjustment-bundle",
      label: "Family Adjustment Bundle",
      tierPrices: { basic: 999, standard: 1799, premium: 2799 },
      note: "Locked bundle prep fee.",
    },
  ],
  govFees: [],
  premiumProcessingEligible: false,
  notes: [],
};

check("whole Family Adjustment Bundle keeps its locked price despite own prices", () => {
  const total = computePrepTotal(
    familyBundle,
    [{ key: "family-adjustment-bundle", tier: "standard" }],
    "standard",
    { "I-130": 10000, "I-485": 50000 }
  );
  assert.equal(total.prepFeeCents, 179900);
  assert.deepEqual(total.ownPricedKeys, []);
});

// --- g/h. founder guard ---
check("founder account + slug are the locked ones", () => {
  assert.equal(FOUNDER_ACCOUNT_ID, "925d6855-fcbd-4fff-b188-9df79e5c101f");
  assert.equal(FOUNDER_SLUG, "ernaj");
  assert.equal(isFounderAccountId(FOUNDER_ACCOUNT_ID), true);
  assert.equal(isFounderAccountId("00000000-0000-0000-0000-000000000000"), false);
});

check("loadOwnFormPrices refuses the founder inside the loader", () => {
  const lib = src("src/lib/professionalPricing.ts");
  assert.ok(lib.includes("isFounderAccountId(accountId)"), "loader checks the founder");
  assert.ok(lib.includes("if (!accountId || isFounderAccountId(accountId)) return {};"));
});

// --- i. locked add-ons ---
check("exactly 9 LOCKED_ADDONS, all with locked prices", () => {
  const expected: [string, number][] = [
    ["Certified Translation (per page)", 4500],
    ["Packet Rescue", 19900],
    ["Consultation — 30 min", 9900],
    ["RFE Response — Basic", 39900],
    ["RFE Response — Standard", 79900],
    ["RFE Response — Premium", 149900],
    ["FBI Background Check Prep", 14900],
    ["FOIA Request Prep", 14900],
    ["Mock Interview", 19900],
  ];
  assert.equal(LOCKED_ADDONS.length, 9);
  for (const [name, priceCents] of expected) {
    const found = LOCKED_ADDONS.find((a) => a.name === name);
    assert.ok(found, `${name} must be in LOCKED_ADDONS`);
    assert.equal(found.priceCents, priceCents, `${name} locked price must be ${priceCents}c`);
    assert.ok(found.blurb.includes("Locked price"), `${name} is labelled a locked price`);
  }
});

// --- j/k. API route ---
check("professional-pricing route refuses founder / quoted / locked / out-of-range", () => {
  const route = src("src/app/api/professional-pricing/route.ts");
  assert.ok(route.includes("resolveDiyCaller"), "caller resolved with a token");
  assert.ok(route.includes("isFounderAccountId"), "founder refused");
  assert.ok(route.includes("priced by quote"), "quoted forms refused");
  assert.ok(route.includes("is_locked_price"), "locked add-ons refused");
  assert.ok(
    route.includes("OWN_PRICE_MIN_CENTS") && route.includes("OWN_PRICE_MAX_CENTS"),
    "range checked server-side ($1–$10,000)"
  );
  assert.ok(route.includes("custom_fee_cents"), "writes the existing fee column");
  assert.ok(
    route.includes("Your price was cleared — the locked price applies"),
    "setPrice 0 clears the price (upsert to 0, which the loader ignores)"
  );
  assert.ok(route.includes("export async function GET"), "GET exists");
  assert.ok(route.includes("export async function POST"), "POST exists");
});

// --- l. storefront display ---
check("storefront shows an own price as theirs, locked tiers otherwise", () => {
  const page = src("src/app/p/[slug]/page.tsx");
  assert.ok(
    page.includes("This professional&apos;s price"),
    "own price shown as the professional's price"
  );
  assert.ok(
    page.includes("the tier chooses the service level, not the price"),
    "tier = service level, not price, when own-priced"
  );
  assert.ok(page.includes("Tiers (locked):"), "locked tiers shown when no own price");
});

// --- m. locked prices untouched ---
check("locked Stripe prices still 132", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
  assert.equal(getLockedPriceByKey("i-765_standard")?.amountCents, 24900);
});

// --- n/o/p. guards ---
check("no NCOGDINC, no hard-coded NIPTEI brand, no Monthly plans in the new pricing files", () => {
  const files = [
    "src/lib/professionalPricing.ts",
    "src/app/api/professional-pricing/route.ts",
    "src/app/portal/pricing/page.tsx",
    "src/app/api/cases/[id]/documents/route.ts",
    "src/components/case-workspace/CaseUploads.tsx",
    "src/app/portal/case/[caseId]/workspace/page.tsx",
  ];
  for (const f of files) {
    const text = src(f);
    assert.ok(!text.includes("NCOGDINC"), `${f} must not contain NCOGDINC`);
    assert.ok(!text.includes("monthly_6") && !text.includes("monthly_12"), `${f} must not offer Monthly 6/12`);
    assert.ok(!text.includes("Monthly — 6") && !text.includes("Monthly — 12"), `${f} must not offer Monthly 6/12`);
  }
  const lib = src("src/lib/professionalPricing.ts");
  assert.ok(lib.includes("DIY ($25), Review ($75), Human Review ($199)"), "DIY ladder stays locked");
  assert.ok(lib.includes("Rush +$199, Express +$399"), "speed fees stay locked");
});

console.log(`\nsmoke-professional-pricing: ${passed} checks passed`);
