// Smoke test for the USCIS filing guides + Consular Journey
// (src/lib/uscisFilingGuides.ts, src/components/filing-guides/
// FilingGuideTool.tsx, src/app/free-tools/filing-guide/, the I-589
// USCIS-tool intake section, src/lib/consularJourney.ts,
// src/components/consular-journey/ConsularJourney.tsx,
// src/app/portal/consular-journey/).
//
// Code-level only, FAKE data only — no real case, no DB, no network,
// no email, no live USCIS lookup. Run with:
//   npx -y tsx scripts/smoke-uscis-filing-guides.ts
//
// Asserts:
//   1. The registry covers every catalog code exactly once (105).
//   2. Coverage is exactly 27 full / 3 partial / 75 pending.
//   3. Every full guide has >= 4 questions, an edition, a
//      where-to-file destination, an unlock note, a uscis.gov link,
//      and a Dec 4, 2026 verification note.
//   4. Partial guides name the blocked fetch; pending guides have no
//      questions and say the guide is not built yet.
//   5. NO street address or P.O. Box appears in the registry —
//      where-to-file is a destination plus the USCIS link, never an
//      address from memory.
//   6. No CEAC password is asked for or stored anywhere in the new
//      journey files — only the warning never to enter one.
//   7. The I-589 intake schema carries the USCIS Filing Instructions
//      Tool section (proceedings, UAC, Ms. L., final-action, Nunc Pro
//      Tunc, state -> lockbox) and the 1-year warning.
//   8. The consular journey builds per case from stored data only:
//      DQ case lands on step 5 with steps 1-4 done; K-1 track uses
//      DS-160 + I-134 (NOT DS-260 / I-864) and ends with marry in 90
//      days + I-485; no case -> null; no dates are promised.
//   9. Corrections from this session: I-914 states the 09/14/26
//      edition; I-485 and I-751 say online OR mail (not paper-only).
//  10. The filing guide is listed as a free tool.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";

import { CATALOG_FORM_CODES } from "../src/lib/catalogAudit";
import {
  USCIS_FILING_GUIDES,
  allFilingGuideCodes,
  getFilingGuide,
  guideCoverage,
} from "../src/lib/uscisFilingGuides";
import { FREE_TOOLS } from "../src/lib/freeTools";
import {
  CONSULAR_JOURNEY_EMPTY_STATE,
  buildConsularJourney,
  consularJourneyHasNoPromisedDates,
  deriveConsularStep,
  isConsularCase,
} from "../src/lib/consularJourney";

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1. Registry covers every catalog code exactly once.
  const codes = allFilingGuideCodes();
  check("catalog has 105 codes", codes.length === 105);
  check("registry covers all 105 catalog codes", Object.keys(USCIS_FILING_GUIDES).length === 105);
  check(
    "every catalog code has a registry entry",
    CATALOG_FORM_CODES.every((c) => USCIS_FILING_GUIDES[c] !== undefined)
  );
  check(
    "no duplicate registry keys",
    new Set(Object.keys(USCIS_FILING_GUIDES)).size === Object.keys(USCIS_FILING_GUIDES).length
  );

  // 2. Coverage is exactly 27 full / 3 partial / 75 pending.
  const coverage = guideCoverage();
  check("coverage total is 105", coverage.total === 105);
  check(`full guides = 27 (got ${coverage.full.length})`, coverage.full.length === 27);
  check(`partial guides = 3 (got ${coverage.partial.length})`, coverage.partial.length === 3);
  check(`pending guides = 75 (got ${coverage.pending.length})`, coverage.pending.length === 75);
  check(
    "partial guides are I-129F, I-918, I-130A",
    JSON.stringify([...coverage.partial].sort()) ===
      JSON.stringify(["I-129F", "I-130A", "I-918"])
  );

  // 3. Every full guide is complete and verified.
  for (const code of coverage.full) {
    const g = getFilingGuide(code)!;
    check(
      `${code}: >= 4 questions`,
      g.questions.length >= 4
    );
    check(`${code}: edition verified`, g.edition !== null);
    check(`${code}: where-to-file present`, g.whereToFile.length > 20);
    check(`${code}: unlock note present`, g.unlockNote.length > 20);
    check(
      `${code}: uscis.gov link`,
      g.uscisUrl.startsWith("https://www.uscis.gov/")
    );
    check(
      `${code}: verified Dec 4, 2026`,
      g.sourceNote.includes("Dec 4, 2026") && g.verifiedDate === "2026-12-04"
    );
    check(
      `${code}: questions have ids and text`,
      g.questions.every((q) => q.id.length > 0 && q.text.length > 5)
    );
  }

  // 4. Partial + pending guides are honest about their state.
  for (const code of coverage.partial) {
    const g = getFilingGuide(code)!;
    check(`${code}: partial names the blocked fetch`, g.sourceNote.includes("could not be loaded"));
    check(`${code}: partial has no verified edition`, g.edition === null);
  }
  for (const code of coverage.pending) {
    const g = getFilingGuide(code)!;
    check(`${code}: pending has no questions`, g.questions.length === 0);
    check(
      `${code}: pending says the guide is not built yet`,
      g.sourceNote.includes("Guide pending")
    );
  }

  // 5. No street address or P.O. Box in the guide DATA. (The file's
  // header comment names the rule itself; the check scans the
  // registry values — what the tool actually renders — not the
  // comments.)
  const registryData = JSON.stringify(Object.values(USCIS_FILING_GUIDES));
  for (const forbidden of [
    "P.O. Box",
    "S. Dearborn",
    "Westfield Drive",
    "Elliot Rd",
    "Belt Line Rd",
    "Carol Stream",
    "Tempe, AZ",
    "Elgin, IL",
    "Phoenix, AZ",
    "Chicago, IL",
  ]) {
    check(`guide data has no address fragment "${forbidden}"`, !registryData.includes(forbidden));
  }
  check("guide data never mentions a CEAC password", !registryData.includes("CEAC password"));

  // 6. No CEAC password asked or stored in the journey files.
  const journeyLib = readFileSync("src/lib/consularJourney.ts", "utf8");
  const journeyComponent = readFileSync(
    "src/components/consular-journey/ConsularJourney.tsx",
    "utf8"
  );
  const journeyPage = readFileSync("src/app/portal/consular-journey/page.tsx", "utf8");
  for (const [name, text] of [
    ["consularJourney.ts", journeyLib],
    ["ConsularJourney.tsx", journeyComponent],
    ["consular-journey/page.tsx", journeyPage],
  ] as const) {
    check(`${name}: no password input`, !text.includes('type="password"'));
    check(`${name}: no password storage wording`, !text.includes("store a CEAC password") || text.includes("Never"));
  }
  check(
    "journey lib reuses the CEAC password rule from caseTracking",
    journeyLib.includes("CEAC_PASSWORD_RULE") &&
      journeyLib.includes("ceacPasswordRule: CEAC_PASSWORD_RULE")
  );
  const caseTracking = readFileSync("src/lib/caseTracking.ts", "utf8");
  check(
    "the CEAC rule itself says never to enter the password",
    caseTracking.includes("Never enter your CEAC password")
  );
  check(
    "journey component shows the CEAC rule",
    journeyComponent.includes("ceacPasswordRule")
  );

  // 7. I-589 intake schema carries the USCIS-tool section.
  const schemas = readFileSync("src/lib/dynamicIntakeSchemas.ts", "utf8");
  for (const needle of [
    "i589-uscis-tool",
    "i589_in_proceedings",
    "i589_uac",
    "i589_ms_l",
    "i589_final_action",
    "i589_nunc_pro_tunc",
    "i589_state",
    "800-898-7180",
    "Ms. L Settlement Class Member",
    "Dallas lockbox",
    "Chicago lockbox",
    "Filing Instructions Tool",
  ]) {
    check(`I-589 schema contains "${needle}"`, schemas.includes(needle));
  }
  check(
    "I-589 schema keeps the 1-year warning",
    schemas.includes("one year of your last arrival") ||
      schemas.includes("within 1 year of your last arrival")
  );

  // 8. Consular journey builds per case from stored data only.
  const dqCase = buildConsularJourney({
    caseId: "case-dq",
    forms: ["I-130", "I-864"],
    status: "Documentarily Qualified (DQ)",
    createdAt: "2026-11-01",
    interviewDate: null,
    immigrantFeePaid: false,
    usEntryAt: null,
    missingItems: [],
  });
  check("DQ case builds a journey", dqCase !== null);
  check("DQ case is on the immigrant-visa track", dqCase!.track === "immigrant-visa");
  check("DQ case current step is dq", dqCase!.currentStepId === "dq");
  check(
    "DQ case steps 1-4 done, 5 current, 6-7 upcoming",
    dqCase!.steps[0].state === "done" &&
      dqCase!.steps[1].state === "done" &&
      dqCase!.steps[2].state === "done" &&
      dqCase!.steps[3].state === "done" &&
      dqCase!.steps[4].state === "current" &&
      dqCase!.steps[5].state === "upcoming" &&
      dqCase!.steps[6].state === "upcoming"
  );
  check(
    "DQ case needed-now is non-empty",
    dqCase!.neededNow.length > 0
  );
  check(
    "DQ case next step is the interview",
    dqCase!.whatIsNext.includes("Embassy interview")
  );
  check("DQ case promises no dates", dqCase!.noPromisedDates === true);
  check(
    "DQ case passes the no-promised-dates scan",
    consularJourneyHasNoPromisedDates(dqCase!)
  );
  check(
    "DQ case step 2 states the $120 + $325 NVC fees",
    dqCase!.steps[1].detail.includes("$120") && dqCase!.steps[1].detail.includes("$325")
  );
  check(
    "DQ case travel step states the $235 immigrant fee and 30-90 days",
    dqCase!.steps[6].detail.includes("$235") && dqCase!.steps[6].detail.includes("30–90 days")
  );

  const k1Case = buildConsularJourney({
    caseId: "case-k1",
    forms: ["I-129F"],
    status: "USCIS approved the I-129F",
    createdAt: "2026-11-15",
    interviewDate: null,
    immigrantFeePaid: false,
    usEntryAt: null,
    missingItems: [],
  });
  check("K-1 case is on the k1 track", k1Case!.track === "k1");
  check("K-1 case current step is uscis-approved", k1Case!.currentStepId === "uscis-approved");
  check(
    "K-1 step 4 uses DS-160 + I-134, NOT DS-260 / I-864",
    k1Case!.steps[3].detail.includes("DS-160") &&
      k1Case!.steps[3].detail.includes("I-134") &&
      k1Case!.steps[3].detail.includes("NOT a DS-260")
  );
  check(
    "K-1 final step is marry in 90 days + I-485",
    k1Case!.steps[6].title.includes("90 days") && k1Case!.steps[6].detail.includes("I-485")
  );
  check(
    "K-1 case passes the no-promised-dates scan",
    consularJourneyHasNoPromisedDates(k1Case!)
  );

  check("no case -> null journey", buildConsularJourney(null) === null);
  check("empty state is honest", CONSULAR_JOURNEY_EMPTY_STATE.includes("No consular case on file yet"));
  check(
    "entry recorded -> travel step",
    deriveConsularStep({
      forms: ["I-130"],
      status: "Visa issued",
      interviewDate: null,
      usEntryAt: "2027-03-10",
    }) === "travel-green-card"
  );
  check(
    "interview date recorded -> interview step",
    deriveConsularStep({
      forms: ["I-130"],
      status: "At NVC",
      interviewDate: "2027-02-15",
      usEntryAt: null,
    }) === "interview"
  );
  check(
    "unknown status -> null (never guessed)",
    deriveConsularStep({
      forms: ["I-130"],
      status: "Something unclear",
      interviewDate: null,
      usEntryAt: null,
    }) === null
  );
  check("I-130 is a consular case", isConsularCase(["I-130"]) === true);
  check("N-400 is not a consular case", isConsularCase(["N-400"]) === false);

  // 9. Corrections from this session.
  const i914 = getFilingGuide("I-914")!;
  check("I-914 states the 09/14/26 edition", i914.edition === "09/14/26");
  const i485 = getFilingGuide("I-485")!;
  check(
    "I-485 allows online OR mail",
    i485.filingMethods.includes("online") && i485.filingMethods.includes("paper")
  );
  check(
    "I-485 where-to-file corrects the paper-only label",
    i485.whereToFile.includes("online or by mail")
  );
  const i751 = getFilingGuide("I-751")!;
  check(
    "I-751 allows online OR mail",
    i751.filingMethods.includes("online") && i751.filingMethods.includes("paper")
  );
  check(
    "I-751 where-to-file corrects the paper-only label",
    i751.whereToFile.includes("online or by mail")
  );

  // 10. The filing guide is listed as a free tool.
  const tool = FREE_TOOLS.find((t) => t.id === "filing_guide");
  check("filing guide is a free tool", tool !== undefined);
  check(
    "filing guide tool links to the index",
    tool!.href === "/free-tools/filing-guide"
  );
  check("seven free tools listed (2026 Changes Check added Dec 9, 2026)", FREE_TOOLS.length === 7);

  // New files exist.
  for (const path of [
    "src/components/filing-guides/FilingGuideTool.tsx",
    "src/app/free-tools/filing-guide/page.tsx",
    "src/app/free-tools/filing-guide/[form]/page.tsx",
    "src/components/consular-journey/ConsularJourney.tsx",
    "src/app/portal/consular-journey/page.tsx",
  ]) {
    check(`file exists: ${path}`, readFileSync(path, "utf8").length > 0);
  }

  console.log(`\nSMOKE USCIS-FILING-GUIDES: ${passed} checks passed.`);
  console.log(
    `COVERAGE: full ${coverage.full.length} / partial ${coverage.partial.length} / pending ${coverage.pending.length} / total ${coverage.total}`
  );
}

main().catch((err) => {
  console.error("SMOKE USCIS-FILING-GUIDES FAILED:", err);
  process.exit(1);
});
