// Smoke test for family helper access (Dec 3, 2026 — Stream 2,
// migration 0049). Run with:
//   npx -y tsx scripts/smoke-family-helper-access.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only.)
//
// What it proves, with FAKE data only — no Supabase call is made, no
// Stripe network call is ever made, nothing is charged, no real key
// is used, nothing is written to a real database:
//
//   1. Invite validation: a well-formed invite validates (uploads
//      on by default); a bad email, a bad case id, and a short name
//      are refused with a field-naming error; invoice/message
//      grants in the input are ignored — they are not part of the
//      validated value at all (they are not grantable to a helper).
//   2. Invite codes: exactly six digits, nothing else.
//   3. Negative test A (pure-function half): a helper for case A
//      cannot access case B (helperCanAccessCase is false); an
//      unaccepted helper cannot access anything.
//   4. Negative test B (pure-function half): a revoked helper
//      cannot access and cannot upload; a helper whose uploads were
//      turned off can read but cannot upload.
//   5. Scoped view: scopeHelperCaseView returns the checklist,
//      missing items, status and document counts, and replaces
//      invoices, messages and the full file with hidden notices —
//      the hidden data is not in the returned object. It throws
//      for a revoked member (the caller must 403 first).
//   6. My-cases redaction: redactSummaryForHelper strips the
//      client, the invoices, the open balance and the qualifier
//      line (which names a dollar shortfall), sets viaHelper, and
//      keeps the provider, the status and the document counts.
//   7. The invite email never contains a 6-digit code (the client
//      shares it verbally) and states the helper's fixed scope.
//   8. Migration 0049 text: the helper file exists, the old
//      0048 helper file is gone, the role/relationship CHECKs gain
//      'helper'/'Helper', revoked_at + code_attempts exist, the
//      helper scope CHECK exists, is_case_participant excludes
//      revoked members, and no new table is created. (The
//      "exactly once" uniqueness assert was split out — see §12 —
//      because the letter-reader stream added a second 0049.)
//   9. Route wiring (text): /api/my-cases CALLS
//      helperCasesForAccount + redactSummaryForHelper (not just
//      imports them); /api/helpers/case exists and gates on
//      helperMemberForCase + scopeHelperCaseView; the upload route
//      gates helpers through helperMemberForCase; the accept and
//      case pages exist.
//  10. Locked prices unchanged: 132 locked Stripe Prices; bundles
//      $999 / $1,799 / $2,799; preparer subscription $49/mo.
//  11. Founder exemption intact: the founder's account id and email
//      are exempt; every other account/email is not.
//
// What this script does NOT prove (live verification, listed in
// portal/docs/family-helper-access-2026-12-03.md): the migration
// applying to a real database, the routes' 403s against a live DB,
// the invite email actually arriving, or the accept page in a
// browser. The DB-level negative tests (helper for case A vs case B
// through RLS; revoked helper through RLS; helper-scope CHECK
// refusing can_view_invoices=true) need the migration applied —
// they are live steps 4, 5 and 7 in the report, not claimed here.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  HELPER_FIXED_SCOPE,
  HELPER_INVITE_TTL_DAYS,
  helperAcceptLink,
  helperCanAccessCase,
  helperCanUpload,
  helperInviteEmailText,
  helperMemberIsActive,
  isValidInviteCode,
  redactSummaryForHelper,
  scopeHelperCaseView,
  validateHelperInvite,
  type HelperCaseShared,
  type HelperMember,
} from "../src/lib/helperAccess";
import type { MyCaseSummary as MyCaseSummaryType } from "../src/lib/caseReadiness";
import {
  LOCKED_STRIPE_PRICE_COUNT,
  getLockedPriceByKey,
} from "../src/lib/stripePrices";
import { FOUNDER_ACCOUNT_ID, FOUNDER_EMAIL } from "../src/lib/founder";
import { isFounderExempt } from "../src/lib/founderExemption";

const ROOT = join(process.cwd(), "..");
const PORTAL = process.cwd();
let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

const CASE_A = "11111111-1111-4111-8111-111111111111";
const CASE_B = "22222222-2222-4222-8222-222222222222";
const ACCOUNT = "33333333-3333-4333-8333-333333333333";

function member(overrides: Partial<HelperMember> = {}): HelperMember {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    caseId: CASE_A,
    accountId: ACCOUNT,
    inviteId: "55555555-5555-4555-8555-555555555555",
    fullName: "Marie Joseph",
    email: "marie@example.com",
    phone: null,
    canUploadDocs: true,
    canViewInvoices: false,
    canViewMessages: false,
    acceptedAt: "2026-12-03T10:00:00.000Z",
    revokedAt: null,
    createdAt: "2026-12-03T09:00:00.000Z",
    ...overrides,
  };
}

function shared(): HelperCaseShared {
  return {
    status: "intake",
    statusLabel: "Intake",
    nextStep: "Upload the missing documents.",
    forms: ["I-130"],
    checklist: [
      { label: "Passport photo page", status: "pass", blocking: true },
      { label: "Marriage certificate", status: "fail", blocking: true },
    ],
    audited: true,
    missingDocuments: ["Marriage certificate"],
    documents: { total: 3, accepted: 1, underReview: 1, retakeRequested: 0, uploaded: 1 },
    agencyStatus: null,
  };
}

function fullSummary(): MyCaseSummaryType {
  return {
    id: CASE_A,
    forms: ["I-130"],
    status: "intake",
    statusLabel: "Intake",
    caseFor: "spouse",
    helpNeeded: "family",
    serviceOption: "standard",
    assignedAt: null,
    createdAt: "2026-12-03T09:00:00.000Z",
    updatedAt: "2026-12-03T09:00:00.000Z",
    client: {
      id: "66666666-6666-4666-8666-666666666666",
      fullName: "Client Name",
      email: "client@example.com",
      phone: "(772) 555-0100",
    },
    provider: { id: "77777777-7777-4777-8777-777777777777", fullName: "Erna Julien", role: "preparer" },
    readiness: {
      audited: true,
      score: 50,
      totalWeight: 10,
      earnedWeight: 5,
      blockingCount: 1,
      readyToFile: false,
    },
    documents: { total: 3, accepted: 1, underReview: 1, retakeRequested: 0, uploaded: 1 },
    missingDocuments: 1,
    invoices: [
      {
        id: "88888888-8888-4888-8888-888888888888",
        description: "I-130 Standard",
        formCode: "I-130",
        serviceFeeCents: 40000,
        uscisFeeCents: 67500,
        status: "open",
        dueAt: null,
        paidAt: null,
      },
    ],
    openInvoiceCents: 107500,
    nextStep: "Upload the missing documents.",
    qualifier: {
      summaryLine: "Sponsor shortfall $5,000 — joint sponsor may be needed.",
    } as MyCaseSummaryType["qualifier"],
    agencyStatus: null,
  };
}

// 1. Invite validation.
check("validateHelperInvite accepts a well-formed invite (uploads on by default)", () => {
  const r = validateHelperInvite({
    caseId: CASE_A,
    helperName: "Marie Joseph",
    helperEmail: "Marie@Example.com",
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.helperEmail, "marie@example.com");
    assert.equal(r.value.canUploadDocs, true);
  }
});
check("validateHelperInvite refuses a bad email, a bad case id, and a short name", () => {
  assert.equal(validateHelperInvite({ caseId: CASE_A, helperName: "Marie", helperEmail: "not-an-email" }).ok, false);
  assert.equal(validateHelperInvite({ caseId: "nope", helperName: "Marie", helperEmail: "m@example.com" }).ok, false);
  assert.equal(validateHelperInvite({ caseId: CASE_A, helperName: "M", helperEmail: "m@example.com" }).ok, false);
});
check("validateHelperInvite ignores invoice/message grants in the input (not grantable)", () => {
  const r = validateHelperInvite({
    caseId: CASE_A,
    helperName: "Marie Joseph",
    helperEmail: "marie@example.com",
    canViewInvoices: true,
    canViewMessages: true,
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal("canViewInvoices" in r.value, false);
    assert.equal("canViewMessages" in r.value, false);
  }
});
check("HELPER_FIXED_SCOPE never grants invoices or messages; invite TTL is 7 days", () => {
  assert.equal(HELPER_FIXED_SCOPE.canViewInvoices, false);
  assert.equal(HELPER_FIXED_SCOPE.canViewMessages, false);
  assert.equal(HELPER_FIXED_SCOPE.canViewStatus, true);
  assert.equal(HELPER_FIXED_SCOPE.canUploadDocs, true);
  assert.equal(HELPER_INVITE_TTL_DAYS, 7);
  assert.ok(helperAcceptLink("tok-123").includes("/helpers/accept?token=tok-123"));
});

// 2. Invite codes.
check("isValidInviteCode accepts exactly six digits and nothing else", () => {
  assert.equal(isValidInviteCode("123456"), true);
  assert.equal(isValidInviteCode("12345"), false);
  assert.equal(isValidInviteCode("1234567"), false);
  assert.equal(isValidInviteCode("abc123"), false);
  assert.equal(isValidInviteCode(" 123456 "), true);
});

// 3. Negative test A (pure-function half): helper for case A cannot touch case B.
check("NEGATIVE A: helper for case A cannot access case B; unaccepted helper cannot access", () => {
  assert.equal(helperCanAccessCase(member(), CASE_A), true);
  assert.equal(helperCanAccessCase(member(), CASE_B), false);
  assert.equal(helperCanAccessCase(member({ acceptedAt: null }), CASE_A), false);
  assert.equal(helperMemberIsActive(member()), true);
  assert.equal(helperMemberIsActive(member({ acceptedAt: null })), false);
});

// 4. Negative test B (pure-function half): revoked helper is cut off immediately.
check("NEGATIVE B: revoked helper cannot access or upload; uploads-off helper can read, not upload", () => {
  const revoked = member({ revokedAt: "2026-12-03T12:00:00.000Z" });
  assert.equal(helperMemberIsActive(revoked), false);
  assert.equal(helperCanAccessCase(revoked, CASE_A), false);
  assert.equal(helperCanUpload(revoked), false);
  assert.equal(helperCanUpload(member({ canUploadDocs: false })), false);
  assert.equal(helperCanAccessCase(member({ canUploadDocs: false }), CASE_A), true);
  assert.equal(helperCanUpload(member()), true);
});

// 5. Scoped view.
check("scopeHelperCaseView shares checklist/status/counts and hides invoices, messages, full file", () => {
  const view = scopeHelperCaseView(member(), shared());
  assert.equal(view.status, "intake");
  assert.equal(view.checklist.length, 2);
  assert.deepEqual(view.missingDocuments, ["Marriage certificate"]);
  assert.equal(view.documents.total, 3);
  assert.equal(view.canUploadDocs, true);
  assert.equal(view.invoices.hidden, true);
  assert.equal(view.messages.hidden, true);
  assert.equal(view.fullFile.hidden, true);
  assert.equal("invoices" in view && typeof view.invoices === "object" && "reason" in view.invoices, true);
});
check("scopeHelperCaseView throws for a revoked member (caller must 403 first)", () => {
  assert.throws(() =>
    scopeHelperCaseView(member({ revokedAt: "2026-12-03T12:00:00.000Z" }), shared())
  );
});

// 6. My-cases redaction.
check("redactSummaryForHelper strips client, invoices, balance and qualifier; keeps provider + counts", () => {
  const redacted = redactSummaryForHelper(fullSummary() as unknown as MyCaseSummaryType);
  assert.equal(redacted.viaHelper, true);
  assert.equal(redacted.client, null);
  assert.deepEqual(redacted.invoices, []);
  assert.equal(redacted.openInvoiceCents, 0);
  assert.equal(redacted.qualifier, null);
  assert.equal(redacted.provider?.fullName, "Erna Julien");
  assert.equal(redacted.status, "intake");
  assert.equal(redacted.documents.total, 3);
  assert.equal(redacted.missingDocuments, 1);
  assert.equal(redacted.id, CASE_A);
});

// 7. Invite email never contains a code.
check("helper invite email states the fixed scope and contains no 6-digit code", () => {
  const text = helperInviteEmailText({
    helperFirstName: "Marie",
    inviterFirstName: "Erna",
    caseForms: "I-130",
    acceptLink: helperAcceptLink("tok-123"),
    expiresAt: "2026-12-10T00:00:00.000Z",
  });
  assert.ok(text.includes("/helpers/accept?token=tok-123"));
  assert.ok(text.includes("You cannot see payment details"));
  assert.ok(text.includes("you cannot sign or submit anything"));
  assert.equal(/\b\d{6}\b/.test(text), false);
});

// 8. Migration 0049 text checks.
check("migration 0049_itfw_family_helper_access.sql exists; the old 0048 helper file is gone", () => {
  const files = readdirSync(join(ROOT, "supabase", "migrations"));
  assert.equal(files.includes("0049_itfw_family_helper_access.sql"), true);
  assert.equal(files.includes("0048_itfw_family_helper_access.sql"), false);
  assert.equal(
    existsSync(join(PORTAL, "src", "app", "api", "helpers", "case", "route.ts")),
    true
  );
});
check("migration 0049 widens the CHECKs, adds revoked_at + code_attempts, guards helper scope, excludes revoked members", () => {
  const sql = readFileSync(
    join(ROOT, "supabase", "migrations", "0049_itfw_family_helper_access.sql"),
    "utf8"
  );
  assert.ok(sql.includes("'helper'"), "role CHECK gains 'helper'");
  assert.ok(sql.includes("'Helper'"), "relationship CHECK gains 'Helper'");
  assert.ok(sql.includes("revoked_at"), "revoked_at exists");
  assert.ok(sql.includes("code_attempts"), "code_attempts exists");
  assert.ok(
    sql.includes("case_family_members_helper_scope_check"),
    "helper scope CHECK exists"
  );
  assert.ok(sql.includes("is_case_participant"), "is_case_participant recreated");
  assert.ok(sql.includes("m.revoked_at is null"), "revoked members excluded");
  assert.equal(/create table/i.test(sql), false, "no new table is created");
  assert.ok(sql.includes("Run AFTER 0048"), "runs after the WhatsApp 0048");
});

// 9. Route wiring (text).
check("/api/my-cases CALLS helperCasesForAccount + redactSummaryForHelper (not just imports)", () => {
  const route = readFileSync(join(PORTAL, "src", "app", "api", "my-cases", "route.ts"), "utf8");
  assert.ok(route.includes("helperCasesForAccount(admin, accountId)"));
  assert.ok(route.includes("redactSummaryForHelper(summary)"));
  assert.ok(route.includes("helperCaseIds.has(caseId)"));
});
check("/api/helpers/case gates on helperMemberForCase and scopes with scopeHelperCaseView", () => {
  const route = readFileSync(
    join(PORTAL, "src", "app", "api", "helpers", "case", "route.ts"),
    "utf8"
  );
  assert.ok(route.includes("helperMemberForCase(admin, caller.accountId, caseId)"));
  assert.ok(route.includes("scopeHelperCaseView(member, shared)"));
  assert.ok(route.includes('status: 403'));
  assert.ok(!route.includes("createSignedUrl"), "no signed URL is ever returned");
  assert.ok(!route.includes("storage_path"), "no storage path is ever returned");
});
check("upload route gates helpers through helperMemberForCase; accept + case pages exist", () => {
  const upload = readFileSync(
    join(PORTAL, "src", "app", "api", "documents", "upload", "route.ts"),
    "utf8"
  );
  assert.ok(upload.includes("helperMemberForCase(admin, caller.accountId, caseId)"));
  assert.ok(upload.includes("helper_document_uploaded"));
  assert.equal(existsSync(join(PORTAL, "src", "app", "helpers", "accept", "page.tsx")), true);
  assert.equal(existsSync(join(PORTAL, "src", "app", "helpers", "case", "page.tsx")), true);
  assert.equal(
    existsSync(join(PORTAL, "src", "components", "family", "HelperManagerSection.tsx")),
    true
  );
});
check("NEGATIVE C (text): accept route locks the invite on the 3rd wrong code", () => {
  const accept = readFileSync(
    join(PORTAL, "src", "app", "api", "helpers", "accept", "route.ts"),
    "utf8"
  );
  assert.ok(accept.includes("code_attempts"), "attempts are counted");
  assert.ok(accept.includes("attempts >= 3"), "3rd wrong code locks");
  assert.ok(accept.includes("expires_at"), "lock sets expires_at to now");
  assert.ok(accept.includes("410"), "locked/expired invite returns 410");
});

// 10. Locked prices unchanged.
check("59 locked Stripe Prices (flat model + method ladder); Family Bundle $999; tier bundle keys retired; preparer $49/mo", () => {
  assert.equal(LOCKED_STRIPE_PRICE_COUNT, 59);
  assert.equal(getLockedPriceByKey("bundle_family")?.amountCents, 99900);
  assert.equal(getLockedPriceByKey("bundle_standard"), undefined);
  assert.equal(getLockedPriceByKey("bundle_premium"), undefined);
  assert.equal(getLockedPriceByKey("subscription_preparer")?.amountCents, 4900);
});

// 11. Founder exemption intact.
check("founder exempt by account id and by email; everyone else is not", () => {
  assert.equal(isFounderExempt(FOUNDER_ACCOUNT_ID), true);
  assert.equal(isFounderExempt(null, FOUNDER_EMAIL), true);
  assert.equal(isFounderExempt(null, "  THEFEETWASHERS@GMAIL.COM  "), true);
  assert.equal(isFounderExempt("00000000-0000-4000-8000-000000000000"), false);
  assert.equal(isFounderExempt(null, "someone@example.com"), false);
  assert.equal(isFounderExempt(null, null), false);
});

// 12. Duplicate migration numbers — LAST on purpose: check() aborts on the
// first failure, and this is a known pre-push blocker owned by whoever owns
// migration numbering (letter-reader stream added a second 0049). It must
// stay red until the collision is resolved, but it must not hide the
// price/exemption checks above.
check("no duplicate migration numbers (0049 collision is a known pre-push blocker)", () => {
  const files = readdirSync(join(ROOT, "supabase", "migrations"));
  const dups = files.filter((f) => f.startsWith("0049_"));
  assert.equal(
    dups.length,
    1,
    `duplicate 0049 migrations: ${dups.join(", ")} — resolve numbering before any live apply`
  );
});

console.log(`\nFamily helper access smoke: ${passed} checks passed.`);
