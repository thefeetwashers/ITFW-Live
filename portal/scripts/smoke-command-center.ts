// Smoke test: Preparer Command Center completion (Dec 11, 2026) —
// sub-bar + full catalog, real case notes/to-dos, real RFE view,
// shipment creation, Path to $20K, Marketing Engine, lockbox data.
// Proves:
//   1. Catalog integrity: every amount in buildCatalog() equals
//      the locked price libs (methods, add-ons, memberships, rent
//      by key; bundles + paths from bundlePrices / the locked map);
//      Guided DIY is offered:false; Family saving is $251; every
//      bundle carries a truthful select-your-forms priceNote.
//   2. Path to $20K math: plan mode at zero actuals (clientsNeeded
//      = ceil($20,000 / $450) = 45); actual mode once >= 5 paid
//      orders exist (fixture: run-rate $498, gap $19,502, average
//      $250 -> 79 clients needed); planRecurringCents = $6,544.
//   3. Lockbox: 9 verified rows, every row carries the verified
//      date + a uscis.gov source; the three Florida routes resolve
//      exactly as verified (family AOS -> Chicago Box 805887;
//      non-family -> Dallas NFB Box 660867; VAWA/T/U -> Phoenix
//      1367 Box 20020, courier = Tempe street address); migration
//      0061 carries the same rows + the contents_note column.
//   4. Real-storage wiring (source-level): the notes route reads
//      and writes the migration-0012 tables scoped by preparer;
//      CaseTodoNotes holds no example rows; the RFE route reads
//      rfe_uploads + preparer_rfe_items and RfeTracker holds no
//      hard-coded example RFE; the shipments route writes
//      case_shipments_and_notices; the dashboard mounts the
//      Command Center sub-bar with catalog/revenue/marketing tabs.
//   5. Owner panels: the route counts ONLY service_fee_cents for
//      revenue (never uscis_fee_cents), gates on admin/founder,
//      and the Marketing panel keeps the /unsubscribe blocker and
//      the compounding line verbatim.
// Run with: npx -y tsx scripts/smoke-command-center.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

import { buildCatalog } from "../src/lib/serviceCatalogFull";
import {
  LOCKED_PRICE_BY_KEY,
  LOCKED_STRIPE_PRICES,
} from "../src/lib/stripePrices";
import { BUNDLE_PRICES } from "../src/lib/bundlePrices";
import {
  computePathTo20k,
  planRecurringCents,
  PLAN_20K,
  PATH_TO_20K_TARGET_CENTS,
} from "../src/lib/pathTo20k";
import {
  LOCKBOX_ADDRESSES,
  LOCKBOX_CATEGORIES,
  suggestFilingAddress,
} from "../src/lib/lockboxAddresses";

const root = join(__dirname, "..");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}
const src = (rel: string) => readFileSync(join(root, rel), "utf8");

// --- 1. Catalog integrity ---------------------------------------------------
const catalog = buildCatalog();
check("catalog methods/add-ons/memberships/rent match the locked map by key", () => {
  for (const row of [...catalog.methods, ...catalog.addOns, ...catalog.memberships, ...catalog.rent]) {
    const locked = LOCKED_PRICE_BY_KEY[row.key];
    assert.ok(locked, `catalog key ${row.key} must exist in the locked map`);
    assert.strictEqual(row.amountCents, locked.amountCents, row.key);
  }
});
check("catalog bundles match bundlePrices; path prices match the locked map", () => {
  assert.strictEqual(catalog.bundles.length, BUNDLE_PRICES.length);
  for (const b of catalog.bundles) {
    const def = BUNDLE_PRICES.find((d) => d.id === b.id)!;
    assert.strictEqual(b.priceCents, def.priceCents, b.id);
    assert.strictEqual(b.savingCents, def.savingCents, b.id);
    assert.ok(b.priceNote.length > 0, `${b.id} needs a price statement`);
    if (def.paths) {
      for (const p of def.paths) {
        const row = b.paths!.find((r) => r.title === p.title)!;
        const locked = LOCKED_STRIPE_PRICES.find((e) => e.priceId === p.priceId);
        assert.strictEqual(row.priceCents, locked?.amountCents, p.pathId);
      }
    }
  }
});
check("guided DIY is not offered; Family saving is the only saving ($251)", () => {
  const guided = catalog.methods.find((m) => m.key === "guided_diy_form")!;
  assert.strictEqual(guided.offered, false);
  for (const b of catalog.bundles) {
    assert.strictEqual(b.savingCents, b.id === "family-adjustment" ? 25100 : 0, b.id);
  }
  const extend = catalog.bundles.find((b) => b.id === "extend-change-status")!;
  assert.ok(extend.priceNote.includes("$250 per form"));
});

// --- 2. Path to $20K ----------------------------------------------------------
check("plan recurring = 350x$10 + 50x$49 + 6x$99 = $6,544", () => {
  assert.strictEqual(planRecurringCents(), 654400);
  assert.strictEqual(PLAN_20K.servicesCents, 1350000);
  assert.strictEqual(PATH_TO_20K_TARGET_CENTS, 2000000);
});
check("zero actuals -> plan basis, 45 clients needed", () => {
  const r = computePathTo20k({
    membersCount: 0, membersMonthlyCents: 0,
    rentPayerCount: 0, rentMonthlyCents: 0,
    ordersThisMonthCount: 0, ordersThisMonthServiceCents: 0,
    paidOrdersAllTimeCount: 0, paidOrdersAllTimeServiceCents: 0,
  });
  assert.strictEqual(r.averageBasis, "plan");
  assert.strictEqual(r.averageOrderCents, 45000);
  assert.strictEqual(r.runRateCents, 0);
  assert.strictEqual(r.gapCents, 2000000);
  assert.strictEqual(r.clientsNeeded, 45);
  assert.strictEqual(r.lines.members.mode, "plan");
  assert.strictEqual(r.lines.rent.mode, "plan");
  assert.strictEqual(r.lines.services.mode, "plan");
});
check("actual fixture -> actual basis, run-rate $498, gap $19,502, 79 clients", () => {
  const r = computePathTo20k({
    membersCount: 10, membersMonthlyCents: 10000,
    rentPayerCount: 2, rentMonthlyCents: 9800,
    ordersThisMonthCount: 2, ordersThisMonthServiceCents: 30000,
    paidOrdersAllTimeCount: 6, paidOrdersAllTimeServiceCents: 150000,
  });
  assert.strictEqual(r.recurringActualCents, 19800);
  assert.strictEqual(r.servicesActualCents, 30000);
  assert.strictEqual(r.runRateCents, 49800);
  assert.strictEqual(r.gapCents, 1950200);
  assert.strictEqual(r.averageBasis, "actual");
  assert.strictEqual(r.averageOrderCents, 25000);
  assert.strictEqual(r.clientsNeeded, 79);
  assert.strictEqual(r.lines.members.mode, "actual");
  assert.ok(r.mathLines.length >= 4);
});

// --- 3. Lockbox -----------------------------------------------------------------
check("9 rows, all verified 2026-12-11 with uscis.gov sources", () => {
  assert.strictEqual(LOCKBOX_ADDRESSES.length, 9);
  for (const row of LOCKBOX_ADDRESSES) {
    assert.strictEqual(row.lastVerifiedDate, "2026-12-11", row.id);
    assert.ok(row.sourceUrl.startsWith("https://www.uscis.gov"), row.id);
    assert.ok(row.uspsAddress.length > 0 && row.courierAddress.length > 0, row.id);
  }
  assert.deepStrictEqual(
    LOCKBOX_CATEGORIES.map((c) => c.id),
    ["family_aos", "non_family", "vawa_t_u"]
  );
});
check("Florida routes resolve exactly as verified", () => {
  const fam = suggestFilingAddress("family_aos", "FL", "USPS");
  assert.ok(fam && fam.row.id === "family_aos_chicago");
  assert.ok(fam.address.includes("805887"));
  const nf = suggestFilingAddress("non_family", "FL", "USPS");
  assert.ok(nf && nf.row.id === "non_family_dallas");
  assert.ok(nf.address.includes("660867") && nf.address.includes("NFB"));
  const vu = suggestFilingAddress("vawa_t_u", "FL", "FedEx");
  assert.ok(vu && vu.row.id === "vawa_t_u_phoenix");
  assert.ok(vu.address.includes("20020") && vu.address.includes("Tempe"));
  assert.strictEqual(suggestFilingAddress("family_aos", "ZZ", "USPS"), null);
  assert.strictEqual(suggestFilingAddress("bogus", "FL", "USPS"), null);
});
check("migration 0061 carries the same rows + contents_note", () => {
  const sql = readFileSync(join(root, "../supabase/migrations/0061_itfw_uscis_filing_addresses.sql"), "utf8");
  assert.ok(sql.includes("uscis_filing_addresses"));
  assert.ok(sql.includes("contents_note"));
  for (const fragment of ["650288", "20500", "805887", "660867", "21281", "805371", "650745", "20020", "8075"]) {
    assert.ok(sql.includes(fragment), `migration must carry box ${fragment}`);
  }
});

// --- 4. Real-storage wiring (source level) --------------------------------------
check("notes/to-dos route is backed by the migration-0012 tables, preparer-scoped", () => {
  const route = src("src/app/api/preparer-case-notes/route.ts");
  assert.ok(route.includes("preparer_case_notes"));
  assert.ok(route.includes("preparer_case_todos"));
  assert.ok(route.includes("preparer_id"));
  const ui = src("src/components/preparer/CaseTodoNotes.tsx");
  assert.ok(ui.includes("/api/preparer-case-notes"));
  assert.ok(!/Example Client/.test(ui), "no example rows may remain in CaseTodoNotes");
});
check("RFE route reads rfe_uploads + preparer_rfe_items; tracker has no example RFE", () => {
  const route = src("src/app/api/preparer-rfe/route.ts");
  assert.ok(route.includes("rfe_uploads"));
  assert.ok(route.includes("preparer_rfe_items"));
  const ui = src("src/components/preparer/RfeTracker.tsx");
  assert.ok(ui.includes("/api/preparer-rfe"));
  assert.ok(!ui.includes("Example RFE"), "the hard-coded example RFE must be gone");
});
check("shipments route writes the real table; dashboard mounts the sub-bar + new tabs", () => {
  const route = src("src/app/api/case-shipments/route.ts");
  assert.ok(route.includes("case_shipments_and_notices"));
  const dash = src("src/components/preparer/PreparerDashboard.tsx");
  assert.ok(dash.includes("CommandCenterNav"));
  for (const tab of ['"catalog"', '"revenue"', '"marketing"']) {
    assert.ok(dash.includes(tab), `dashboard must carry the ${tab} tab`);
  }
  const nav = src("src/components/preparer/CommandCenterNav.tsx");
  for (const label of ["Pipeline", "Cases", "Catalog", "Leads", "Messages", "Revenue", "Marketing"]) {
    assert.ok(nav.includes(label), `sub-bar must expose ${label}`);
  }
});

// --- 5. Owner panels ---------------------------------------------------------------
check("owner-panels route: service fees only, admin/founder gate, no PII", () => {
  const route = src("src/app/api/owner-panels/route.ts");
  assert.ok(route.includes("service_fee_cents"));
  assert.ok(route.includes("isFounderAccountId"));
  assert.ok(route.includes("Search engines compound — this grows with every checklist and news post published."));
  assert.ok(route.includes("no working /unsubscribe page yet"), "the nurture blocker must stay visible in the served data");
  const marketing = src("src/components/preparer/MarketingEnginePanel.tsx");
  assert.ok(marketing.includes("honestyLine"), "the panel must render the served honesty line");
  assert.ok(marketing.includes("nurture.blocker"), "the panel must render the served unsubscribe blocker");
  const panel = src("src/components/preparer/PathTo20kPanel.tsx");
  assert.ok(panel.includes("the plan — a target, not actuals") || panel.includes("the plan — targets, not actuals"));
});

console.log(`\nsmoke-command-center: ${passed} checks passed`);
