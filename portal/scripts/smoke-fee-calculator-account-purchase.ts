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
//      option + Review $99 / Human Review $199 always shown;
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
  type PaymentPlanType,
  type SpeedId,
  type TierId,
} from "../src/lib/intakeCalculator";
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
check("buy form: attorney/DOJ option + Review $99 / Human Review $199 always shown", () => {
  assert.ok(buyFormSrc.includes("/professionals"), "buy form has no attorney directory link");
  assert.ok(buyFormSrc.includes("EOIR roster"), "buy form has no DOJ roster link");
  assert.ok(buyFormSrc.includes("Review ($99 per form)"), "buy form does not show Review $99");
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

// --- 12. Mixed cart --------------------------------------------------------
check("a mixed cart splits cleanly: priced item buyable, quoted item quotable, neither charged for the other", () => {
  assert.equal(isBuyableServiceItem({ kind: "form", form: "N-400", tier: "standard" }), true);
  assert.equal(isBuyableServiceItem({ kind: "quoted", form: "I-526E", tier: null }), false);
  assert.deepEqual(parseBuyItem("quoted:I-526E:"), { kind: "quoted", form: "I-526E", tier: null });
  assert.equal(buyItemPrepPriceDollars({ kind: "quoted", form: "I-526E", tier: null }), null);
  assert.equal(isUnpricedForm("I-526E"), true);
});

console.log(`\n${passed} checks passed.`);
