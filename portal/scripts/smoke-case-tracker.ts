// Smoke test for the Case Tracker derivation
// (src/lib/caseTracker.ts, Part 3 — Dec 11, 2026).
//
// Code-level only, FAKE data only — no real case, no DB, no
// network. Run with:
//   npx -y tsx scripts/smoke-case-tracker.ts
//
// Asserts the ABSOLUTE RULE: no simulated/invented statuses —
// every "done" traces to a real (fake-row) shipment/notice
// record, a masked watch receipt, or the case's recorded status:
//   (a) empty input → all 7 stages upcoming, darkPeriod all
//       upcoming, receipt null;
//   (b) outgoing_packet only → mailed done, delivered and
//       payment_cashed NOT done (they trace only to a receipt);
//   (c) watch receipt present → receipt_issued, delivered and
//       payment_cashed done, with the basis stated in the detail;
//   (d) status interview + biometrics shipment → biometrics
//       done, interview current;
//   (e) status approved → decision done naming the outcome;
//   (f) no stage detail ever contains a full receipt number
//       (/[A-Z]{3}\d{10}/) when the input receipt is masked;
//   (g) status ready_to_file → mailed current.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

import { buildCaseTracker, type CaseTracker } from "../src/lib/caseTracker";

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}
function stage(t: CaseTracker, id: string) {
  const s = t.stages.find((x) => x.id === id);
  assert.ok(s, `stage ${id} exists`);
  return s;
}

async function main() {
  // (a) Empty input: nothing has happened, nothing is claimed.
  const a = buildCaseTracker({ status: "intake", shipments: [], watch: null });
  check("(a) tracker has exactly 7 stages", a.stages.length === 7);
  check(
    "(a) all 7 stages upcoming on empty input",
    a.stages.every((s) => s.state === "upcoming")
  );
  check(
    "(a) darkPeriod has 4 steps, all upcoming",
    a.darkPeriod.steps.length === 4 &&
      a.darkPeriod.steps.every((s) => s.state === "upcoming")
  );
  check("(a) receipt is null", a.receiptNumberMasked === null);

  // (b) Outgoing packet only: mailed is done from the shipment
  // row; delivered / payment_cashed must NOT be done — they are
  // allowed to trace only to a receipt on file, and there is none.
  const b = buildCaseTracker({
    status: "intake",
    shipments: [
      {
        recordType: "outgoing_packet",
        carrierOrAgency: "USPS",
        createdAt: "2026-12-02T15:04:00.000Z",
      },
    ],
    watch: null,
  });
  check("(b) mailed done from outgoing_packet row", stage(b, "mailed").state === "done");
  check(
    "(b) mailed detail names the date + carrier from the shipment record",
    stage(b, "mailed").detail.includes("2026-12-02") &&
      stage(b, "mailed").detail.includes("USPS")
  );
  check("(b) delivered NOT done without a receipt", stage(b, "delivered").state !== "done");
  check(
    "(b) payment_cashed NOT done without a receipt",
    stage(b, "payment_cashed").state !== "done"
  );
  check(
    "(b) receipt_issued NOT done without a receipt",
    stage(b, "receipt_issued").state !== "done"
  );
  check(
    "(b) darkPeriod promotes the step after mailed to current",
    b.darkPeriod.steps.find((s) => s.id === "delivered")?.state === "current"
  );

  // (c) Watch receipt present: receipt_issued done, and delivered
  // + payment_cashed done ONLY on the stated receipt basis.
  const c = buildCaseTracker({
    status: "uscis_pending",
    shipments: [],
    watch: {
      receiptNumberMasked: "IOE••••••4651",
      recordedAt: "2026-12-05T10:00:00.000Z",
    },
  });
  check("(c) receipt_issued done", stage(c, "receipt_issued").state === "done");
  check("(c) delivered done", stage(c, "delivered").state === "done");
  check("(c) payment_cashed done", stage(c, "payment_cashed").state === "done");
  check(
    "(c) delivered detail states the receipt basis",
    stage(c, "delivered").detail.includes("receipt on file") &&
      stage(c, "delivered").detail.includes("Carrier scans live on the carrier's site")
  );
  check(
    "(c) payment_cashed detail states the receipt basis",
    stage(c, "payment_cashed").detail.includes("receipt on file") &&
      stage(c, "payment_cashed").detail.includes("before it issues a receipt notice")
  );
  check(
    "(c) receipt detail carries the MASKED number only",
    stage(c, "receipt_issued").detail.includes("IOE••••••4651")
  );
  check("(c) tracker receipt is the masked form", c.receiptNumberMasked === "IOE••••••4651");
  check(
    "(c) mailed done via filed-or-later status",
    stage(c, "mailed").state === "done" &&
      stage(c, "mailed").detail.includes("Marked filed in our records")
  );

  // (c2) A uscis_receipt shipment row alone also issues the receipt.
  const c2 = buildCaseTracker({
    status: "filed",
    shipments: [
      {
        recordType: "uscis_receipt",
        carrierOrAgency: "USCIS",
        createdAt: "2026-12-06T09:00:00.000Z",
      },
    ],
    watch: null,
  });
  check(
    "(c2) uscis_receipt row alone → receipt_issued + delivered + payment done",
    stage(c2, "receipt_issued").state === "done" &&
      stage(c2, "delivered").state === "done" &&
      stage(c2, "payment_cashed").state === "done"
  );

  // (d) Interview status + a biometrics notice row: biometrics is
  // done (case moved past it), interview is current.
  const d = buildCaseTracker({
    status: "interview",
    shipments: [
      {
        recordType: "biometrics",
        carrierOrAgency: "USCIS",
        createdAt: "2026-11-20T12:00:00.000Z",
      },
    ],
    watch: null,
  });
  check("(d) biometrics done at interview status", stage(d, "biometrics").state === "done");
  check("(d) interview current", stage(d, "interview").state === "current");
  check("(d) decision not done", stage(d, "decision").state !== "done");

  // (d2) Biometrics shipment alone (status still pending) →
  // biometrics current, with the notice date in the detail.
  const d2 = buildCaseTracker({
    status: "uscis_pending",
    shipments: [
      {
        recordType: "biometrics",
        carrierOrAgency: "USCIS",
        createdAt: "2026-11-20T12:00:00.000Z",
      },
    ],
    watch: null,
  });
  check(
    "(d2) biometrics shipment alone → biometrics current with its date",
    stage(d2, "biometrics").state === "current" &&
      stage(d2, "biometrics").detail.includes("2026-11-20")
  );

  // (e) Approved: decision done, naming the recorded outcome.
  const e = buildCaseTracker({ status: "approved", shipments: [], watch: null });
  check("(e) decision done when approved", stage(e, "decision").state === "done");
  check(
    "(e) decision detail names the outcome as recorded",
    stage(e, "decision").detail.includes("Approved")
  );
  const e2 = buildCaseTracker({ status: "denied", shipments: [], watch: null });
  check(
    "(e) decision done + named when denied",
    stage(e2, "decision").state === "done" &&
      stage(e2, "decision").detail.includes("Denied")
  );

  // (f) No full receipt number can appear in any detail: the
  // input only ever carries the masked form, and the derivation
  // must not reconstruct one.
  const fullReceiptPattern = /[A-Z]{3}\d{10}/;
  for (const [label, t] of [
    ["a", a],
    ["b", b],
    ["c", c],
    ["c2", c2],
    ["d", d],
    ["e", e],
  ] as const) {
    check(
      `(f) no full receipt pattern in any detail (case ${label})`,
      t.stages.every((s) => !fullReceiptPattern.test(s.detail)) &&
        t.darkPeriod.steps.every((s) => !fullReceiptPattern.test(s.detail ?? "")) &&
        !(t.receiptNumberMasked && fullReceiptPattern.test(t.receiptNumberMasked))
    );
  }

  // (g) Ready to file: mailing is the current step, not done.
  const g = buildCaseTracker({ status: "ready_to_file", shipments: [], watch: null });
  check("(g) mailed current at ready_to_file", stage(g, "mailed").state === "current");
  check(
    "(g) darkPeriod stays all-upcoming when nothing is done yet",
    g.darkPeriod.steps.every((s) => s.state === "upcoming")
  );

  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
