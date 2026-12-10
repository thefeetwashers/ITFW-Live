// Smoke test for the TWO-HOUSE LAW tenant isolation reconciliation
// (Dec 10, 2026 — supersedes §7a of Dec 3, 2026).
// Run with:
//   npx -y tsx scripts/smoke-tenant-isolation.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in the other smoke scripts.)
//
// FAKE DATA ONLY. No Supabase call, no network, no real account, no
// charge. Every check drives the pure functions in
// src/lib/isolation.ts with in-memory fake viewers/cases, plus text
// checks on the draft migration.
//
// What it proves (app-layer, pure-function half):
//   1. NEGATIVE: preparer A cannot view preparer B's case — neither
//      its frame nor its contents; list filters hand each preparer
//      exactly their own cases (never the other's, never unassigned).
//   2. NEGATIVE: a client cannot view another client's case.
//   3. Family: a family viewer is scoped to the invited case only
//      (frame + contents), and cannot view invoices or messages
//      unless the stored flags explicitly grant them.
//   4. Law student: only supervisor-assigned cases; nothing else.
//   5. Teacher: no cases at all.
//   6. TWO-HOUSE LAW, founder_admin: CAN view the FRAME of a
//      storefront case; CANNOT view its CONTENTS without a grant;
//      CAN with a logged complaint grant (and with a support grant);
//      a grant for another case, an unlogged grant, a bad reason or
//      a grant with no recorder all FAIL. A non-admin cannot borrow
//      a grant.
//   7. Main house: founder_admin CAN view contents of a case
//      assigned to the founder's own preparer account (modelled as
//      CaseRef.assignedProviderId === Viewer.founderPreparerAccountId,
//      the FOUNDER_ACCOUNT_ID from src/lib/founder.ts) with no grant;
//      an admin viewer built WITHOUT that link fails closed.
//   8. Wiring (text): isolation.ts records the Two-House Law as
//      superseding §7a; draft migration 0057 exists, is marked
//      DRAFT — NOT APPLIED, creates admin_case_access_log +
//      is_admin_with_logged_access, and drops the blanket
//      select_founder_admin_ policies on content tables. (0056 was
//      already taken — see the migration's numbering note.)
//
// What this script does NOT prove: the RLS behaviour of migration
// 0057 against a live database (the migration is a founder-gated
// DRAFT, not applied), or any route's behaviour. Those are live
// steps for the session that applies the migration.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  canViewCase,
  canViewCaseContents,
  canViewCaseFrame,
  familyCanViewInvoices,
  familyCanViewMessages,
  filterCaseContentsForViewer,
  filterCasesForViewer,
  isMainHouseCase,
  isValidAdminCaseAccessGrant,
  type AdminCaseAccessGrant,
  type CaseRef,
  type Viewer,
} from "../src/lib/isolation";
import { FOUNDER_ACCOUNT_ID } from "../src/lib/founder";

const PORTAL = process.cwd();
const ROOT = join(PORTAL, "..");
let passed = 0;
function check(name: string, cond: boolean): void {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

// --- Fake world -------------------------------------------------------------
const PREP_A = "prep-a";
const PREP_B = "prep-b";
const ATTORNEY_B = "attorney-b";
const ADMIN = "admin-1";

const caseA1: CaseRef = { id: "case-a1", clientId: "client-a1", assignedProviderId: PREP_A };
const caseA2: CaseRef = { id: "case-a2", clientId: "client-a2", assignedProviderId: PREP_A };
const caseB1: CaseRef = { id: "case-b1", clientId: "client-b1", assignedProviderId: PREP_B };
const caseMain: CaseRef = { id: "case-main", clientId: "client-m1", assignedProviderId: FOUNDER_ACCOUNT_ID };
const caseUnassigned: CaseRef = { id: "case-u1", clientId: "client-u1", assignedProviderId: null };
const ALL = [caseA1, caseA2, caseB1, caseMain, caseUnassigned];

const prepA: Viewer = { accountId: PREP_A, role: "preparer" };
const prepB: Viewer = { accountId: PREP_B, role: "preparer" };
const attorneyB: Viewer = { accountId: ATTORNEY_B, role: "attorney" };
const clientA1: Viewer = { accountId: "client-a1", role: "client" };
const clientB1: Viewer = { accountId: "client-b1", role: "client" };
const admin: Viewer = {
  accountId: ADMIN,
  role: "founder_admin",
  founderPreparerAccountId: FOUNDER_ACCOUNT_ID,
};
const adminUnlinked: Viewer = { accountId: ADMIN, role: "founder_admin" };

const complaintGrant: AdminCaseAccessGrant = {
  reason: "complaint",
  caseId: "case-b1",
  loggedAt: "2026-12-10T15:00:00.000Z",
  grantedBy: ADMIN,
};
const supportGrant: AdminCaseAccessGrant = { ...complaintGrant, reason: "support" };

// --- 1. NEGATIVE: preparer A vs preparer B ----------------------------------
check("NEGATIVE: preparer A frame of own case = true", canViewCaseFrame(prepA, caseA1) === true);
check("NEGATIVE: preparer A frame of preparer B's case = false", canViewCaseFrame(prepA, caseB1) === false);
check("NEGATIVE: preparer A contents of preparer B's case = false", canViewCaseContents(prepA, caseB1) === false);
check("NEGATIVE: preparer B contents of preparer A's case = false", canViewCaseContents(prepB, caseA1) === false);
check("NEGATIVE: attorney (not the assigned provider) contents of A's case = false", canViewCaseContents(attorneyB, caseA1) === false);
check("NEGATIVE: preparer A frame of an UNASSIGNED case = false", canViewCaseFrame(prepA, caseUnassigned) === false);
check(
  "filter: preparer A gets exactly [case-a1, case-a2]",
  JSON.stringify(filterCasesForViewer(prepA, ALL).map((c) => c.id)) === JSON.stringify(["case-a1", "case-a2"])
);
check(
  "filter: preparer B gets exactly [case-b1]",
  JSON.stringify(filterCasesForViewer(prepB, ALL).map((c) => c.id)) === JSON.stringify(["case-b1"])
);
check(
  "filter(contents): preparer A contents list = own cases only",
  JSON.stringify(filterCaseContentsForViewer(prepA, ALL).map((c) => c.id)) === JSON.stringify(["case-a1", "case-a2"])
);

// --- 2. NEGATIVE: client vs client -------------------------------------------
check("client sees own case (frame + contents)", canViewCaseFrame(clientA1, caseA1) && canViewCaseContents(clientA1, caseA1));
check("NEGATIVE: client A cannot view client B's case (frame)", canViewCaseFrame(clientA1, caseB1) === false);
check("NEGATIVE: client A cannot view client B's case (contents)", canViewCaseContents(clientA1, caseB1) === false);
check("NEGATIVE: client B cannot view client A's case (contents)", canViewCaseContents(clientB1, caseA1) === false);

// --- 3. Family: invited case only; invoices/messages only if granted ---------
const familyPlain: Viewer = {
  accountId: "family-1",
  role: "family",
  familyCaseId: "case-a1",
  canViewInvoices: false,
  canViewMessages: false,
};
const familyGranted: Viewer = { ...familyPlain, canViewInvoices: true, canViewMessages: true };
const familyNoInvite: Viewer = { accountId: "family-2", role: "family", familyCaseId: null };
check("family: frame of the invited case = true", canViewCaseFrame(familyPlain, caseA1) === true);
check("family: contents of the invited case = true (shared checklist/timeline)", canViewCaseContents(familyPlain, caseA1) === true);
check("NEGATIVE: family cannot view any other case (frame or contents)",
  canViewCaseFrame(familyPlain, caseA2) === false && canViewCaseContents(familyPlain, caseB1) === false);
check("NEGATIVE: family with NO invite sees nothing", canViewCaseFrame(familyNoInvite, caseA1) === false);
check("NEGATIVE: family invoices hidden unless explicitly granted", familyCanViewInvoices(familyPlain) === false);
check("NEGATIVE: family messages hidden unless explicitly granted", familyCanViewMessages(familyPlain) === false);
check("family: invoices + messages visible ONLY with explicit grants",
  familyCanViewInvoices(familyGranted) === true && familyCanViewMessages(familyGranted) === true);
check("family helpers never fire for non-family roles",
  familyCanViewInvoices(clientA1) === false && familyCanViewMessages(prepA) === false);

// --- 4/5. Law student + teacher ----------------------------------------------
const student: Viewer = { accountId: "student-1", role: "law_student", assignedCaseIds: ["case-a1"] };
const studentNone: Viewer = { accountId: "student-2", role: "law_student", assignedCaseIds: [] };
check("law student: supervisor-assigned case = true (frame + contents)",
  canViewCaseFrame(student, caseA1) && canViewCaseContents(student, caseA1));
check("NEGATIVE: law student cannot view a case they were not assigned",
  canViewCaseFrame(student, caseA2) === false && canViewCaseContents(student, caseB1) === false);
check("NEGATIVE: law student with no assignments sees nothing", canViewCaseFrame(studentNone, caseA1) === false);
check("NEGATIVE: teacher sees no cases at all",
  canViewCaseFrame({ accountId: "teacher-1", role: "teacher" }, caseA1) === false &&
    canViewCaseContents({ accountId: "teacher-1", role: "teacher" }, caseA1) === false);

// --- 6. Two-House Law: founder_admin frame vs contents ------------------------
check("admin: FRAME of a storefront case = true", canViewCaseFrame(admin, caseB1) === true);
check("admin: FRAME of every case = true (incl. unassigned)",
  ALL.every((c) => canViewCaseFrame(admin, c)));
check("NEGATIVE: admin CONTENTS of a storefront case with NO grant = false",
  canViewCaseContents(admin, caseB1) === false);
check("NEGATIVE: admin contents with grant omitted / null / undefined = false",
  canViewCaseContents(admin, caseB1, undefined) === false && canViewCaseContents(admin, caseB1, null) === false);
check("admin: contents WITH a logged complaint grant = true",
  canViewCaseContents(admin, caseB1, complaintGrant) === true);
check("admin: contents WITH a logged support grant = true",
  canViewCaseContents(admin, caseB1, supportGrant) === true);
check("NEGATIVE: a grant for case-b1 does NOT open case-a1",
  canViewCaseContents(admin, caseA1, complaintGrant) === false);
check("NEGATIVE: unlogged grant (blank loggedAt) fails",
  canViewCaseContents(admin, caseB1, { ...complaintGrant, loggedAt: "" }) === false);
check("NEGATIVE: unlogged grant (unparseable loggedAt) fails",
  canViewCaseContents(admin, caseB1, { ...complaintGrant, loggedAt: "not-a-date" }) === false);
check("NEGATIVE: grant with no recorder (blank grantedBy) fails",
  canViewCaseContents(admin, caseB1, { ...complaintGrant, grantedBy: "  " }) === false);
check("NEGATIVE: grant with a reason other than complaint/support fails",
  canViewCaseContents(admin, caseB1, {
    ...complaintGrant,
    reason: "curiosity" as AdminCaseAccessGrant["reason"],
  }) === false);
check("isValidAdminCaseAccessGrant: valid grant passes; null/garbage fail",
  isValidAdminCaseAccessGrant(complaintGrant, "case-b1") === true &&
    isValidAdminCaseAccessGrant(null, "case-b1") === false &&
    isValidAdminCaseAccessGrant(complaintGrant, "case-a1") === false);
check("NEGATIVE: a non-admin cannot borrow an admin grant",
  canViewCaseContents(prepB, caseA1, complaintGrant) === false &&
    canViewCaseContents(clientB1, caseA1, complaintGrant) === false);

// --- 7. Main house -------------------------------------------------------------
check("main house: isMainHouseCase(admin, founder's own case) = true", isMainHouseCase(admin, caseMain) === true);
check("main house: isMainHouseCase is false for a storefront case", isMainHouseCase(admin, caseB1) === false);
check("main house: admin CONTENTS of the founder's own case need NO grant",
  canViewCaseContents(admin, caseMain) === true);
check("main house: founder acting as her own preparer account also passes",
  canViewCaseContents({ accountId: FOUNDER_ACCOUNT_ID, role: "founder_admin" }, caseMain) === true);
check("NEGATIVE: admin viewer WITHOUT the founder-preparer link fails closed on the main-house case",
  isMainHouseCase(adminUnlinked, caseMain) === false && canViewCaseContents(adminUnlinked, caseMain) === false);
check("main house: the unlinked admin can still open it WITH a logged grant for that case",
  canViewCaseContents(adminUnlinked, caseMain, { ...complaintGrant, caseId: "case-main" }) === true);
check("isMainHouseCase is founder_admin-only (preparer viewer on the same case = false)",
  isMainHouseCase({ accountId: FOUNDER_ACCOUNT_ID, role: "preparer" }, caseMain) === false);

// --- Filters under the Two-House Law -------------------------------------------
check("filter: admin FRAME list is every case",
  filterCasesForViewer(admin, ALL).length === ALL.length);
check("filter: admin CONTENTS list with no grant = main-house case only",
  JSON.stringify(filterCaseContentsForViewer(admin, ALL).map((c) => c.id)) === JSON.stringify(["case-main"]));
check("filter: admin CONTENTS list with the case-b1 complaint grant = [case-b1, case-main]",
  JSON.stringify(filterCaseContentsForViewer(admin, ALL, complaintGrant).map((c) => c.id)) ===
    JSON.stringify(["case-b1", "case-main"]));
check("legacy canViewCase keeps FRAME semantics (admin true, preparer B on A's case false)",
  canViewCase(admin, caseB1) === true && canViewCase(prepB, caseA1) === false);

// --- 8. Wiring (text) ------------------------------------------------------------
const isolationSrc = readFileSync(join(PORTAL, "src", "lib", "isolation.ts"), "utf8");
check("isolation.ts header records the Dec 10, 2026 Two-House Law superseding §7a",
  isolationSrc.includes("TWO-HOUSE LAW") && isolationSrc.includes("SUPERSEDING §7a") &&
    isolationSrc.includes("Dec 10, 2026"));
check("isolation.ts: canViewCase is documented as frame-only / deprecated for content",
  isolationSrc.includes("@deprecated FRAME semantics only"));

const migDir = join(ROOT, "supabase", "migrations");
const migFiles = readdirSync(migDir);
check("migration numbering: 0056 is the pre-existing addons RPC; the Two-House draft is 0057",
  migFiles.includes("0056_itfw_listed_profile_addons_rpc.sql") &&
    migFiles.includes("0057_itfw_two_house_admin_frame.sql") &&
    existsSync(join(migDir, "0057_itfw_two_house_admin_frame.sql")));
const mig = readFileSync(join(migDir, "0057_itfw_two_house_admin_frame.sql"), "utf8");
check("migration 0057 is marked DRAFT — NOT APPLIED — founder-gated",
  mig.includes("DRAFT — NOT APPLIED") && mig.includes("FOUNDER-GATED"));
check("migration 0057 creates admin_case_access_log with complaint/support CHECK",
  mig.includes("create table if not exists public.admin_case_access_log") &&
    mig.includes("reason in ('complaint', 'support')"));
check("migration 0057 defines is_admin_with_logged_access (24h, unrevoked, admin/founder)",
  mig.includes("public.is_admin_with_logged_access") &&
    mig.includes("revoked_at is null") && mig.includes("interval '24 hours'"));
check("migration 0057 defines is_founder_main_house_case + the frame view admin_case_frame",
  mig.includes("public.is_founder_main_house_case") &&
    mig.includes("public.admin_case_frame"));
check("migration 0057 drops the blanket select_founder_admin_ policy and adds logged-access policies",
  mig.includes("'select_founder_admin_' || t") &&
    mig.includes("select_admin_logged_access_") &&
    mig.includes("select_founder_admin_frame_cases"));
check("migration 0057: the access log is visible to the case's assigned preparer",
  mig.includes("admin_case_access_log_select") &&
    mig.includes("c.assigned_provider_id = public.current_account_id()"));
check("migration 0057 creates no seed data and no second cases policy name collision",
  !/insert into/i.test(mig) && mig.includes("drop policy if exists select_founder_admin_cases"));

console.log(`\nTenant isolation smoke (Two-House Law): ${passed} checks passed.`);
