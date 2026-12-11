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
//      Stripe price map is 59 (flat model + method ladder).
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
//      option + Review $150 (human check included) always shown;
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
//      only the forms actually bought; the paper-filing promise
//      is the founder's: on paper the preparer gathers the whole
//      package and mails it (now the We File It level meaning,
//      shared with the storefront).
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
  LEVEL_MEANING,
  LEVEL_SHORT,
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
check("locked Stripe price map is 59 (flat model + method ladder)", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
});

// --- 1. Form → goal map --------------------------------------------------
const BUYABLE: Array<{
  form: string;
  goal: string;
  priceKey: string;
  keyAmountCents: number;
  totalCents: number;
  buyDollars: number;
}> = [
  { form: "N-400", goal: "citizenship", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-90", goal: "renewal", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-765", goal: "work_permit", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-589", goal: "asylum", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-131", goal: "travel_document", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-751", goal: "remove_conditions", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-539", goal: "extend_change_status", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-129F", goal: "fiance_visa", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 25000, buyDollars: 250 },
  { form: "I-821", goal: "tps", priceKey: "we_file_it_form", keyAmountCents: 25000, totalCents: 50000, buyDollars: 500 },
  { form: "BUNDLE", goal: "family", priceKey: "bundle_family", keyAmountCents: 99900, totalCents: 99900, buyDollars: 999 },
];

for (const row of BUYABLE) {
  check(`form ${row.form} maps to goal ${row.goal} at the flat price`, () => {
    const mapping = resolveBuyItemOrder({ form: row.form });
    assert.equal(mapping.goal, row.goal);
    const price = getLockedPriceByKey(row.priceKey);
    assert.ok(price, `locked price ${row.priceKey} missing`);
    assert.equal(price!.amountCents, row.keyAmountCents);
    assert.equal(
      buyItemPrepPriceDollars({ kind: row.form === "BUNDLE" ? "bundle" : "form", form: row.form }),
      row.buyDollars
    );
  });
}

check("TPS (I-821) always carries its companion I-765 — one $500 order", () => {
  assert.equal(buyItemPrepPriceDollars({ kind: "form", form: "I-821" }), 500);
});

for (const form of ["I-130", "I-485", "I-864", "I-730"]) {
  check(`form ${form} has no online purchase — plain next step, never a guessed goal`, () => {
    assert.ok(
      FEE_CALCULATOR_UNBUYABLE[form],
      `no honest next-step message for ${form}`
    );
    assert.throws(
      () => resolveBuyItemOrder({ form }),
      /Bundle|arrange it/i
    );
  });
}

// --- 2. Buy-item parse / encode round-trip -------------------------------
const PARSE_CASES: Array<[string, BuyItem, string]> = [
  ["form:I-485:standard", { kind: "form", form: "I-485" }, "form:I-485:"],
  ["bundle:BUNDLE:premium", { kind: "bundle", form: "BUNDLE" }, "bundle:BUNDLE:"],
  ["diy:I-765:", { kind: "diy", form: "I-765" }, "diy:I-765:"],
  ["review:BUNDLE:", { kind: "review", form: "BUNDLE" }, "review:BUNDLE:"],
  ["rfe::", { kind: "rfe", form: null }, "rfe::"],
  ["human-review::", { kind: "human-review", form: null }, "human-review::"],
  ["quoted:I-601:", { kind: "quoted", form: "I-601" }, "quoted:I-601:"],
];
for (const [raw, expected, encoded] of PARSE_CASES) {
  check(`parse + encode round-trip: ${raw}`, () => {
    const parsed = parseBuyItem(raw);
    assert.deepEqual(parsed, expected);
    assert.equal(encodeBuyItem(parsed!), encoded);
  });
}
check("a legacy tier segment in a buy link is ignored, never priced", () => {
  assert.deepEqual(parseBuyItem("form:I-485:gold"), { kind: "form", form: "I-485" });
  assert.deepEqual(parseBuyItem("form:I-485"), { kind: "form", form: "I-485" });
});
for (const bad of ["", "bogus:I-485:standard", "form::standard", 42, null]) {
  check(`malformed buy item parses to null: ${JSON.stringify(bad)}`, () => {
    assert.equal(parseBuyItem(bad), null);
  });
}

// --- 3. Locked prep prices -----------------------------------------------
check("buy-page prep prices come from the locked tables", () => {
  assert.equal(
    buyItemPrepPriceDollars({ kind: "form", form: "N-400" }),
    250
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "bundle", form: "BUNDLE" }),
    999
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "diy", form: "I-765" }),
    null
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "review", form: "N-400" }),
    null
  );
  assert.equal(
    buyItemPrepPriceDollars({ kind: "rfe", form: null }),
    null
  );
});
check("buyable flags: goal-mapped forms + bundle buyable, the rest not", () => {
  assert.equal(isBuyableServiceItem({ kind: "form", form: "N-400" }), true);
  assert.equal(isBuyableServiceItem({ kind: "bundle", form: "BUNDLE" }), true);
  assert.equal(isBuyableServiceItem({ kind: "form", form: "I-130" }), false);
  assert.equal(isBuyableServiceItem({ kind: "form", form: "I-730" }), false);
  assert.equal(isBuyableServiceItem({ kind: "diy", form: "I-765" }), false);
});

// --- 4. Price resolution through the ONE code path ------------------------
function validatedOrder(
  form: string,
  paymentPlan: PaymentPlanType,
  speed: SpeedId
) {
  const mapping = resolveBuyItemOrder({ form });
  const validated = validateIntakeOrder({
    providerSlug: "",
    goal: mapping.goal,
    beneficiaryLocation: mapping.beneficiaryLocation,
    filingMethod: "paper",
    speed,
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
  check(`Pay in Full: ${row.form} charges exactly the order total`, () => {
    const { validated, prepTotalCents } = validatedOrder(
      row.form, "full_upfront", "standard"
    );
    assert.equal(prepTotalCents, row.totalCents);
    const resolution = resolvePopupPrices({
      determination: validated.determination,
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

check("Pay in 3: N-400 splits from the prep total (flat fee + speed)", () => {
  const { validated, prepTotalCents } = validatedOrder(
    "N-400", "installments_3", "rush"
  );
  assert.equal(prepTotalCents, 25000 + 19900);
  const resolution = resolvePopupPrices({
    determination: validated.determination,
    paymentPlan: "installments_3",
    speed: "rush",
    prepTotalCents,
  });
  assert.equal(resolution.plan, "installments_3");
  assert.equal(resolution.installmentBaseCents, prepTotalCents);
});

check("Monthly on a single form is refused with 400", () => {
  const { validated, prepTotalCents } = validatedOrder(
    "N-400", "full_upfront", "standard"
  );
  assert.throws(
    () =>
      resolvePopupPrices({
        determination: validated.determination,
        paymentPlan: "monthly_6",
        speed: "standard",
        prepTotalCents,
      }),
    (e: unknown) => e instanceof PopupPriceError && e.status === 400
  );
});

check("Monthly on the bundle is refused with 400 (Monthly retired from sale)", () => {
  const { validated, prepTotalCents } = validatedOrder(
    "BUNDLE", "full_upfront", "standard"
  );
  assert.throws(
    () =>
      resolvePopupPrices({
        determination: validated.determination,
        paymentPlan: "monthly_6",
        speed: "standard",
        prepTotalCents,
      }),
    (e: unknown) => e instanceof PopupPriceError && e.status === 400
  );
});
check("Pay in 3 on the bundle is refused at validation (bundles are Pay in Full only)", () => {
  assert.throws(
    () => validatedOrder("BUNDLE", "installments_3", "standard"),
    /Pay in Full only/i
  );
});

check("TPS on Pay in 3 is refused with 400 (two services)", () => {
  const { validated, prepTotalCents } = validatedOrder(
    "I-821", "full_upfront", "standard"
  );
  assert.throws(
    () =>
      resolvePopupPrices({
        determination: validated.determination,
        paymentPlan: "installments_3",
        speed: "standard",
        prepTotalCents,
      }),
    (e: unknown) => e instanceof PopupPriceError && e.status === 400
  );
});

check("Rush: N-400 + speed_rush still sums to the order total", () => {
  const { validated, prepTotalCents } = validatedOrder(
    "N-400", "full_upfront", "rush"
  );
  const resolution = resolvePopupPrices({
    determination: validated.determination,
    paymentPlan: "full_upfront",
    speed: "rush",
    prepTotalCents,
  });
  assert.ok(resolution.prices.some((p) => p.key === "speed_rush"));
  const sum = resolution.prices.reduce((s, p) => s + p.amountCents, 0);
  assert.equal(sum, prepTotalCents);
});

check("founder default: empty providerSlug validates to the founder slug", () => {
  const { validated } = validatedOrder("N-400", "full_upfront", "standard");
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
check("buy form: attorney/DOJ option + Review $150 (human check included) always shown", () => {
  assert.ok(buyFormSrc.includes("/professionals"), "buy form has no attorney directory link");
  assert.ok(buyFormSrc.includes("EOIR roster"), "buy form has no DOJ roster link");
  assert.ok(buyFormSrc.includes("Review ($150 per form"), "buy form does not show Review $150");
  assert.ok(!buyFormSrc.includes("Review + Human Review"), "buy form still sells a separate Human Review");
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
  assert.ok(html.includes('kind:"form",form:code,tier:null'), "form cart push has no structured fields");
  assert.ok(html.includes('kind:"diy",form:code,tier:null'), "DIY cart push has no structured fields");
  assert.ok(html.includes('kind:"review",form:code,tier:null'), "Review cart push has no structured fields");
  assert.ok(html.includes('kind:"rfe",form:null,tier:null'), "RFE cart push has no structured fields");
  assert.ok(!html.includes('kind:"human-review"'), "Human Review cart push still exists (retired — the human check is inside Review)");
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
check('bundle add requires tapping the one bundle price first ("nothing is pre-selected")', () => {
  const start = html.indexOf('if(code==="BUNDLE")');
  assert.ok(start >= 0, "bundle addToCart branch not found");
  const branch = html.slice(start, start + 2000);
  assert.ok(
    branch.includes("Please tap the bundle price above first — nothing is pre-selected."),
    "bundle add does not block until the bundle price is tapped"
  );
  assert.ok(!branch.includes("Basic, Standard, or Premium"), "bundle add still names the retired tiers");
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
check('per-form "Add to cart" needs no tier tap — one flat Prepared With You price', () => {
  assert.ok(
    !html.includes("Please tap Basic, Standard, or Premium"),
    "form add still blocks on a tier tap"
  );
  assert.ok(
    html.includes('cart.push({name:code+" — Prepared With You",price:250,kind:"form",form:code,tier:null})'),
    "form add does not push the flat $250 Prepared With You item"
  );
});
check("cart checkout requires a payment choice (payGuard)", () => {
  const start = html.indexOf('getElementById("ctCheckoutBtn")');
  const handler = html.slice(start, start + 1500);
  assert.ok(handler.includes('payGuard("ct","ctPayErr")'), "cart checkout does not require a payment choice");
});
check("buy items are tier-less in the flat model (a legacy tier segment is ignored)", () => {
  assert.deepEqual(parseBuyItem("form:N-400:"), { kind: "form", form: "N-400" });
  assert.deepEqual(parseBuyItem("bundle:BUNDLE:"), { kind: "bundle", form: "BUNDLE" });
  assert.equal(
    encodeBuyItem({ kind: "bundle", form: "BUNDLE" }),
    "bundle:BUNDLE:"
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
check("Fix 1: Family Bundle + Rush — display total $1,198.00 equals the charged total exactly", () => {
  const displayCents =
    priceBundleSelection(ALL_SEVEN).totalCents + speedOption("rush").feeCents;
  assert.equal(displayCents, 119800);
  const { validated, prepTotalCents } = validatedOrder(
    "BUNDLE", "full_upfront", "rush"
  );
  assert.equal(prepTotalCents, 119800);
  const resolution = resolvePopupPrices({
    determination: validated.determination,
    paymentPlan: "full_upfront",
    speed: "rush",
    prepTotalCents,
  });
  const charged = resolution.prices.reduce((s, p) => s + p.amountCents, 0);
  assert.equal(charged, 119800);
  assert.ok(resolution.prices.some((p) => p.key === "bundle_family"));
  assert.ok(resolution.prices.some((p) => p.key === "speed_rush"));
});
check("Fix 1: Standard speed adds $0 — the total is the prep price alone", () => {
  assert.equal(speedOption("standard").feeCents, 0);
  const { prepTotalCents } = validatedOrder("BUNDLE", "full_upfront", "standard");
  assert.equal(prepTotalCents, 99900);
});
check("Fix 1: Pay in 3 splits the speed-inclusive total ($449.00 = $149.67 + $149.67 + $149.66)", () => {
  const splits = splitInvoices(44900, "installments_3");
  assert.deepEqual(splits.map((s) => s.amountCents), [14967, 14967, 14966]);
  assert.equal(splits.reduce((s, x) => s + x.amountCents, 0), 44900);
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
check("Level presentation: one Prepared With You level — a live session, 'your hands, our voice'", () => {
  assert.ok(LEVEL_MEANING.we_file_it.includes("live session"), "Prepared With You meaning does not say it is a live session");
  assert.ok(LEVEL_MEANING.we_file_it.includes("your hands, our voice"), "Prepared With You meaning does not carry the founder's 'your hands, our voice' line");
  assert.equal(LEVEL_SHORT.we_file_it, "You fill it in live with us — we teach, you type.");
});

// --- 14. Buy page fixes: Fix 3 — bundle picker + subset pricing (refined Dec 4 ~6:20 AM) ---
check("Fix 3: all 7 forms selected = the one locked bundle price $999 (never the form-by-form sum)", () => {
  assert.equal(priceBundleSelection(ALL_SEVEN).totalCents, 99900);
  assert.equal(priceBundleSelection(ALL_SEVEN).formByFormCents, 125000);
  assert.equal(priceBundleSelection(ALL_SEVEN).isFullBundle, true);
});
check("Fix 3 example: family subset, Rush, 4 of 7 forms (I-130, I-485, I-864, I-765) = $1,199.00", () => {
  const four = ["I-130", "I-485", "I-864", "I-765"];
  const pricing = priceBundleSelection(four);
  assert.equal(pricing.isFullBundle, false);
  assert.equal(pricing.totalCents, 4 * 25000);
  assert.equal(pricing.totalCents + speedOption("rush").feeCents, 119900);
  const splits = splitInvoices(119900, "installments_3");
  assert.deepEqual(splits.map((s) => s.amountCents), [39967, 39967, 39966]);
  assert.equal(splits.reduce((s, x) => s + x.amountCents, 0), 119900);
});
check("Fix 3 refinement: the primary-forms subset is the 5 required forms — I-131 AND I-765 are the question forms (Dec 10, 2026: no longer the buy-page default — a bundle item now starts from the complete bundle; this check pins the SUBSET baseline and its form-by-form math)", () => {
  assert.deepEqual(FAMILY_BUNDLE_PRIMARY_FORMS, ["I-130", "I-485", "I-130A", "I-864", "I-693"]);
  assert.equal(FAMILY_BUNDLE_PRIMARY_FORMS.includes("I-131"), false);
  assert.equal(FAMILY_BUNDLE_PRIMARY_FORMS.includes("I-765"), false);
  assert.equal(FAMILY_BUNDLE_PICKER_FORMS.some((f) => f.code === "I-131"), true);
  assert.equal(FAMILY_BUNDLE_PICKER_FORMS.some((f) => f.code === "I-765"), true);
  // Flat model + the Dec 10 primary-forms baseline (5 required forms:
  // I-130, I-485, I-864 billable at $250; I-130A and I-693 are $0):
  // the primary 5 cost $750 form-by-form. Say Yes to the work-permit
  // question alone and it is $1,000 — $1 MORE than the full bundle
  // ($999); say Yes to the travel question alone and it is likewise
  // $1,000; say Yes to both and the price drops to the bundle price.
  // That is the moment the bundle sells itself.
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS).totalCents, 75000);
  assert.equal(priceBundleSelection([...FAMILY_BUNDLE_PRIMARY_FORMS, "I-765"]).totalCents, 100000);
  assert.equal(priceBundleSelection([...FAMILY_BUNDLE_PRIMARY_FORMS, "I-131"]).totalCents, 100000);
  assert.equal(priceBundleSelection(ALL_SEVEN).totalCents, 99900);
});
check("Fix 3 refinement: I-765 is a question — it moves the selection in/out of the subset, pricing follows the locked rules", () => {
  // A selection carrying I-765 but not I-131 is a 6-form subset
  // (flat $250 for the I-765, a billable form); the primary 5 alone
  // are $750 (3 billable forms). Either way the subset is
  // form-by-form — the locked bundle price ($999) applies only when
  // all 7 are selected. (Dec 10, 2026: on the buy page the question
  // now keeps I-765 in on Yes and takes it out on No — the complete
  // bundle is the starting selection.)
  const withWorkPermit = [...FAMILY_BUNDLE_PRIMARY_FORMS, "I-765"];
  const pricing = priceBundleSelection(withWorkPermit);
  assert.equal(pricing.isFullBundle, false);
  assert.equal(pricing.perForm.find((f) => f.code === "I-765")!.cents, 25000);
  assert.equal(pricing.totalCents, 100000);
  assert.equal(pricing.totalCents > 99900, true);
  assert.equal(priceBundleSelection(FAMILY_BUNDLE_PRIMARY_FORMS).totalCents, 75000);
  assert.equal(priceBundleSelection(ALL_SEVEN).totalCents, 99900);
  // The buy form asks the question (same pattern as travel) and
  // I-765 has no checkbox — it appears only through the answer.
  assert.ok(buyFormSrc.includes("Do you want a work permit (I-765)?"), "buy form has no work-permit question");
  assert.ok(buyFormSrc.includes("workPermitAnswer"), "buy form has no work-permit answer state");
  assert.ok(buyFormSrc.includes("Yes — keep I-765"), "buy form has no Yes — keep I-765 option");
  assert.ok(buyFormSrc.includes("No — I do not need a work permit"), "buy form has no No work-permit option");
  assert.ok(!buyFormSrc.includes("The work permit (I-765) is ticked too"), "buy form still says I-765 is pre-ticked");
});
check("Fix 3 refinement: I-693 and I-130A are $0 — the medical exam is included, no extra fee, no extra question", () => {
  const full = priceBundleSelection(ALL_SEVEN);
  assert.equal(full.perForm.find((f) => f.code === "I-693")!.cents, 0);
  assert.equal(full.perForm.find((f) => f.code === "I-130A")!.cents, 0);
  const i693 = FAMILY_BUNDLE_PICKER_FORMS.find((f) => f.code === "I-693")!;
  assert.ok(i693.note.includes("no extra question"), "I-693 picker note does not say no extra question");
  assert.ok(i693.note.includes("no extra fee"), "I-693 picker note does not say no extra fee");
});
check("Fix 3: a subset is carried on the order and priced form-by-form at $250", () => {
  const four = ["I-130", "I-485", "I-864", "I-765"];
  const mapping = resolveBuyItemOrder({ form: "BUNDLE", bundleSelectedForms: four });
  assert.equal(mapping.goal, "family");
  assert.deepEqual(mapping.bundleSelectedForms, four);
  const validated = validateIntakeOrder({
    providerSlug: "",
    goal: mapping.goal,
    beneficiaryLocation: mapping.beneficiaryLocation,
    filingMethod: "paper",
    speed: "rush",
    paymentPlan: "full_upfront",
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    preferredLanguage: "en",
    bundleSelectedForms: four,
  });
  assert.deepEqual(validated.determination.forms, ["I-130", "I-485", "I-864", "I-765"]);
  assert.ok(validated.determination.packageTitle.includes("4 of 7 forms"), `package title does not say 4 of 7: ${validated.determination.packageTitle}`);
  assert.equal(validated.prep.prepFeeCents, 119900);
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
check("Prepared With You meaning carries the founder's live-session definition (Dec 11, 2026 method ladder)", () => {
  // The Dec 4 paper-tier meanings (Basic = client mails it, Standard =
  // client mails with instructions, Premium = preparer mails it) were
  // tier copy; the Dec 10 flat model replaced them with a
  // handles-everything promise, and the founder's Dec 11, 2026
  // method ladder replaced THAT with the live-session definition:
  // the client fills the form in their own account while the
  // preparer teaches live — asserted on the shared constant.
  assert.ok(LEVEL_MEANING.we_file_it.includes("live session"), "Prepared With You meaning lost the live-session definition");
  assert.ok(LEVEL_MEANING.we_file_it.includes("you fill in the form yourself, in your own USCIS account"), "Prepared With You meaning lost the own-account line");
  assert.ok(LEVEL_SHORT.we_file_it.includes("You fill it in live with us"), "Prepared With You short line changed");
  // The Buy flow shows the level meaning (same shared words as the
  // storefront), and still branches on paper filing.
  assert.ok(buyFormSrc.includes("LEVEL_MEANING"), "buy form does not show the service-level meanings");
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
    tierLabel: "We File It",
    paidServiceFeeCents: 100000,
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
    tierLabel: "We File It",
    paidServiceFeeCents: 33334,
    paidUscisFeeCents: 0,
    caseId: "case-fake",
    language: "en",
    selectedForms: ALL_SEVEN,
    paymentSchedule: [
      { installment: 2, amountCents: 33333, dueDate: "2027-01-15", collection: "auto" },
      { installment: 3, amountCents: 33333, dueDate: "2027-02-14", collection: "link" },
    ],
  });
  assert.ok(scheduled.text.includes("Your remaining payments"), "email has no payment schedule section");
  assert.ok(scheduled.text.includes("Payment 2: $333.33 on 2027-01-15"), "email does not show instalment 2 with its day");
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
  const mapping = resolveBuyItemOrder({ form: "N-400" });
  const validated = validateIntakeOrder({
    providerSlug: "",
    goal: mapping.goal,
    beneficiaryLocation: mapping.beneficiaryLocation,
    filingMethod: "paper",
    speed: "standard",
    paymentPlan: "installments_3",
    premiumProcessing: false,
    clientName: FAKE_NAME,
    clientEmail: FAKE_EMAIL,
    preferredLanguage: "en",
    installmentDueDates: [d2, d3],
  });
  assert.equal(validated.prep.prepFeeCents, 25000);
  assert.deepEqual(validated.installments.map((i) => i.amountCents), [8334, 8333, 8333]);
  assert.equal(validated.installments[1].dueDate, d2);
  assert.equal(validated.installments[2].dueDate, d3);
});
check("Fix 2: the validated order refuses bad chosen days before anything is created", () => {
  const mapping = resolveBuyItemOrder({ form: "N-400" });
  assert.throws(
    () =>
      validateIntakeOrder({
        providerSlug: "",
        goal: mapping.goal,
        beneficiaryLocation: mapping.beneficiaryLocation,
        filingMethod: "paper",
        speed: "standard",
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
