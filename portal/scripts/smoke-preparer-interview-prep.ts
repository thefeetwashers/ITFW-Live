// Smoke test for the Preparer Back Office Interview Prep helpers
// (src/lib/preparerInterviewPrep.ts, Part 4 — Dec 11, 2026).
//
// Pure helpers only, FAKE data only — no real case, no DB, no
// network. Run with:
//   npx -y tsx scripts/smoke-preparer-interview-prep.ts
//
// Asserts:
//   1. summarizePractice over 2 valid + 1 malformed row → sessions
//      2, correct totals, per-bank split, latest date wins.
//   2. summarizePractice over no rows → zeros + null date + no banks.
//   3. readinessLineFor with zero sessions contains "none recorded
//      yet"; with practice it joins documents + stage + score.
//   4. trackIdForForms / trackLabelFor mappings for the five form
//      sets + unknown.
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

import {
  readinessLineFor,
  summarizePractice,
  trackIdForForms,
  trackLabelFor,
} from "../src/lib/preparerInterviewPrep";

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1. Two valid rows + one malformed row.
  const rows: unknown[] = [
    {
      created_at: "2026-12-08T15:00:00.000Z",
      detail: {
        caseId: "case-1",
        bankId: "n400-civics",
        trackId: "n400",
        totalQuestions: 10,
        correctCount: 8,
        passed: true,
        mode: "score-run",
      },
    },
    {
      created_at: "2026-12-09T15:00:00.000Z",
      detail: {
        caseId: "case-1",
        bankId: "n400-personal",
        trackId: "n400",
        totalQuestions: 20,
        correctCount: 16,
        passed: true,
        mode: "score-run",
      },
    },
    {
      // Malformed: correctCount is a string, not a number — skipped.
      created_at: "2026-12-10T15:00:00.000Z",
      detail: {
        caseId: "case-1",
        bankId: "n400-civics",
        trackId: "n400",
        totalQuestions: 10,
        correctCount: "9",
        passed: true,
        mode: "score-run",
      },
    },
  ];
  const summary = summarizePractice(rows);
  check("2 valid rows → sessions 2 (malformed skipped)", summary.sessions === 2);
  check("totalQuestions sums valid rows only (30)", summary.totalQuestions === 30);
  check("totalCorrect sums valid rows only (24)", summary.totalCorrect === 24);
  check(
    "lastPracticedAt is the latest VALID row (Dec 9, not the malformed Dec 10)",
    summary.lastPracticedAt === "2026-12-09T15:00:00.000Z"
  );
  check("byBank has one entry per bank (2)", summary.byBank.length === 2);
  const civics = summary.byBank.find((b) => b.bankId === "n400-civics");
  check(
    "byBank n400-civics: 1 session, 10 asked, 8 correct",
    !!civics &&
      civics.sessions === 1 &&
      civics.totalQuestions === 10 &&
      civics.totalCorrect === 8
  );

  // 2. Empty rows → honest zeros.
  const empty = summarizePractice([]);
  check("empty rows → sessions 0", empty.sessions === 0);
  check("empty rows → totalQuestions 0", empty.totalQuestions === 0);
  check("empty rows → totalCorrect 0", empty.totalCorrect === 0);
  check("empty rows → lastPracticedAt null", empty.lastPracticedAt === null);
  check("empty rows → byBank empty", empty.byBank.length === 0);

  // 3. Readiness lines.
  const zeroLine = readinessLineFor({
    documentsReadyPct: 80,
    blockingCount: 1,
    interviewStageLabel: "Interview scheduled",
    practice: empty,
  });
  check(
    "zero sessions → line contains 'none recorded yet'",
    zeroLine.includes("Practice: none recorded yet.")
  );
  check(
    "zero line joins documents + blocking",
    zeroLine.startsWith("Documents 80% ready (1 blocking)")
  );
  check(
    "zero line names the interview stage",
    zeroLine.includes("Interview stage: Interview scheduled")
  );

  const practicedLine = readinessLineFor({
    documentsReadyPct: 80,
    blockingCount: 1,
    interviewStageLabel: "Interview scheduled",
    practice: summary,
  });
  check(
    "practiced line matches the spec example shape",
    practicedLine ===
      "Documents 80% ready (1 blocking) · Interview stage: Interview scheduled · Practice: 2 sessions, last Dec 9 — 24 of 30 correct."
  );

  const unauditedLine = readinessLineFor({
    documentsReadyPct: null,
    blockingCount: 0,
    interviewStageLabel: "Interview",
    practice: empty,
  });
  check(
    "null pct is 'not audited yet', never 0%",
    unauditedLine.startsWith("Documents not audited yet") &&
      !unauditedLine.includes("0% ready")
  );

  // 4. Track mappings — the five form sets + unknown.
  check("I-589 → asylum", trackIdForForms(["I-589"]) === "asylum");
  check("N-400 → n400", trackIdForForms(["N-400"]) === "n400");
  check("I-129F → k1", trackIdForForms(["I-129F"]) === "k1");
  check("I-485 → green-card", trackIdForForms(["I-485"]) === "green-card");
  check("DS-260 → consular", trackIdForForms(["DS-260"]) === "consular");
  check("unknown form → null track", trackIdForForms(["I-130"]) === null);
  check("no forms → null track", trackIdForForms([]) === null);
  check(
    "asylum wins when I-589 rides with I-485",
    trackIdForForms(["I-485", "I-589"]) === "asylum"
  );
  check(
    "green-card label",
    trackLabelFor("green-card") === "Green card interview"
  );
  check(
    "n400 label names the form",
    trackLabelFor("n400").includes("N-400")
  );
  check(
    "consular label",
    trackLabelFor("consular") === "Consular interview"
  );
  check("k1 label names K-1", trackLabelFor("k1").includes("K-1"));
  check("asylum label", trackLabelFor("asylum") === "Asylum interview");
  check(
    "unknown track → 'Interview track not set yet'",
    trackLabelFor("bogus") === "Interview track not set yet"
  );
  check(
    "null track → 'Interview track not set yet'",
    trackLabelFor(null) === "Interview track not set yet"
  );
  check(
    "trackIdForForms + trackLabelFor compose",
    trackLabelFor(trackIdForForms(["N-400"])) ===
      "Naturalization (N-400) interview"
  );

  console.log(`\nAll ${passed} checks passed.`);
}

void main();
