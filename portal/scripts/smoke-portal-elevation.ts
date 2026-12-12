// Smoke — Client + Attorney Portal Elevation, Phases 2 + 3
// (Dec 12, 2026).
//
// Phase 2 killed a family of lies of omission: the attorney / DOJ /
// law-student home pages mounted the renewal radar, vault expiry,
// invite and referral cards with hardcoded empty props, and the
// client home radar was mounted empty too — every section printed
// "nothing on file" regardless of the real data behind
// GET /api/preparer-dashboard. This suite pins:
//   * the Desk round-trip contract (server-side fee, transition
//     enforcement, attorney scoping) the elevated Desk section
//     renders against;
//   * verdict round-trip + supervisor sign-off surfaces still
//     mounted where the elevation touched the pages;
//   * the isolation fixtures for the new /api/client-home route
//     (client role only, client_id = caller) and the
//     preparer-dashboard law-student scope (assigned cases via
//     case_student_assignments, never the client-scope set);
//   * LIE ELIMINATION: no hardcoded-empty mount survives in the
//     three professional dashboards or in ClientHomeExtras;
//   * the case workspace header reads the my-cases summary balance.
// Phase 3 pins the design wrap (cmd-scope) and quick-action anchors.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  canTransitionDeskCase,
  deskFeeCents,
} from "../src/lib/filingDesk";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

console.log("smoke-portal-elevation (Phases 2 + 3)");

// --- Desk round-trip: lib fixtures ------------------------------------------
check("Desk fee math: $250 per form, server-side lib", () => {
  assert.strictEqual(deskFeeCents(["I-485"]), 25000);
  assert.strictEqual(deskFeeCents(["I-485", "I-130", "I-765"]), 75000);
  assert.strictEqual(deskFeeCents([]), 0);
});
check("Desk transitions: no skipping, returned is terminal", () => {
  assert.strictEqual(canTransitionDeskCase("received", "in_preparation"), true);
  assert.strictEqual(canTransitionDeskCase("received", "ready"), false);
  assert.strictEqual(canTransitionDeskCase("in_preparation", "ready"), true);
  assert.strictEqual(canTransitionDeskCase("ready", "returned"), true);
  assert.strictEqual(canTransitionDeskCase("returned", "ready"), false);
});

// --- Desk round-trip: route source ------------------------------------------
const deskRoute = read("src/app/api/filing-desk/route.ts");
check("Desk route computes the fee on the server (deskFeeCents at insert)", () => {
  assert.ok(deskRoute.includes("fee_cents: deskFeeCents(formsCheck.forms)"));
  assert.ok(deskRoute.includes('fee_status: "unpaid"'));
});
check("Desk route enforces transitions server-side", () => {
  assert.ok(deskRoute.includes("canTransitionDeskCase(from, body.status)"));
});
check("Desk route scopes the attorney view to the caller", () => {
  // Dec 12, 2026 (staff seat): the view filters on deskAttorneyId,
  // which defaults to the caller (me.accountId) and resolves to
  // the shop OWNER for an attorney's staff member — the scoping
  // invariant (an attorney sees only their own Desk cases) holds.
  assert.ok(deskRoute.includes('.eq("attorney_id", deskAttorneyId)'));
  assert.ok(deskRoute.includes("let deskAttorneyId = me.accountId"));
});

// --- Verdict round-trip presence ---------------------------------------------
const reviewRoute = read("src/app/api/documents/review/route.ts");
check("Document review route delivers the verdict (no unsent payload)", () => {
  assert.ok(reviewRoute.includes("reviewVerdictDelivery"));
});
check("Verdict delivery rides the thread + email recorders", () => {
  const lib = read("src/lib/reviewVerdictDelivery.ts");
  assert.ok(lib.includes("insertCaseThreadMessage"));
  assert.ok(lib.includes("recordEmailSend"));
});

// --- Sign-off reflection -------------------------------------------------------
check("Sign-off: student panel + supervisor queues mounted", () => {
  assert.ok(
    read("src/app/student-dashboard/page.tsx").includes("StudentSignoffPanel"),
  );
  assert.ok(
    read("src/app/attorney-dashboard/page.tsx").includes("SupervisorReviewQueue"),
  );
  assert.ok(
    read("src/app/doj-dashboard/page.tsx").includes("SupervisorReviewQueue"),
  );
  assert.ok(existsSync(join(root, "src/app/api/supervisor-signoff/route.ts")));
});

// --- Isolation fixtures ---------------------------------------------------------
const clientHome = read("src/app/api/client-home/route.ts");
check("client-home: Bearer caller resolution (resolveDiyCaller)", () => {
  assert.ok(clientHome.includes("resolveDiyCaller(request)"));
});
check("client-home: role gate — client only, 403 otherwise", () => {
  assert.ok(clientHome.includes('role !== "client"'));
  assert.ok(clientHome.includes("status: 403"));
});
check("client-home: scope is client_id = caller, never a provider scope", () => {
  assert.ok(clientHome.includes('.eq("client_id", accountId)'));
  assert.ok(!clientHome.includes("assigned_provider_id"));
});
check("client-home: identical renewal/vault column mappings", () => {
  assert.ok(clientHome.includes("case_renewals"));
  assert.ok(clientHome.includes("renewal_type"));
  assert.ok(clientHome.includes("nudge_language"));
  assert.ok(clientHome.includes("expires_on"));
  assert.ok(clientHome.includes("expiry_kind"));
});
check("client-home: the portal is NOT wired to the unauthenticated reads", () => {
  const portal = read("src/app/portal/page.tsx");
  assert.ok(!portal.includes("/api/vault-expiry"));
  assert.ok(!portal.includes("/api/renewals"));
});

const prepDash = read("src/app/api/preparer-dashboard/route.ts");
check("preparer-dashboard: law_student scope = assigned cases (0004)", () => {
  assert.ok(prepDash.includes('role === "law_student"'));
  assert.ok(prepDash.includes("case_student_assignments"));
  assert.ok(prepDash.includes('.eq("student_id", accountId)'));
});

// --- Professional home wiring ---------------------------------------------------
const homeSections = read(
  "src/components/dashboard/ProfessionalHomeSections.tsx",
);
check("ProfessionalHomeSections exports the three wrappers", () => {
  assert.ok(homeSections.includes("export function ProfessionalRenewalRadar"));
  assert.ok(homeSections.includes("export function ProfessionalVaultExpiry"));
  assert.ok(homeSections.includes("export function ProfessionalReferralCard"));
});
check("ProfessionalHomeSections fetches the dashboard route once, cached, with Bearer", () => {
  assert.ok(homeSections.includes('apiUrl("/api/preparer-dashboard")'));
  assert.ok(homeSections.includes("Bearer ${token}"));
  assert.ok(homeSections.includes("let cached"));
});

// --- LIE ELIMINATION --------------------------------------------------------------
const dashPages: Array<[string, string]> = [
  ["attorney", "src/app/attorney-dashboard/page.tsx"],
  ["doj", "src/app/doj-dashboard/page.tsx"],
  ["student", "src/app/student-dashboard/page.tsx"],
];
for (const [label, rel] of dashPages) {
  check(`lie elimination: ${label} dashboard has no hardcoded-empty mounts`, () => {
    const src = read(rel);
    assert.ok(!src.includes("renewals={[]}"), "renewals={[]} remains");
    assert.ok(!src.includes("documents={[]}"), "documents={[]} remains");
    assert.ok(!src.includes("leads={[]}"), "leads={[]} remains");
    assert.ok(!src.includes('invitedBy=""'), 'invitedBy="" remains');
    assert.ok(src.includes("ProfessionalRenewalRadar"));
    assert.ok(src.includes("ProfessionalVaultExpiry"));
  });
}
check("lie elimination: attorney referral + invite cards are the wired wrapper", () => {
  const src = read("src/app/attorney-dashboard/page.tsx");
  assert.ok(src.includes("ProfessionalReferralCard"));
});

const portalPage = read("src/app/portal/page.tsx");
const extrasStart = portalPage.indexOf("function ClientHomeExtras()");
const extrasEnd = portalPage.indexOf("import type { MyCaseSummary }");
const extras = portalPage.slice(extrasStart, extrasEnd);
check("lie elimination: ClientHomeExtras has no hardcoded-empty mounts", () => {
  assert.ok(extrasStart >= 0 && extrasEnd > extrasStart);
  assert.ok(!extras.includes("renewals={[]}"));
  assert.ok(!extras.includes("documents={[]}"));
});
check("ClientHomeExtras reads /api/client-home with the session token", () => {
  assert.ok(extras.includes('apiUrl("/api/client-home")'));
  assert.ok(extras.includes("access_token"));
  assert.ok(extras.includes("res.status >= 500"));
  assert.ok(extras.includes("VaultExpirySection"));
});

// --- Workspace balance --------------------------------------------------------------
check("case workspace header reads the my-cases summary balance", () => {
  const ws = read("src/app/portal/case/[caseId]/workspace/page.tsx");
  assert.ok(ws.includes("summary.openInvoiceCents"));
  assert.ok(ws.includes("Open balance"));
});

// --- Phase 3 design -------------------------------------------------------------------
for (const [label, rel] of dashPages) {
  check(`design: ${label} dashboard wrapped in the cmd-scope pattern`, () => {
    assert.ok(read(rel).includes('className="cmd-scope shadow-cmd"'));
  });
}
check("design: attorney quick actions anchor to real section ids", () => {
  const src = read("src/app/attorney-dashboard/page.tsx");
  for (const id of [
    "attorney-case-pipeline",
    "attorney-document-review",
    "attorney-signoff-queue",
    "attorney-filing-desk",
  ]) {
    assert.ok(src.includes(`href="#${id}"`), `chip for ${id}`);
    assert.ok(src.includes(`id="${id}"`), `section ${id}`);
  }
});
check("design: DOJ quick actions anchor to real section ids", () => {
  const src = read("src/app/doj-dashboard/page.tsx");
  for (const id of [
    "doj-case-pipeline",
    "doj-document-review",
    "doj-signoff-queue",
    "doj-filing-desk",
  ]) {
    assert.ok(src.includes(`href="#${id}"`), `chip for ${id}`);
    assert.ok(src.includes(`id="${id}"`), `section ${id}`);
  }
});
check("design: attorney page no longer claims there is no supervision API", () => {
  const src = read("src/app/attorney-dashboard/page.tsx");
  assert.ok(!src.includes("no supervision-assignment API"));
});
check("design: client portal children wrapped in one cmd-scope div", () => {
  assert.ok(portalPage.includes('<div className="cmd-scope shadow-cmd">'));
});
check("design: workspace mains carry cmd-scope in every state", () => {
  const ws = read("src/app/portal/case/[caseId]/workspace/page.tsx");
  const mains = ws.match(/<main className="cmd-scope /g) ?? [];
  assert.strictEqual(mains.length, 3);
});
check("design: Filing Desk section — chips + cc-num totals from the loaded list", () => {
  const src = read("src/components/attorney/FilingDeskSection.tsx");
  assert.ok(src.includes("cc-chip"));
  assert.ok(src.includes("cc-chip-ready"));
  assert.ok(src.includes("cc-num"));
  assert.ok(src.includes("feeTotals"));
});

console.log(`smoke-portal-elevation: ${passed} checks passed`);
