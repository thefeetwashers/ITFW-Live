// Smoke — Part 7 (three Register doors + the Filing Desk) and
// Part 8 (founder has no storefront), Dec 11, 2026.
//
// Part 7: each /join door must land on a complete dashboard that
// delivers its promise line; the Filing Desk queue is real
// (lib math + API gates + migration), with Two-House scoping.
// Part 8: /p/ernaj no longer serves a storefront, the directory
// excludes the founder, and Main House assignment still resolves
// to her account.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  FILING_DESK_FEE_PER_FORM_CENTS,
  badgeLabel,
  badgeStateFor,
  canTransitionDeskCase,
  deskFeeCents,
  nextDeskStatuses,
  validateDeskForms,
} from "../src/lib/filingDesk";
import { LOCKED_PRICE_BY_KEY } from "../src/lib/stripePrices";
import {
  FOUNDER_ACCOUNT_ID,
  FOUNDER_SLUG,
  isFounderAccountId,
  isFounderSlug,
} from "../src/lib/founder";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

console.log("smoke-filing-desk (Parts 7 + 8)");

// --- Desk fee math ---------------------------------------------------------
check("Desk fee: $250 × forms, tied to the locked per-form unit", () => {
  assert.strictEqual(FILING_DESK_FEE_PER_FORM_CENTS, 25000);
  assert.strictEqual(
    FILING_DESK_FEE_PER_FORM_CENTS,
    LOCKED_PRICE_BY_KEY["we_file_it_form"].amountCents,
  );
  assert.strictEqual(deskFeeCents(["I-485"]), 25000);
  assert.strictEqual(deskFeeCents(["I-485", "I-130", "I-864"]), 75000);
  assert.strictEqual(deskFeeCents([]), 0);
});
check("form validation: non-empty, unique, capped", () => {
  assert.ok(validateDeskForms(["I-485"]).ok);
  assert.ok(!validateDeskForms([]).ok);
  assert.ok(!validateDeskForms(["  "]).ok);
  assert.ok(!validateDeskForms(["I-485", "I-485"]).ok);
  assert.ok(!validateDeskForms("I-485").ok);
});
check("status flow: Received → In preparation → Ready / Returned only", () => {
  assert.deepStrictEqual(nextDeskStatuses("received"), ["in_preparation", "returned"]);
  assert.deepStrictEqual(nextDeskStatuses("in_preparation"), ["ready", "returned"]);
  assert.deepStrictEqual(nextDeskStatuses("ready"), ["returned"]);
  assert.deepStrictEqual(nextDeskStatuses("returned"), []);
  assert.ok(canTransitionDeskCase("received", "in_preparation"));
  assert.ok(!canTransitionDeskCase("received", "ready"), "no skipping the preparation step");
  assert.ok(!canTransitionDeskCase("returned", "received"), "returned is terminal");
});
check("badge states are honest: verified only when verified", () => {
  assert.strictEqual(badgeStateFor("verified"), "verified");
  assert.strictEqual(badgeStateFor("pending"), "pending");
  assert.strictEqual(badgeStateFor("rejected"), "none");
  assert.strictEqual(badgeStateFor(null), "none");
  assert.strictEqual(badgeLabel("verified", "attorney"), "Verified — licensed attorney");
  assert.strictEqual(badgeLabel("verified", "nonprofit"), "Verified — DOJ-accredited representative");
  assert.strictEqual(badgeLabel("pending", "attorney"), "Verification pending");
});

// --- Door audit --------------------------------------------------------------
check("join page promises are the locked lines (copy untouched)", () => {
  const join = read("src/app/join/page.tsx");
  assert.ok(join.includes("File your own form, learn with the video course"));
  assert.ok(join.includes("Your own storefront and back office"));
  assert.ok(join.includes("Your dashboard, verified badge, and the Filing Desk"));
  assert.ok(join.includes("$250 a form, flat"));
});
check("Client door: one home at /portal with case home, uploads, tracker, schools", () => {
  const dash = read("src/app/client-dashboard/page.tsx");
  assert.ok(dash.includes('redirect("/portal")'), "the duplicate client dashboard routes to the one home");
  assert.ok(existsSync(join(root, "src/app/portal/page.tsx")), "portal home exists");
  const home = read("src/lib/portalHome.ts");
  assert.ok(home.includes("interview-prep"), "school access is linked from the client home");
  assert.ok(home.includes("workspace"), "the case workspace (uploads) is linked from the client home");
  assert.ok(existsSync(join(root, "src/app/case-status/page.tsx")), "the case tracker route exists");
  assert.ok(existsSync(join(root, "src/app/interview-prep/page.tsx")), "Interview School route exists");
});
check("Preparer door: storefront + back office (Command Center) are real", () => {
  const dash = read("src/components/preparer/PreparerDashboard.tsx");
  assert.ok(dash.includes("CommandCenterNav"), "the Command Center sub-bar is on the preparer dashboard");
  assert.ok(dash.includes("ServiceCatalogFull"), "the catalog is on the preparer dashboard");
  assert.ok(dash.includes("FilingDeskQueue"), "the Desk queue is on the preparer side");
  assert.ok(existsSync(join(root, "src/app/p/[slug]/page.tsx")), "tenant storefronts exist");
});
check("Attorney/DOJ door: dashboard + badge + Filing Desk wired on both pages", () => {
  for (const page of ["src/app/attorney-dashboard/page.tsx", "src/app/doj-dashboard/page.tsx"]) {
    const src = read(page);
    assert.ok(src.includes("VerificationBadge"), `${page} renders the badge`);
    assert.ok(src.includes("FilingDeskSection"), `${page} renders the Filing Desk`);
    assert.ok(src.includes("AssignedCasesSection"), `${page} keeps its real case sections`);
  }
  const badge = read("src/components/professional/VerificationBadge.tsx");
  assert.ok(badge.includes("/api/me"), "the badge reads the real verification status");
  assert.ok(badge.includes("badgeStateFor"), "the badge state comes from the shared honest mapping");
});
check("Desk API: role gates, server fee, queue scoping, transitions, honest 503", () => {
  const api = read("src/app/api/filing-desk/route.ts");
  assert.ok(api.includes('me.role !== "attorney" && me.role !== "nonprofit"'), "only attorneys / DOJ send Desk cases");
  assert.ok(api.includes("deskFeeCents(formsCheck.forms)"), "the fee is computed server-side from the form codes");
  assert.ok(!api.includes("body.feeCents") && !api.includes("body.fee_cents"), "a browser-supplied fee is never read");
  assert.ok(api.includes('.eq("assigned_to", me.accountId)'), "a preparer sees only their assigned Desk cases");
  assert.ok(api.includes('.eq("attorney_id", deskAttorneyId)'), "an attorney sees only their own Desk cases");
  assert.ok(api.includes("let deskAttorneyId = me.accountId"), "the Desk attorney id defaults to the caller — staff resolve it to their shop owner (Dec 12, 2026 staff seat)");
  assert.ok(api.includes("canTransitionDeskCase"), "status moves follow the locked flow");
  assert.ok(api.includes("NOT_READY"), "the route answers honestly until migration 0062 runs");
  assert.ok(api.includes("uploaded_by") && api.includes("assigned_provider_id"), "documents are limited to the attorney's own uploads / assigned cases");
});
check("migration 0062: the Desk table with its fee + status model and RLS", () => {
  const sql = read("../supabase/migrations/0062_itfw_filing_desk.sql");
  assert.ok(sql.includes("create table if not exists public.filing_desk_cases"));
  assert.ok(sql.includes("fee_cents integer not null"));
  assert.ok(sql.includes("'received', 'in_preparation', 'ready', 'returned'"));
  assert.ok(sql.includes("enable row level security"));
  assert.ok(sql.includes("attorney_id = public.current_account_id()"));
});

// --- Part 8: the founder has no storefront -----------------------------------
check("founder constants intact: account + slug unchanged (Main House target)", () => {
  assert.strictEqual(FOUNDER_SLUG, "ernaj");
  assert.ok(isFounderSlug("ernaj"));
  assert.ok(isFounderAccountId(FOUNDER_ACCOUNT_ID));
  assert.ok(!isFounderAccountId("someone-else"));
  const leads = read("src/app/api/leads/route.ts");
  assert.ok(
    leads.includes("FOUNDER_ACCOUNT_ID") || leads.includes("isFounderAccountId") || leads.includes("founder"),
    "no-provider enquiries still route to the founder account",
  );
});
check("/p/ernaj no longer serves a storefront — it routes to the main door", () => {
  const page = read("src/app/p/[slug]/page.tsx");
  assert.ok(page.includes("isFounderSlug(slug)"), "the storefront page checks the founder slug");
  assert.ok(page.includes('window.location.replace(appPath("/"))'), "the founder slug redirects to the platform home");
  assert.ok(page.includes("there is no separate founder storefront"), "the visitor is told why, honestly");
  assert.ok(page.includes('status === "listed"'), "tenant storefronts still render for everyone else");
});
check("the professionals directory excludes the founder", () => {
  const dir = read("src/app/professionals/page.tsx");
  assert.ok(dir.includes("!isFounderAccountId(r.account_id) && !isFounderSlug(r.slug)"));
});

console.log(`\nsmoke-filing-desk: ${passed} checks passed`);
