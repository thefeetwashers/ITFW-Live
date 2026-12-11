// Smoke test for the Portal Home derivation
// (src/lib/portalHome.ts, Frontend Phase 2, Dec 11, 2026) — the
// ONE status line, the ONE needs-you list and the ONE primary
// upload target behind the rebuilt signed-in client portal home
// (PortalHomeHeader + the RealCasesSection stamp/anchor wiring).
//
// Code-level only: every fixture below is a FAKE case summary in
// the exact /api/my-cases shape; no account, database or network
// is touched. Run with:
//   npx -y tsx scripts/smoke-portal-home.ts
//
// Asserts:
//   1. The status line is one sentence derived from the stored
//      status for every CASE_STATUS_LABELS key; a filed case with
//      a recorded agency status names that status + its date; an
//      unknown status falls back to the stored status label.
//   2. Needs-you: a missing_document audit row becomes an
//      "Upload it" item pointing at the case workspace, in the
//      client's language (EN / ES / HT headlines from the
//      detection lib); a missing_signature row becomes a
//      "Review and sign" item; an expired_passport row becomes an
//      upload item.
//   3. A ready-to-sign case with no unsigned flag gets the
//      ready-to-sign item; WITH an unsigned flag it does not
//      duplicate it.
//   4. An open balance becomes an item whose detail carries the
//      case's own amount and whose action anchors to the case
//      card on the same page; a retake COUNT becomes an item
//      stating the count (no invented document title).
//   5. Interview and RFE stages produce their items, RFE first.
//   6. A clean filed case produces ZERO items (the honest empty
//      state), and no derived string ever claims example data.
//   7. primaryUploadHref prefers a case waiting on an upload,
//      falls back to the first case's workspace, and is null
//      with no cases.
//   8. reviewerFirstName takes the first name from the case's
//      provider record and returns null when the case carries
//      none — the stamp then renders without a name.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

import type { MyCaseSummary } from "../src/lib/caseReadiness";
import {
  caseStatusLine,
  needsYouItems,
  primaryUploadHref,
  reviewerFirstName,
} from "../src/lib/portalHome";

let passed = 0;
function check(label: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok — ${label}`);
}

function makeCase(overrides: Partial<MyCaseSummary>): MyCaseSummary {
  return {
    id: "case-1",
    forms: ["I-130"],
    status: "intake",
    statusLabel: "Intake",
    caseFor: "self",
    helpNeeded: "",
    serviceOption: "",
    assignedAt: null,
    createdAt: "2026-12-01T00:00:00Z",
    updatedAt: "2026-12-01T00:00:00Z",
    client: null,
    provider: {
      id: "prov-1",
      fullName: "Erna Julien",
      role: "preparer",
      email: null,
      phone: null,
    },
    readiness: {
      audited: false,
      score: null,
      totalWeight: 0,
      earnedWeight: 0,
      blockingCount: 0,
      readyToFile: false,
    },
    documents: {
      total: 0,
      accepted: 0,
      underReview: 0,
      retakeRequested: 0,
      uploaded: 0,
    },
    missingDocuments: 0,
    invoices: [],
    openInvoiceCents: 0,
    nextStep: "Complete your intake.",
    qualifier: null,
    agencyStatus: null,
    paymentSchedule: [],
    auditItems: [],
    ...overrides,
  };
}

// ----------------------------------------------------------------
console.log("1. Status line — one sentence from the stored status");
const statusCases: [string, string][] = [
  ["intake", "at intake"],
  ["documents_pending", "documents step"],
  ["in_preparation", "in preparation"],
  ["ready_to_sign", "ready for your review and signature"],
  ["filed", "waiting period"],
  ["uscis_pending", "waiting period"],
  ["rfe", "Request for Evidence"],
  ["interview", "interview step"],
  ["approved", "was approved"],
  ["denied", "was denied"],
  ["closed", "is closed"],
];
for (const [status, fragment] of statusCases) {
  check(`status ${status} line names the stage`, () => {
    const line = caseStatusLine(makeCase({ status, statusLabel: status }));
    assert.ok(line.includes("Your I-130 case"), line);
    assert.ok(line.includes(fragment), line);
    assert.ok(line.endsWith("."), line);
    assert.ok(!line.includes("EXAMPLE"), line);
  });
}
check("filed case with a recorded agency status names it + its date", () => {
  const line = caseStatusLine(
    makeCase({
      status: "uscis_pending",
      agencyStatus: {
        status: "Case Was Received",
        at: "2026-11-20T00:00:00Z",
        source: "provider_recorded",
      },
    })
  );
  assert.ok(line.includes("Case Was Received"), line);
  assert.ok(line.includes("2026-11-20"), line);
});
check("unknown status falls back to the stored status label", () => {
  const line = caseStatusLine(
    makeCase({ status: "some_new_status", statusLabel: "Some New Status" })
  );
  assert.ok(line.includes("Some New Status"), line);
});
check("a case with no forms still reads plainly", () => {
  const line = caseStatusLine(makeCase({ forms: [], status: "intake" }));
  assert.ok(line.startsWith("Your case is at intake"), line);
});

// ----------------------------------------------------------------
console.log("2. Needs-you — detection flags become single-action items");
const docCase = makeCase({
  id: "case-docs",
  status: "documents_pending",
  auditItems: [
    { label: "Birth certificate", rule: "missing_document", status: "fail", blocking: true },
    { label: "Passport", rule: "expired_passport", status: "fail", blocking: true },
    { label: "Form I-130", rule: "missing_signature", status: "fail", blocking: true },
    { label: "Marriage certificate", rule: "missing_document", status: "pass", blocking: false },
  ],
});
check("missing document → Upload it, at the case workspace", () => {
  const items = needsYouItems([docCase], "en");
  const item = items.find((i) => i.actionLabel === "Upload it");
  assert.ok(item, "expected an Upload it item");
  assert.ok(item.title.includes("Birth certificate"), item.title);
  assert.ok(item.href.includes("/portal/case/case-docs/workspace"), item.href);
  assert.ok(!items.some((i) => i.title.includes("Marriage certificate")));
});
check("expired passport → upload a current copy", () => {
  const items = needsYouItems([docCase], "en");
  const item = items.find((i) => i.actionLabel === "Upload a current copy");
  assert.ok(item, "expected an Upload a current copy item");
  assert.ok(item.title.includes("Passport"), item.title);
});
check("missing signature → Review and sign, at the service agreement", () => {
  const items = needsYouItems([docCase], "en");
  const item = items.find((i) => i.actionLabel === "Review and sign");
  assert.ok(item, "expected a Review and sign item");
  assert.ok(item.href.startsWith("/service-agreement?caseId=case-docs"), item.href);
});
check("headlines follow the client's language (ES / HT)", () => {
  const es = needsYouItems([docCase], "es");
  assert.ok(
    es.some((i) => i.title.startsWith("Todavía necesitamos:")),
    JSON.stringify(es.map((i) => i.title))
  );
  const ht = needsYouItems([docCase], "ht");
  assert.ok(
    ht.some((i) => i.title.startsWith("Nou toujou bezwen:")),
    JSON.stringify(ht.map((i) => i.title))
  );
  const fr = needsYouItems([docCase], "fr");
  assert.ok(
    fr.some((i) => i.title.startsWith("We still need:")),
    "unsupported languages fall back to English via autopilotLanguage"
  );
});

// ----------------------------------------------------------------
console.log("3. Ready-to-sign dedup against the unsigned flag");
check("ready to sign, no audit rows → the ready-to-sign item appears", () => {
  const items = needsYouItems([makeCase({ status: "ready_to_sign" })], "en");
  assert.ok(items.some((i) => i.id.endsWith("stage:ready-to-sign")));
});
check("ready to sign WITH an unsigned flag → no duplicate sign item", () => {
  const items = needsYouItems(
    [
      makeCase({
        status: "ready_to_sign",
        auditItems: [
          { label: "Form I-485", rule: "missing_signature", status: "fail", blocking: true },
        ],
      }),
    ],
    "en"
  );
  const signItems = items.filter((i) => i.actionLabel === "Review and sign");
  assert.equal(signItems.length, 1);
  assert.ok(!items.some((i) => i.id.endsWith("stage:ready-to-sign")));
});

// ----------------------------------------------------------------
console.log("4. Balance + retake items carry only real numbers");
check("open balance → item with the case's own amount, anchored to its card", () => {
  const items = needsYouItems(
    [makeCase({ id: "case-bal", openInvoiceCents: 25000 })],
    "en"
  );
  const item = items.find((i) => i.href === "#case-case-bal");
  assert.ok(item, "expected the balance item");
  assert.ok(item.detail?.includes("$250.00"), item.detail);
});
check("retake count → item stating the count, no invented title", () => {
  const items = needsYouItems(
    [
      makeCase({
        documents: { total: 3, accepted: 1, underReview: 0, retakeRequested: 2, uploaded: 0 },
      }),
    ],
    "en"
  );
  const item = items.find((i) => i.actionLabel === "Upload a new copy");
  assert.ok(item, "expected a retake item");
  assert.ok(item.title.startsWith("2 documents need"), item.title);
});

// ----------------------------------------------------------------
console.log("5. Stage items — RFE first, then interview prep");
check("RFE case → RFE item leads its case's items", () => {
  const items = needsYouItems(
    [
      makeCase({
        status: "rfe",
        auditItems: [
          { label: "Tax returns", rule: "missing_document", status: "fail", blocking: true },
        ],
      }),
    ],
    "en"
  );
  assert.ok(items[0].id.endsWith("stage:rfe"), items[0].id);
});
check("interview case → Interview Prep item at the real route", () => {
  const items = needsYouItems([makeCase({ status: "interview" })], "en");
  const item = items.find((i) => i.actionLabel === "Open Interview Prep");
  assert.ok(item, "expected an Interview Prep item");
  assert.ok(item.href.includes("/interview-prep"), item.href);
});

// ----------------------------------------------------------------
console.log("6. A clean case needs nothing — the honest empty state");
check("clean filed case → zero items", () => {
  const items = needsYouItems(
    [
      makeCase({
        status: "uscis_pending",
        agencyStatus: { status: "Case Was Received", at: "2026-11-20T00:00:00Z", source: "provider_recorded" },
        documents: { total: 4, accepted: 4, underReview: 0, retakeRequested: 0, uploaded: 0 },
      }),
    ],
    "en"
  );
  assert.equal(items.length, 0);
});
check("items from several cases carry their own case labels", () => {
  const items = needsYouItems(
    [
      makeCase({ id: "case-a", forms: ["I-130"], status: "interview" }),
      makeCase({ id: "case-b", forms: ["N-400"], status: "interview" }),
    ],
    "en"
  );
  assert.equal(items.length, 2);
  assert.equal(items[0].caseLabel, "I-130");
  assert.equal(items[1].caseLabel, "N-400");
});

// ----------------------------------------------------------------
console.log("7. The ONE primary upload target");
check("prefers the case waiting on an upload", () => {
  const clean = makeCase({ id: "case-clean", status: "in_preparation" });
  const waiting = makeCase({
    id: "case-waiting",
    status: "documents_pending",
    auditItems: [
      { label: "Birth certificate", rule: "missing_document", status: "fail", blocking: true },
    ],
  });
  const cases = [clean, waiting];
  const href = primaryUploadHref(cases, needsYouItems(cases, "en"));
  assert.ok(href?.includes("/portal/case/case-waiting/workspace"), String(href));
});
check("falls back to the first case's workspace; null with no cases", () => {
  const only = makeCase({ id: "case-only", status: "in_preparation" });
  const href = primaryUploadHref([only], needsYouItems([only], "en"));
  assert.ok(href?.includes("/portal/case/case-only/workspace"), String(href));
  assert.equal(primaryUploadHref([], []), null);
});

// ----------------------------------------------------------------
console.log("8. Reviewer first name — from the case record, or nothing");
check("provider full name → first name", () => {
  assert.equal(
    reviewerFirstName({ id: "p", fullName: "Erna Julien", role: "preparer", email: null, phone: null }),
    "Erna"
  );
});
check("no provider / blank name → null (stamp renders without a name)", () => {
  assert.equal(reviewerFirstName(null), null);
  assert.equal(
    reviewerFirstName({ id: "p", fullName: "  ", role: "preparer", email: null, phone: null }),
    null
  );
});

console.log(`\nsmoke-portal-home: ${passed} checks passed`);
