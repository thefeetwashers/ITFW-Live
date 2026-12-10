// Smoke test for Proactive Missing Detection
// (src/lib/proactiveDetection.ts, Addendum 2 item E) + its bridge
// into the Missing-Document Autopilot (src/lib/missingDocAutopilot.ts).
//
// Code-level only, GENERATION only — payloads are built, nothing
// is sent, no real account is touched. All clients, slots and the
// upload token below are FAKE fixtures (the token is labelled
// EXAMPLE). Run with:
//   npx -y tsx scripts/smoke-proactive-detection.ts
//
// Asserts:
//   1. Each flag kind fires on the right fixture: missing-item,
//      expired-document (document date AND expired_passport audit
//      rule), expiring-soon, unsigned-form (audit rule AND forms
//      list), unpaid-balance.
//   2. A clean case fires NOTHING.
//   3. Expiring-soon window boundary: exactly 30 days out fires
//      (default window), 31 days out does not; a custom window is
//      honoured.
//   4. Every flag carries non-empty en/es/ht client headlines AND
//      details, plus a preparer-facing label.
//   5. A missing-item flag produces an autopilot payload built by
//      the autopilot lib: it contains the upload-slot link field
//      (guest-upload shape, from the supplied EXAMPLE token) and
//      the autopilot consequence line, in the client's language.
//   6. Preferred-channel selection: the payload channel follows
//      the profile's preferred contact method (whatsapp / email /
//      phone), and a non-missing flag produces a client alert in
//      the client's language on that channel.
//   7. Pipeline aggregation: pipelineFlagsForCases counts by kind
//      and severity match the per-case flags exactly.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

import type { AuditItem } from "../src/lib/audit";
import { consequenceLine } from "../src/lib/missingDocAutopilot";
import {
  channelForProfile,
  detectCaseFlags,
  payloadForFlag,
  payloadsForCase,
  pipelineFlagsForCases,
  type DetectionCaseInput,
  type DetectionFlagKind,
} from "../src/lib/proactiveDetection";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

// --- Fixtures ---------------------------------------------------------------

const cleanCase: DetectionCaseInput = {
  caseId: "case-clean",
  client: {
    fullName: "EXAMPLE Clean Client",
    email: "clean@example.invalid",
    preferredContactMethod: "email",
    preferredLanguage: "en",
  },
  auditItems: [
    { id: "a1", rule: "missing_document", label: "All required documents present", weight: 10, status: "pass", blocking: true },
    { id: "a2", rule: "missing_signature", label: "I-130 draft signed", weight: 10, status: "pass", blocking: true },
  ] as AuditItem[],
  documents: [
    { id: "doc-ok", plainName: "Passport", status: "accepted", expiresAt: iso(NOW.getTime() + 400 * DAY) },
    { id: "doc-birth", plainName: "Birth certificate", status: "approved", expiresAt: null },
  ],
  forms: [{ id: "form-1", label: "Form I-130", formCode: "I-130", signed: true }],
  balance: { openInvoiceCents: 0, openInvoices: 0 },
};

const dirtyCase: DetectionCaseInput = {
  caseId: "case-dirty",
  client: {
    fullName: "EXAMPLE Dirty Client",
    email: "dirty@example.invalid",
    phone: "+1-555-0100",
    preferredContactMethod: "whatsapp",
    preferredLanguage: "es",
  },
  assignedProviderId: "provider-example",
  uploadToken: "EXAMPLE-TOKEN",
  auditItems: [
    { id: "a-sig", rule: "missing_signature", label: "I-485 signature page", weight: 10, status: "fail", blocking: true },
    { id: "a-pass", rule: "expired_passport", label: "Beneficiary passport not expired", weight: 10, status: "fail", blocking: true },
    // Readiness concerns that are NOT detection kinds — must not flag.
    { id: "a-tr", rule: "untranslated_foreign_document", label: "Marriage certificate + translation", weight: 10, status: "fail", blocking: true },
  ] as AuditItem[],
  documents: [
    {
      id: "doc-missing",
      plainName: "Birth certificate",
      formCode: "I-485",
      status: "missing",
      slot: {
        inboxItemId: "slot-birth",
        caseId: "case-dirty",
        plainName: "Birth certificate",
        formCode: "I-485",
        dueDate: "2026-12-25",
        status: "missing",
        lastReminderSentAt: null,
        remindersSent: 0,
      },
    },
    { id: "doc-expired", plainName: "Old work permit", status: "uploaded", expiresAt: "2026-01-01" },
    { id: "doc-soon", plainName: "Medical exam (I-693)", status: "accepted", expiresAt: iso(NOW.getTime() + 30 * DAY) },
  ],
  forms: [{ id: "form-unsigned", label: "Form I-864", formCode: "I-864", signed: false }],
  balance: { openInvoiceCents: 12345, openInvoices: 1, dueAt: "2026-12-20" },
};

function kindsOf(input: DetectionCaseInput): DetectionFlagKind[] {
  return detectCaseFlags(input, { now: NOW }).map((f) => f.kind);
}

// --- 1 + 2. Kinds fire on dirty, nothing on clean ---------------------------

const cleanFlags = detectCaseFlags(cleanCase, { now: NOW });
assert.deepEqual(cleanFlags, [], "clean case must produce zero flags");

const dirtyFlags = detectCaseFlags(dirtyCase, { now: NOW });
const dirtyKinds = dirtyFlags.map((f) => f.kind);
for (const kind of [
  "missing-item",
  "expired-document",
  "expiring-soon",
  "unsigned-form",
  "unpaid-balance",
] as DetectionFlagKind[]) {
  assert.ok(dirtyKinds.includes(kind), `dirty case must flag ${kind}`);
}
// Two expired sources (audit expired_passport + expired document)
// and two unsigned sources (audit rule + unsigned form) both fire.
assert.equal(dirtyFlags.filter((f) => f.kind === "expired-document").length, 2);
assert.equal(dirtyFlags.filter((f) => f.kind === "unsigned-form").length, 2);
assert.equal(dirtyFlags.filter((f) => f.kind === "missing-item").length, 1);
// The untranslated-document audit item is NOT a detection kind.
assert.ok(
  !dirtyFlags.some((f) => f.itemLabel.includes("Marriage certificate")),
  "untranslated_foreign_document must not become a detection flag"
);
const balanceFlag = dirtyFlags.find((f) => f.kind === "unpaid-balance");
assert.equal(balanceFlag?.amountCents, 12345, "balance flag carries the caller-supplied amount");

// --- 3. Expiring-soon window boundary ----------------------------------------

function caseWithExpiry(daysOut: number): DetectionCaseInput {
  return {
    caseId: `case-expiry-${daysOut}`,
    client: {
      fullName: "EXAMPLE Expiry Client",
      preferredContactMethod: "email",
      preferredLanguage: "en",
    },
    documents: [
      { id: "doc-x", plainName: "Passport", status: "accepted", expiresAt: iso(NOW.getTime() + daysOut * DAY) },
    ],
  };
}
assert.ok(
  kindsOf(caseWithExpiry(30)).includes("expiring-soon"),
  "exactly 30 days out must flag expiring-soon (default window)"
);
assert.ok(
  !kindsOf(caseWithExpiry(31)).includes("expiring-soon"),
  "31 days out must NOT flag expiring-soon (default window)"
);
assert.ok(
  kindsOf(caseWithExpiry(0)).includes("expired-document"),
  "expiry at 'now' is expired, not expiring-soon"
);
assert.ok(
  detectCaseFlags(caseWithExpiry(45), { now: NOW, expiringSoonWindowDays: 60 }).some(
    (f) => f.kind === "expiring-soon"
  ),
  "a custom 60-day window must catch a 45-day expiry"
);
assert.ok(
  !detectCaseFlags(caseWithExpiry(45), { now: NOW, expiringSoonWindowDays: 30 }).some(
    (f) => f.kind === "expiring-soon"
  ),
  "the default-sized window must not catch a 45-day expiry"
);

// --- 4. Trilingual headlines + preparer labels --------------------------------

for (const flag of dirtyFlags) {
  for (const lang of ["en", "es", "ht"] as const) {
    assert.ok(flag.clientHeadline[lang].trim().length > 0, `${flag.kind} headline missing ${lang}`);
    assert.ok(flag.clientDetail[lang].trim().length > 0, `${flag.kind} detail missing ${lang}`);
  }
  assert.notEqual(flag.clientHeadline.en, flag.clientHeadline.es);
  assert.notEqual(flag.clientHeadline.en, flag.clientHeadline.ht);
  assert.ok(flag.preparerLabel.trim().length > 0, `${flag.kind} needs a preparer label`);
  assert.ok(flag.id.startsWith("case-dirty:"), "flag id is case-scoped");
}

// --- 5. Missing-item -> autopilot bridge --------------------------------------

const missingFlag = dirtyFlags.find((f) => f.kind === "missing-item");
assert.ok(missingFlag, "dirty case has a missing-item flag");
const missingPayload = payloadForFlag(missingFlag, dirtyCase, { now: NOW });
assert.equal(missingPayload.type, "autopilot_missing_doc_request");
if (missingPayload.type !== "autopilot_missing_doc_request") throw new Error("unreachable");
assert.ok(missingPayload.request, "gentle-stage slot must generate an autopilot request");
assert.equal(missingPayload.request.language, "es", "request is in the client's language (es)");
assert.equal(missingPayload.request.plainName, "Birth certificate");
assert.ok(
  typeof missingPayload.request.uploadLink === "string" &&
    missingPayload.request.uploadLink.includes("/guest/upload/EXAMPLE-TOKEN?slot=slot-birth"),
  "autopilot payload carries the upload-slot link field built from the supplied token"
);
assert.equal(missingPayload.uploadLink, missingPayload.request.uploadLink);
assert.equal(
  missingPayload.consequenceLine,
  consequenceLine("es"),
  "payload consequence line IS the autopilot lib's consequence line (es)"
);
assert.ok(
  missingPayload.request.body.includes(consequenceLine("es")),
  "autopilot request body contains the consequence line"
);
assert.equal(missingPayload.callTask, null);
assert.ok(missingPayload.note.includes("nothing has been sent"), "payload states generation-only");

// No token supplied -> the autopilot builder returns a null link;
// the bridge must not invent one.
const noTokenCase: DetectionCaseInput = { ...dirtyCase, caseId: "case-notoken", uploadToken: null };
const noTokenFlags = detectCaseFlags(noTokenCase, { now: NOW });
const noTokenPayload = payloadForFlag(
  noTokenFlags.find((f) => f.kind === "missing-item")!,
  noTokenCase,
  { now: NOW }
);
if (noTokenPayload.type !== "autopilot_missing_doc_request") throw new Error("expected autopilot payload");
assert.equal(noTokenPayload.uploadLink, null, "no token -> null upload link, never invented");

// --- 6. Preferred-channel selection -------------------------------------------

assert.equal(channelForProfile(dirtyCase.client), "whatsapp");
assert.equal(missingPayload.channel, "whatsapp", "payload follows the profile's preferred method");

const expiredFlagObj = dirtyFlags.find(
  (f) => f.kind === "expired-document" && f.itemRef === "doc-expired"
)!;
const alertPayload = payloadForFlag(expiredFlagObj, dirtyCase, { now: NOW });
assert.equal(alertPayload.type, "client_alert");
if (alertPayload.type !== "client_alert") throw new Error("unreachable");
assert.equal(alertPayload.channel, "whatsapp");
assert.equal(alertPayload.language, "es");
assert.equal(alertPayload.headline, expiredFlagObj.clientHeadline.es);
assert.ok(alertPayload.note.includes("nothing has been sent"));

// Phone-preferring, Haitian Creole client: alerts route to "phone"
// and render in ht.
const phoneCase: DetectionCaseInput = {
  caseId: "case-phone",
  client: {
    fullName: "EXAMPLE Phone Client",
    phone: "+1-555-0101",
    preferredContactMethod: "phone",
    preferredLanguage: "ht",
  },
  balance: { openInvoiceCents: 5000 },
};
const phoneResult = payloadsForCase(phoneCase, { now: NOW });
assert.equal(phoneResult.flags.length, 1);
assert.equal(phoneResult.payloads[0].channel, "phone");
if (phoneResult.payloads[0].type !== "client_alert") throw new Error("expected client alert");
assert.equal(phoneResult.payloads[0].language, "ht");
assert.equal(
  phoneResult.payloads[0].headline,
  phoneResult.flags[0].clientHeadline.ht
);

// A preferred language outside en/es/ht falls back to English,
// exactly like the autopilot's autopilotLanguage().
const frCase: DetectionCaseInput = {
  ...phoneCase,
  caseId: "case-fr",
  client: { ...phoneCase.client, preferredLanguage: "fr", preferredContactMethod: "email" },
};
const frPayload = payloadsForCase(frCase, { now: NOW }).payloads[0];
if (frPayload.type !== "client_alert") throw new Error("expected client alert");
assert.equal(frPayload.language, "en");
assert.equal(frPayload.requestedLanguage, "fr");

// --- 7. Pipeline aggregation ----------------------------------------------------

const pipeline = pipelineFlagsForCases([cleanCase, dirtyCase, phoneCase], { now: NOW });
assert.equal(pipeline.caseCount, 3);
assert.equal(pipeline.total, dirtyFlags.length + 1, "total = dirty flags + phone case's 1");
assert.equal(pipeline.byKind["missing-item"], 1);
assert.equal(pipeline.byKind["expired-document"], 2);
assert.equal(pipeline.byKind["expiring-soon"], 1);
assert.equal(pipeline.byKind["unsigned-form"], 2);
assert.equal(pipeline.byKind["unpaid-balance"], 2);
const kindSum = Object.values(pipeline.byKind).reduce((a, b) => a + b, 0);
const sevSum = Object.values(pipeline.bySeverity).reduce((a, b) => a + b, 0);
assert.equal(kindSum, pipeline.total);
assert.equal(sevSum, pipeline.total);
const dirtySummary = pipeline.cases.find((c) => c.caseId === "case-dirty")!;
assert.equal(dirtySummary.total, dirtyFlags.length);
assert.equal(dirtySummary.byKind["expired-document"], 2);
assert.equal(
  dirtySummary.bySeverity.high + dirtySummary.bySeverity.medium + dirtySummary.bySeverity.low,
  dirtyFlags.length
);
assert.equal(pipeline.cases.find((c) => c.caseId === "case-clean")!.total, 0);

console.log("smoke-proactive-detection: ALL ASSERTIONS PASSED");
console.log(
  `  dirty case flags: ${dirtyFlags.length} (${dirtyKinds.join(", ")}) · pipeline total ${pipeline.total} across ${pipeline.caseCount} cases`
);
