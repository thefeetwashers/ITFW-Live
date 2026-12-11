// Smoke test: Sponsor Qualifier client journey (Dec 11, 2026) —
// the restructure of /free-tools/sponsor-income into the journey:
// Step 0 exemption door FIRST, income check, the four no-joint-
// sponsor gap doors around the questionnaire + calculator, the
// joint-sponsor door, and the personal document list as the output.
// Run with:
//   npx -y tsx scripts/smoke-sponsor-qualifier-journey.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in the other smoke scripts.)
//
// Proves:
//   1. Journey order in the component source: exemption (sq-exempt)
//      before income (sq-income) before the doors (sq-doors) before
//      the questionnaire (sq-questions) before the joint door
//      (sq-joint) before the document list (sq-yourlist).
//   2. The exemption door carries the locked I-864W categories
//      (40 quarters, INA 320, VAWA, widow(er)) from the FAQ item
//      verbatim, plus the named doors (SIJS / Cuban / asylee /
//      refugee) with no invented rule and a call route.
//   3. Four gap doors exist with fits + rule + a document source;
//      Door 1 keeps the conservative primary-home line; Door 2 the
//      Part 7 / no-I-864A rule; Door 3 the narrow lane; Door 4 the
//      I-864A combination rule at edition 08/24/26.
//   4. The joint-sponsor door renders the locked FAQ rules (own
//      I-864, incomes never combined, at most TWO, joint and
//      several liability) plus the verbatim domicile line.
//   5. buildPersonalDocList assembles ONLY from what the visitor
//      used: base packet lines, owner-aware per-asset proof,
//      dedupe, beneficiary-income proof only when that door is
//      open, foreign transfer + translation lines only when
//      something is foreign, uses864A detection.
//   6. Locked figures intact: HH2 125% = $27,050, HH4 = $41,250;
//      the $75 "Do It For Me" sponsor-handling copy matches the
//      locked Stripe add-on amount; the qualifier stays free.
//   7. No new legal claims: no "guarantee"/"will be approved" in
//      the new journey copy.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert";

import {
  ASSET_PROOF_CHECKLIST,
  BEFORE_YOU_CALCULATE_FAQ,
  BENEFICIARY_CHECKLIST,
  buildPersonalDocList,
  EXEMPTION_NAMED_DOORS,
  GAP_DOORS,
  HOUSEHOLD_MEMBER_DOCS,
  JOINT_DOMICILE_LINE,
  loc,
  newAssetEntry,
  OFFICER_PACKET_ORDER,
  PROOF_TRANSLATION_ROW,
  qs,
  qualifierIncomeCheck,
} from "../src/lib/sponsorQualifier";
import { getLockedPriceByKey } from "../src/lib/stripePrices";

const ROOT = join(__dirname, "..");
const COMP_SRC = readFileSync(
  join(ROOT, "src", "components", "free-tools", "SponsorQualifier.tsx"),
  "utf8"
);

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// ---- 1. Journey order -------------------------------------------------------
check("journey order: exempt < income < doors < questions < joint < yourlist", () => {
  const at = (id: string) => {
    const i = COMP_SRC.indexOf(`id="${id}"`);
    assert.ok(i >= 0, `component missing section #${id}`);
    return i;
  };
  assert.ok(at("sq-exempt") < at("sq-income"), "exemption door is first");
  assert.ok(at("sq-income") < at("sq-doors"), "income before the doors");
  assert.ok(at("sq-doors") < at("sq-questions"), "doors before the questionnaire tool");
  assert.ok(at("sq-questions") < at("sq-joint"), "tool before the joint-sponsor door");
  assert.ok(at("sq-joint") < at("sq-yourlist"), "joint door before the document list");
  assert.ok(at("sq-yourlist") < at("sq-proof"), "personal list before the full proof table");
});

check("component renders every journey piece from the lib", () => {
  for (const needle of [
    "EXEMPTION_NAMED_DOORS",
    "GAP_DOORS",
    "JOINT_DOMICILE_LINE",
    "buildPersonalDocList",
    'qs("secExemption"',
    'qs("secGapDoors"',
    'qs("secJoint"',
    'qs("secYourList"',
    'qs("sponsorHandlingBody"',
    'href="/forms/I-864"',
    'href="/bundles/family-adjustment"',
    'href="/bundles/consular-family"',
    'href="/bundles/cuban-adjustment"',
    'href="/#moneydebts"',
  ]) {
    assert.ok(COMP_SRC.includes(needle), `component missing: ${needle}`);
  }
});

// ---- 2. Exemption door ------------------------------------------------------
check("exemption door: locked I-864W categories, verbatim from the FAQ item", () => {
  const faq = BEFORE_YOU_CALCULATE_FAQ.find((f) => f.id === "i864w")!;
  assert.ok(faq, "i864w FAQ item exists");
  for (const needle of ["40 qualifying quarters", "INA 320", "VAWA", "widow"]) {
    assert.ok(faq.answer.en.includes(needle), `I-864W answer carries: ${needle}`);
  }
  assert.match(qs("exemptionIntro", "en"), /no sponsor at all/);
  assert.match(qs("exemptionIntro", "en"), /it is free/);
});

check("exemption door: named doors state no rule, route to the call / attorney", () => {
  const named = EXEMPTION_NAMED_DOORS.en;
  for (const needle of ["SIJS", "Cuban Adjustment", "refugees and asylees"]) {
    assert.ok(named.includes(needle), `named door present: ${needle}`);
  }
  assert.match(named, /free 15-minute call/);
  assert.match(named, /attorney or DOJ-accredited nonprofit/);
  assert.match(named, /Cuban Adjustment usually does not need a Form I-864/);
});

// ---- 3. Four gap doors --------------------------------------------------------
check("four gap doors, in order, each with fits + rule + document source", () => {
  assert.deepEqual(
    GAP_DOORS.map((d) => d.id),
    ["sponsorAssets", "beneficiaryAssets", "beneficiaryIncome", "householdMember"]
  );
  for (const door of GAP_DOORS) {
    assert.ok(door.title.en && door.title.es && door.title.ht, door.id);
    assert.ok(door.fits.en && door.fits.es && door.fits.ht, door.id);
    assert.ok(door.rule.en && door.rule.es && door.rule.ht, door.id);
    assert.ok(door.docSource.length > 0, door.id);
  }
});

check("door rules trace to the locked content (no new claims)", () => {
  const [d1, d2, d3, d4] = GAP_DOORS;
  assert.match(d1.rule.en, /3× the shortfall/);
  assert.match(d1.rule.en, /5× the shortfall/);
  assert.match(d1.rule.en, /net value only/);
  assert.match(d1.rule.en, /within 12 months/);
  assert.match(d1.rule.en, /home you live in is hard to count/);
  assert.match(d1.rule.en, /do not count on it/);
  assert.match(d2.rule.en, /Part 7, Items 6–10/);
  assert.match(d2.rule.en, /No Form I-864A is needed for their assets alone/);
  assert.match(d3.rule.en, /narrow lane/);
  assert.match(d3.rule.en, /same principal residence/);
  assert.match(d3.rule.en, /lawful U\.S\. source/);
  assert.match(d3.rule.en, /sign Form I-864A for the income part/);
  assert.match(d4.rule.en, /CAN combine their income and assets with yours/);
  assert.match(d4.rule.en, /edition 08\/24\/26/);
  assert.equal(HOUSEHOLD_MEMBER_DOCS.length, 2);
  assert.match(HOUSEHOLD_MEMBER_DOCS[0].en, /Signed Form I-864A \(edition 08\/24\/26\)/);
});

// ---- 4. Joint-sponsor door ----------------------------------------------------
check("joint door: locked FAQ rules + the verbatim domicile line", () => {
  const joint = BEFORE_YOU_CALCULATE_FAQ.find((f) => f.id === "joint-sponsor")!;
  assert.match(joint.answer.en, /their OWN separate Form I-864/);
  assert.match(joint.answer.en, /You cannot combine your income with a joint sponsor's income/);
  assert.match(joint.answer.en, /At most TWO joint sponsors per family unit/);
  assert.match(joint.answer.en, /one immigrant cannot have more than one joint sponsor/);
  assert.match(joint.answer.en, /joint and several liability/);
  const domicile = BEFORE_YOU_CALCULATE_FAQ.find((f) => f.id === "domicile")!;
  assert.ok(
    domicile.answer.en.includes(JOINT_DOMICILE_LINE.en),
    "domicile line is verbatim from the locked domicile answer"
  );
});

// ---- 5. Personal document list --------------------------------------------------
check("doc list: empty-handed visitor gets the base packet only", () => {
  const list = buildPersonalDocList({
    entries: [],
    foreignAccounts: null,
    beneficiaryIncomeCounts: false,
    beneficiaryIncome: 0,
  });
  assert.equal(list.assetCount, 0);
  assert.equal(list.uses864A, false);
  assert.equal(list.items.length, 6, "six base packet lines");
  assert.ok(list.items.every((i) => i.kind === "line"));
  const texts = list.items.map((i) => (i.kind === "line" ? i.text : null));
  assert.equal(texts[0], OFFICER_PACKET_ORDER[0]);
  assert.equal(texts[1], OFFICER_PACKET_ORDER[1]);
  assert.equal(texts[texts.length - 1], OFFICER_PACKET_ORDER[7], "cover letter closes the packet");
});

check("doc list: ticked assets join with owner-aware proof, deduped", () => {
  const bank = newAssetEntry("bankCash", "sponsor");
  const stocksBen = newAssetEntry("stocks", "beneficiary");
  const list = buildPersonalDocList({
    entries: [bank, bank, stocksBen],
    foreignAccounts: false,
    beneficiaryIncomeCounts: false,
    beneficiaryIncome: 0,
  });
  assert.equal(list.assetCount, 2, "duplicate entry deduped");
  const assets = list.items.filter((i) => i.kind === "asset");
  assert.equal(assets.length, 2);
  const bankItem = assets.find((a) => a.kind === "asset" && a.type === "bankCash");
  assert.ok(bankItem && bankItem.kind === "asset" && bankItem.owner === "sponsor");
  assert.equal(
    bankItem.docs,
    ASSET_PROOF_CHECKLIST.find((r) => r.asset === "bankCash")!.docs,
    "proof text is the locked proof-table row"
  );
  assert.equal(list.uses864A, false);
});

check("doc list: household-member asset flags the I-864A", () => {
  const list = buildPersonalDocList({
    entries: [newAssetEntry("realEstateUS", "householdMember")],
    foreignAccounts: null,
    beneficiaryIncomeCounts: false,
    beneficiaryIncome: 0,
  });
  assert.equal(list.uses864A, true);
});

check("doc list: beneficiary income proof only when Door 3 is open", () => {
  const closed = buildPersonalDocList({
    entries: [],
    foreignAccounts: null,
    beneficiaryIncomeCounts: false,
    beneficiaryIncome: 30000,
  });
  const closedTexts = closed.items.map((i) => (i.kind === "line" ? i.text.en : ""));
  assert.ok(!closedTexts.some((t) => t === BENEFICIARY_CHECKLIST[0].title.en));

  const open = buildPersonalDocList({
    entries: [],
    foreignAccounts: null,
    beneficiaryIncomeCounts: true,
    beneficiaryIncome: 30000,
  });
  const openTexts = open.items.map((i) => (i.kind === "line" ? i.text.en : ""));
  for (const idx of [0, 1, 2, 7]) {
    assert.ok(openTexts.includes(BENEFICIARY_CHECKLIST[idx].title.en), `beneficiary item ${idx}`);
  }
  assert.equal(open.uses864A, true, "counted beneficiary income can carry an I-864A");
});

check("doc list: foreign items add transfer proof + the translation row", () => {
  const domestic = buildPersonalDocList({
    entries: [newAssetEntry("bankCash", "sponsor")],
    foreignAccounts: false,
    beneficiaryIncomeCounts: false,
    beneficiaryIncome: 0,
  });
  const domesticTexts = domestic.items.map((i) => (i.kind === "line" ? i.text.en : ""));
  assert.ok(!domesticTexts.includes(PROOF_TRANSLATION_ROW.en));

  const foreign = buildPersonalDocList({
    entries: [newAssetEntry("realEstateForeign", "sponsor")],
    foreignAccounts: null,
    beneficiaryIncomeCounts: false,
    beneficiaryIncome: 0,
  });
  const foreignTexts = foreign.items.map((i) => (i.kind === "line" ? i.text.en : ""));
  assert.ok(foreignTexts.includes(PROOF_TRANSLATION_ROW.en), "certified translation row");
  assert.ok(
    foreignTexts.some((t) => t.includes("can legally reach the U.S. within 12 months")),
    "transfer proof line"
  );
});

// ---- 6. Locked figures + prices -------------------------------------------------
check("locked 2026 figures intact: HH2 $27,050 / HH4 $41,250 at 125%", () => {
  const hh2 = qualifierIncomeCheck({
    householdSize: 2,
    region: "contiguous",
    military: false,
    annualHouseholdIncome: 0,
    relationship: "spouseOrChild18Plus",
  });
  assert.equal(hh2.required, 27050);
  const hh4 = qualifierIncomeCheck({
    householdSize: 4,
    region: "contiguous",
    military: false,
    annualHouseholdIncome: 0,
    relationship: "other",
  });
  assert.equal(hh4.required, 41250);
});

check("$75 sponsor handling copy matches the locked Stripe add-on; qualifier stays free", () => {
  const addon = getLockedPriceByKey("addon_sponsor_handling");
  assert.ok(addon, "sponsor handling add-on exists in the locked price map");
  assert.equal(addon!.amountCents, 7500);
  assert.match(qs("sponsorHandlingBody", "en"), /\$75 per case/);
  assert.match(qs("sponsorHandlingBody", "en"), /stays free/);
  assert.match(qs("sponsorHandlingBody", "en"), /always free/);
});

// ---- 7. Honesty -------------------------------------------------------------------
check("new journey copy promises no outcome and decides no eligibility", () => {
  const blob = [
    EXEMPTION_NAMED_DOORS.en,
    JOINT_DOMICILE_LINE.en,
    ...GAP_DOORS.map((d) => `${d.title.en} ${d.fits.en} ${d.rule.en}`),
    ...HOUSEHOLD_MEMBER_DOCS.map((t) => t.en),
    qs("exemptionIntro", "en"),
    qs("jointIntro", "en"),
    qs("yourListIntro", "en"),
    qs("yourListGateNote", "en"),
    qs("sponsorHandlingBody", "en"),
  ].join(" ");
  assert.ok(!/guarantee/i.test(blob), "no guarantee language");
  assert.ok(!/will be approved/i.test(blob), "no approval promise");
  assert.ok(!/you qualify/i.test(blob.replace(/Some people qualify with no sponsor at all/, "")), "no eligibility decision");
});

console.log(`\nsmoke-sponsor-qualifier-journey: ${passed}/${passed} checks passed`);
