// Smoke test for real-case wiring —
// src/lib/caseReadiness.ts + GET /api/my-cases + the /portal
// real-case gate + the back-office assigned-case sections + the
// registration phone fields + the stale-label fixes (Nov 30, 2026).
//
// Code-level only, FAKE credentials only — no real case is ever
// created, no live Supabase or Stripe call is ever made. The route
// is called with a fake Supabase URL, so the token check fails
// offline and the route answers 401. Run with:
//   npx -y tsx scripts/smoke-real-cases.ts
//
// Asserts:
//   1. auditItemsFromRows + caseReadinessFromItems: the same rows
//      /api/generate-packet reads score through computePacketReadiness
//      (88/100 with 2 blocking fails in the worked example); unknown
//      rules are skipped, never counted; no rows -> audited:false,
//      score null (never 0% — 0% would claim a failed audit).
//   2. deriveNextStep: intake / missing docs / blocking items /
//      RFE / filed / denied each give the honest next step.
//   3. myCasesScope: client + law_student -> client_id; preparer /
//      attorney / nonprofit -> assigned_provider_id; admin/founder
//      -> full scope (§7a DECIDED Dec 3, 2026 — admin sees all
//      cases); unknown role -> denied.
//   4. Route auth: GET /api/my-cases with no Authorization header
//      -> 401; with a garbage Bearer token -> 401 (before any DB
//      read). The route never trusts an account id from the request.
//   5. File checks: /portal fetches /api/my-cases and gates the
//      example behind the labelled button for clients WITH cases;
//      the old clientHasNoCases gate and the stale "Stripe checkout
//      is NOT connected" banner are gone; PortalShell has no
//      hardcoded "Case: Form I-130" or INV-2049; the home page no
//      longer says email codes are "not set up yet"; RoleForms has
//      a phone field for client + preparer + attorney + nonprofit;
//      the three back offices mount AssignedCasesSection and no
//      longer pass accountId={null} to ByoMessagingSettings.
//   5b. Role-dashboard fix (Dec 1, 2026): /preparer-dashboard,
//      /attorney-dashboard, /doj-dashboard and /client-dashboard
//      all mount AssignedCasesSection (or fetch /api/my-cases);
//      /preparer-dashboard no longer says Supabase is not connected
//      and its live banner says assigned cases are real; the
//      attorney / DOJ "no case-list API yet" copy is gone;
//      AssignedCasesSection has a client empty state and a title
//      prop; the student dashboard keeps its own /api/student/cases
//      wiring and is untouched.
//   6. No migration 0040 was needed: accounts.phone already exists
//      in migration 0001, and both register routes already store it.
//   7. Locked prices untouched: LOCKED_STRIPE_PRICE_COUNT is 132.
//   8. Stream C (Dec 3, 2026) — unmatched ?caseId=: /portal tracks
//      the case-check state separately from myCases (loading /
//      signed-out / signed-in / unavailable), renders an honest "No
//      case is loaded for this link" state with a sign-in link when
//      the caseId does not match a real case the session can see,
//      and shows NO example content in that branch (positional
//      checks: the branch sits before the example dashboard and its
//      text holds no EXAMPLE_ data and no example button); the
//      "Book a call / office visit" button links to /book.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  auditItemsFromRows,
  caseReadinessFromItems,
  deriveNextStep,
  myCasesScope,
} from "../src/lib/caseReadiness";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import { GET as myCasesGet } from "../src/app/api/my-cases/route";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fake-service-key";
process.env.STRIPE_SECRET_KEY = "";

function file(rel: string): string {
  return readFileSync(`${__dirname}/${rel}`, "utf8");
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1) Readiness: same rows + scorer as /api/generate-packet.
  console.log("readiness derivation");
  const rows = [
    { rule: "missing_signature", label: "I-130 draft signed", weight: 10, status: "pass", blocking: true },
    { rule: "expired_passport", label: "Petitioner passport not expired", weight: 10, status: "pass", blocking: true },
    { rule: "expired_passport", label: "Beneficiary passport not expired", weight: 10, status: "pass", blocking: true },
    { rule: "untranslated_foreign_document", label: "Foreign birth certificate + certified translation", weight: 12, status: "pass", blocking: true },
    { rule: "untranslated_foreign_document", label: "Marriage certificate + certified translation", weight: 12, status: "pass", blocking: true },
    { rule: "missing_document", label: "All required documents present", weight: 12, status: "pass", blocking: true },
    { rule: "missing_document", label: "Joint bank statement readable (last 3 months)", weight: 6, status: "fail", blocking: true, detail: "Previous upload was blurry." },
    { rule: "incomplete_form_section", label: "5-year address & work history complete", weight: 6, status: "fail", blocking: true, detail: "Missing Jan–Apr 2024." },
    { rule: "missing_document", label: "I-864 sponsor documents present", weight: 12, status: "pass", blocking: true },
    { rule: "missing_document", label: "Passport photos (2x2)", weight: 10, status: "pass", blocking: true },
    { rule: "not_a_rule", label: "Bogus row", weight: 100, status: "pass", blocking: false },
  ];
  const items = auditItemsFromRows(rows);
  check("unknown audit rule rows are skipped", items.length === 10);
  const ready = caseReadinessFromItems(items);
  check("worked example scores 88/100", ready.audited && ready.score === 88 && ready.totalWeight === 100 && ready.earnedWeight === 88);
  check("two blocking items counted", ready.blockingCount === 2);
  check("88% is not ready to file", ready.readyToFile === false);
  const empty = caseReadinessFromItems([]);
  check("no audit rows -> audited false, score null (never 0%)", empty.audited === false && empty.score === null);
  const allPass = caseReadinessFromItems(
    auditItemsFromRows([
      { rule: "missing_document", label: "Docs present", weight: 100, status: "pass", blocking: true },
    ])
  );
  check("100% with no blocking items is ready to file", allPass.audited && allPass.score === 100 && allPass.readyToFile === true);

  // 2) Next step derivation.
  console.log("next-step derivation");
  check(
    "intake -> complete intake",
    deriveNextStep({ status: "intake", missingDocuments: 0, openInvoices: 0, blockingCount: 0, audited: false }) === "Complete your intake."
  );
  check(
    "missing docs -> upload",
    deriveNextStep({ status: "documents_pending", missingDocuments: 3, openInvoices: 0, blockingCount: 0, audited: true }).startsWith("Upload 3 missing documents")
  );
  check(
    "blocking items beat missing docs",
    deriveNextStep({ status: "documents_pending", missingDocuments: 1, openInvoices: 0, blockingCount: 2, audited: true }).startsWith("Clear 2 blocking items")
  );
  check(
    "rfe -> respond to the RFE",
    deriveNextStep({ status: "rfe", missingDocuments: 0, openInvoices: 0, blockingCount: 0, audited: true }).startsWith("Respond to the RFE")
  );
  check(
    "filed -> watch for USCIS updates",
    deriveNextStep({ status: "filed", missingDocuments: 0, openInvoices: 0, blockingCount: 0, audited: true }).startsWith("Filed")
  );
  check(
    "denied -> ask provider or attorney",
    deriveNextStep({ status: "denied", missingDocuments: 0, openInvoices: 0, blockingCount: 0, audited: true }).startsWith("Denied")
  );
  check(
    "ready_to_sign -> review and sign",
    deriveNextStep({ status: "ready_to_sign", missingDocuments: 0, openInvoices: 0, blockingCount: 0, audited: true }) === "Review and sign your packet."
  );

  // 3) Scoping by role.
  console.log("role scoping");
  check("client -> client_id", myCasesScope("client").kind === "client" && (myCasesScope("client") as { column: string }).column === "client_id");
  check("law_student -> client_id", myCasesScope("law_student").kind === "client");
  check("preparer -> assigned_provider_id", myCasesScope("preparer").kind === "provider" && (myCasesScope("preparer") as { column: string }).column === "assigned_provider_id");
  check("attorney -> assigned_provider_id", myCasesScope("attorney").kind === "provider");
  check("nonprofit -> assigned_provider_id", myCasesScope("nonprofit").kind === "provider");
  const adminScope = myCasesScope("admin");
  check(
    "admin -> full scope (§7a decided Dec 3, 2026 — admin sees all cases)",
    adminScope.kind === "admin"
  );
  check("founder -> full scope", myCasesScope("founder").kind === "admin");
  check("unknown role -> denied", myCasesScope("ghost").kind === "denied");

  // 4) Route auth (fake env — no live call).
  console.log("route auth");
  const noToken = await myCasesGet(new Request("http://localhost/api/my-cases"));
  check("no token -> 401", noToken.status === 401);
  const badToken = await myCasesGet(
    new Request("http://localhost/api/my-cases", {
      headers: { Authorization: "Bearer garbage-token" },
    })
  );
  check("garbage token -> 401", badToken.status === 401);

  // 5) File checks — the wiring is in the code.
  console.log("file checks");
  const portalPage = file("../src/app/portal/page.tsx");
  check("/portal fetches /api/my-cases", (portalPage.includes('fetch(apiUrl("/api/my-cases")') || portalPage.includes('fetch("/api/my-cases"')));
  check("/portal gates the example behind the labelled button", portalPage.includes("See an example case (example data — not your case)"));
  check("old clientHasNoCases gate is gone", !portalPage.includes("clientHasNoCases"));
  check("stale 'Stripe checkout is NOT connected' banner is gone", !portalPage.includes("Stripe checkout is NOT connected"));
  check("/portal renders real cases first (RealCasesSection)", portalPage.includes("<RealCasesSection"));
  check("/portal passes a real case label to the top bar", portalPage.includes("caseLabel={topCaseLabel}"));
  const shell = file("../src/components/portal/PortalShell.tsx");
  check("PortalShell has no hardcoded Case: Form I-130 label", !shell.includes("Case: Form I-130 (Family Petition)"));
  check("PortalShell has no hardcoded INV-2049 order badge", !shell.includes("INV-2049"));
  check("PortalShell takes a caseLabel prop", shell.includes("caseLabel?: string | null"));
  const home = file("../src/app/page.tsx");
  check("home page no longer says email codes are not set up yet", !home.includes("not set up yet"));
  check("home page says codes are sent by email", home.includes("Email login codes are sent by email"));
  const roleForms = file("../src/components/onboarding/RoleForms.tsx");
  const telFields = (roleForms.match(/type="tel"/g) ?? []).length;
  check("RoleForms has a phone field for client + 3 professional roles", telFields >= 4);
  check("preparer form posts phone", roleForms.includes("phone: prepPhone"));
  check("attorney form posts phone", roleForms.includes("phone: attyPhone"));
  check("nonprofit form posts phone", roleForms.includes("phone: npPhone"));
  for (const p of [
    "../src/app/company-back-office/page.tsx",
    "../src/app/legal-back-office/page.tsx",
  ]) {
    const page = file(p);
    check(`${p} mounts AssignedCasesSection`, page.includes("<AssignedCasesSection"));
    check(`${p} no longer passes accountId={null} to ByoMessagingSettings`, !page.includes("accountId={null}"));
    check(`${p} keeps ByoSettings labelled example (local-state demo)`, page.includes("your own accounts (BYO). Example profile only."));
  }
  // /back-office demo duplicate REMOVED (Dec 9, 2026): the route now
  // redirects to the one client/professional home at /portal.
  const backOfficeShell = file("../src/app/back-office/page.tsx");
  check("back-office redirects to /portal (demo duplicate removed)", backOfficeShell.includes('redirect("/portal")'));
  const backOffice = file("../src/app/legal-back-office/page.tsx");
  check("legal-back-office Stripe Connect label drops 'Example profile only'", backOffice.includes("your own Stripe account (BYO).`}"));
  check("legal-back-office messaging panel drops 'Example profile only'", backOffice.includes("your own messaging accounts (BYO).`}"));
  check("legal-back-office ByoSettings keeps its example label (local-state demo)", backOffice.includes("your own accounts (BYO). Example profile only.`}"));
  const myCasesRoute = file("../src/app/api/my-cases/route.ts");
  check("my-cases route records the §7a decision (admin sees all cases)", myCasesRoute.includes("§7a DECIDED Dec 3, 2026"));
  const casesSelect = myCasesRoute.match(/\.select\("([^"]+)"\)/);
  check(
    "my-cases select lists only safe columns (no DOB/SSN/passport/A-number)",
    !!casesSelect && !/date_of_birth|ssn|passport_number|a_number/i.test(casesSelect[1])
  );

  // 5b) Role-dashboard fix (Dec 1, 2026) — the live dummy-case
  // test found a preparer assigned to a real case never saw it on
  // /preparer-dashboard, which never called /api/my-cases.
  console.log("role-dashboard fix");
  const assignedSection = file("../src/components/comms/AssignedCasesSection.tsx");
  check(
    "AssignedCasesSection has a client empty state (not 'matched to you')",
    assignedSection.includes("No cases on file yet. Nothing has been filed with USCIS")
  );
  check("AssignedCasesSection takes an optional title prop", assignedSection.includes('title = "Your assigned cases"'));
  check("AssignedCasesSection renders the title in its headings", assignedSection.includes("<h2 className=\"text-base font-semibold\">{title}</h2>"));
  const prepDash = file("../src/app/preparer-dashboard/page.tsx");
  check("/preparer-dashboard mounts AssignedCasesSection", prepDash.includes("<AssignedCasesSection"));
  check(
    "/preparer-dashboard live banner says assigned cases are real",
    prepDash.includes("Your assigned cases below are real")
  );
  check(
    "/preparer-dashboard no longer says live case data is 'wired in' later",
    !prepDash.includes("until live case data is wired in")
  );
  check(
    "/preparer-dashboard keeps the not-connected banner only for the unset-env case",
    prepDash.includes("Supabase is not connected, so no live")
  );
  const attyDash = file("../src/app/attorney-dashboard/page.tsx");
  check("/attorney-dashboard mounts AssignedCasesSection", attyDash.includes("<AssignedCasesSection"));
  check(
    "/attorney-dashboard no longer says no attorney case-list API exists",
    !attyDash.includes("no attorney case-list API yet")
  );
  const dojDash = file("../src/app/doj-dashboard/page.tsx");
  check("/doj-dashboard mounts AssignedCasesSection", dojDash.includes("<AssignedCasesSection"));
  check(
    "/doj-dashboard no longer says no nonprofit case-list API exists",
    !dojDash.includes("no nonprofit case-list API yet")
  );
  // ONE client home (Dec 9, 2026): /client-dashboard redirects to
  // /portal, which renders the client's real cases itself.
  const clientDash = file("../src/app/client-dashboard/page.tsx");
  check(
    "/client-dashboard redirects to the one client home (/portal)",
    clientDash.includes('redirect("/portal")')
  );
  check(
    "/portal renders the client's real cases (RealCasesSection)",
    portalPage.includes("RealCasesSection")
  );
  check(
    "/portal no longer says no case-list API exists yet",
    !portalPage.includes("no case-list API exists yet")
  );
  const studentDash = file("../src/app/student-dashboard/page.tsx");
  check(
    "student dashboard keeps its own /api/student/cases wiring (untouched)",
    (studentDash.includes('fetch(apiUrl("/api/student/cases")') || studentDash.includes('fetch("/api/student/cases"'))
  );
  check(
    "student dashboard does not mount the generic AssignedCasesSection",
    !studentDash.includes("<AssignedCasesSection")
  );
  for (const p of [
    "../src/app/company-back-office/page.tsx",
    "../src/app/legal-back-office/page.tsx",
  ]) {
    const page = file(p);
    check(`${p} still mounts AssignedCasesSection (unchanged)`, page.includes("<AssignedCasesSection"));
  }
  check("/portal still fetches /api/my-cases directly (unchanged)", (portalPage.includes('fetch(apiUrl("/api/my-cases")') || portalPage.includes('fetch("/api/my-cases"')));

  // 6) No migration 0040 was needed.
  console.log("no migration needed");
  const m0001 = file("../../supabase/migrations/0001_itfw_core.sql");
  check("accounts.phone already exists in migration 0001", m0001.includes("phone text,"));
  const registerRole = file("../src/app/api/register-role/route.ts");
  check("register-role already stores phone", registerRole.includes("phone: phone || null"));
  const googleProfile = file("../src/app/api/google-profile/route.ts");
  check("google-profile already stores phone", googleProfile.includes("phone: phone || null"));

  // 7) Locked prices untouched.
  console.log("locked prices");
  check("locked Stripe price count is 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);

  // 8) Stream C (Dec 3, 2026) — unmatched ?caseId= never shows
  // example content; Book-a-call links to /book.
  console.log("unmatched caseId + book-a-call");
  check(
    "/portal tracks the case-check state separately from myCases",
    portalPage.includes("casesState") &&
      portalPage.includes('"signed-out"') &&
      portalPage.includes('"signed-in"') &&
      portalPage.includes('"unavailable"')
  );
  check(
    "/portal distinguishes 'not signed in' from 'signed in, no cases'",
    portalPage.includes("Sign in as the client to see the case") &&
      portalPage.includes("You are signed in, but no case matches this link")
  );
  check(
    "/portal has an unmatched-caseId gate (caseId present, not a real case)",
    portalPage.includes("landedCaseId !== null && !landedCaseIsReal")
  );
  check(
    "/portal renders the honest 'no case loaded' state for an unmatched caseId",
    portalPage.includes("No case is loaded for this link")
  );
  check(
    "/portal unmatched state links to sign-in (/login)",
    portalPage.includes('href="/login"')
  );
  check(
    "/portal shows a loading state while the case check runs (no example flash)",
    portalPage.includes('casesState === "loading"') &&
      portalPage.includes("Checking your case")
  );
  const unmatchedStart = portalPage.indexOf("No case is loaded for this link");
  const unmatchedEnd = portalPage.indexOf(
    ") : (isClient || isProfessional) && hasRealCases"
  );
  const unmatchedBranch =
    unmatchedStart >= 0 && unmatchedEnd > unmatchedStart
      ? portalPage.slice(unmatchedStart, unmatchedEnd)
      : "";
  check(
    "unmatched-case branch is found before the real-case branch",
    unmatchedStart >= 0 && unmatchedEnd > unmatchedStart
  );
  check(
    "unmatched-case branch holds no EXAMPLE_ data",
    unmatchedBranch.length > 0 && !unmatchedBranch.includes("EXAMPLE_")
  );
  check(
    "unmatched-case branch holds no 'See an example case' button",
    unmatchedBranch.length > 0 &&
      !unmatchedBranch.includes("See an example case")
  );
  check(
    "unmatched-case branch sits before the example dashboard",
    portalPage.indexOf("landedCaseId !== null && !landedCaseIsReal") <
      portalPage.indexOf("Client Portal — Form I-130")
  );
  check(
    "Book-a-call links to /book (same tab)",
    portalPage.includes('href="/book"')
  );
  check(
    "Book-a-call no longer fires the 'booking is not connected' alert",
    !portalPage.includes("booking is not connected in this build")
  );

  console.log(`\nAll ${passed} real-case checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
