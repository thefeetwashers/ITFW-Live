// Smoke — Client-for-Life Milestones (Dec 12, 2026, Expert Additions #5).
// Fake data only. Run: npx -y tsx scripts/smoke-client-milestones.ts
import assert from "node:assert";
import { readFileSync } from "node:fs";
import {
  addYearsClamped, addDaysToDate, approvalDateFromShipments,
  buildMilestonesForCase, buildMilestonesForCases, milestonesForClient,
  milestonesWithinDays, nearestFutureMilestone, hasMarriageBasis,
  naturalizationCopy, MILESTONE_NEXT_STEP,
  type ClientMilestoneCaseInput,
} from "../src/lib/clientMilestones";

let passed = 0;
function check(name: string, cond: boolean) { assert.ok(cond, name); passed += 1; console.log(`PASS ${name}`); }

const base: ClientMilestoneCaseInput = {
  caseId: "case-a", clientId: "client-a", status: "approved",
  forms: ["I-485"], caseFor: "self", helpNeeded: "green card",
  approvalDate: "2021-06-15", approvalBasis: "approval_shipment",
};

async function main() {
  const ms = buildMilestonesForCase(base);
  const by = (k: string) => ms.find((m) => m.kind === k);
  check("5y date = LPR + 5 years", by("naturalization_5y")?.date === "2026-06-15");
  check("5y basisDate carried", by("naturalization_5y")?.basisDate === "2021-06-15");
  check("90-day early = 5y - 90d", by("naturalization_5y_early")?.date === "2026-03-17" && by("naturalization_5y_early")?.date === addDaysToDate("2026-06-15", -90));
  check("no marriage basis -> no 3y", !by("naturalization_3y") && !hasMarriageBasis(base));

  const married: ClientMilestoneCaseInput = { ...base, caseFor: "my spouse, a US citizen", forms: ["I-130", "I-485"] };
  const mm = buildMilestonesForCase(married);
  check("marriage basis in case data -> 3y shown", mm.find((m) => m.kind === "naturalization_3y")?.date === "2024-06-15");
  check("3y early = 3y - 90d", mm.find((m) => m.kind === "naturalization_3y_early")?.date === addDaysToDate("2024-06-15", -90));
  check("I-751 form alone supports marriage basis", hasMarriageBasis({ ...base, caseFor: "self", forms: ["I-751"] }));

  check("Feb 29 clamp to Feb 28", addYearsClamped("2020-02-29", 5) === "2025-02-28");
  check("Feb 29 to leap year stays 29", addYearsClamped("2020-02-29", 4) === "2024-02-29");
  check("month-end add years", addYearsClamped("2021-01-31", 5) === "2026-01-31");

  const ann = ms.filter((m) => m.kind === "approval_anniversary");
  check("anniversary series 1..10 yearly", ann.length === 10 && ann[0].date === "2022-06-15" && ann[0].anniversaryYear === 1 && ann[4].date === "2026-06-15");

  // Copy guards
  const exact = naturalizationCopy("2026-06-15");
  check("exact careful sentence present", exact === "You may be eligible to ask about citizenship starting 2026-06-15. Eligibility is USCIS's decision — this date is a calendar reminder from your approval date, not a promise.");
  check("next step names free call + Citizenship School", MILESTONE_NEXT_STEP.includes("free 15-minute call") && MILESTONE_NEXT_STEP.includes("Citizenship School"));
  const allCopy = buildMilestonesForCases([base, married]).map((m) => `${m.copy} ${m.nextStep}`).join(" ").toLowerCase();
  check("no 'you qualify' claim", !allCopy.includes("you qualify") && !allCopy.includes("you are eligible"));
  check("no 'will be approved' claim", !allCopy.includes("will be approved"));
  check("no 'guaranteed' claim", !allCopy.includes("guaranteed") && !allCopy.includes("guarantee"));

  // Source-level guards on the lib itself
  const libSrc = readFileSync(new URL("../src/lib/clientMilestones.ts", import.meta.url), "utf8").toLowerCase();
  check("lib source has no qualify promise", !libSrc.includes("you qualify"));
  check("lib source has no guaranteed promise", !libSrc.includes("guaranteed"));

  // Isolation
  const other: ClientMilestoneCaseInput = { ...base, caseId: "case-b", clientId: "client-b", approvalDate: "2022-01-10" };
  const onlyA = milestonesForClient([base, other], "client-a");
  check("isolation: A's list contains only A's cases", onlyA.length > 0 && onlyA.every((m) => m.clientId === "client-a" && m.caseId === "case-a"));

  // Honest absence
  check("no approval date -> zero milestones", buildMilestonesForCase({ ...base, approvalDate: null }).length === 0);
  check("invalid approval date -> zero milestones", buildMilestonesForCase({ ...base, approvalDate: "not-a-date" }).length === 0);
  check("approvalDateFromShipments picks approval row only", approvalDateFromShipments([
    { recordType: "outgoing_packet", createdAt: "2021-01-01T00:00:00Z" },
    { recordType: "approval", createdAt: "2021-06-15T10:00:00Z" },
  ]) === "2021-06-15");
  check("approvalDateFromShipments none -> null", approvalDateFromShipments([{ recordType: "rfe", createdAt: "2021-01-01T00:00:00Z" }]) === null);

  // Nearest + 90-day brief window
  check("nearest future milestone", nearestFutureMilestone(ms, "2026-03-01")?.date === "2026-03-17");
  const within = milestonesWithinDays(ms, "2026-03-01", 90);
  check("within-90 includes early + anniversary in window, excludes far 5y", within.some((m) => m.date === "2026-03-17") && !within.some((m) => m.date === "2026-06-15"));

  console.log(`\n${passed} checks passed`);
}
void main();
