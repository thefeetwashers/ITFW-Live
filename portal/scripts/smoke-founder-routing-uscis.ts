// Smoke test for the founder-routing USCIS scanner build (Dec 3, 2026).
//
// Code-level only, FAKE data only — no network, no Supabase, no email
// is ever sent. Run with:
//   npx -y tsx scripts/smoke-founder-routing-uscis.ts
//
// Asserts (against the Phase 0 verification report
// portal/docs/uscis-phase0-verification-2026-12-03.md):
//   1. Scanner fee logic uses VERIFIED figures only: $0 / $380 / $710
//      online / $760 paper; never a pasted price ($149/$349/$599, $25
//      translation, "Pay in 4").
//   2. Early-filing date math: 5-year path (GC + 5y − 90d) and the
//      3-year marriage trap (MAX(GC + 3y − 90d, marriage + 3y)).
//   3. Risk flags fire correctly (181+ trip, credit freeze, N-648,
//      90-day entry) and red flags route to an attorney.
//   4. Every result is labelled ESTIMATE, carries the not-legal-advice
//      line, the next step, and the attorney option (Review $150, human check included /
//      locked prices only).
//   5. N-648 clock: ok ≤150 days, warning 151–165, red >165, expired
//      >180; the packet-audit item maps warning → non-blocking,
//      red/expired → blocking fail.
//   6. FPG figures match the verification report (100% / 150% / 400%,
//      all three regions, HH1–8 + extra).
//   7. Cover letters: verified N-400 lockbox (Florida → Elgin);
//      I-130+I-485 concurrent → [VERIFY BEFORE MAILING], never a
//      guessed address.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";

import {
  earliestFilingDate,
  estimateFeeTier,
  runScanner,
  SCANNER_ESTIMATE_LABEL,
  SCANNER_NEXT_STEP,
  SCANNER_NOT_LEGAL_ADVICE,
  type ScannerAnswers,
} from "../src/lib/scanner";
import { fpgThreshold } from "../src/lib/formChecklists";
import { n648ClockStatus } from "../src/lib/n648";
import { computePacketReadiness, makeN648ClockAuditItem } from "../src/lib/audit";
import {
  coverLetterLockboxNote,
  LOCKBOX_VERIFY_PLACEHOLDER,
  n400LockboxForState,
} from "../src/lib/coverLetters";

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, name);
  passed += 1;
  console.log(`PASS ${name}`);
}

function baseAnswers(over: Partial<ScannerAnswers> = {}): ScannerAnswers {
  return {
    applicationType: "n400",
    meansTestedBenefit: "no",
    incomeBelow400Fpg: "no",
    householdSize: 4,
    region: "contiguous",
    annualHouseholdIncome: null,
    trip181PlusDays: "no",
    medicalCondition: "no",
    creditFreeze: "no",
    greenCardSince: null,
    pathway: null,
    marriageDate: null,
    lastEntryDate: null,
    entryType: null,
    ...over,
  };
}

// --- 1. Fee logic: verified figures only -------------------------------
const waiver = estimateFeeTier(baseAnswers({ meansTestedBenefit: "yes" }));
check("benefit -> $0 fee waiver tier", waiver.tier === "fee_waiver_i912" && waiver.estimatedFeeOnline === 0 && waiver.estimatedFeePaper === 0);
check("waiver saves $760 vs paper", waiver.savingsVsPaper === 760);

const lowIncome = estimateFeeTier(baseAnswers({ annualHouseholdIncome: 20000, householdSize: 4 }));
check("income <=150% -> $0 waiver tier", lowIncome.tier === "fee_waiver_i912");

const midIncome = estimateFeeTier(baseAnswers({ annualHouseholdIncome: 60000, householdSize: 4 }));
check("income 150-400% -> $380 reduced tier", midIncome.tier === "reduced_fee_380" && midIncome.estimatedFeeOnline === 380);
check("reduced saves $380 vs paper", midIncome.savingsVsPaper === 380);

const standard = estimateFeeTier(baseAnswers({ annualHouseholdIncome: 200000, householdSize: 4 }));
check("high income -> standard $710/$760", standard.tier === "standard" && standard.estimatedFeeOnline === 710 && standard.estimatedFeePaper === 760);

const unsure = estimateFeeTier(baseAnswers({ incomeBelow400Fpg: "not_sure" }));
check("not-sure income -> standard tier with check-the-lines detail", unsure.tier === "standard" && unsure.detail.includes("150% line"));

const i90 = estimateFeeTier(baseAnswers({ applicationType: "i90" }));
check("I-90 has no N-400 fee estimate", i90.tier === "unknown" && i90.estimatedFeeOnline === null);

// No pasted price anywhere in the fee output.
for (const r of [waiver, lowIncome, midIncome, standard]) {
  check(`no pasted price in "${r.headline.slice(0, 30)}…"`, !/\$149|\$349|\$599/.test(r.headline + r.detail));
}

// --- 2. Early-filing date math -----------------------------------------
check(
  "5-year path: 2021-06-15 + 5y - 90d = 2026-03-17",
  earliestFilingDate({ greenCardSince: "2021-06-15", pathway: "five_year", marriageDate: null }) === "2026-03-17"
);
check(
  "3-year trap: GC 2023-06-15, marriage 2024-01-10 -> marriage controls (2027-01-10)",
  earliestFilingDate({ greenCardSince: "2023-06-15", pathway: "three_year", marriageDate: "2024-01-10" }) === "2027-01-10"
);
check(
  "3-year no trap: GC 2023-06-15, marriage 2023-01-10 -> GC-90d controls (2026-03-17)",
  earliestFilingDate({ greenCardSince: "2023-06-15", pathway: "three_year", marriageDate: "2023-01-10" }) === "2026-03-17"
);
check("missing dates -> null, never a guessed date", earliestFilingDate({ greenCardSince: null, pathway: "five_year", marriageDate: null }) === null);
check("invalid date -> null", earliestFilingDate({ greenCardSince: "2021-02-30", pathway: "five_year", marriageDate: null }) === null);

// --- 3. Risk flags -------------------------------------------------------
const flags = runScanner(
  baseAnswers({
    applicationType: "i130_i485",
    trip181PlusDays: "yes",
    medicalCondition: "yes",
    creditFreeze: "yes",
    lastEntryDate: "2026-11-20",
    entryType: "b1_b2",
  }),
  "2026-12-03"
).flags;
const flagIds = flags.map((f) => f.id);
check("181+ trip flag fires", flagIds.includes("trip_181_plus"));
check("credit freeze flag fires", flagIds.includes("credit_freeze"));
check("N-648 flag fires", flagIds.includes("n648_flag"));
check("90-day entry flag fires (<90 days since B-2 entry)", flagIds.includes("entry_90_day"));
check(
  "trip + entry flags route to attorney",
  flags.filter((f) => f.id === "trip_181_plus" || f.id === "entry_90_day").every((f) => f.routeToAttorney)
);
const oldEntry = runScanner(
  baseAnswers({ applicationType: "i130_i485", lastEntryDate: "2026-08-01", entryType: "b1_b2" }),
  "2026-12-03"
).flags;
check("entry >90 days ago -> no 90-day flag", !oldEntry.map((f) => f.id).includes("entry_90_day"));
const clean = runScanner(baseAnswers({}), "2026-12-03").flags;
check("clean answers -> no flags", clean.length === 0);

// --- 4. ESTIMATE labelling + attorney option ----------------------------
const full = runScanner(baseAnswers({}), "2026-12-03");
check("result carries ESTIMATE label", full.estimateLabel.includes("ESTIMATE") && full.estimateLabel.includes("only USCIS decides"));
check("result carries not-legal-advice line", full.notLegalAdvice.includes("not legal advice"));
check("result ends with the preparer next step", full.nextStep === SCANNER_NEXT_STEP);
check("attorney option present with locked Review $150 (human check included)", full.attorneyOption.reviewPrice === "Review $150" && full.attorneyOption.humanReviewPrice === "Human check included in Review");
check("fee headline is an ESTIMATE", full.fee.headline.startsWith("ESTIMATE:"));
check("proposed-fee-rule note says proposal only, not final", full.proposedFeeRuleNote.includes("proposal only"));

// --- 5. N-648 clock + packet audit ---------------------------------------
check("N-648 clock ok at 100 days", n648ClockStatus("2026-08-25", "2026-12-03").status === "ok");
check("N-648 clock warning at 155 days", n648ClockStatus("2026-07-01", "2026-12-03").status === "warning");
check("N-648 clock red at 170 days", n648ClockStatus("2026-06-16", "2026-12-03").status === "red");
check("N-648 clock expired at 200 days", n648ClockStatus("2026-05-17", "2026-12-03").status === "expired");
const warnItem = makeN648ClockAuditItem({ doctorSignatureDateIso: "2026-07-01", asOfIso: "2026-12-03" });
check("audit warning item is non-blocking", warnItem.status === "warning" && warnItem.blocking === false);
const redItem = makeN648ClockAuditItem({ doctorSignatureDateIso: "2026-06-16", asOfIso: "2026-12-03" });
check("audit red item is a blocking fail", redItem.status === "fail" && redItem.blocking === true);
const audit = computePacketReadiness([redItem]);
check("red N-648 item blocks ready-to-file", audit.readyToFile === false && audit.blockingItems.length === 1);
const okItem = makeN648ClockAuditItem({ doctorSignatureDateIso: "2026-08-25", asOfIso: "2026-12-03" });
check("audit ok item passes", okItem.status === "pass");

// --- 6. FPG figures match the verification report ------------------------
check("FPG 100% HH1 contiguous $15,960", fpgThreshold(1, "contiguous", 100) === 15960);
check("FPG 100% HH4 contiguous $33,000", fpgThreshold(4, "contiguous", 100) === 33000);
check("FPG 150% HH4 contiguous $49,500", fpgThreshold(4, "contiguous", 150) === 49500);
check("FPG 400% HH4 contiguous $132,000", fpgThreshold(4, "contiguous", 400) === 132000);
check("FPG 125% HH4 contiguous $41,250 (locked)", fpgThreshold(4, "contiguous", 125) === 41250);
check("FPG 100% HH1 Alaska $19,950", fpgThreshold(1, "alaska", 100) === 19950);
check("FPG 150% HH2 Alaska $40,575", fpgThreshold(2, "alaska", 150) === 40575);
check("FPG 400% HH8 Alaska $278,600", fpgThreshold(8, "alaska", 400) === 278600);
check("FPG 100% HH1 Hawaii $18,360", fpgThreshold(1, "hawaii", 100) === 18360);
check("FPG 150% HH4 Hawaii $56,925", fpgThreshold(4, "hawaii", 150) === 56925);
check("FPG 400% HH8 Hawaii $256,280", fpgThreshold(8, "hawaii", 400) === 256280);
check("FPG HH9 contiguous 100% = HH8 + extra", fpgThreshold(9, "contiguous", 100) === 55720 + 5680);
check("FPG 125% HH3 Hawaii $39,275 (official table, not formula)", fpgThreshold(3, "hawaii", 125) === 39275);

// --- 7. Cover-letter lockbox ---------------------------------------------
const flBox = n400LockboxForState("FL");
check("Florida N-400 -> Elgin lockbox", flBox !== null && flBox.name === "USCIS Elgin Lockbox");
check("Elgin USPS address is Carol Stream", flBox !== null && flBox.usps.includes("P.O. Box 4060, Carol Stream"));
const flNote = coverLetterLockboxNote(["N-400"], "FL");
check("N-400 FL cover note prints verified Elgin address", flNote.includes("Elgin") && flNote.includes("P.O. Box 4060"));
const txNote = coverLetterLockboxNote(["N-400"], "TX");
check("N-400 TX cover note prints Dallas address", txNote.includes("Dallas") && txNote.includes("P.O. Box 660060"));
const concurrentNote = coverLetterLockboxNote(["I-130", "I-485"], "FL");
check(
  "I-130+I-485 concurrent -> [VERIFY BEFORE MAILING], never a guessed address",
  concurrentNote === LOCKBOX_VERIFY_PLACEHOLDER
);
const unknownNote = coverLetterLockboxNote(["N-400"], "XX");
check("unknown state -> verify placeholder", unknownNote === LOCKBOX_VERIFY_PLACEHOLDER);

console.log(`\nAll ${passed} checks passed.`);
