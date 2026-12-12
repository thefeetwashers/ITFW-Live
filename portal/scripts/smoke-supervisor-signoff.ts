// Smoke test for the supervisor sign-off build (Dec 12, 2026 —
// back-office sequence #7): a law student drafts a packet; it CANNOT
// be exported or filed until the supervising attorney (or
// DOJ-accredited representative) clicks "Approve". The Dec 3 design
// shipped its two UI components to main but the API route, the lib,
// and migration 0053 never landed — this build lands them.
//
// Code-level only, FAKE data only — no real email is ever sent, no DB
// is touched, no network call is made. Run with:
//   npx -y tsx scripts/smoke-supervisor-signoff.ts
//
// Asserts (mapped to the build brief):
//   1. Versioning: first submit is version 1; each resubmission is
//      the next integer; the latest submission is the highest
//      version.
//   2. Export gate (student reads outcome): unlocked ONLY when the
//      latest submission is an approval. A return, a newer
//      submission, or no submission at all locks the export — a
//      previous approval never carries over. Gate reasons are the
//      exact strings the student panel shows.
//   3. Review rules: supervisor signs off (linked + VERIFIED
//      attorney / DOJ rep, submitted draft) — allowed; supervisor
//      returns with a note — allowed; a return WITHOUT notes is
//      refused; non-supervisor refused (preparer, unverified
//      attorney, client); unconnected supervisor refused (a verified
//      attorney who is NOT this case's assigner — Two-House
//      isolation); a law student can never approve; a reviewed draft
//      cannot be reviewed again.
//   4. No supervisor linked fails closed (409 message + legal back
//      office path); the supervisor link on main is the assignment's
//      assigned_by (migration 0004) — the routes must NOT read the
//      never-landed 0051 link (student_profiles.supervisor_account_id).
//   5. Notification copy: submit email carries the case reference,
//      forms and version and states the export block; decision
//      emails state the version-only approval / resubmit rules; no
//      SSN / A-Number / passport / DOB ever appears.
//   6. Route wiring: submit route enforces law_student + assignment
//      + assigned_by supervisor + verified supervisor + pending
//      block + audit write; review route enforces canReviewSignoff
//      + validateReviewInput + atomic update + who/when + audit
//      write per decision; GET serves the student their signoffs +
//      gate and the supervisor their queue; both export routes
//      (generate-packet, export/case) call the gate and answer 403
//      supervisor_signoff_required when locked; both POST routes
//      are rate-limited; the audit action union carries all three
//      sign-off actions; NO file imports the missing
//      lib/supervisorInvites.
//   7. Migration 0053: table + unique (case_id, version) + RLS on +
//      select-only policy (no INSERT/UPDATE/DELETE for
//      authenticated) + CHECK constraints (decision matches status,
//      approval needs reviewer, return needs notes, student is not
//      the supervisor).
//   8. Dashboards: student dashboard mounts the submit panel per
//      assigned case; attorney + DOJ dashboards mount the review
//      queue; the panel shows return notes + resubmit; the queue
//      offers Approve and Return-with-notes.
//   9. G-28 still locked for law students; locked prices untouched
//      (Review stays $150; the sign-off routes import no prices).
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

process.env.AWS_ACCESS_KEY_ID = "";
process.env.AWS_SECRET_ACCESS_KEY = "";
process.env.AWS_SES_REGION = "";
process.env.EMAIL_FROM = "";

import { readFileSync } from "node:fs";
import {
  NO_SUPERVISOR_LINKED_MESSAGE,
  SUPERVISOR_SIGNOFF_INVITE_PATH,
  canReviewSignoff,
  exportGateForCase,
  isEligibleSupervisor,
  isExportUnlocked,
  latestSignoff,
  nextSignoffVersion,
  signoffDecisionEmailText,
  signoffSubmittedEmailText,
  validateReviewInput,
  type SupervisorSignoff,
} from "../src/lib/supervisorSignoff";
import { canDo } from "../src/lib/permissions";
import {
  LOCKED_STRIPE_PRICE_COUNT,
  LOCKED_STRIPE_PRICES,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  function signoff(over: Partial<SupervisorSignoff>): SupervisorSignoff {
    return {
      id: "00000000-0000-0000-0000-000000000001",
      caseId: "11111111-1111-1111-1111-111111111111",
      studentAccountId: "22222222-2222-2222-2222-222222222222",
      supervisorAccountId: "33333333-3333-3333-3333-333333333333",
      version: 1,
      status: "submitted",
      decision: null,
      notes: null,
      submittedAt: "2026-12-03T20:00:00.000Z",
      reviewedAt: null,
      reviewedBy: null,
      createdAt: "2026-12-03T20:00:00.000Z",
      ...over,
    };
  }

  // 1. Versioning.
  check("first submit is version 1", nextSignoffVersion([]) === 1);
  check("resubmission after v1+v2 is version 3", nextSignoffVersion([1, 2]) === 3);
  check("version counter uses the max, not the count", nextSignoffVersion([1, 3]) === 4);
  const v1 = signoff({ version: 1, submittedAt: "2026-12-03T20:00:00.000Z" });
  const v2 = signoff({ version: 2, submittedAt: "2026-12-03T21:00:00.000Z" });
  check("latest submission is the highest version", latestSignoff([v1, v2])?.version === 2);
  check("latest of an empty list is null", latestSignoff([]) === null);

  // 2. Export gate — approval unlocks, everything else locks.
  check("no submissions → export locked", isExportUnlocked([]) === false);
  check(
    "submitted (waiting) → export locked",
    isExportUnlocked([signoff({ status: "submitted", decision: null })]) === false
  );
  check(
    "returned → export locked",
    isExportUnlocked([
      signoff({ status: "returned", decision: "returned", notes: "Fix the dates." }),
    ]) === false
  );
  check(
    "approved → export unlocked",
    isExportUnlocked([
      signoff({
        status: "approved",
        decision: "approved",
        reviewedAt: "2026-12-03T21:00:00.000Z",
        reviewedBy: "33333333-3333-3333-3333-333333333333",
      }),
    ]) === true
  );
  check(
    "approval does NOT carry over to a newer submission",
    isExportUnlocked([
      signoff({
        version: 1,
        status: "approved",
        decision: "approved",
        reviewedAt: "2026-12-03T21:00:00.000Z",
        reviewedBy: "33333333-3333-3333-3333-333333333333",
      }),
      signoff({ version: 2, status: "submitted", decision: null }),
    ]) === false
  );
  check(
    "approval does NOT survive a return",
    isExportUnlocked([
      signoff({
        version: 1,
        status: "approved",
        decision: "approved",
        reviewedAt: "2026-12-03T21:00:00.000Z",
        reviewedBy: "33333333-3333-3333-3333-333333333333",
      }),
      signoff({ version: 2, status: "returned", decision: "returned", notes: "Fix it." }),
    ]) === false
  );
  const gateEmpty = exportGateForCase([]);
  check("gate reason names the missing submission", gateEmpty.reason.includes("No draft has been submitted"));
  const gateApproved = exportGateForCase([
    signoff({ status: "approved", decision: "approved", version: 2 }),
  ]);
  check("gate reports the approved version", gateApproved.unlocked && gateApproved.currentVersion === 2);
  const gateReturned = exportGateForCase([
    signoff({ status: "returned", decision: "returned", notes: "Fix it.", version: 3 }),
  ]);
  check("gate reason names the return + resubmit", gateReturned.reason.includes("returned") && gateReturned.reason.includes("resubmit"));

  // 3. Review rules — sign-off, return, refusals, isolation.
  const submittedRecord = signoff({ status: "submitted" });
  const supervisor = {
    id: "33333333-3333-3333-3333-333333333333",
    role: "attorney",
    is_verified: true,
    verification_status: "verified",
  };
  check(
    "supervisor signs off: linked verified supervisor may review a submitted draft",
    canReviewSignoff(supervisor, submittedRecord).allowed === true
  );
  check(
    "no caller → cannot review",
    canReviewSignoff(null, submittedRecord).allowed === false
  );
  check(
    "non-supervisor refused: law student can never approve a draft",
    canReviewSignoff(
      { id: "22222222-2222-2222-2222-222222222222", role: "law_student", is_verified: false, verification_status: "pending" },
      submittedRecord
    ).allowed === false
  );
  check(
    "non-supervisor refused: unverified attorney cannot review",
    canReviewSignoff({ ...supervisor, is_verified: false }, submittedRecord).allowed === false
  );
  check(
    "non-supervisor refused: preparer cannot review",
    canReviewSignoff({ id: "44444444-4444-4444-4444-444444444444", role: "preparer", is_verified: true, verification_status: "verified" }, submittedRecord).allowed === false
  );
  check(
    "isolation: an unconnected verified attorney cannot review another house's student",
    canReviewSignoff({ ...supervisor, id: "55555555-5555-5555-5555-555555555555" }, submittedRecord).allowed === false
  );
  check(
    "isolation: an unconnected verified DOJ rep cannot review either",
    canReviewSignoff({ id: "66666666-6666-6666-6666-666666666666", role: "nonprofit", is_verified: true, verification_status: "verified" }, submittedRecord).allowed === false
  );
  check(
    "a reviewed draft cannot be reviewed again",
    canReviewSignoff(supervisor, signoff({ status: "approved", decision: "approved" })).allowed === false
  );
  check(
    "supervisor returns with a note: return with notes passes validation",
    validateReviewInput({ decision: "returned", notes: "Fix the dates on page 2." }) === null
  );
  check(
    "a return without notes is refused",
    validateReviewInput({ decision: "returned", notes: "   " }) !== null
  );
  check(
    "an approval needs no notes",
    validateReviewInput({ decision: "approved", notes: "" }) === null
  );
  check(
    "an unknown decision is refused",
    validateReviewInput({ decision: "maybe", notes: "" }) !== null
  );
  check(
    "return notes over 5000 characters are refused",
    validateReviewInput({ decision: "returned", notes: "x".repeat(5001) }) !== null
  );
  check(
    "verified DOJ nonprofit is an eligible supervisor",
    isEligibleSupervisor({ role: "nonprofit", is_verified: true, verification_status: "verified" }) === true
  );
  check(
    "preparer is never an eligible supervisor",
    isEligibleSupervisor({ role: "preparer", is_verified: true, verification_status: "verified" }) === false
  );
  check(
    "client is never an eligible supervisor",
    isEligibleSupervisor({ role: "client", is_verified: true, verification_status: "verified" }) === false
  );

  // 4. No supervisor linked fails closed; link = assigned_by.
  check(
    "no-supervisor message names the assigning supervisor + legal back office",
    NO_SUPERVISOR_LINKED_MESSAGE.includes("assigned you to this case") &&
      NO_SUPERVISOR_LINKED_MESSAGE.includes("legal back office")
  );
  check(
    "no-supervisor message makes no invite-flow promise (0051 never landed)",
    !NO_SUPERVISOR_LINKED_MESSAGE.includes("72-hour") &&
      !NO_SUPERVISOR_LINKED_MESSAGE.includes("magic")
  );
  check(
    "invite path points at the legal back office",
    SUPERVISOR_SIGNOFF_INVITE_PATH === "/legal-back-office"
  );

  // 5. Notification copy.
  const submittedEmail = signoffSubmittedEmailText({
    supervisorName: "Ada Attorney",
    studentName: "Sam Student",
    caseId: "11111111-1111-1111-1111-111111111111",
    forms: ["I-130", "I-485"],
    version: 2,
  });
  check("submit email names the version", submittedEmail.includes("Version: 2"));
  check("submit email lists the forms", submittedEmail.includes("I-130, I-485"));
  check("submit email states the export block", submittedEmail.includes("cannot be exported until you approve"));
  check(
    "submit email carries no SSN / A-Number / passport / DOB",
    !/SSN|A-Number|passport|date of birth/i.test(submittedEmail)
  );
  const approvedEmail = signoffDecisionEmailText({
    studentName: "Sam Student",
    supervisorName: "Ada Attorney",
    caseId: "11111111-1111-1111-1111-111111111111",
    version: 2,
    decision: "approved",
  });
  check("approval email is version-only", approvedEmail.includes("version 2 only"));
  const returnedEmail = signoffDecisionEmailText({
    studentName: "Sam Student",
    supervisorName: "Ada Attorney",
    caseId: "11111111-1111-1111-1111-111111111111",
    version: 3,
    decision: "returned",
    notes: "Fix the dates on page 2.",
  });
  check("return email carries the notes + resubmit rule", returnedEmail.includes("Fix the dates on page 2.") && returnedEmail.includes("needs a fresh approval"));
  check(
    "decision emails carry no SSN / A-Number / passport / DOB",
    !/SSN|A-Number|passport|date of birth/i.test(approvedEmail + returnedEmail)
  );

  // 6. Route wiring (file content).
  const submitRouteSrc = readFileSync(
    new URL("../src/app/api/supervisor-signoff/route.ts", import.meta.url),
    "utf8"
  );
  check("submit route requires law_student", submitRouteSrc.includes('role !== "law_student"'));
  check("submit route checks the case assignment", submitRouteSrc.includes('from("case_student_assignments")'));
  check("submit route reads the supervisor from assigned_by", submitRouteSrc.includes("assigned_by"));
  check("submit route does NOT read the never-landed 0051 link", !submitRouteSrc.includes('from("student_profiles")'));
  check("submit route re-checks supervisor verification", submitRouteSrc.includes("isEligibleSupervisor(supervisor)"));
  check("submit route fails closed with no supervisor", submitRouteSrc.includes("NO_SUPERVISOR_LINKED_MESSAGE"));
  check("submit route blocks a second pending version", submitRouteSrc.includes('latest.status === "submitted"'));
  check("submit route inserts a submitted row", submitRouteSrc.includes('status: "submitted"'));
  check("submit route records the sign-off row id on insert", submitRouteSrc.includes('supervisor_account_id: supervisor.id'));
  check("submit route audits the submission", submitRouteSrc.includes("writeAuditLog") && submitRouteSrc.includes('"supervisor_signoff_submitted"'));
  check("submit route rate-limits the write", submitRouteSrc.includes("SUPERVISOR_SIGNOFF_LIMIT"));
  check("submit route notifies the supervisor in-app + SES", submitRouteSrc.includes("insertSignoffThreadMessage") && submitRouteSrc.includes("sendEmail"));
  check("GET serves the supervisor queue scoped to the caller", submitRouteSrc.includes('queue === "submitted"') && submitRouteSrc.includes('.eq("supervisor_account_id", caller.account.id)'));
  check("student reads outcome: GET returns signoffs + gate", submitRouteSrc.includes("checkStudentPacketApproval(cs.admin, caseId)") && submitRouteSrc.includes("signoffs: list.map(publicSignoff)"));
  check("GET hides other houses' rows behind 404", submitRouteSrc.includes('"Sign-off not found."'));
  const reviewRouteSrc = readFileSync(
    new URL("../src/app/api/supervisor-signoff/review/route.ts", import.meta.url),
    "utf8"
  );
  check("review route enforces canReviewSignoff", reviewRouteSrc.includes("canReviewSignoff(caller, record)"));
  check("review route enforces validateReviewInput", reviewRouteSrc.includes("validateReviewInput"));
  check("review route updates atomically (status still submitted)", reviewRouteSrc.includes('.eq("status", "submitted")'));
  check("review route records who + when", reviewRouteSrc.includes("reviewed_at") && reviewRouteSrc.includes("reviewed_by: caller.id"));
  check("sign-off recorded + audited: review route audits approvals", reviewRouteSrc.includes('"supervisor_signoff_approved"'));
  check("return recorded + audited: review route audits returns", reviewRouteSrc.includes('"supervisor_signoff_returned"'));
  check("review route never audits the return notes", !/detail:\s*\{[^}]*notes/.test(reviewRouteSrc));
  check("review route rate-limits the write", reviewRouteSrc.includes("SUPERVISOR_SIGNOFF_LIMIT"));
  check("review route notifies the student in-app + SES", reviewRouteSrc.includes("insertSignoffThreadMessage") && reviewRouteSrc.includes("signoffDecisionEmailText"));
  const auditLogSrc = readFileSync(
    new URL("../src/lib/auditLog.ts", import.meta.url),
    "utf8"
  );
  check(
    "audit union carries all three sign-off actions",
    auditLogSrc.includes('"supervisor_signoff_submitted"') &&
      auditLogSrc.includes('"supervisor_signoff_approved"') &&
      auditLogSrc.includes('"supervisor_signoff_returned"')
  );
  check(
    "no new file imports the missing supervisorInvites lib",
    !submitRouteSrc.includes("supervisorInvites") && !reviewRouteSrc.includes("supervisorInvites")
  );
  const packetRouteSrc = readFileSync(
    new URL("../src/app/api/generate-packet/route.ts", import.meta.url),
    "utf8"
  );
  check("packet generation calls the sign-off gate", packetRouteSrc.includes("checkStudentPacketApproval(supabase, caseId)"));
  check("packet generation answers 403 supervisor_signoff_required", packetRouteSrc.includes('"supervisor_signoff_required"') && packetRouteSrc.includes("status: 403"));
  const exportRouteSrc = readFileSync(
    new URL("../src/app/api/export/case/route.ts", import.meta.url),
    "utf8"
  );
  check("case export calls the sign-off gate", exportRouteSrc.includes("checkStudentPacketApproval(admin, caseId)"));
  check("case export answers 403 supervisor_signoff_required", exportRouteSrc.includes('"supervisor_signoff_required"'));

  // 7. Migration 0053.
  const migrationSrc = readFileSync(
    new URL("../../supabase/migrations/0053_itfw_supervisor_signoff.sql", import.meta.url),
    "utf8"
  );
  check("migration creates supervisor_signoffs", migrationSrc.includes("create table if not exists public.supervisor_signoffs"));
  check("migration enforces unique (case_id, version)", migrationSrc.includes("unique (case_id, version)"));
  check("migration enables RLS", migrationSrc.includes("enable row level security"));
  check("migration has a select-only policy", migrationSrc.includes("for select") && !migrationSrc.includes("for insert") && !migrationSrc.includes("for update") && !migrationSrc.includes("for delete"));
  check("migration requires decision to match status", migrationSrc.includes("supervisor_signoffs_decision_matches_status"));
  check("migration requires a reviewer on approval", migrationSrc.includes("supervisor_signoffs_approved_needs_review"));
  check("migration requires notes on a return", migrationSrc.includes("supervisor_signoffs_returned_needs_notes"));
  check("migration forbids student = supervisor", migrationSrc.includes("supervisor_signoffs_student_not_supervisor"));
  check("migration names assigned_by as the supervisor link", migrationSrc.includes("case_student_assignments.assigned_by"));

  // 8. Dashboards + components.
  const studentDashSrc = readFileSync(
    new URL("../src/app/student-dashboard/page.tsx", import.meta.url),
    "utf8"
  );
  check("student dashboard mounts the sign-off panel per case", studentDashSrc.includes("StudentSignoffPanel") && studentDashSrc.includes("caseId={c.caseId}"));
  const attorneyDashSrc = readFileSync(
    new URL("../src/app/attorney-dashboard/page.tsx", import.meta.url),
    "utf8"
  );
  check("attorney dashboard mounts the review queue", attorneyDashSrc.includes("SupervisorReviewQueue"));
  const dojDashSrc = readFileSync(
    new URL("../src/app/doj-dashboard/page.tsx", import.meta.url),
    "utf8"
  );
  check("DOJ dashboard mounts the review queue", dojDashSrc.includes("SupervisorReviewQueue"));
  const panelSrc = readFileSync(
    new URL("../src/components/supervisor/StudentSignoffPanel.tsx", import.meta.url),
    "utf8"
  );
  check("student panel shows return notes + resubmit", panelSrc.includes("Supervisor&apos;s notes") && panelSrc.includes("Resubmit draft for review"));
  const queueSrc = readFileSync(
    new URL("../src/components/supervisor/SupervisorReviewQueue.tsx", import.meta.url),
    "utf8"
  );
  check("review queue offers Approve + Return with notes", queueSrc.includes("Approve version") && queueSrc.includes("Return with notes"));

  // 9. G-28 still locked for students; locked prices untouched.
  check("law student cannot view G-28", canDo("law_student", "view_g28").allowed === false);
  check("law student cannot sign G-28", canDo("law_student", "sign_g28").allowed === false);
  check("locked Stripe price count is consistent", LOCKED_STRIPE_PRICE_COUNT === LOCKED_STRIPE_PRICES.length);
  check("Review stays $150", getLockedPriceByKey("review_form")?.amountCents === 15000);
  check("sign-off routes import no prices", !submitRouteSrc.includes("stripePrices") && !reviewRouteSrc.includes("stripePrices"));

  console.log(`\n${passed}/${passed} assertions passed — no email was sent, no DB was touched.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
