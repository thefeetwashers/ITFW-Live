// Smoke test for the Fee Calculator / cart purchase (Dec 3, 2026).
// Run with:  npx -y tsx scripts/smoke-fee-calculator-account-purchase.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-popup-onboarding.ts.)
//
// What it proves, with FAKE data only — no Stripe network call ever
// succeeds, no Supabase call is made, nothing is charged, no real
// key is used, nothing is written to a real database:
//   1. Form → goal map: every buyable Fee Calculator form resolves
//      to the right intake goal + tier selections; I-821 (TPS)
//      requires the companion I-765 tier; forms with no goal
//      (I-130 / I-485 / I-864 alone, I-730) throw with the plain
//      honest next step — never a silent drop, never a guessed goal.
//   2. Buy-item parse/encode round-trip for every cart kind
//      (form / bundle / diy / review / rfe / human-review /
//      quoted); malformed values parse to null (dropped, never trusted).
//   3. Locked prices only: the buy page's prep price comes from the
//      locked tables (I-485 Standard $1,200; bundle Premium $2,799);
//      DIY / Review / RFE have no prep price here. The locked
//      Stripe price map is still 132.
//   4. Price resolution through the ONE code path
//      (validateIntakeOrder + resolvePopupPrices, shared with the
//      popup onboarding and the guided intake): Pay in Full charges
//      exactly the order total; Pay in 3 splits from the prep total
//      (tier + speed); Monthly on a single form is refused with 400;
//      Monthly on the bundle resolves to the locked monthly Price;
//      TPS on Pay in 3 is refused with 400; Rush adds speed_rush
//      and the charged sum still equals the order total.
//   5. Route guards (source checks on
//      src/app/api/fee-calculator-purchase/route.ts): Bearer token
//      required (resolveDiyCaller); caller role must be "client";
//      User Direction "yes" required before anything is created;
//      exactly ONE service item per request; the order is created
//      under the CALLER's own account (email from the verified
//      session, never from the request body — no duplicate account
//      for an existing email, no buying into someone else's
//      account); Stripe session reuses the shared checkout lib
//      with skipPaymentPlanInsert + source "fee_calculator_purchase"
//      + invoice_id, and success/cancel land on the verified
//      popup-success / popup-cancelled pages.
//   6. Buy page guards (source checks on src/app/buy/*): provider
//      brand comes from the professional's profile (company_name),
//      fallback "Your practice", never hard-coded; attorney/DOJ
//      option + Review $75 / Human Review $199 always shown;
//      non-refundable notice shown before payment; unlock-rule copy
//      (DIY always, G-28 attorney/DOJ only); I-589 1-year deadline
//      warning; sign-in first for signed-out visitors
//      (/login?returnTo=...); no fake confirmation anywhere.
//   7. Static page (file checks on static-site/index.html): the Fee
//      Calculator has a real "Buy this service" button that hands
//      the picked form + tier to /buy; cart items carry structured
//      kind / form / tier fields; the cart checkout opens the
//      portal /buy URL with the cart selection (item / speed /
//      plan) instead of only opening the storefront; the cart note
//      is honest about where payment happens; no "Order
//      Confirmation" / orderconfirm anywhere; the edited inline
//      script blocks still parse (syntax check).
//   8. SCOPE ADDITION (founder, Dec 3 ~7:33 PM) — bundle end to end:
//      "Add bundle to cart" (data-add="BUNDLE") requires a tier AND
//      a payment choice before it adds anything; per-form "Add to
//      cart" requires a tier; the cart checkout requires a payment
//      choice; a tier-less form/bundle item never survives parsing;
//      the bundle resolves to the family goal at the locked bundle
//      price (see §1) and flows through the same route + Stripe
//      Checkout as every other service.
//   9. Credit card: Stripe Checkout sessions are created with mode
//      "payment" (or "subscription" for Monthly) and NO
//      payment_method_types restriction anywhere — card is Stripe
//      Checkout's default. The buy page says so plainly, and says
//      G-1450 / G-1650 are for USCIS fees only, never the platform fee.
//  10. Tier + plan must be selected: the static side blocks the
//      add / checkout until the client taps a tier and a payment
//      plan; the buy page refuses to start a purchase without
//      speed + plan + filing method + User Direction; the shared
//      validator refuses a bogus payment plan.
//  11. Quoted → email quote request: I-907 joined the unpriced
//      list (no locked price — the founder named it quoted); the
//      quote row builds for I-907 and is refused for a priced
//      form; the buy-page quote form posts to the real
//      /api/quote-requests with the provider slug; the route
//      notifies THAT professional (fallback: the platform intake
//      contact); the buy page marks an item quotable only when the
//      route would accept it; every priced form without an online
//      goal gets a real next step (never a blank note).
//  12. Mixed cart: a priced item and a quoted item split cleanly —
//      the priced one is buyable by card, the quoted one goes to
//      the quote form, neither blocks the other, and a quoted form
//      is never charged.
//  13. Buy page fixes, Fix 1 + Fix 4 + tier presentation (Dec 4,
//      2026): the Buy button shows the full total — prep + speed
//      (Premium bundle + Rush = $2,998.00) — and the charged sum
//      from the ONE code path equals it exactly; Pay in 3 splits
//      from the same total; the cart button shows the cart total;
//      signed out the buttons read "Sign in to buy" and go to
//      /login?returnTo=...; a professional sees the honest note
//      before the tap, never a 403 after it; the tier picker shows
//      all three tiers side by side (Standard Most Popular, Premium
//      the hero "Best — we handle everything"), nothing pre-selected
//      by us.
//  14. Buy page fixes, Fix 3 — bundle picker (Dec 4, 2026,
//      refined ~6:20 AM + ~7:00 AM): all 7 forms selected = the
//      locked bundle price ($999 / $1,799 / $2,799); any subset is
//      priced form-by-form at the locked single-form prices
//      (Premium, Rush, 4 of 7 = $3,049); the default selection is
//      the primary forms (I-131 and I-765 are NOT pre-selected —
//      each appears only through its question: travel / work
//      permit); I-693 is $0, included, no extra question or fee;
//      Criminal Disposition fees are the locked add-on Prices
//      ($199 / $599 / $1,050); the bundle-selection email lists
//      only the forms actually bought; the paper tier meanings are
//      the founder's exact words (Standard paper = client mails it
//      with the preparer's instructions; Premium paper = preparer
//      mails it) and the online Standard line is unchanged.
//  15. Buy page fixes, Fix 2 — Pay in 3 dates (Dec 4, 2026): the
//      client picks the days for instalments 2 and 3 (defaults
//      +30 / +60 days); the validator refuses a past date, a
//      second date before the first, and a date over a year out;
//      the validated order carries the chosen dates on its
//      instalments; the webhook schedules the collection
//      (Subscription Schedule, or payment links) and the success
//      page + case page + paid email show the schedule — never
//      "not charged automatically".
//
// EXAMPLE DATA ONLY — "Testy McTestface" / test.feecalc@example.com /
// +1 772-555-0199 are fake, used only to exercise the code. Do NOT
// treat them as a real client.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  LOCKED_STRIPE_PRICE_COUNT,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";
import {
  validateIntakeOrder,
  CRIMINAL_DISPOSITION_PRICES,
  FAMILY_BUNDLE_PICKER_FORMS,
  FAMILY_BUNDLE_PRIMARY_FORMS,
  priceBundleSelection,
  speedOption,
  validateInstallmentDates,
  type PaymentPlanType,
  type SpeedId,
  type TierId,
} from "../src/lib/intakeCalculator";
import { splitInvoices } from "../src/lib/stripe";
import {
  PAPER_TIER_MEANING,
  TIER_PICKER_HERO_LABEL,
  TIER_PICKER_LINE,
} from "../src/lib/tierDescriptions";
import { buildBundleSelectionEmail } from "../src/lib/bundleSelectionEmail";
import { BUNDLES_CHEATSHEET } from "../src/lib/bundleCheatsheet";
import {
  PopupPriceError,
  resolvePopupPrices,
} from "../src/lib/popupOnboarding";
import {
  buyItemPrepPriceDollars,
  encodeBuyItem,
  isBuyableServiceItem,
  parseBuyItem,
  resolveBuyItemOrder,
  unbuyableNoteForForm,
  FEE_CALCULATOR_UNBUYABLE,
  type BuyItem,
} from "../src/lib/feeCalculatorPurchase";
import {
  buildQuoteRequestRow,
  isUnpricedForm,
} from "../src/lib/quotedForms";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const portalRoot = path.join(__dirname, "..");
const html = readFileSync(
  path.join(__dirname, "..", "..", "static-site", "index.html"),
  "utf-8"
);
const routeSrc = readFileSync(
  path.join(portalRoot, "src", "app", "api", "fee-calculator-purchase", "route.ts"),
  "utf-8"
);
const buyPageSrc = readFileSync(
  path.join(portalRoot, "src", "app", "buy", "page.tsx"),
  "utf-8"
);
const buyFormSrc = readFileSync(
  path.join(portalRoot, "src", "app", "buy", "BuyForm.tsx"),
  "utf-8"
);
const libSrc = readFileSync(
  path.join(portalRoot, "src", "lib", "feeCalculatorPurchase.ts"),
  "utf-8"
);
const checkoutSessionSrc = readFileSync(
  path.join(portalRoot, "src", "lib", "checkoutSession.ts"),
  "utf-8"
);
const buyQuoteFormSrc = readFileSync(
  path.join(portalRoot, "src", "app", "buy", "QuoteRequestForm.tsx"),
  "utf-8"
);
const quoteRouteSrc = readFileSync(
  path.join(portalRoot, "src", "app", "api", "quote-requests", "route.ts"),
  "utf-8"
);
const webhookSrc = readFileSync(
  path.join(portalRoot, "src", "app", "api", "stripe", "webhook", "route.ts"),
  "utf-8"
);
const popupSuccessSrc = readFileSync(
  path.join(portalRoot, "src", "app", "onboarding", "popup-success", "page.tsx"),
  "utf-8"
);
const myCasesSrc = readFileSync(
  path.join(portalRoot, "src", "app", "api", "my-cases", "route.ts"),
  "utf-8"
);
const realCasesSrc = readFileSync(
  path.join(portalRoot, "src", "components", "portal", "RealCasesSection.tsx"),
  "utf-8"
);

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

const FAKE_NAME = "Testy McTestface";
const FAKE_EMAIL = "test.feecalc@example.com";

// --- 0. Locked price map still 132 --------------------------------------
check("locked Stripe price map is still 132", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
});

// --- 1. Form → goal map --------------------------------------------------
const BUYABLE: Array<{
  form: string;
  tier: TierId;
  goal: string;
  priceKey: string;
  priceCents: number;
  companionTier?: TierId;
  companionKey?: string;
  companionCents?: number;
}> = [
  { form: "N-400", tier: "standard", goal: "citizenship", priceKey: "n-400_standard", priceCents: 40000 },
  { form: "I-90", tier: "basic", goal: "renewal", priceKey: "i-90_basic", priceCents: 12900 },
  { form: "I-765", tier: "premium", goal: "work_permit", priceKey: "i-765_premium", priceCents: 35000 },
  { form: "I-589", tier: "standard", goal: "asylum", priceKey: "i-589_standard", priceCents: 105000 },
  { form: "I-131", tier: "basic", goal: "travel_document", priceKey: "i-131_basic", priceCents: 25000 },
  { form: "I-751", tier: "premium", goal: "remove_conditions", priceKey: "i-751_premium", priceCents: 44900 },
  { form: "I-539", tier: "standard", goal: "extend_change_status", priceKey: "i-539_standard", priceCents: 37500 },
  { form: "I-129F", tier: "basic", goal: "fiance_visa", priceKey: "i-129f_basic", priceCents: 75000 },
  {
    form: "I-821", tier: "standard", goal: "tps", priceKey: "i-821_standard", priceCents: 29500,
    companionTier: "standard", companionKey: "i-765_standard", companionCents: 24900,
  },
  { form: "BUNDLE", tier: "premium", goal: "family", priceKey: "bundle_premium", priceCents: 279900 },
];

for (const row of BUYABLE) {
  check(`form ${row.form} (${row.tier}) maps to goal ${row.goal}`, () => {
    const mapping = resolveBuyItemOrder({
      form: row.form,
      tier: row.tier,
      companionTier: row.companionTier ?? null,
    });
    assert.equal(mapping.goal, row.goal);
    const price = getLockedPriceByKey(row.priceKey);
    assert.ok(price, `locked price ${row.priceKey} missing`);
    assert.equal(price!.amountCents, row.priceCents);
    if (row.companionKey) {
      const companion = getLockedPriceByKey(row.companionKey);
      assert.ok(companion, `locked price ${row.companionKey} missing`);
      assert.equal(companion!.amountCents, row.companionCents);
      assert.equal(mapping.tierSelections.length, 2);
    } else {
      assert.equal(mapping.tierSelections.length, 1);
    }
  });
}

check("I-821 without a companion I-765 tier throws", () => {
  assert.throws(
    () => resolveBuyItemOrder({ form: "I-821", tier: "standard", companionTier: null }),
    /choose its tier too/i
  );
});

for (const form of ["I-130", "I-485", "I-864", "I-730"]) {
  check(`form ${form} has no online purchase — plain next step, never a guessed goal`, () => {
    assert.ok(
      FEE_CALCULATOR_UNBUYABLE[form],
      `no honest next-step message for ${form}`
    );
    assert.throws(
      () => resolveBuyItemOrder({ form, tier: "standard", companionTier: null }),
      /Bundle|arrange it/i
    );
  });
}

// --- 2. Buy-item parse / encode round-trip -------------------------------
const PARSE_CASES: Array<[string, BuyItem]> = [
  ["form:I-485:standard", { kind: "form", form: "I-485", tier: "standard" }],
  ["bundle:BUNDLE:premium", { kind: "bundle", form: "BUNDLE", tier: "premium" }],
  ["diy:I-765:", { kind: "diy", form: "I-765", tier: null }],
  ["review:BUNDLE:", { kind: "review", form: "BUNDLE", tier: null }],
  ["rfe::", { kind: "rfe", form: null, tier: null }],
  ["human-review::", { kind: "human-review", form: null, tier: null }],
  ["quoted:I-601:", { kind: "quoted", form: "I-601", tier: null }],
];
for (const [raw, expected] of PARSE_CASES) {
  check(`parse + encode round-trip: ${raw}`, () => {
    const parsed = parseBuyItem(raw);
    assert.deepEqual(parsed, expected);
    assert.equal(encodeBuyItem(parsed!), raw);
  });
}
for (const bad of ["", "form:I-485", "form:I-485:gold", "bogus:I-485:standard", "form::standard", 42, null]) {
  check(`malformed buy item parses to null: ${JSON.stringify(bad)}`, () => {
    assert.equal(parseBuyItem(bad), null);
  });
}

// --- 3. Locked prep prices -----------------------------------------------
check("buy-page prep prices come from the locked tables", () => {
  assert.equal(
    buyItemPrepPriceDollars({ kind: "form", form: "I-485", tier: "standard" }),
    1200
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "bundle", form: "BUNDLE", tier: "premium" }),
    2799
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "diy", form: "I-765", tier: null }),
    null
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "review", form: "I-485", tier: null }),
    null
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "rfe", form: null, tier: null }),
    null
  );
});
check("buyable flags: goal-mapped forms + bundle buyable, the rest not", () => {
  assert.equal(isBuyableServiceItem({ kind: "form", form: "N-400", tier: "basic" }), true);
  assert.equal(isBuyableServiceItem({ kind: "bundle", form: "BUNDLE", tier: "premium" }), true);
  assert.equal(isBuyableServiceItem({ kind: "form", form: "I-130", tier: "standard" }), false);
  assert.equal(isBuyableServiceItem({ kind: "form", form: "I-730", tier: null }), false);
  assert.equal(isBuyableServiceItem({ kind: "diy", form: "I-765", tier: null }), false);
});

// --- 4. Price resolution through the ONE code path ------------------------
function validatedOrder(
  form: string,
  tier: TierId,
  companionTier: TierId | null,
  paymentPlan: PaymentPlanType,
  speed: SpeedId
) {
  const mapping = resolveBuyItemOrder({ form, tier, companionTier });
  const validated = validateIntakeOrder({
    providerSlug: "",
    goal: mapping.goal,
    beneficiaryLocation: mapping.beneficiaryLocation,
    filingMethod: "paper",
    speed,
    tierSelections: mapping.tierSelections,
    paymentPlan,
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    preferredLanguage: "en",
  });
  assert.ok(validated.prep.prepFeeCents !== null, "order cannot be priced");
  return { mapping, validated, prepTotalCents: validated.prep.prepFeeCents! };
}

for (const row of BUYABLE) {
  check(`Pay in Full: ${row.form} ${row.tier} charges exactly the order total`, () => {
    const { mapping, validated, prepTotalCents } = validatedOrder(
      row.form, row.tier, row.companionTier ?? null, "full_upfront", "standard"
    );
    const resolution = resolvePopupPrices({
      determination: validated.determination,
      tierSelections: mapping.tierSelections,
      paymentPlan: "full_upfront",
      speed: "standard",
      prepTotalCents,
    });
    assert.equal(resolution.plan, "full");
    const sum = resolution.prices.reduce((s, p) => s + p.amountCents, 0);
    assert.equal(sum, prepTotalCents);
    assert.ok(resolution.prices.some((p) => p.key === row.priceKey));
  });
}

check("Pay in 3: N-400 Standard splits from the prep total (tier + speed)", () => {
  const { mapping, validated, prepTotalCents } = validatedOrder(
    "N-400", "standard", null, "installments_3", "rush"
  );
  assert.equal(prepTotalCents, 40000 + 19900);
  const resolution = resolvePopupPrices({
    determination: validated.determination,
    tierSelections: mapping.tierSelections,
    paymentPlan: "installments_3",
    speed: "rush",
    prepTotalCents,
  });
  assert.equal(resolution.plan, "installments_3");
  assert.equal(resolution.installmentBaseCents, prepTotalCents);
});

check("Monthly on a single form is refused with 400", () => {
  const { mapping, validated, prepTotalCents } = validatedOrder(
    "N-400", "standard", null, "monthly_6", "standard"
  );
  assert.throws(
    () =>
      resolvePopupPrices({
        determination: validated.determination,
        tierSelections: mapping.tierSelections,
        paymentPlan: "monthly_6",
        speed: "standard",
        prepTotalCents,
      }),
    (e: unknown) => e instanceof PopupPriceError && e.status === 400
  );
});

check("Monthly on the bundle resolves to the locked monthly Price", () => {
  const { mapping, validated, prepTotalCents } = validatedOrder(
    "BUNDLE", "standard", null, "monthly_6", "standard"
  );
  const resolution = resolvePopupPrices({
    determination: validated.determination,
    tierSelections: mapping.tierSelections,
    paymentPlan: "monthly_6",
    speed: "standard",
    prepTotalCents,
  });
  assert.equal(resolution.plan, "monthly_6");
  assert.equal(resolution.prices.length, 1);
  assert.equal(resolution.prices[0].key, "bundle_monthly_standard_6");
});

check("TPS on Pay in 3 is refused with 400 (two services)", () => {
  const { mapping, validated, prepTotalCents } = validatedOrder(
    "I-821", "standard", "standard", "installments_3", "standard"
  );
  assert.throws(
    () =>
      resolvePopupPrices({
        determination: validated.determination,
        tierSelections: mapping.tierSelections,
        paymentPlan: "installments_3",
        speed: "standard",
        prepTotalCents,
      }),
    (e: unknown) => e instanceof PopupPriceError && e.status === 400
  );
});

check("Rush: N-400 Standard + speed_rush still sums to the order total", () => {
  const { mapping, validated, prepTotalCents } = validatedOrder(
    "N-400", "standard", null, "full_upfront", "rush"
  );
  const resolution = resolvePopupPrices({
    determination: validated.determination,
    tierSelections: mapping.tierSelections,
    paymentPlan: "full_upfront",
    speed: "rush",
    prepTotalCents,
  });
  assert.ok(resolution.prices.some((p) => p.key === "speed_rush"));
  const sum = resolution.prices.reduce((s, p) => s + p.amountCents, 0);
  assert.equal(sum, prepTotalCents);
});

check("founder default: empty providerSlug validates to the founder slug", () => {
  const { validated } = validatedOrder("N-400", "standard", null, "full_upfront", "standard");
  assert.equal(validated.providerSlug, "ernaj");
});

// --- 5. Route guards (source checks) --------------------------------------
check("route: Bearer token required (resolveDiyCaller)", () => {
  assert.ok(routeSrc.includes("resolveDiyCaller(req)"), "route does not resolve the caller from the Bearer token");
  assert.ok(routeSrc.includes("401") || routeSrc.includes("caller.status"), "route does not return the caller-resolution status");
});
check("route: caller role must be client", () => {
  assert.ok(routeSrc.includes('account.role !== "client"'), "route does not enforce the client role");
});
check("route: User Direction 'yes' required before anything is created", () => {
  assert.ok(routeSrc.includes('asString(body.userDirection) !== "yes"'), "route has no User Direction gate");
});
check("route: exactly one service item per request", () => {
  assert.ok(routeSrc.includes("items.length !== 1"), "route does not enforce one-service-per-request");
});
check("route: order is created under the caller's own account (email from the session, never the body)", () => {
  assert.ok(routeSrc.includes("const clientEmail = (account.email"), "route does not take the client email from the verified account row");
  assert.ok(!routeSrc.includes("clientEmail: asString(body.clientEmail)"), "route still takes the client email from the request body");
  assert.ok(routeSrc.includes("createIntakeOrder(admin, {"), "route does not use the shared createIntakeOrder");
});
check("route: shared checkout with skipPaymentPlanInsert + source + invoice_id", () => {
  assert.ok(routeSrc.includes("skipPaymentPlanInsert: true"), "route does not skip the double plan insert");
  assert.ok(routeSrc.includes('source: "fee_calculator_purchase"'), "route does not tag the Stripe session source");
  assert.ok(routeSrc.includes("invoice_id: order.firstInvoiceId"), "route does not pass the first invoice id to Stripe");
});
check("route: success/cancel land on the verified popup pages", () => {
  assert.ok(routeSrc.includes("/onboarding/popup-success?session_id={CHECKOUT_SESSION_ID}&caseId="), "success URL is not the verified popup-success page");
  assert.ok(routeSrc.includes("/onboarding/popup-cancelled?caseId="), "cancel URL is not the popup-cancelled page");
});
check("route + lib: no hard-coded brand", () => {
  assert.equal((routeSrc.match(/NIPTEI/g) ?? []).length, 0, "route hard-codes the brand");
  assert.equal((routeSrc.match(/NCOGDINC/g) ?? []).length, 0, "route hard-codes a brand that never existed");
  assert.equal((libSrc.match(/NIPTEI/g) ?? []).length, 0, "lib hard-codes the brand");
  assert.equal((libSrc.match(/NCOGDINC/g) ?? []).length, 0, "lib hard-codes a brand that never existed");
});

// --- 6. Buy page guards (source checks) ------------------------------------
check("buy page: provider brand from the profile, fallback 'Your practice'", () => {
  assert.ok(buyPageSrc.includes('select("company_name, slug, role, is_published")'), "buy page does not read the brand from the profile");
  assert.ok(buyPageSrc.includes('brand = "Your practice"'), "buy page has no 'Your practice' fallback");
  assert.ok(!buyPageSrc.includes("FOUNDER_SLUG") || buyPageSrc.includes("asString(searchParams.provider) || FOUNDER_SLUG"), "buy page provider default is not the founder slug");
});
check("buy form: attorney/DOJ option + Review $75 / Human Review $199 always shown", () => {
  assert.ok(buyFormSrc.includes("/professionals"), "buy form has no attorney directory link");
  assert.ok(buyFormSrc.includes("EOIR roster"), "buy form has no DOJ roster link");
  assert.ok(buyFormSrc.includes("Review ($75 per form)"), "buy form does not show Review $75");
  assert.ok(buyFormSrc.includes("Review + Human Review ($199)"), "buy form does not show Human Review $199");
});
check("buy form: non-refundable notice + unlock rule + G-28 + asylum warning", () => {
  assert.ok(buyFormSrc.includes("Our service fee is non-refundable"), "buy form has no non-refundable notice");
  assert.ok(buyFormSrc.includes("You can always file your own forms"), "buy form has no DIY-always-unlocked copy");
  // The G-28 sentence wraps across two JSX source lines — check both halves.
  assert.ok(buyFormSrc.includes("Form G-28 is for an"), "buy form has no G-28 rule");
  assert.ok(buyFormSrc.includes("attorney or DOJ-accredited representative only"), "buy form has no G-28 rule");
  assert.ok(buyFormSrc.includes("1-year filing deadline"), "buy form has no asylum 1-year warning");
});
check("buy form: sign-in first for signed-out visitors, with return-to", () => {
  assert.ok(buyFormSrc.includes("/login?returnTo="), "buy form has no sign-in link with return-to");
  assert.ok(buyFormSrc.includes("Sign in to buy"), "buy form has no sign-in-first state");
  assert.ok(buyFormSrc.includes('Authorization: `Bearer ${accessToken}`'), "buy form does not send the session Bearer token");
});
check("buy form: brand comes from props, direction uses the viewing professional's brand", () => {
  assert.ok(buyFormSrc.includes("directionName"), "buy form direction does not use the viewing professional's brand");
  assert.ok(!buyFormSrc.includes("I am asking NIPTEI"), "buy form hard-codes the brand in the direction checkbox");
});
check("new portal files: no fake confirmation anywhere", () => {
  for (const [name, src] of [["route", routeSrc], ["buy page", buyPageSrc], ["buy form", buyFormSrc]] as const) {
    assert.ok(!src.includes("Order Confirmation"), `${name} contains a fake order confirmation`);
    assert.ok(!src.toLowerCase().includes("order is confirmed"), `${name} contains a fake order confirmation`);
  }
});

// --- 7. Static page (file checks) ------------------------------------------
check("Fee Calculator has a real 'Buy this service' button that hands the pick to /buy", () => {
  assert.ok(html.includes('id="fcBuyBtn"'), "Fee Calculator has no Buy button");
  assert.ok(html.includes("function fcBuy()"), "fcBuy function missing");
  assert.ok(
    html.includes('window.open("https://immigration.niptei.com/app/buy?item="+encodeURIComponent("form:"+f.code+":"+["basic","standard","premium"][t])'),
    "fcBuy does not open the portal /buy URL with the picked form + tier"
  );
  assert.ok(html.includes('id="fcI730Note"'), "I-730 no-online-purchase note missing");
});
check("cart items carry structured kind / form / tier fields", () => {
  assert.ok(html.includes('kind:"bundle",form:"BUNDLE",tier:i'), "bundle cart push has no structured fields");
  assert.ok(html.includes('kind:"form",form:code,tier:selTier[code]'), "form cart push has no structured fields");
  assert.ok(html.includes('kind:"diy",form:code,tier:null'), "DIY cart push has no structured fields");
  assert.ok(html.includes('kind:"review",form:code,tier:null'), "Review cart push has no structured fields");
  assert.ok(html.includes('kind:"rfe",form:null,tier:null'), "RFE cart push has no structured fields");
  assert.ok(html.includes('kind:"human-review",form:null,tier:null'), "Human Review cart push has no structured fields");
});
check("cart checkout opens the portal /buy URL with the cart selection", () => {
  const start = html.indexOf('getElementById("ctCheckoutBtn")');
  assert.ok(start >= 0, "ctCheckoutBtn handler not found");
  const end = html.indexOf("})();", start);
  const handler = html.slice(start, end);
  assert.ok(
    handler.includes('window.open("https://immigration.niptei.com/app/buy?"+parts.join("&"),"_blank","noopener")'),
    "cart checkout does not open the portal /buy URL"
  );
  assert.ok(handler.includes('"item="+encodeURIComponent(kind+":"+(form||"")+":"+tierName)'), "cart checkout does not carry the items");
  assert.ok(handler.includes('"speed="+encodeURIComponent(speed)'), "cart checkout does not carry the speed");
  assert.ok(handler.includes('"plan="+encodeURIComponent(planParam)'), "cart checkout does not carry the payment plan");
  assert.ok(!handler.includes("p/ernaj"), "cart checkout still opens the storefront instead of /buy");
});
check("cart note is honest about where payment happens", () => {
  assert.ok(html.includes("Your cart is a selection preview"), "cart note does not say the cart is a selection preview");
  assert.ok(html.includes("your case and invoices are added to your account there"), "cart note does not say the case lands in the account");
});
check("no fake order confirmation anywhere on the static page", () => {
  assert.equal(html.split('go("orderconfirm")').length - 1, 0, 'go("orderconfirm") still present');
  assert.equal(html.split("go('orderconfirm')").length - 1, 0, "go('orderconfirm') still present");
  assert.ok(!html.includes("Order Confirmation"), "static page still renders an Order Confirmation");
});
check("edited inline script blocks still parse", () => {
  // Extract every inline <script> block (no src) and syntax-check it
  // with the Function constructor (parse only — nothing executes).
  // Blocks that reference browser globals are fine: parsing does not run them.
  const blocks: string[] = [];
  const re = /<script>([\s\S]*?)<\/script>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) blocks.push(m[1]);
  assert.ok(blocks.length > 0, "no inline script blocks found");
  let checked = 0;
  for (const block of blocks) {
    // Only the blocks this build touches: the Fee Calculator block
    // (fcBuy) and the cart checkout block (ctCheckoutBtn).
    if (!block.includes("fcBuy") && !block.includes("ctCheckoutBtn")) continue;
    new Function(block);
    checked += 1;
  }
  assert.ok(checked >= 2, `expected at least 2 touched script blocks to parse, checked ${checked}`);
});

// --- 8. Bundle add-to-cart → real card checkout -------------------------
check('"Add bundle to cart" button exists on the bundle card', () => {
  assert.ok(html.includes('data-add="BUNDLE">Add bundle to cart'), "bundle card has no Add bundle to cart button");
});
check('bundle add requires a tier tap first ("nothing is pre-selected")', () => {
  const start = html.indexOf('if(code==="BUNDLE")');
  assert.ok(start >= 0, "bundle addToCart branch not found");
  const branch = html.slice(start, start + 2000);
  assert.ok(
    branch.includes("Please tap Basic, Standard, or Premium on the bundle first"),
    "bundle add does not block until a tier is tapped"
  );
});
check("bundle add requires a payment choice first (Pay in Full or Pay in 3 — no monthly term)", () => {
  // Founder decision Dec 4, 2026: clients get ONLY Pay in Full or Pay in 3.
  // Monthly 6/12 was removed from the static page, so the bundle add must
  // not check (or mention) a monthly term anymore.
  const start = html.indexOf('if(code==="BUNDLE")');
  const branch = html.slice(start, start + 2000);
  assert.ok(branch.includes('pcPlan("bd")'), "bundle add does not check the bundle payment choice");
  assert.ok(branch.includes("Please choose how you want to pay"), "bundle add does not ask for a payment choice");
  assert.ok(!branch.includes('pcTerm("bd")'), "bundle add still checks a monthly term");
  assert.ok(!branch.toLowerCase().includes("monthly"), "bundle add still mentions a monthly plan");
});
check('per-form "Add to cart" requires a tier tap first', () => {
  assert.ok(
    html.includes('Please tap Basic, Standard, or Premium on the "+code+" card first'),
    "form add does not block until a tier is tapped"
  );
});
check("cart checkout requires a payment choice (payGuard)", () => {
  const start = html.indexOf('getElementById("ctCheckoutBtn")');
  const handler = html.slice(start, start + 1500);
  assert.ok(handler.includes('payGuard("ct","ctPayErr")'), "cart checkout does not require a payment choice");
});
check("a tier-less form/bundle item never survives parsing", () => {
  assert.equal(parseBuyItem("form:N-400:"), null);
  assert.equal(parseBuyItem("bundle:BUNDLE:"), null);
  assert.equal(
    encodeBuyItem({ kind: "bundle", form: "BUNDLE", tier: "standard" }),
    "bundle:BUNDLE:standard"
  );
});

// --- 9. Credit card via Stripe Checkout ----------------------------------
check("Stripe Checkout sessions are card sessions (mode payment, no method restriction)", () => {
  assert.equal(
    (checkoutSessionSrc.match(/payment_method_types/g) ?? []).length,
    0,
    "checkoutSession restricts the payment methods — card must stay available"
  );
  assert.ok(checkoutSessionSrc.includes('mode: "payment"'), "no mode payment session (Pay in Full / Pay in 3)");
  assert.ok(
    checkoutSessionSrc.includes('mode: isSubscription ? "subscription" : "payment"'),
    "no subscription-mode session (Monthly)"
  );
});
check("buy page says the service fee is paid by credit card on Stripe", () => {
  assert.ok(buyFormSrc.includes("pay by credit card on Stripe"), "buy form does not name credit-card payment");
  // "We never see your card number." wraps across two JSX source lines — check the halves.
  assert.ok(buyFormSrc.includes("We never see your card"), "buy form does not say the card stays with Stripe");
});
check("buy page says G-1450 / G-1650 are for USCIS fees only, never the platform fee", () => {
  assert.ok(buyFormSrc.includes("G-1450"), "buy form does not mention G-1450");
  assert.ok(buyFormSrc.includes("G-1650"), "buy form does not mention G-1650");
  assert.ok(
    buyFormSrc.includes("those forms are for USCIS fees only, never for our service fee"),
    "buy form does not draw the G-1450/G-1650 line"
  );
});
check("static cart note says the client pays by card on the portal", () => {
  assert.ok(html.includes("pay by card"), "cart note does not say the client pays by card");
});

// --- 10. Tier + plan must be selected before paying -----------------------
check("buy form refuses to start a purchase without speed + plan + method + direction", () => {
  assert.ok(buyFormSrc.includes("Pick a speed first"), "buy form has no speed gate");
  assert.ok(buyFormSrc.includes("Pick how you want to pay first"), "buy form has no plan gate");
  assert.ok(buyFormSrc.includes("Pick how you want to file first"), "buy form has no filing-method gate");
  assert.ok(
    buyFormSrc.includes("check the box that says you direct us to prepare your forms"),
    "buy form has no User Direction gate"
  );
});
check("shared validator refuses a bogus payment plan", () => {
  assert.throws(() =>
    validateIntakeOrder({
      providerSlug: "",
      goal: "citizenship",
      beneficiaryLocation: null,
      filingMethod: "paper",
      speed: "standard",
      tierSelections: [{ key: "N-400", tier: "standard" }],
      paymentPlan: "bogus" as PaymentPlanType,
      premiumProcessing: false,
      clientName: FAKE_NAME,
      clientEmail: FAKE_EMAIL,
      preferredLanguage: "en",
    })
  );
});
check("route passes the client's payment plan into the shared order (never a default)", () => {
  assert.ok(routeSrc.includes("paymentPlan"), "route does not pass a payment plan into the order");
});

// --- 11. Quoted → email quote request -------------------------------------
check("I-907 is unpriced — the founder named it quoted, no locked price exists", () => {
  assert.equal(isUnpricedForm("I-907"), true);
  assert.equal(isUnpricedForm("I-526"), true);
  assert.equal(isUnpricedForm("I-829"), true);
});
check("quote row builds for I-907 (pending, no price anywhere)", () => {
  const built = buildQuoteRequestRow({
    name: FAKE_NAME,
    email: FAKE_EMAIL,
    formCode: "I-907",
    description: "Premium processing — please quote.",
  });
  assert.equal(built.error, null);
  assert.ok(built.row);
  assert.equal(built.row!.form_code, "I-907");
  assert.equal(built.row!.status, "pending");
  assert.ok(!("price" in built.row!) && !("amountCents" in built.row!));
});
check("quote row is refused for a priced form", () => {
  const built = buildQuoteRequestRow({
    name: FAKE_NAME,
    email: FAKE_EMAIL,
    formCode: "I-485",
    description: "Please quote I-485.",
  });
  assert.ok(built.error !== null && built.row === null);
});
check("quote route notifies the named professional (fallback: platform intake contact)", () => {
  assert.ok(quoteRouteSrc.includes("providerSlug"), "quote route does not accept a provider slug");
  assert.ok(quoteRouteSrc.includes('from("professional_profiles")'), "quote route does not resolve the professional");
  assert.ok(quoteRouteSrc.includes('from("accounts")'), "quote route does not read the professional's account email");
  assert.ok(quoteRouteSrc.includes("notifyEmail"), "quote route has no notify-address resolution");
  assert.ok(quoteRouteSrc.includes("QUOTE_NOTIFICATION_EMAIL"), "quote route has no intake-contact fallback");
  assert.ok(
    !quoteRouteSrc.includes("body.notifyEmail") && !quoteRouteSrc.includes("body.to"),
    "quote route lets the caller pick the recipient — the address must come from the database only"
  );
});
check("buy-page quote form posts to the real /api/quote-requests with the provider slug", () => {
  assert.ok(buyQuoteFormSrc.includes('"/api/quote-requests"'), "buy quote form does not post to the real route");
  assert.ok(buyQuoteFormSrc.includes("providerSlug"), "buy quote form does not pass the provider slug");
  assert.ok(buyQuoteFormSrc.includes("accountId"), "buy quote form does not link the signed-in account");
  // "will reply with the price for your situation" wraps across two JSX source lines — check the halves.
  assert.ok(
    buyQuoteFormSrc.includes("will reply with the price for your") &&
      buyQuoteFormSrc.includes("situation. Nothing is charged for asking"),
    "buy quote form does not say what happens next"
  );
  assert.ok(buyQuoteFormSrc.includes("Nothing was charged for asking"), "buy quote form does not say asking is free");
  assert.ok(buyQuoteFormSrc.includes("never blocks the priced service"), "buy quote form does not say asking never blocks the purchase");
});
check("buy form renders the quote form for quotable quoted items", () => {
  assert.ok(buyFormSrc.includes("BuyQuoteRequestForm"), "buy form never renders the quote form");
  assert.ok(buyFormSrc.includes("i.quotable"), "buy form does not gate the quote form on quotable");
  // The mixed-cart sentence wraps across two JSX source lines — check the halves.
  assert.ok(
    buyFormSrc.includes("neither waits on the other, and you") &&
      buyFormSrc.includes("are never charged for a quoted form"),
    "buy form has no mixed-cart explanation"
  );
});
check("buy page marks an item quotable only when the route would accept it", () => {
  assert.ok(buyPageSrc.includes("quotable"), "buy page has no quotable flag");
  assert.ok(buyPageSrc.includes("isUnpricedForm"), "buy page does not use the quote flow's own allowlist");
});
check("every priced form without an online goal gets a real next step (never blank)", () => {
  assert.ok(unbuyableNoteForForm("I-130").includes("Family Adjustment Bundle"));
  assert.ok(unbuyableNoteForForm("I-730").includes("arrange it for you"));
  for (const form of ["I-129", "I-140", "I-360", "I-821D", "N-565", "G-639"]) {
    const note = unbuyableNoteForForm(form);
    assert.ok(note.includes("guided intake"), `${form} has no guided-intake next step: ${note}`);
  }
});

// --- 13. Buy page fixes: Fix 1 (button total) + Fix 4 (sign-in UX) + tier presentation ---
const ALL_SEVEN = FAMILY_BUNDLE_PICKER_FORMS.map((f) => f.code);
check("Fix 1: Premium bundle + Rush — display total $2,998.00 equals the charged total exactly", () => {
  const displayCents =
    priceBundleSelection(ALL_SEVEN, "premium").tierTotalCents + speedOption("rush").feeCents;
  assert.equal(displayCents, 299800);
  const { mapping, validated, prepTotalCents } = validatedOrder(
    "BUNDLE", "premium", null, "full_upfront", "rush"
  );
  assert.equal(prepTotalCents, 299800);
  const resolution = resolvePopupPrices({
    determination: validated.determination,
    tierSelections: mapping.tierSelections,
    paymentPlan: "full_upfront",
    speed: "rush",
    prepTotalCents,
  });
  const charged = resolution.prices.reduce((s, p) => s + p.amountCents, 0);
  assert.equal(charged, 299800);
  assert.ok(resolution.prices.some((p) => p.key === "bundle_premium"));
  assert.ok(resolution.prices.some((p) => p.key === "speed_rush"));
});
check("Fix 1: Standard speed adds $0 — the total is the prep price alone", () => {
  assert.equal(speedOption("standard").feeCents, 0);
  const { prepTotalCents } = validatedOrder("BUNDLE", "premium", null, "full_upfront", "standard");
  assert.equal(prepTotalCents, 279900);
});
check("Fix 1: Pay in 3 splits the speed-inclusive total ($2,998.00 = $999.34 + $999.33 + $999.33)", () => {
  const splits = splitInvoices(299800, "installments_3");
  assert.deepEqual(splits.map((s) => s.amountCents), [99934, 99933, 99933]);
  assert.equal(splits.reduce((s, x) => s + x.amountCents, 0), 299800);
});
check("Fix 1: the buy button + cart button show the computed total, with the breakdown beside it", () => {
  assert.ok(buyFormSrc.includes("itemTotalCents"), "buy form does not compute the display total");
  assert.ok(buyFormSrc.includes("Buy ${displayTitle(item)}"), "buy button does not show the title + total");
  assert.ok(buyFormSrc.includes("totalCents - speedFeeCents"), "buy form shows no service + speed breakdown");
  assert.ok(
    buyFormSrc.includes("Check out the whole cart at once — ${formatCents(cartTotalCents)}"),
    "cart button does not show the cart total"
  );
  assert.ok(buyFormSrc.includes("This is exactly what Stripe charges"), "buy form does not state the total equals the charge");
});
check("Fix 4: signed out, the buy buttons read 'Sign in to buy' and return here after sign-in", () => {
  assert.ok(buyFormSrc.includes("Sign in to buy"), "buy form has no 'Sign in to buy' button");
  assert.ok(buyFormSrc.includes("returnTo="), "buy form does not carry returnTo to /login");
  assert.ok(buyFormSrc.includes("goToLogin"), "buy form has no sign-in navigation");
});
check("Fix 4: a professional sees the honest note before the tap — never a 403 after it", () => {
  assert.ok(buyFormSrc.includes("setAccountRole"), "buy form does not capture the account role");
  assert.ok(buyFormSrc.includes("isProfessional"), "buy form has no professional flag");
  assert.ok(buyFormSrc.includes("Professionals buy nothing here"), "buy form has no professional note");
  assert.ok(buyFormSrc.includes("disabled={busyKey !== null || isProfessional}"), "buy button is not disabled for professionals");
});
check("Tier presentation: Premium is the hero 'Best — we handle everything', Standard keeps Most Popular + the plain RFE line", () => {
  assert.equal(TIER_PICKER_HERO_LABEL, "Best — we handle everything");
  assert.ok(TIER_PICKER_LINE.premium.includes("even a missing document"), "Premium line does not promise RFE + missing document");
  assert.ok(TIER_PICKER_LINE.standard.includes("we do NOT handle it"), "Standard line does not say plainly that RFE is not handled");
  assert.ok(TIER_PICKER_LINE.standard.includes("That is what Premium is for"), "Standard line does not point at Premium");
  assert.ok(buyFormSrc.includes("Most Popular"), "tier picker has no Most Popular badge");
  assert.ok(buyFormSrc.includes("already picked"), "tier picker does not say the shown tier is the client's own earlier choice");
});

// --- 14. Buy page fixes: Fix 3 — bundle picker + subset pricing (refined Dec 4 ~6:20 AM) ---
check("Fix 3: all 7 forms selected = the locked bundle price at every tier (never the form-by-form sum)", () => {
  assert.equal(priceBundleSelection(ALL_SEVEN, "basic").tierTotalCents, 99900);
  assert.equal(priceBundleSelection(ALL_SEVEN, "standard").tierTotalCents, 179900);
  assert.equal(priceBundleSelection(ALL_SEVEN, "premium").tierTotalCents, 279900);
  assert.equal(priceBundleSelection(ALL_SEVEN, "basic").formByFormCents, 152700);
  assert.equal(priceBundleSelection(ALL_SEVEN, "standard").formByFormCents, 244800);
  assert.equal(priceBundleSelection(ALL_SEVEN, "premium").formByFormCents, 325000);
});
check("Fix 3 example: Premium family bundle, Rush, 4 of 7 forms (I-130, I-485, I-864, I-765) = $3,049.00", () => {
  const four = ["I-130", "I-485", "I-864", "I-765"];
  const pricing = priceBundleSelection(four, "premium");
  assert.equal(pricing.isFullBundle, false);
  assert.equal(pricing.tierTotalCents, 75000 + 150000 + 25000 + 35000);
  assert.equal(pricing.tierTotalCents + speedOption("rush").feeCents, 304900);
  const splits = splitInvoices(304900, "installments_3");
  assert.deepEqual(splits.map((s) => s.amountCents), [101634, 101633, 101633]);
  assert.equal(splits.reduce((s, x) => s + x.amountCents, 0), 304900);
});
check("Fix 3 refinement: the primary-forms subset is the 5 required forms — I-131 AND I-765 are the question forms (Dec 10, 2026: no longer the buy-page default — a bundle item now starts from the complete bundle; this check pins the SUBSET baseline and its form-by-form math)", () => {
  assert.deepEqual(FAMILY_BUNDLE_PRIMARY_FORMS, ["I-130", "I-485", "I-130A", "I-864", "I-693"]);
  assert.equal(FAMILY_BUNDLE_PRIMARY_FORMS.includes("I-131"), false);
  assert.equal(FAMILY_BUNDLE_PRIMARY_FORMS.includes("I-765"), false);
  assert.equal(FAMILY_BUNDLE_PICKER_FORMS.some((f) => f.code === "I-131"), true);
  assert.equal(FAMILY_BUNDLE_PICKER_FORMS.some((f) => f.code === "I-765"), true);
  // The default 5 cost $2,500 at Premium. Say Yes to the
  // work-permit question alone and it is $2,850 — $51 MORE than
  // the full bundle ($2,799); say Yes to the travel question
  // alone and it is $2,900 — $101 more; say Yes to both and the
  // price drops to the bundle price. That is the moment the
  // bundle sells itself.
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS, "premium").tierTotalCents, 250000);
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS, "basic").tierTotalCents, 114800);
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS, "standard").tierTotalCents, 187400);
  assert.equal(priceBundleSelection([...FAMILY_BUNDLE_PRIMARY_FORMS, "I-765"], "premium").tierTotalCents, 285000);
  assert.equal(priceBundleSelection([...FAMILY_BUNDLE_PRIMARY_FORMS, "I-131"], "premium").tierTotalCents, 290000);
  assert.equal(priceBundleSelection(ALL_SEVEN, "premium").tierTotalCents, 279900);
});
check("Fix 3 refinement: I-765 is a question — it moves the selection in/out of the subset, pricing follows the locked rules", () => {
  // A selection carrying I-765 but not I-131 is a 6-form subset
  // (locked single price $350 at Premium); the primary 5 alone
  // are $2,500. Either way the subset is form-by-form — the
  // locked bundle price ($2,799) applies only when all 7 are
  // selected. (Dec 10, 2026: on the buy page the question now
  // keeps I-765 in on Yes and takes it out on No — the complete
  // bundle is the starting selection.)
  const withWorkPermit = [...FAMILY_BUNDLE_PRIMARY_FORMS, "I-765"];
  const pricing = priceBundleSelection(withWorkPermit, "premium");
  assert.equal(pricing.isFullBundle, false);
  assert.equal(pricing.perForm.find((f) => f.code === "I-765")!.cents, 35000);
  assert.equal(pricing.tierTotalCents, 285000);
  assert.equal(pricing.tierTotalCents > 279900, true);
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS, "premium").tierTotalCents, 250000);
  assert.equal(priceBundleSelection(ALL_SEVEN, "premium").tierTotalCents, 279900);
  // The buy form asks the question (same pattern as travel) and
  // I-765 has no checkbox — it appears only through the answer.
  assert.ok(buyFormSrc.includes("Do you want a work permit (I-765)?"), "buy form has no work-permit question");
  assert.ok(buyFormSrc.includes("workPermitAnswer"), "buy form has no work-permit answer state");
  assert.ok(buyFormSrc.includes("Yes — keep I-765"), "buy form has no Yes — keep I-765 option");
  assert.ok(buyFormSrc.includes("No — I do not need a work permit"), "buy form has no No work-permit option");
  assert.ok(!buyFormSrc.includes("The work permit (I-765) is ticked too"), "buy form still says I-765 is pre-ticked");
});
check("Fix 3 refinement: I-693 and I-130A are $0 — the medical exam is included, no extra fee, no extra question", () => {
  const full = priceBundleSelection(ALL_SEVEN, "premium");
  assert.equal(full.perForm.find((f) => f.code === "I-693")!.cents, 0);
  assert.equal(full.perForm.find((f) => f.code === "I-130A")!.cents, 0);
  const i693 = FAMILY_BUNDLE_PICKER_FORMS.find((f) => f.code === "I-693")!;
  assert.ok(i693.note.includes("no extra question"), "I-693 picker note does not say no extra question");
  assert.ok(i693.note.includes("no extra fee"), "I-693 picker note does not say no extra fee");
});
check("Fix 3: a subset resolves to one tier selection per form, and the order carries the subset", () => {
  const four = ["I-130", "I-485", "I-864", "I-765"];
  const mapping = resolveBuyItemOrder({ form: "BUNDLE", tier: "premium", companionTier: null, bundleSelectedForms: four });
  assert.equal(mapping.goal, "family");
  assert.deepEqual(mapping.tierSelections.map((s) => s.key), ["I-130", "I-485", "I-864", "I-765"]);
  assert.ok(mapping.tierSelections.every((s) => s.tier === "premium"));
  const validated = validateIntakeOrder({
    providerSlug: "",
    goal: mapping.goal,
    beneficiaryLocation: mapping.beneficiaryLocation,
    filingMethod: "paper",
    speed: "rush",
    tierSelections: mapping.tierSelections,
    paymentPlan: "full_upfront",
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    preferredLanguage: "en",
    bundleSelectedForms: four,
  });
  assert.deepEqual(validated.determination.forms, ["I-130", "I-485", "I-864", "I-765"]);
  assert.ok(validated.determination.packageTitle.includes("4 of 7 forms"), `package title does not say 4 of 7: ${validated.determination.packageTitle}`);
  assert.equal(validated.prep.prepFeeCents, 304900);
});
check("Fix 3 refinement: Criminal Disposition fees are the locked add-on Prices — $199 / $599 / $1,050, nothing invented", () => {
  assert.deepEqual(CRIMINAL_DISPOSITION_PRICES.map((p) => p.cents), [19900, 59900, 105000]);
  for (const p of CRIMINAL_DISPOSITION_PRICES) {
    const locked = getLockedPriceByKey(p.key);
    assert.ok(locked, `locked price ${p.key} missing`);
    assert.equal(locked!.amountCents, p.cents);
  }
  assert.equal(getLockedPriceByKey("addon_disposition_basic")!.label, "Disposition Retrieval — Basic");
  assert.equal(getLockedPriceByKey("addon_disposition_deep")!.label, "Disposition Retrieval — Deep Search and Archival");
});
check("Fix 3: the buy form asks the work-permit + travel + criminal questions, and I-765 / I-131 have no checkbox", () => {
  assert.ok(buyFormSrc.includes('filter(\n                      (f) => f.code !== "I-131" && f.code !== "I-765"'), "buy form still shows I-765 or I-131 as a checkbox");
  assert.ok(buyFormSrc.includes("Do you want a work permit (I-765)?"), "buy form has no work-permit question");
  assert.ok(buyFormSrc.includes("Do you want a travel document (I-131)?"), "buy form has no travel question");
  assert.ok(buyFormSrc.includes("Do you have a criminal record or criminal history?"), "buy form has no criminal question");
  assert.ok(buyFormSrc.includes("CRIMINAL_DISPOSITION_PRICES"), "buy form does not show the locked disposition fees");
  assert.ok(buyFormSrc.includes("it is NOT included in the total above"), "buy form does not say the disposition fee is additional");
});
check("Paper tier meanings are the founder's exact words; the online Standard line is unchanged", () => {
  assert.equal(PAPER_TIER_MEANING.basic, "Basic: You mail it yourself.");
  assert.equal(PAPER_TIER_MEANING.standard, "Standard: We complete the form — you mail it with our instructions.");
  assert.equal(PAPER_TIER_MEANING.premium, "Premium: We complete it and mail it for you.");
  assert.equal(
    TIER_PICKER_LINE.standard,
    "We file the form for you online — but if USCIS sends an RFE or anything else after filing, we do NOT handle it. That is what Premium is for."
  );
  // The Buy flow shows the paper meanings when paper filing is
  // picked (same shared words as the storefront paper box).
  assert.ok(buyFormSrc.includes("PAPER_TIER_MEANING"), "buy form does not show the paper tier meanings");
  assert.ok(buyFormSrc.includes('filingMethod === "paper"'), "buy form has no paper-filing display");
});
check("Fix 3: the fee-calculator route accepts the subset + the chosen days and passes them into the order", () => {
  assert.ok(routeSrc.includes("bundleSelectedForms"), "route does not accept bundleSelectedForms");
  assert.ok(routeSrc.includes("installmentDueDates"), "route does not accept installmentDueDates");
  assert.ok(routeSrc.includes("bundleSelectedForms,"), "route does not pass the subset into createIntakeOrder");
});
check("Fix 3: the bundle-selection email lists ONLY the forms actually bought", () => {
  const bundle = BUNDLES_CHEATSHEET.find((b) => b.id === "family-adjustment")!;
  assert.ok(bundle, "family-adjustment bundle missing from the cheatsheet");
  const { text } = buildBundleSelectionEmail({
    clientFirstName: "Testy",
    bundle,
    tierLabel: "Premium",
    paidServiceFeeCents: 285000,
    paidUscisFeeCents: 0,
    caseId: "case-fake",
    language: "en",
    selectedForms: ["I-130", "I-485", "I-864", "I-765"],
  });
  // Scope the assertion to the "What we are going to file" section —
  // the documents-to-gather list names I-693 / I-130A as documents,
  // which is not the same as listing them as bought forms.
  const filedSection = text.split("What we are going to file for you:")[1].split("Fees:")[0];
  for (const code of ["I-130", "I-485", "I-864", "I-765"]) {
    assert.ok(filedSection.includes(code), `bought form ${code} missing from the email`);
  }
  for (const code of ["I-131", "I-693", "I-130A", "I-864A"]) {
    assert.ok(!filedSection.includes(code), `unbought form ${code} listed as filed in the email`);
  }
  const scheduled = buildBundleSelectionEmail({
    clientFirstName: "Testy",
    bundle,
    tierLabel: "Premium",
    paidServiceFeeCents: 99934,
    paidUscisFeeCents: 0,
    caseId: "case-fake",
    language: "en",
    selectedForms: ALL_SEVEN,
    paymentSchedule: [
      { installment: 2, amountCents: 99933, dueDate: "2027-01-15", collection: "auto" },
      { installment: 3, amountCents: 99933, dueDate: "2027-02-14", collection: "link" },
    ],
  });
  assert.ok(scheduled.text.includes("Your remaining payments"), "email has no payment schedule section");
  assert.ok(scheduled.text.includes("Payment 2: $999.33 on 2027-01-15"), "email does not show instalment 2 with its day");
  assert.ok(scheduled.text.includes("charged automatically"), "email does not say instalment 2 is charged automatically");
  assert.ok(scheduled.text.includes("pay with the link"), "email does not say instalment 3 is pay-by-link");
});

// --- 15. Buy page fixes: Fix 2 — Pay in 3 dates --------------------------------
const isoPlus = (days: number): string =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
check("Fix 2: two valid future dates (2nd after 1st, both within a year) validate", () => {
  const d2 = isoPlus(30);
  const d3 = isoPlus(60);
  const result = validateInstallmentDates([d2, d3]);
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.dates, [d2, d3]);
});
check("Fix 2: a past date, a second date before the first, a date over a year out, and a malformed date are all refused", () => {
  assert.equal(validateInstallmentDates(["2020-01-01", isoPlus(60)]).ok, false);
  assert.equal(validateInstallmentDates([isoPlus(60), isoPlus(30)]).ok, false);
  assert.equal(validateInstallmentDates([isoPlus(30), isoPlus(400)]).ok, false);
  assert.equal(validateInstallmentDates(["not-a-date", isoPlus(60)]).ok, false);
  assert.equal(validateInstallmentDates([isoPlus(30)]).ok, false);
});
check("Fix 2: the validated order carries the chosen days on instalments 2 and 3 (amounts unchanged)", () => {
  const d2 = isoPlus(30);
  const d3 = isoPlus(60);
  const mapping = resolveBuyItemOrder({ form: "BUNDLE", tier: "premium", companionTier: null });
  const validated = validateIntakeOrder({
    providerSlug: "",
    goal: mapping.goal,
    beneficiaryLocation: mapping.beneficiaryLocation,
    filingMethod: "paper",
    speed: "standard",
    tierSelections: mapping.tierSelections,
    paymentPlan: "installments_3",
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    preferredLanguage: "en",
    installmentDueDates: [d2, d3],
  });
  assert.equal(validated.prep.prepFeeCents, 279900);
  assert.deepEqual(validated.installments.map((i) => i.amountCents), [93300, 93300, 93300]);
  assert.equal(validated.installments[1].dueDate, d2);
  assert.equal(validated.installments[2].dueDate, d3);
});
check("Fix 2: the validated order refuses bad chosen days before anything is created", () => {
  const mapping = resolveBuyItemOrder({ form: "BUNDLE", tier: "premium", companionTier: null });
  assert.throws(
    () =>
      validateIntakeOrder({
        providerSlug: "",
        goal: mapping.goal,
        beneficiaryLocation: mapping.beneficiaryLocation,
        filingMethod: "paper",
        speed: "standard",
        tierSelections: mapping.tierSelections,
        paymentPlan: "installments_3",
        premiumProcessing: false,
        clientName: FAKE_NAME,
        clientEmail: FAKE_EMAIL,
        preferredLanguage: "en",
        installmentDueDates: ["2020-01-01", isoPlus(60)],
      }),
    /after today/i
  );
});
check("Fix 2: the buy form has the date picker (defaults +30 / +60 days) and the route takes the dates", () => {
  assert.ok(buyFormSrc.includes("Pick the days for payments 2 and 3"), "buy form has no date picker");
  assert.ok(buyFormSrc.includes('type="date"'), "buy form date picker is not a date input");
  assert.ok(buyFormSrc.includes("30 * 24 * 60 * 60 * 1000"), "buy form has no +30-day default");
  assert.ok(buyFormSrc.includes("60 * 24 * 60 * 60 * 1000"), "buy form has no +60-day default");
  assert.ok(routeSrc.includes("installmentDueDatesRaw"), "route does not parse the chosen dates");
});
check("Fix 2: the webhook schedules instalments 2–3 after checkout and marks schedule invoices paid on invoice.paid", () => {
  assert.ok(webhookSrc.includes("maybeSchedulePayIn3"), "webhook never schedules Pay in 3");
  assert.ok(webhookSrc.includes("recordPayIn3ScheduleInvoicePaid"), "webhook never marks schedule invoices paid");
  assert.ok(webhookSrc.includes("Pay in 3 scheduled"), "webhook has no scheduling confirmation warning");
});
check("Fix 2: the success page + case page show the schedule — never 'not charged automatically'", () => {
  assert.ok(!popupSuccessSrc.includes("they are not charged automatically"), "success page still says instalments are not charged automatically");
  assert.ok(popupSuccessSrc.includes("charged automatically to the card you paid with"), "success page does not show the automatic charge");
  assert.ok(myCasesSrc.includes("paymentSchedule"), "my-cases does not return the payment schedule");
  assert.ok(realCasesSrc.includes("Payment schedule — Pay in 3"), "case page does not render the payment schedule");
});

console.log(`\n${passed} checks passed.`);
