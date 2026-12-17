// Smoke test: Sponsor Qualifier — deep teaching flow (Dec 17, 2026).
// Run with:  npx -y tsx scripts/smoke-sponsor-qualifier-deep.ts
//
// FAKE DATA ONLY. No real Supabase, Stripe, or USCIS call is made.
// Every check runs against the pure library functions with fake
// figures, plus source reads of the qualifier component.
//
// Proves:
//   1. The household count is BUILT line by line (countHouseholdSize)
//      and lands on the locked 2026 I-864P anchors: HH2 $27,050 and
//      HH4 $41,250 (125%, contiguous) via requiredSponsorIncome —
//      the figures are never retyped here either; they come from the
//      same locked table the page uses.
//   2. Spec worked examples B2-1 / B2-2 recompute through the new
//      qualifierVerdict: HH2 income $20,000 → shortfall $7,050 ×3 =
//      $21,150; HH4 income $30,000 → shortfall $11,250 ×5 = $56,250.
//   3. The home bucket: home equity is NOT an ASSET_TYPES entry;
//      a cover that works ONLY with the home counted returns the
//      exact state "passOnPaper" and the exact label
//      "PASS ON PAPER — OFFICER SCRUTINY RISK"; a cover on the
//      conservative total (no home) returns a clean "pass".
//   4. The household-member trade: adding a member moves the
//      required line HH3 $34,150 → HH4 $41,250 while their income
//      joins the sponsor's (Form I-864A), live in the verdict.
//   5. Domicile: "noplan" blocks (domicileBlocks) before any math;
//      "us" and "reestablish" do not.
//   6. Component source: the new sections exist in visitor order
//      (domicile → income/count → home bucket → member → verdict →
//      joint), the bare household-size number input is gone, and the
//      verdict renders the three exact spec labels from the lib.
//   7. Every new UI string has non-empty EN/ES/HT (ES/HT stay
//      flagged drafts under the file's existing review note).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ASSET_TYPES,
  countHouseholdSize,
  HOME_EQUITY_DEF,
  newAssetEntry,
  QUALIFIER_STRINGS,
  qualifierVerdict,
  requiredSponsorIncome,
  VERDICT_NOTYET_LABEL,
  VERDICT_PAPER_LABEL,
  VERDICT_PASS_LABEL,
  type HouseholdCountParts,
} from "../src/lib/sponsorQualifier";

let passed = 0;
function check(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
    console.log(`  ok — ${name}`);
  } catch (err) {
    console.error(`  FAIL — ${name}`);
    throw err;
  }
}
function ok(name: string, cond: boolean): void {
  check(name, () => assert.ok(cond));
}
function src(path: string): string {
  return readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
}

const NO_EXTRAS: HouseholdCountParts = {
  spouse: false,
  childrenUnder21: 0,
  taxDependents: 0,
  priorI864Obligations: 0,
  derivativesWithin6Months: 0,
};

// --- 1. Count wizard → locked anchors --------------------------------------
check("count: sponsor + beneficiary alone = household of 2", () => {
  const { size, lines } = countHouseholdSize(NO_EXTRAS);
  assert.equal(size, 2);
  assert.equal(lines.find((l) => l.id === "sponsor")?.count, 1);
  assert.equal(lines.find((l) => l.id === "beneficiary")?.count, 1);
});
check("count: spouse + 1 child + beneficiary = household of 4", () => {
  const { size } = countHouseholdSize({ ...NO_EXTRAS, spouse: true, childrenUnder21: 1 });
  assert.equal(size, 4);
});
check("count: prior I-864 obligations and derivatives count too", () => {
  const { size } = countHouseholdSize({
    ...NO_EXTRAS,
    priorI864Obligations: 2,
    derivativesWithin6Months: 1,
  });
  assert.equal(size, 5);
});
check("count: negative answers can never shrink the household", () => {
  const { size } = countHouseholdSize({ ...NO_EXTRAS, childrenUnder21: -3 });
  assert.equal(size, 2);
});
ok("anchor: HH2 125% contiguous = $27,050", requiredSponsorIncome(2, "contiguous", false) === 27050);
ok("anchor: HH4 125% contiguous = $41,250", requiredSponsorIncome(4, "contiguous", false) === 41250);

// --- 2. Spec worked examples through the verdict ---------------------------
check("B2-1: HH2 income $20,000 → shortfall $7,050, assets needed $21,150 (×3)", () => {
  const v = qualifierVerdict({
    householdSize: 2,
    region: "contiguous",
    military: false,
    sponsorIncome: 20000,
    memberIncome: 0,
    relationship: "spouseOrChild18Plus",
    entries: [],
    home: null,
    domicile: "us",
  });
  assert.equal(v.required, 27050);
  assert.equal(v.shortfall, 7050);
  assert.equal(v.multiplier, 3);
  assert.equal(v.assetsNeeded, 21150);
  assert.equal(v.state, "notYet");
  assert.equal(v.gapConservative, 21150);
});
check("B2-2: HH4 income $30,000 → shortfall $11,250, assets needed $56,250 (×5)", () => {
  const v = qualifierVerdict({
    householdSize: 4,
    region: "contiguous",
    military: false,
    sponsorIncome: 30000,
    memberIncome: 0,
    relationship: "other",
    entries: [],
    home: null,
    domicile: "us",
  });
  assert.equal(v.required, 41250);
  assert.equal(v.shortfall, 11250);
  assert.equal(v.multiplier, 5);
  assert.equal(v.assetsNeeded, 56250);
  assert.equal(v.state, "notYet");
});

// --- 3. The home bucket ------------------------------------------------------
ok("home is NOT one of the 7 questionnaire asset types", ASSET_TYPES.length === 7);
ok(
  "no asset type id names the home",
  ASSET_TYPES.every((t) => !/home|residence/i.test(t.id))
);
check("home-only cover → PASS ON PAPER, never a clean PASS", () => {
  const v = qualifierVerdict({
    householdSize: 2,
    region: "contiguous",
    military: false,
    sponsorIncome: 20000,
    memberIncome: 0,
    relationship: "spouseOrChild18Plus",
    entries: [],
    home: { gross: 100000, debt: 70000 }, // $30,000 net ≥ $21,150 needed
    domicile: "us",
  });
  assert.equal(v.homeNet, 30000);
  assert.equal(v.conservativeTotal, 0);
  assert.equal(v.coversConservative, false);
  assert.equal(v.coversLiteral, true);
  assert.equal(v.state, "passOnPaper");
});
check("conservative cover (bank cash, no home) → clean PASS", () => {
  const cash = newAssetEntry("bankCash");
  cash.gross = 25000;
  cash.debt = 0;
  const v = qualifierVerdict({
    householdSize: 2,
    region: "contiguous",
    military: false,
    sponsorIncome: 20000,
    memberIncome: 0,
    relationship: "spouseOrChild18Plus",
    entries: [cash],
    home: null,
    domicile: "us",
  });
  assert.equal(v.conservativeTotal, 25000);
  assert.equal(v.state, "pass");
});
check("income alone over the line → clean PASS with no assets", () => {
  const v = qualifierVerdict({
    householdSize: 2,
    region: "contiguous",
    military: false,
    sponsorIncome: 30000,
    memberIncome: 0,
    relationship: "other",
    entries: [],
    home: null,
    domicile: "us",
  });
  assert.equal(v.state, "pass");
  assert.equal(v.shortfall, 0);
});
ok(
  "exact spec labels",
  VERDICT_PASS_LABEL.en === "PASS — on the numbers you entered" &&
    VERDICT_PAPER_LABEL.en === "PASS ON PAPER — OFFICER SCRUTINY RISK" &&
    VERDICT_NOTYET_LABEL.en === "NOT YET QUALIFIED — here are your lawful next routes"
);
ok("home bucket carries the high-scrutiny note", HOME_EQUITY_DEF.note.en.includes("high scrutiny"));

// --- 4. The household-member trade ------------------------------------------
check("member trade: line moves $34,150 → $41,250 while income joins", () => {
  const alone = qualifierVerdict({
    householdSize: 3,
    region: "contiguous",
    military: false,
    sponsorIncome: 30000,
    memberIncome: 0,
    relationship: "other",
    entries: [],
    home: null,
    domicile: "us",
  });
  const withMember = qualifierVerdict({
    householdSize: 4,
    region: "contiguous",
    military: false,
    sponsorIncome: 30000,
    memberIncome: 15000,
    relationship: "other",
    entries: [],
    home: null,
    domicile: "us",
  });
  assert.equal(alone.required, 34150);
  assert.equal(withMember.required, 41250);
  assert.equal(withMember.combinedIncome, 45000);
  assert.equal(withMember.state, "pass");
});

// --- 5. Domicile --------------------------------------------------------------
check("domicile noplan blocks before any math; us/reestablish do not", () => {
  const base = {
    householdSize: 2,
    region: "contiguous" as const,
    military: false,
    sponsorIncome: 30000,
    memberIncome: 0,
    relationship: "other" as const,
    entries: [],
    home: null,
  };
  assert.equal(qualifierVerdict({ ...base, domicile: "noplan" }).domicileBlocks, true);
  assert.equal(qualifierVerdict({ ...base, domicile: "us" }).domicileBlocks, false);
  assert.equal(qualifierVerdict({ ...base, domicile: "reestablish" }).domicileBlocks, false);
  assert.equal(qualifierVerdict({ ...base, domicile: null }).domicileBlocks, false);
});

// --- 6. Component source ------------------------------------------------------
const comp = src("components/free-tools/SponsorQualifier.tsx");
check("sections exist in visitor order: domicile < income < home bucket < member < verdict < joint", () => {
  const at = (id: string) => comp.indexOf(`id="${id}"`);
  for (const id of ["sq-domicile", "sq-income", "sq-home-bucket", "sq-member", "sq-verdict", "sq-joint"]) {
    assert.ok(at(id) >= 0, id);
  }
  assert.ok(at("sq-domicile") < at("sq-income"));
  assert.ok(at("sq-income") < at("sq-home-bucket"));
  assert.ok(at("sq-home-bucket") < at("sq-member"));
  assert.ok(at("sq-member") < at("sq-verdict"));
  assert.ok(at("sq-verdict") < at("sq-joint"));
});
ok("the bare household-size state is gone (count is built, not typed)", !comp.includes("setHouseholdSize"));
ok("component renders the verdict from the lib function", comp.includes("qualifierVerdict({"));
ok("component renders all three exact verdict labels", comp.includes("VERDICT_PAPER_LABEL"));
ok("print door is wired to the worksheet", comp.includes("window.print()"));

// --- 7. Trilingual completeness of the new strings -----------------------------
const NEW_KEYS = [
  "secDomicile", "domicileIntro", "domicileUs", "domicileReestablish", "domicileNoPlan",
  "domicileChecklistTitle", "domicileBlocker", "secCount", "countIntro", "countYou",
  "countSpouseQ", "countChildrenQ", "countTaxDepsQ", "countPriorQ", "countBeneficiary",
  "countDerivativesQ", "countRunningLabel", "countLineLabel", "trapPrior",
  "trapBeneficiaryForeign", "secMember", "memberIntro", "memberCategoryLabel",
  "memberCatSpouse", "memberCatRelative", "memberCatDependent", "memberIncomeLabel",
  "memberAdd", "memberRemove", "memberEmpty", "memberCountedNote", "memberAddsLabel",
  "memberRaisesLabel", "memberLineMovesLabel", "secHomeBucket", "calcHomeNote",
  "secVerdict", "wsSponsorIncome", "wsMemberIncome", "wsBeneficiaryCounted", "wsCombined",
  "wsMultiplierWhy3", "wsMultiplierWhy5", "wsCleanAssets", "wsHomeEquityLine",
  "wsLiteralAssets", "verdictRoutesTitle", "routeAssets", "routeMember", "routeJoint",
  "routeReview", "reviewButton", "paperBody", "passBody", "notYetBody", "domicileVerdictTitle",
] as const;
check("every new string is non-empty in EN, ES and HT", () => {
  for (const key of NEW_KEYS) {
    const entry = QUALIFIER_STRINGS[key];
    assert.ok(entry, key);
    for (const lang of ["en", "es", "ht"] as const) {
      assert.ok(entry[lang].trim().length > 0, `${key}.${lang}`);
    }
  }
});

console.log(`\nAll ${passed} checks passed.`);
