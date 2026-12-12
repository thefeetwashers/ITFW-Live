// Smoke test for the shop staff seat (Dec 12, 2026 — migration
// 0064, src/lib/staffSeat.ts). Run with:
//   npx -y tsx scripts/smoke-staff-seat.ts
// (tsx is NOT a project dependency; it is fetched on demand for
// this test only.)
//
// What it proves, with FAKE data only — no Supabase call is made,
// no email is sent, nothing is charged, no real key is used,
// nothing is written to a real database:
//
//   1. Entitlement map: preparer_pro_49 and attorney_pro_99 carry
//      the seat with the founder's locked lines verbatim; the two
//      DOJ / nonprofit plans are explicitly NOT included, with the
//      ruling's reason (the Dec 12, 2026 decisions named the $49
//      and $99 rows only); employer / law student / free / none /
//      unknown plans are not entitled (fail closed).
//   2. decideSeatInvite (the paywall-mirror gate): migration
//      pending denies naming 0064; the founder exemption allows
//      (and the seat limit still binds her); active and in-trial
//      subscriptions allow; a lapsed period end, past_due and
//      canceled deny; an occupied seat denies with the locked
//      limit line verbatim; a nonprofit caller gets the DOJ
//      reason; a client caller is refused.
//   3. staffCan permission matrix: staff may do the clerical
//      actions in any shop; Filing Desk actions only in an
//      attorney shop; billing / prices / verification / staff
//      management / sign-off / G-28 / owner surfaces are NEVER
//      staff actions; a non-staff role gets nothing from staffCan.
//   4. Isolation: a staff viewer participates in exactly the
//      cases assigned to their shop OWNER's account — not cases
//      assigned to their own id, not another shop's cases, and
//      nothing at all when no owner id was resolved (fail closed).
//   5. Sign-off: canReviewSignoff rejects a staff caller outright.
//   6. Redaction: redactSummaryForStaff strips invoices, the open
//      balance, the payment schedule and the qualifier, sets
//      viaStaff, and keeps the client, the provider, the status
//      and the document counts.
//   7. Invite validation + codes: name/email rules; exactly six
//      digits; the invite email carries the accept link and NEVER
//      a 6-digit code.
//   8. Migration 0064 text: 'staff' added to account_role, the
//      shop_staff table with every named column, code_attempts,
//      the staff ≠ owner CHECK, BOTH unique partial indexes (the
//      seat limit in the database), RLS on with NO policies.
//   9. Route wiring (text): the staff-seat routes, the accept
//      route's audit + code lock, and every wiring edit the spec
//      names (my-cases, preparer-case-notes, documents/review,
//      messages/send, caseStatusSync, filing-desk,
//      supervisorSignoff, isolation, auditLog, trialEmails).
//  10. Copy guards: the locked seat lines appear on pricing,
//      join, register, for-professionals, both cheatsheets, and
//      the owner cheatsheet's seat facts (DOJ = not decided).
//  11. Locked prices unchanged: LOCKED_STRIPE_PRICE_COUNT is 59 —
//      no seat price was invented or added.
//
// What this script does NOT prove: migration 0064 applying to a
// real database (it is a Sitting-A candidate — drafted, NOT
// applied), the routes' behaviour against a live DB, the invite
// email arriving, or any page in a browser.

process.env.NEXT_PUBLIC_SUPABASE_URL = "";
process.env.SUPABASE_SERVICE_ROLE_KEY = "";
process.env.AWS_ACCESS_KEY_ID = "";
process.env.AWS_SECRET_ACCESS_KEY = "";

import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  STAFF_SEAT_LIMIT_LINE,
  STAFF_SEAT_LINE_ATTORNEY,
  STAFF_SEAT_LINE_PREPARER,
  STAFF_SEAT_NOT_READY_MESSAGE,
  decideSeatInvite,
  isStaffSeatTableMissing,
  isValidStaffInviteCode,
  redactSummaryForStaff,
  staffCan,
  staffInviteEmailSubject,
  staffInviteEmailText,
  staffSeatEntitlementForPlan,
  validateStaffInvite,
  type SeatInviteEvidence,
} from "../src/lib/staffSeat";
import {
  canViewCaseFrame,
  canViewCaseContents,
  type CaseRef,
  type Viewer,
} from "../src/lib/isolation";
import { canReviewSignoff } from "../src/lib/supervisorSignoff";
import type { MyCaseSummary } from "../src/lib/caseReadiness";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok ${passed} - ${name}`);
}
const src = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");

console.log("smoke-staff-seat");

// --- 1. Entitlement map -----------------------------------------------------

check("preparer_pro_49 includes the seat with the locked preparer line", () => {
  const e = staffSeatEntitlementForPlan("preparer_pro_49");
  assert.equal(e.included, true);
  assert.equal(
    e.line,
    "One staff seat included — your helper works in your shop, under your name."
  );
  assert.equal(STAFF_SEAT_LINE_PREPARER, e.line);
});

check("attorney_pro_99 includes the seat with the locked attorney line", () => {
  const e = staffSeatEntitlementForPlan("attorney_pro_99");
  assert.equal(e.included, true);
  assert.equal(
    e.line,
    "One staff seat included — your assistant works in your office, under your name."
  );
  assert.equal(STAFF_SEAT_LINE_ATTORNEY, e.line);
});

check("DOJ / nonprofit plans are explicitly NOT included, with the reason", () => {
  for (const plan of ["nonprofit_standard_24_50", "nonprofit_full_49_50"]) {
    const e = staffSeatEntitlementForPlan(plan);
    assert.equal(e.included, false, plan);
    assert.equal(e.line, null, plan);
    assert.match(e.reason, /not included/, plan);
    assert.match(e.reason, /\$49 preparer row and the \$99 attorney row only/, plan);
  }
});

check("employer / law student / free / none / unknown plans are not entitled", () => {
  for (const plan of ["employer_49", "law_student_35", "free_draft", "none", null, undefined, "bogus_plan"]) {
    assert.equal(staffSeatEntitlementForPlan(plan).included, false, String(plan));
  }
});

check("the limit line is the locked second-seat answer, verbatim", () => {
  assert.equal(
    STAFF_SEAT_LIMIT_LINE,
    "One seat is included in your rent. Additional seats are not offered yet."
  );
});

// --- 2. decideSeatInvite -----------------------------------------------------

const base: SeatInviteEvidence = {
  role: "preparer",
  plan: "preparer_pro_49",
  subscriptionStatus: "active",
  currentPeriodEnd: "2099-01-01T00:00:00.000Z",
  isFounderExempt: false,
  seatOccupied: false,
  migrationPending: false,
};

check("migration pending denies and names migration 0064", () => {
  const d = decideSeatInvite({ ...base, migrationPending: true });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, STAFF_SEAT_NOT_READY_MESSAGE);
  assert.match(d.reason, /0064/);
});

check("active preparer with a free seat may invite", () => {
  assert.equal(decideSeatInvite(base).allowed, true);
});

check("trialing attorney inside the trial may invite", () => {
  const d = decideSeatInvite({
    ...base,
    role: "attorney",
    plan: "attorney_pro_99",
    subscriptionStatus: "trialing",
  });
  assert.equal(d.allowed, true);
});

check("a period end in the past denies even when status says active", () => {
  const d = decideSeatInvite({
    ...base,
    currentPeriodEnd: "2020-01-01T00:00:00.000Z",
  });
  assert.equal(d.allowed, false);
});

check("past_due / canceled / unpaid / none subscriptions deny", () => {
  for (const subscriptionStatus of ["past_due", "canceled", "unpaid", "none", null]) {
    assert.equal(
      decideSeatInvite({ ...base, subscriptionStatus }).allowed,
      false,
      String(subscriptionStatus)
    );
  }
});

check("an occupied seat denies with the locked limit line", () => {
  const d = decideSeatInvite({ ...base, seatOccupied: true });
  assert.equal(d.allowed, false);
  assert.equal(d.reason, STAFF_SEAT_LIMIT_LINE);
});

check("the founder exemption allows — and the seat limit still binds her", () => {
  assert.equal(
    decideSeatInvite({ ...base, isFounderExempt: true, subscriptionStatus: null, currentPeriodEnd: null }).allowed,
    true
  );
  const occupied = decideSeatInvite({
    ...base,
    isFounderExempt: true,
    seatOccupied: true,
  });
  assert.equal(occupied.allowed, false);
  assert.equal(occupied.reason, STAFF_SEAT_LIMIT_LINE);
});

check("a nonprofit caller gets the DOJ not-included reason", () => {
  const d = decideSeatInvite({
    ...base,
    role: "nonprofit",
    plan: "nonprofit_standard_24_50",
  });
  assert.equal(d.allowed, false);
  assert.match(d.reason, /not included/);
});

check("client / student / admin callers cannot invite", () => {
  for (const role of ["client", "law_student", "admin", "teacher"]) {
    assert.equal(decideSeatInvite({ ...base, role }).allowed, false, role);
  }
});

// --- 3. staffCan matrix ------------------------------------------------------

check("staff may do the clerical actions in any shop", () => {
  for (const action of [
    "view_cases",
    "view_documents",
    "view_deadlines",
    "review_documents",
    "send_messages",
    "case_notes",
  ] as const) {
    assert.equal(staffCan({ role: "staff", shopRole: "preparer" }, action), true, action);
    assert.equal(staffCan({ role: "staff", shopRole: "attorney" }, action), true, action);
  }
});

check("Filing Desk actions are attorney-shop only", () => {
  assert.equal(staffCan({ role: "staff", shopRole: "attorney" }, "filing_desk_view"), true);
  assert.equal(staffCan({ role: "staff", shopRole: "attorney" }, "filing_desk_send"), true);
  assert.equal(staffCan({ role: "staff", shopRole: "preparer" }, "filing_desk_view"), false);
  assert.equal(staffCan({ role: "staff", shopRole: "preparer" }, "filing_desk_send"), false);
  assert.equal(staffCan({ role: "staff", shopRole: "nonprofit" }, "filing_desk_send"), false);
});

check("staff can NEVER touch money, prices, identity, staff, sign-off, G-28, owner surfaces", () => {
  for (const action of [
    "manage_billing",
    "manage_prices",
    "manage_verification",
    "manage_staff",
    "signoff_review",
    "sign_g28",
    "owner_surfaces",
  ] as const) {
    assert.equal(staffCan({ role: "staff", shopRole: "attorney" }, action), false, action);
    assert.equal(staffCan({ role: "staff", shopRole: "preparer" }, action), false, action);
  }
});

check("staffCan gives a non-staff role nothing", () => {
  for (const role of ["preparer", "attorney", "client", "admin", null]) {
    assert.equal(staffCan({ role, shopRole: "attorney" }, "view_cases"), false, String(role));
  }
});

// --- 4. Isolation ------------------------------------------------------------

const OWNER = "owner-account-id";
const STAFF = "staff-account-id";
const shopCase: CaseRef = { id: "case-1", clientId: "client-1", assignedProviderId: OWNER };
const ownIdCase: CaseRef = { id: "case-2", clientId: "client-2", assignedProviderId: STAFF };
const otherShopCase: CaseRef = { id: "case-3", clientId: "client-3", assignedProviderId: "other-owner" };
const staffViewer: Viewer = {
  accountId: STAFF,
  role: "staff",
  staffShopOwnerAccountId: OWNER,
};

check("a staff viewer sees exactly their shop owner's cases", () => {
  assert.equal(canViewCaseFrame(staffViewer, shopCase), true);
  assert.equal(canViewCaseContents(staffViewer, shopCase), true);
  assert.equal(canViewCaseFrame(staffViewer, otherShopCase), false);
  assert.equal(canViewCaseContents(staffViewer, otherShopCase), false);
});

check("a case assigned to the staff member's OWN id is not theirs to see", () => {
  assert.equal(canViewCaseFrame(staffViewer, ownIdCase), false);
});

check("a staff viewer with no resolved shop sees nothing (fail closed)", () => {
  const orphan: Viewer = { accountId: STAFF, role: "staff" };
  assert.equal(canViewCaseFrame(orphan, shopCase), false);
  assert.equal(canViewCaseContents(orphan, shopCase), false);
});

// --- 5. Sign-off rejection ----------------------------------------------------

check("canReviewSignoff rejects a staff caller outright", () => {
  const d = canReviewSignoff(
    { id: "staff-1", role: "staff" },
    { supervisorAccountId: "sup-1", studentAccountId: "stu-1", status: "pending" }
  );
  assert.equal(d.allowed, false);
  assert.match(d.reason, /Staff can never approve/);
});

// --- 6. Redaction --------------------------------------------------------------

check("redactSummaryForStaff strips the money, keeps client + provider", () => {
  const summary = {
    id: "case-1",
    forms: ["I-130"],
    status: "in_progress",
    statusLabel: "In progress",
    caseFor: "spouse",
    helpNeeded: "full",
    serviceOption: "prepared_with_you",
    assignedAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    client: { id: "c1", fullName: "Client One", email: "c@example.com", phone: null },
    provider: { id: OWNER, fullName: "Owner", role: "preparer", email: null, phone: null },
    readiness: { audited: false, score: null, blockingCount: 0, totalWeight: 0, earnedWeight: 0 },
    documents: { total: 3, accepted: 1, underReview: 1, retakeRequested: 0, uploaded: 1 },
    missingDocuments: 1,
    invoices: [{ id: "inv-1" }],
    openInvoiceCents: 25000,
    paymentSchedule: [{ installment: 1 }],
    nextStep: { kind: "documents", label: "Upload" },
    qualifier: { summary: "$250 short" },
    agencyStatus: null,
    auditItems: [],
  } as unknown as MyCaseSummary;
  const redacted = redactSummaryForStaff(summary);
  assert.equal(redacted.viaStaff, true);
  assert.deepEqual(redacted.invoices, []);
  assert.equal(redacted.openInvoiceCents, 0);
  assert.deepEqual(redacted.paymentSchedule, []);
  assert.equal(redacted.qualifier, null);
  assert.equal(redacted.client?.fullName, "Client One");
  assert.equal(redacted.provider?.id, OWNER);
  assert.equal(redacted.documents.total, 3);
});

// --- 7. Invite validation, codes, email ---------------------------------------

check("validateStaffInvite accepts a good invite and refuses bad ones", () => {
  assert.equal(validateStaffInvite({ name: "Sam Helper", email: "sam@example.com" }).ok, true);
  assert.equal(validateStaffInvite({ name: "S", email: "sam@example.com" }).ok, false);
  assert.equal(validateStaffInvite({ name: "Sam Helper", email: "not-an-email" }).ok, false);
  assert.equal(validateStaffInvite(null).ok, false);
});

check("invite codes are exactly six digits", () => {
  assert.equal(isValidStaffInviteCode("123456"), true);
  assert.equal(isValidStaffInviteCode("12345"), false);
  assert.equal(isValidStaffInviteCode("1234567"), false);
  assert.equal(isValidStaffInviteCode("12 456"), false);
  assert.equal(isValidStaffInviteCode(123456), false);
});

check("the invite email carries the link and NEVER a 6-digit code", () => {
  const text = staffInviteEmailText({
    staffFirstName: "Sam",
    ownerFirstName: "Erna",
    shopKind: "preparer",
    acceptLink: "https://immigration.niptei.com/app/staff/accept?token=abc",
    expiresAt: "2026-12-19T00:00:00.000Z",
  });
  assert.match(text, /staff\/accept\?token=abc/);
  assert.doesNotMatch(text, /\b\d{6}\b/);
  assert.match(staffInviteEmailSubject(), /staff/);
});

check("isStaffSeatTableMissing recognises the absent table only", () => {
  assert.equal(isStaffSeatTableMissing({ code: "42P01" }), true);
  assert.equal(isStaffSeatTableMissing({ message: 'relation "public.shop_staff" does not exist' }), true);
  assert.equal(isStaffSeatTableMissing({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isStaffSeatTableMissing(null), false);
});

// --- 8. Migration 0064 shape ----------------------------------------------------

check("migration 0064: role, table, seat limit in the database, RLS with no policies", () => {
  const sql = src("../../supabase/migrations/0064_itfw_shop_staff_seat.sql");
  assert.match(sql, /ADD VALUE IF NOT EXISTS 'staff'/);
  assert.match(sql, /create table if not exists public\.shop_staff/);
  for (const col of [
    "profile_id",
    "owner_account_id",
    "staff_account_id",
    "invited_name",
    "invited_email",
    "invite_token",
    "invite_code",
    "code_attempts",
    "expires_at",
    "accepted_at",
    "revoked_at",
  ]) {
    assert.ok(sql.includes(col), `column ${col}`);
  }
  assert.match(sql, /staff_account_id <> owner_account_id/);
  assert.match(sql, /shop_staff_one_live_seat_per_shop/);
  assert.match(sql, /where status in \('invited', 'accepted'\)/);
  assert.match(sql, /shop_staff_one_shop_per_staff/);
  assert.match(sql, /where status = 'accepted'/);
  assert.match(sql, /alter table public\.shop_staff enable row level security/);
  assert.doesNotMatch(sql, /create policy/i);
  assert.match(sql, /NOT APPLIED/);
});

// --- 9. Route wiring -------------------------------------------------------------

check("staff-seat routes exist with their audit actions and the code rule", () => {
  const route = src("../src/app/api/staff-seat/route.ts");
  assert.match(route, /staff_seat_invited/);
  assert.match(route, /staff_seat_revoked/);
  assert.match(route, /decideSeatInvite/);
  const accept = src("../src/app/api/staff-seat/accept/route.ts");
  assert.match(accept, /staff_seat_accepted/);
  assert.match(accept, /code_attempts/);
  assert.match(accept, /role: "staff"|update\(\{ role: "staff" \}\)/);
});

check("my-cases serves the staff branch, redacted, scoped to the owner", () => {
  const route = src("../src/app/api/my-cases/route.ts");
  assert.match(route, /resolveStaffShop/);
  assert.match(route, /redactSummaryForStaff/);
  assert.match(route, /staffShop\.ownerAccountId/);
});

check("preparer-case-notes writes staff notes under the OWNER's id", () => {
  const route = src("../src/app/api/preparer-case-notes/route.ts");
  assert.match(route, /effectivePreparerId/);
  assert.match(route, /resolveStaffShop/);
  assert.doesNotMatch(route, /preparer_id: g\.accountId/);
});

check("documents/review computes staff assignment against the owner, attribution stays personal", () => {
  const route = src("../src/app/api/documents/review/route.ts");
  assert.match(route, /resolveStaffShop/);
  assert.match(route, /staffOwnerId \?\? caller\.accountId/);
  assert.match(route, /reviewed_by: caller\.accountId/);
});

check("messages/send and caseStatusSync carry 'staff' as a sender", () => {
  const send = src("../src/app/api/messages/send/route.ts");
  assert.match(send, /"admin", "staff"/);
  const sync = src("../src/lib/caseStatusSync.ts");
  assert.match(sync, /\| "staff"/);
});

check("filing-desk: staff view + send resolve to the owner; queue untouched for staff", () => {
  const route = src("../src/app/api/filing-desk/route.ts");
  assert.match(route, /resolveStaffShop/);
  assert.match(route, /staffCan/);
  assert.match(route, /attorney_id: senderId/);
});

check("auditLog, trialEmails, supervisorSignoff and isolation carry the staff wiring", () => {
  const audit = src("../src/lib/auditLog.ts");
  for (const action of ["staff_seat_invited", "staff_seat_accepted", "staff_seat_revoked"]) {
    assert.ok(audit.includes(action), action);
  }
  assert.match(src("../src/lib/trialEmails.ts"), /staff-dashboard/);
  assert.match(src("../src/lib/supervisorSignoff.ts"), /caller\.role === "staff"/);
  const iso = src("../src/lib/isolation.ts");
  assert.match(iso, /staffShopOwnerAccountId/);
  assert.match(iso, /viewer\.role === "staff"/);
});

check("the staff pages and panel exist", () => {
  assert.match(src("../src/app/staff/accept/page.tsx"), /register free as a client/i);
  assert.match(src("../src/app/staff-dashboard/page.tsx"), /Only the owner can/);
  assert.match(
    src("../src/components/dashboard/StaffSeatPanel.tsx"),
    /STAFF_SEAT_LIMIT_LINE/
  );
});

// --- 10. Copy guards --------------------------------------------------------------

check("the locked seat lines appear on every named surface", () => {
  const P = STAFF_SEAT_LINE_PREPARER;
  const A = STAFF_SEAT_LINE_ATTORNEY;
  // The pricing page carries the lines as literals (the Dec 12
  // frontend-swap build printed them there first; the rebase kept
  // that copy — verbatim is what matters, not the import).
  const pricing = src("../src/app/pricing/page.tsx");
  assert.ok(pricing.includes("One staff seat included — your helper works in your shop,"));
  assert.ok(pricing.includes("One staff seat included — your assistant works in your"));
  assert.ok(src("../src/app/join/page.tsx").includes("STAFF_SEAT_LINE_ATTORNEY"));
  const register = src("../src/app/register/page.tsx");
  assert.ok(register.includes(P), "register preparer blurb");
  assert.ok(register.includes(A), "register attorney blurb");
  assert.ok(src("../src/app/for-professionals/page.tsx").includes("STAFF_SEAT_LINE_PREPARER"));
  const cheats = src("../src/lib/cheatsheets.ts");
  assert.ok(cheats.includes(P), "preparer cheatsheet");
  assert.ok(cheats.includes(A), "attorney cheatsheet");
  const owner = src("../src/lib/ownerCheatsheet.ts");
  assert.ok(owner.includes("STAFF_SEAT_FACTS"), "owner cheatsheet seat facts");
  assert.match(owner, /DOJ \/ nonprofit plans/);
  assert.match(owner, /Not decided/);
});

// --- 11. Locked prices --------------------------------------------------------------

check("LOCKED_STRIPE_PRICE_COUNT is still 59 — no seat price was invented", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
});

console.log(`smoke-staff-seat: ${passed} checks passed`);
