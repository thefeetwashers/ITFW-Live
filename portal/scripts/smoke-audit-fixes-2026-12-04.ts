// Smoke test for the Dec 4, 2026 audit fixes (C1, C2, C3, B2/C18) — run with:
//   npx -y tsx scripts/smoke-audit-fixes-2026-12-04.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Stripe, no Supabase, no
// real account, nothing charged, nothing deleted:
//   1. FIX 1 (C1): shareLinks() prefixes portal paths with /app, so
//      every ShareButtons call site produces a working link:
//      /free-tools, /free-tools/sponsor-income,
//      /free-tools/visa-bulletin, /scanner. A path already starting
//      with /app is NOT double-prefixed.
//   2. FIX 2 (C3): the Smart Guided Intake picker offers ONLY Pay in
//      Full + Pay in 3 — the filtered plan list is exactly
//      [full_upfront, installments_3]; the component's picker uses
//      that filter (no bare LOCKED_PAYMENT_PLANS.map for the picker);
//      the missing-step copy no longer names Monthly. The Monthly
//      Stripe prices stay in LOCKED_PAYMENT_PLANS (unused, never
//      deleted or archived).
//   3. FIX 3 (C2): /book accepts ?slug= as a fallback for
//      providerSlug, with ?provider= winning when both are given.
//   4. FIX 4 (B2/C18): /portal/filing-companion/page.tsx EXISTS on
//      disk, mounts FilingCompanionPanel, and the case-card links in
//      RealCasesSection + PreparerDashboard point at it with
//      ?caseId= — no page was built in this push because the target
//      already exists.
//   5. Payment test (prepare-only, no charge): the $25 DIY chain is
//      wired — diy_form is price_1UfS5APfd9SRUcvh47Ks9Lw0 ($25,
//      one_time); DiyGuidedFlow's CheckoutButton posts it to
//      /api/checkout with caseId + formCode; /api/checkout delegates
//      to createCheckoutSession; the webhook handles
//      checkout.session.completed via recordCheckoutCompleted
//      (invoice + diy_unlocks, idempotent). KNOWN GAP, asserted as
//      true behaviour, not as readiness: M1 is sent only from POST
//      /api/invoices and M2 only fires for invoice_id sessions, so
//      a DIY $25 payment through /api/checkout gets NEITHER email —
//      see portal/docs/audit-fixes-2026-12-04.md §5. This smoke
//      does NOT claim the payment works end to end.
//   6. Prices unchanged: the locked Stripe price map is still 132.
//
// LIVE (browser only — it cannot be done from this script): the
// copied /app/free-tools link loads; /book?slug=ernaj books Erna;
// the intake picker shows two plans; the Filing Companion link
// lands signed-in; the first real $25 DIY payment. This smoke
// never claims a live check.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { shareLinks } from "../src/lib/freeTools";
import { withBase } from "../src/lib/apiPath";
import { LOCKED_PAYMENT_PLANS } from "../src/lib/intakeCalculator";
import {
  LOCKED_STRIPE_PRICE_COUNT,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const OFFERED_PLANS = LOCKED_PAYMENT_PLANS.filter(
  (p) => p.id === "full_upfront" || p.id === "installments_3"
);

async function main() {
  console.log("AUDIT FIXES (C1/C2/C3/B2-C18) — smoke (Dec 4, 2026)");

  // --- 1. FIX 1: share links carry /app ------------------------------
  await check("shareLinks: all four portal paths get /app, no double prefix", () => {
    const cases: [string, string][] = [
      ["/free-tools", "https://immigration.niptei.com/app/free-tools"],
      ["/free-tools/sponsor-income", "https://immigration.niptei.com/app/free-tools/sponsor-income"],
      ["/free-tools/visa-bulletin", "https://immigration.niptei.com/app/free-tools/visa-bulletin"],
      ["/scanner", "https://immigration.niptei.com/app/scanner"],
    ];
    for (const [path, expected] of cases) {
      const links = shareLinks(path, "t");
      assert.equal(links.url, expected, `${path} → ${links.url}`);
      assert.equal(links.copyText, expected);
      assert.ok(links.whatsapp.includes(encodeURIComponent(expected)), "whatsapp carries the fixed URL");
      assert.ok(links.email.includes(encodeURIComponent(expected)), "email carries the fixed URL");
    }
    assert.equal(
      shareLinks("/app/free-tools", "t").url,
      "https://immigration.niptei.com/app/free-tools",
      "already-prefixed path must not double-prefix"
    );
    assert.equal(withBase("/free-tools"), "/app/free-tools");
    assert.equal(withBase("/app/free-tools"), "/app/free-tools");
  });

  await check("shareLinks call sites: the four pages all route through shareLinks()", () => {
    for (const [file, path] of [
      ["src/app/free-tools/page.tsx", "/free-tools"],
      ["src/app/free-tools/sponsor-income/page.tsx", "/free-tools/sponsor-income"],
      ["src/app/free-tools/visa-bulletin/page.tsx", "/free-tools/visa-bulletin"],
      ["src/app/scanner/page.tsx", "/scanner"],
    ] as const) {
      const src = readFileSync(file, "utf8");
      assert.ok(src.includes("ShareButtons"), `${file} must use ShareButtons`);
      assert.ok(src.includes(`path="${path}"`), `${file} must pass path="${path}"`);
    }
    const buttons = readFileSync("src/components/free-tools/ShareButtons.tsx", "utf8");
    assert.ok(buttons.includes("shareLinks(path, title)"), "ShareButtons must call shareLinks()");
  });

  // --- 2. FIX 2: intake offers Pay in Full + Pay in 3 only -----------
  await check("intake picker: filtered plans are exactly full_upfront + installments_3", () => {
    assert.deepEqual(
      OFFERED_PLANS.map((p) => p.id),
      ["full_upfront", "installments_3"]
    );
    assert.deepEqual(
      OFFERED_PLANS.map((p) => p.label),
      ["Pay in Full", "Pay in 3"]
    );
    // The Monthly prices stay in the locked list — unused, never deleted.
    assert.ok(LOCKED_PAYMENT_PLANS.some((p) => p.id === "monthly_6"), "monthly_6 stays in code");
    assert.ok(LOCKED_PAYMENT_PLANS.some((p) => p.id === "monthly_12"), "monthly_12 stays in code");
  });

  await check("SmartIntakeCalculator source: picker filters, copy names no Monthly", () => {
    const src = readFileSync("src/components/SmartIntakeCalculator.tsx", "utf8");
    assert.ok(
      src.includes('LOCKED_PAYMENT_PLANS.filter((p) => p.id === "full_upfront" || p.id === "installments_3")'),
      "picker must filter to full_upfront + installments_3"
    );
    assert.ok(!src.includes("{LOCKED_PAYMENT_PLANS.map((p) => ("), "bare unfiltered picker must be gone");
    assert.ok(
      src.includes('Choose a payment plan — Pay in Full or Pay in 3.'),
      "missing-step copy must say Pay in Full or Pay in 3"
    );
    assert.ok(!src.includes("Monthly 6 or Monthly 12"), "missing-step copy must not name Monthly");
    assert.ok(!/Monthly — 6 months/.test(src), "component must not render a Monthly label");
  });

  // --- 3. FIX 3: /book?slug= fallback ---------------------------------
  await check("book page: ?slug= falls back for providerSlug, ?provider= wins", () => {
    const src = readFileSync("src/app/book/page.tsx", "utf8");
    assert.ok(
      src.includes('searchParams.get("provider")?.trim() || searchParams.get("slug")?.trim() || null'),
      "providerSlug must read provider first, then slug"
    );
    // provider is read before slug in the || chain, so it wins.
    assert.ok(
      src.indexOf('searchParams.get("provider")') < src.indexOf('searchParams.get("slug")'),
      "?provider= must come first in the fallback chain"
    );
    assert.ok(src.includes("?slug=<slug>"), "header comment must document the slug alias");
  });

  // --- 4. FIX 4: Filing Companion target exists -----------------------
  await check("Filing Companion: page exists, mounts the panel, case cards link to it", () => {
    const page = readFileSync("src/app/portal/filing-companion/page.tsx", "utf8");
    assert.ok(page.includes("FilingCompanionPanel"), "page must mount FilingCompanionPanel");
    assert.ok(page.includes("filingCompanion"), "page must use the filingCompanion lib");
    assert.ok(page.includes("caseId"), "page must be per-case (?caseId=)");
    for (const file of [
      "src/components/portal/RealCasesSection.tsx",
      "src/components/preparer/PreparerDashboard.tsx",
    ]) {
      const src = readFileSync(file, "utf8");
      assert.ok(src.includes("/portal/filing-companion"), `${file} must link to the companion`);
      assert.ok(src.includes("Filing Companion"), `${file} must show the link text`);
    }
    const panel = readFileSync("src/components/filing-companion/FilingCompanionPanel.tsx", "utf8");
    assert.ok(panel.length > 1000, "panel must be a real component, not a stub");
  });

  // --- 5. Payment test wiring (prepare-only, no charge) ---------------
  await check("DIY $25: locked price + guided-flow CheckoutButton + /api/checkout", () => {
    const diy = getLockedPriceByKey("diy_form");
    assert.ok(diy, "diy_form must exist in the locked map");
    assert.equal(diy.priceId, "price_1UfS5APfd9SRUcvh47Ks9Lw0");
    assert.equal(diy.amountCents, 2500);
    assert.equal(diy.kind, "one_time");
    const flow = readFileSync("src/components/diy/DiyGuidedFlow.tsx", "utf8");
    assert.ok(flow.includes("priceId={single.priceId}"), "guided flow must pass the DIY price to CheckoutButton");
    assert.ok(flow.includes('plan="full"'), "DIY checkout must be plan full");
    assert.ok(flow.includes("caseId={caseId}"), "DIY checkout must carry the case id");
    assert.ok(flow.includes("formCode={formCode}"), "DIY checkout must carry the form code");
    const checkout = readFileSync("src/app/api/checkout/route.ts", "utf8");
    assert.ok(checkout.includes("createCheckoutSession"), "/api/checkout must delegate to createCheckoutSession");
    const session = readFileSync("src/lib/checkoutSession.ts", "utf8");
    assert.ok(session.includes("diy_form"), "checkout session lib must handle diy_form");
    assert.ok(session.includes("Already paid"), "double-charge guard must exist for DIY");
  });

  await check("webhook: completed → invoice + unlock recorded; M1/M2 gates as documented", () => {
    const webhook = readFileSync("src/app/api/stripe/webhook/route.ts", "utf8");
    assert.ok(webhook.includes("checkout.session.completed"), "webhook must handle checkout.session.completed");
    assert.ok(webhook.includes("recordCheckoutCompleted"), "webhook must record via recordCheckoutCompleted");
    assert.ok(webhook.includes("constructEvent"), "webhook must verify the Stripe signature");
    const records = readFileSync("src/lib/webhookRecords.ts", "utf8");
    assert.ok(records.includes('from("invoices").insert'), "record must insert the invoice row");
    assert.ok(records.includes('from("diy_unlocks").insert'), "record must insert the diy_unlocks row");
    assert.ok(records.includes("alreadyRecorded"), "record must be idempotent");
    // TRUE behaviour, not readiness: M2 fires only for invoice_id
    // sessions (rail a). A DIY /api/checkout session carries no
    // invoice_id, so it gets no M2 — known gap, docs §5.
    assert.ok(
      webhook.includes("recorded.markedInvoicePaid && recorded.invoiceId"),
      "M2 gate must be markedInvoicePaid + invoiceId"
    );
    const invoices = readFileSync("src/app/api/invoices/route.ts", "utf8");
    assert.ok(invoices.includes("sendInvoiceEmailWithLink"), "M1 must be sent from POST /api/invoices only");
    assert.ok(!records.includes("sendInvoiceEmailWithLink"), "webhook record must NOT send M1 (the gap)");
    assert.ok(!records.includes("sendInvoicePaidEmail"), "webhook record must NOT send M2 itself (the gate lives in the route)");
  });

  // --- 6. Locked prices unchanged --------------------------------------
  await check("locked Stripe price map is still 132", () => {
    assert.equal(LOCKED_STRIPE_PRICE_COUNT, 132);
  });

  console.log(`\nAUDIT FIXES — ${passed} checks passed`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
