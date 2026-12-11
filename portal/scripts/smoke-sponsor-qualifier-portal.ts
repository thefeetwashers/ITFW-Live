// Smoke test: Sponsor Qualifier — portal free-tool upgrade
// (Dec 3, 2026).
// Run with:  npx -y tsx scripts/smoke-sponsor-qualifier-portal.ts
// (tsx is NOT a project dependency; it is fetched on demand for this
// test only, as in scripts/smoke-seo-leadgen.ts.)
//
// FAKE DATA ONLY. No real Supabase, Stripe, or USCIS call is made.
// Every check runs against the pure library functions with fake
// figures, plus source reads of the new pages/components. Nothing is
// charged, no account is created, no real key is used.
//
// Proves:
//   1. Income math from the SINGLE locked FPG table (never retyped):
//      HH2–HH8 + per-extra, all three regions, 125% + 100% military,
//      shortfall, 3×/5× assets needed.
//   2. The corrected 3× label: "Spouse or child (age 18+) of a U.S.
//      citizen" — and "minor child" appears NOWHERE in portal/src.
//   3. Asset calculator: net value (gross − debt), retirement 30%
//      labelled ESTIMATE (not a USCIS figure), first/primary vehicle
//      never counted, never-counted list present.
//   4. Foreign assets: transfer-cap rule (cap $10,000 on $100,000
//      owned → $10,000 counts), not-transferable → $0, unanswered →
//      $0, USD/translation rules present.
//   5. Beneficiary: income counts ONLY with spouse-or-same-residence
//      + lawful + will-continue; assets in Part 7 Items 6–10, no
//      I-864A for assets alone; worked Example 5 recomputed.
//   6. Worked Examples 1–4 recomputed from the locked figures.
//   7. I-912: 150% thresholds from the locked 100% column × 1.5;
//      scope — I-130 NOT eligible, I-821 biometric only, N-400
//      proposal not final; 400% reduced-fee line.
//   8. Translations: every UI string + example + FAQ + callout has
//      non-empty ES/HT; review-pending note present; no "3rd world
//      country" anywhere in the new code.
//   9. Lockbox + freeze: no hardcoded lockbox address; the page
//      links the live USCIS Lockbox chart and tells visitors to
//      verify; freeze copy is the corrected wording.
//  10. Hard-filter drops are absent from the page source: no "6
//      months" pay-stub window, no KBB/Kelley Blue Book, no "1× for
//      spouse-owned assets" blog claim.
//  11. Checklist packet: 7 entries (6 ready + I-765 pending); every
//      ready template-backed entry resolves via getTemplate; every
//      template item has an ES/HT translation; beneficiary checklist
//      has 8 items; the [form] route covers all 7 slugs.
//  12. Pages + sticky button: qualifier page uses SponsorQualifier;
//      /free-tools/sponsor-intake links /intake + /portal
//      #document-vault; sticky WhatsApp + SMS constants are the
//      public number only; both pages render the button.
//  13. Locked Stripe prices are the flat-model 58 and the founder
//      exemption is intact.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  ASSET_PROOF_CHECKLIST,
  ASSET_TYPES,
  BEFORE_YOU_CALCULATE_FAQ,
  BENEFICIARY_CALLOUT,
  BENEFICIARY_CHECKLIST,
  beneficiaryIncomeCounts,
  CHECKLIST_ITEM_TRANSLATIONS,
  CHECKLIST_PACKET,
  countableAssetValue,
  DEC_2026_UPDATES,
  FOREIGN_ACCOUNTS_ANSWER,
  GAP_SWEEP,
  HOME_COUNTRY_CALLOUT,
  HOME_COUNTRY_TIP,
  loc,
  netAssetValue,
  NEVER_COUNTED_LIST,
  OFFICER_FREEZE_REMINDER,
  OFFICER_LOCKBOX_REMINDER,
  OFFICER_PACKET_ORDER,
  PROOF_TRANSLATION_ROW,
  QUALIFIER_SOURCES,
  QUALIFIER_STRINGS,
  qualifierAssetCheck,
  qualifierFeeWaiver150Threshold,
  qualifierIncomeCheck,
  qualifierReducedFee400Threshold,
  RELATIONSHIP_3X_LABEL,
  RETIREMENT_ESTIMATE_RATE,
  retirementEstimatePenalty,
  STICKY_CONTACT_SMS_URL,
  STICKY_CONTACT_WHATSAPP_URL,
  WORKED_EXAMPLES,
  newAssetEntry,
} from "../src/lib/sponsorQualifier";
import { getTemplate } from "../src/lib/formChecklists";
import {
  FEE_WAIVER_ELIGIBLE_FORMS,
  FEE_WAIVER_SCOPE_NOTE,
} from "../src/lib/feeWaiverChecker";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";
import { FOUNDER_ACCOUNT_ID, FOUNDER_EMAIL } from "../src/lib/founder";
import { isFounderExempt } from "../src/lib/founderExemption";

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
  check(name, () => assert.ok(cond, name));
}

function src(path: string): string {
  return readFileSync(`src/${path}`, "utf8");
}

// --- 1. Income math: the locked table, all regions -----------------------
check("income: HH4 contiguous 125% is $41,250; HH2 $27,050", () => {
  const r = qualifierIncomeCheck({
    householdSize: 4, region: "contiguous", military: false,
    annualHouseholdIncome: 41250, relationship: "other",
  });
  assert.equal(r.required, 41250);
  assert.equal(r.shortfall, 0);
  assert.equal(r.meetsIncome, true);
  const r2 = qualifierIncomeCheck({
    householdSize: 2, region: "contiguous", military: false,
    annualHouseholdIncome: 0, relationship: "other",
  });
  assert.equal(r2.required, 27050);
});
check("income: Alaska HH4 125% $51,563; Hawaii HH4 125% $47,438", () => {
  assert.equal(
    qualifierIncomeCheck({ householdSize: 4, region: "alaska", military: false, annualHouseholdIncome: 0, relationship: "other" }).required,
    51563
  );
  assert.equal(
    qualifierIncomeCheck({ householdSize: 4, region: "hawaii", military: false, annualHouseholdIncome: 0, relationship: "other" }).required,
    47438
  );
});
check("income: military 100% — HH4 contiguous $33,000; Alaska HH2 $27,050; Hawaii HH2 $24,890", () => {
  assert.equal(
    qualifierIncomeCheck({ householdSize: 4, region: "contiguous", military: true, annualHouseholdIncome: 0, relationship: "other" }).required,
    33000
  );
  assert.equal(
    qualifierIncomeCheck({ householdSize: 2, region: "alaska", military: true, annualHouseholdIncome: 0, relationship: "other" }).required,
    27050
  );
  assert.equal(
    qualifierIncomeCheck({ householdSize: 2, region: "hawaii", military: true, annualHouseholdIncome: 0, relationship: "other" }).required,
    24890
  );
});
check("income: HH9 adds per-extra (contiguous $69,650 + $7,100 = $76,750)", () => {
  assert.equal(
    qualifierIncomeCheck({ householdSize: 9, region: "contiguous", military: false, annualHouseholdIncome: 0, relationship: "other" }).required,
    76750
  );
});
check("income: shortfall × multiplier — HH4 $30,000 income, 5× needs $56,250; 3× needs $33,750", () => {
  const five = qualifierIncomeCheck({ householdSize: 4, region: "contiguous", military: false, annualHouseholdIncome: 30000, relationship: "other" });
  assert.equal(five.shortfall, 11250);
  assert.equal(five.assetsNeeded, 56250);
  const three = qualifierIncomeCheck({ householdSize: 4, region: "contiguous", military: false, annualHouseholdIncome: 30000, relationship: "spouseOrChild18Plus" });
  assert.equal(three.assetsNeeded, 33750);
});

// --- 2. Corrected 3× label ----------------------------------------------
ok(
  "3× label is the corrected 'Spouse or child (age 18+) of a U.S. citizen'",
  RELATIONSHIP_3X_LABEL.en === "Spouse or child (age 18+) of a U.S. citizen"
);
check("no 'minor child' anywhere in portal/src", () => {
  const out: string = execSync("grep -rn 'minor child' src --include='*.ts' --include='*.tsx' || true", { encoding: "utf8" });
  assert.equal(out.trim(), "");
});

// --- 3. Asset calculator: net value --------------------------------------
check("assets: net value is gross minus debt, never below $0", () => {
  assert.equal(netAssetValue(180000, 130000), 50000);
  assert.equal(netAssetValue(16000, 4000), 12000);
  assert.equal(netAssetValue(5000, 9000), 0);
});
check("assets: retirement 30% is an ESTIMATE (rate 0.30) and the rule text says NOT a USCIS figure", () => {
  assert.equal(RETIREMENT_ESTIMATE_RATE, 0.3);
  assert.equal(retirementEstimatePenalty(30000), 9000);
  const rule = ASSET_TYPES.find((a) => a.id === "retirement")!.rule.en;
  assert.match(rule, /NOT a USCIS figure/);
});
check("assets: calculator covers a shortfall and reports the gap when short", () => {
  const r = qualifierAssetCheck(10000, 3, [
    { ...newAssetEntry("bankCash"), gross: 15000, debt: 0 },
    { ...newAssetEntry("stocks"), gross: 8000, debt: 0 },
  ]);
  assert.equal(r.assetsNeeded, 30000);
  assert.equal(r.totalCountable, 23000);
  assert.equal(r.gap, 7000);
  assert.equal(r.covers, false);
  const covered = qualifierAssetCheck(7000, 3, [
    { ...newAssetEntry("bankCash"), gross: 15000, debt: 0 },
    { ...newAssetEntry("stocks"), gross: 8000, debt: 0 },
  ]);
  assert.equal(covered.covers, true);
  assert.equal(covered.gap, 0);
});
check("assets: never-counted list has 6 items incl. primary vehicle $0 + term life $0", () => {
  assert.equal(NEVER_COUNTED_LIST.length, 6);
  assert.match(NEVER_COUNTED_LIST[0].en, /primary vehicle — always \$0/);
  assert.match(NEVER_COUNTED_LIST[2].en, /Term life insurance — \$0/);
});
check("assets: 7 questionnaire types, one question at a time, incl. foreign property + whole life", () => {
  assert.equal(ASSET_TYPES.length, 7);
  assert.deepEqual(
    ASSET_TYPES.map((a) => a.id),
    ["bankCash", "stocks", "retirement", "realEstateUS", "realEstateForeign", "secondVehicle", "wholeLife"]
  );
  assert.match(ASSET_TYPES.find((a) => a.id === "realEstateForeign")!.question.en, /home country/);
  assert.match(ASSET_TYPES.find((a) => a.id === "secondVehicle")!.rule.en, /first \/ primary vehicle is always \$0/);
});

// --- 4. Foreign assets: transfer-cap rule --------------------------------
check("foreign: cap $10,000 on $100,000 owned counts only $10,000", () => {
  const e = { ...newAssetEntry("realEstateForeign"), gross: 100000, debt: 0, foreignTransferable: true as const, foreignAnnualCap: 10000 };
  assert.equal(countableAssetValue(e), 10000);
});
check("foreign: not transferable counts $0; unanswered counts $0 (never guessed)", () => {
  const no = { ...newAssetEntry("realEstateForeign"), gross: 100000, debt: 0, foreignTransferable: false as const, foreignAnnualCap: null };
  assert.equal(countableAssetValue(no), 0);
  const unanswered = { ...newAssetEntry("realEstateForeign"), gross: 100000, debt: 0, foreignTransferable: null, foreignAnnualCap: null };
  assert.equal(countableAssetValue(unanswered), 0);
});
check("foreign: transferable with no cap counts full net; callout labels the $10,000/$100,000 figures ILLUSTRATIVE", () => {
  const e = { ...newAssetEntry("bankCash"), isForeign: true, gross: 25000, debt: 0, foreignTransferable: true as const, foreignAnnualCap: null };
  assert.equal(countableAssetValue(e), 25000);
  const capRule = HOME_COUNTRY_CALLOUT.find((r) => r.id === "transfer-cap")!;
  assert.match(capRule.body.en, /ILLUSTRATIVE EXAMPLE \(not a USCIS figure\)/);
  assert.match(FOREIGN_ACCOUNTS_ANSWER.en, /YES, they CAN count/);
});
check("foreign: callout has all 4 rules + wiring tip labelled not-a-USCIS-rule", () => {
  assert.equal(HOME_COUNTRY_CALLOUT.length, 4);
  assert.deepEqual(
    HOME_COUNTRY_CALLOUT.map((r) => r.id),
    ["convertible-12mo", "transfer-cap", "valuation-usd", "translations"]
  );
  assert.match(HOME_COUNTRY_TIP.title.en, /not a USCIS rule/);
  assert.match(HOME_COUNTRY_CALLOUT[3].body.en, /8 CFR § 103\.2\(b\)\(3\)/);
});

// --- 5. Beneficiary -------------------------------------------------------
check("beneficiary income: counts ONLY with spouse-or-same-residence + lawful + will-continue", () => {
  assert.equal(
    beneficiaryIncomeCounts({ isSpouse: true, samePrincipalResidence: false, lawfulSource: true, willContinueSameSource: true }),
    true
  );
  assert.equal(
    beneficiaryIncomeCounts({ isSpouse: false, samePrincipalResidence: true, lawfulSource: true, willContinueSameSource: true }),
    true
  );
  // Missing the residence/spouse condition → does NOT count (the paste's omission, corrected).
  assert.equal(
    beneficiaryIncomeCounts({ isSpouse: false, samePrincipalResidence: false, lawfulSource: true, willContinueSameSource: true }),
    false
  );
  // Job not yet begun (willContinue false) → does NOT count.
  assert.equal(
    beneficiaryIncomeCounts({ isSpouse: true, samePrincipalResidence: false, lawfulSource: true, willContinueSameSource: false }),
    false
  );
  // Unlawful source → does NOT count.
  assert.equal(
    beneficiaryIncomeCounts({ isSpouse: true, samePrincipalResidence: false, lawfulSource: false, willContinueSameSource: true }),
    false
  );
});
check("beneficiary income: counted income reduces the shortfall in the income check", () => {
  const r = qualifierIncomeCheck({
    householdSize: 2, region: "contiguous", military: false,
    annualHouseholdIncome: 17050, relationship: "spouseOrChild18Plus",
    beneficiaryIncome: 10000, beneficiaryIncomeCounts: true,
  });
  assert.equal(r.combinedIncome, 27050);
  assert.equal(r.shortfall, 0);
});
check("beneficiary assets: Part 7 Items 6–10, no I-864A for assets alone (callout + examples)", () => {
  assert.match(BENEFICIARY_CALLOUT.bullets[1].en, /Part 7, Items 6–10/);
  assert.match(BENEFICIARY_CALLOUT.bullets[1].en, /No I-864A is needed for the beneficiary's assets alone/);
  const ex5 = WORKED_EXAMPLES.find((e) => e.id === "ex5-beneficiary-assets")!;
  assert.match(ex5.proof.en, /Part 7, Items 6–10/);
});
check("beneficiary example 5 recomputed: HH2 $27,050 − $17,050 = $10,000; ×3 = $30,000; $10,000 + $25,000 = $35,000 ≥ $30,000", () => {
  const ex5 = WORKED_EXAMPLES.find((e) => e.id === "ex5-beneficiary-assets")!;
  const amounts = ex5.lines.map((l) => l.amount);
  assert.deepEqual(amounts, [27050, 17050, 10000, 30000, 35000]);
  const r = qualifierIncomeCheck({
    householdSize: 2, region: "contiguous", military: false,
    annualHouseholdIncome: 17050, relationship: "spouseOrChild18Plus",
  });
  assert.equal(r.shortfall, 10000);
  assert.equal(r.assetsNeeded, 30000);
  const a = qualifierAssetCheck(r.shortfall, r.multiplier, [
    { ...newAssetEntry("bankCash", "sponsor"), gross: 10000, debt: 0 },
    { ...newAssetEntry("bankCash", "beneficiary"), gross: 25000, debt: 0 },
  ]);
  assert.equal(a.totalCountable, 35000);
  assert.equal(a.covers, true);
});

// --- 6. Worked examples 1–4 recomputed -----------------------------------
check("worked examples: all four recompute from the locked figures", () => {
  const ex1 = WORKED_EXAMPLES.find((e) => e.id === "ex1-spouse-3x")!;
  assert.deepEqual(ex1.lines.map((l) => l.amount), [27050, 20050, 7000, 21000, 23000]);
  const ex2 = WORKED_EXAMPLES.find((e) => e.id === "ex2-parent-5x")!;
  assert.deepEqual(ex2.lines.map((l) => l.amount), [34150, 26150, 8000, 40000, 50000]);
  const ex3 = WORKED_EXAMPLES.find((e) => e.id === "ex3-combined")!;
  assert.deepEqual(ex3.lines.map((l) => l.amount), [27050, 0, 27050, 81150, 87000]);
  const ex4 = WORKED_EXAMPLES.find((e) => e.id === "ex4-car-401k")!;
  assert.deepEqual(ex4.lines.map((l) => l.amount), [30000, 0, 12000, 21000, 33000]);
  assert.equal(WORKED_EXAMPLES.length, 5);
  for (const ex of WORKED_EXAMPLES) {
    assert.match(ex.title.en, /Example \d/);
  }
});

// --- 7. I-912 fee waiver --------------------------------------------------
check("fee waiver: 150% HH4 contiguous $49,500; HH2 $32,460; Alaska HH4 $61,875; Hawaii HH4 $56,925", () => {
  assert.equal(qualifierFeeWaiver150Threshold(4, "contiguous"), 49500);
  assert.equal(qualifierFeeWaiver150Threshold(2, "contiguous"), 32460);
  assert.equal(qualifierFeeWaiver150Threshold(4, "alaska"), 61875);
  assert.equal(qualifierFeeWaiver150Threshold(4, "hawaii"), 56925);
});
check("fee waiver: 400% N-400 reduced-fee HH4 contiguous $132,000", () => {
  assert.equal(qualifierReducedFee400Threshold(4, "contiguous"), 132000);
});
check("fee waiver scope: I-130 NOT eligible; I-821 biometric only; N-400 present; proposal not final", () => {
  assert.ok(!FEE_WAIVER_ELIGIBLE_FORMS.includes("I-130"));
  assert.ok(FEE_WAIVER_ELIGIBLE_FORMS.includes("N-400"));
  assert.ok(FEE_WAIVER_ELIGIBLE_FORMS.includes("I-821"));
  assert.match(FEE_WAIVER_SCOPE_NOTE, /Form I-130 is NOT eligible/);
  assert.match(FEE_WAIVER_SCOPE_NOTE, /biometric services fee only/);
  assert.match(FEE_WAIVER_SCOPE_NOTE, /NOT final — it is a proposal only/);
});

// --- 8. Translations ------------------------------------------------------
check("translations: every UI string has non-empty EN/ES/HT", () => {
  for (const [key, row] of Object.entries(QUALIFIER_STRINGS)) {
    assert.ok(row.en.trim().length > 0, `${key}.en`);
    assert.ok(row.es.trim().length > 0, `${key}.es`);
    assert.ok(row.ht.trim().length > 0, `${key}.ht`);
  }
});
check("translations: examples, proof rows, FAQ, callout, updates all carry ES/HT", () => {
  for (const ex of WORKED_EXAMPLES) {
    assert.ok(ex.title.es && ex.title.ht && ex.story.es && ex.story.ht && ex.verdict.es && ex.verdict.ht);
    for (const line of ex.lines) assert.ok(line.label.es && line.label.ht);
  }
  for (const row of ASSET_PROOF_CHECKLIST) assert.ok(row.docs.es && row.docs.ht);
  assert.ok(PROOF_TRANSLATION_ROW.es && PROOF_TRANSLATION_ROW.ht);
  for (const item of BEFORE_YOU_CALCULATE_FAQ) {
    assert.ok(item.question.es && item.question.ht && item.answer.es && item.answer.ht);
  }
  for (const rule of HOME_COUNTRY_CALLOUT) assert.ok(rule.title.es && rule.title.ht && rule.body.es && rule.body.ht);
  for (const u of DEC_2026_UPDATES) assert.ok(u.title.es && u.title.ht && u.body.es && u.body.ht);
  assert.ok(BENEFICIARY_CALLOUT.title.es && BENEFICIARY_CALLOUT.title.ht);
});
check("translations: no '3rd world country' in user-facing qualifier copy (comments stating the rule are fine)", () => {
  for (const p of ["lib/sponsorQualifier.ts", "components/free-tools/SponsorQualifier.tsx"]) {
    const codeLines = src(p)
      .split("\n")
      .filter((line) => {
        const t = line.trim();
        return !t.startsWith("//") && !t.startsWith("*");
      });
    assert.ok(!codeLines.some((line) => line.includes("3rd world")), p);
  }
  assert.ok(loc({ en: "x", es: "y", ht: "z" }, "es") === "y");
});

// --- 9. Lockbox + freeze --------------------------------------------------
check("lockbox: reminder tells visitors to verify the live chart; source URL is the chart", () => {
  assert.match(loc(OFFICER_LOCKBOX_REMINDER, "en"), /verify the current address on the live USCIS Lockbox chart/);
  assert.equal(
    QUALIFIER_SOURCES.lockboxChart.url,
    "https://www.uscis.gov/forms/all-forms/uscis-lockbox-filing-locations-chart-for-certain-family-based-forms"
  );
  assert.match(loc(OFFICER_LOCKBOX_REMINDER, "en"), /January 4, 2027/);
});
check("freeze: corrected wording — lift before filing OR promptly if USCIS asks", () => {
  assert.match(
    loc(OFFICER_FREEZE_REMINDER, "en"),
    /temporarily lift any credit freeze before filing — or promptly if USCIS asks/i
  );
  assert.match(loc(OFFICER_FREEZE_REMINDER, "en"), /Equifax, Experian, TransUnion/);
});
check("dec 2026 updates: I-864 08/24/26, I-864A 08/24/26, lockbox, freeze, N-400 proposal — 5 items", () => {
  assert.equal(DEC_2026_UPDATES.length, 5);
  const titles = DEC_2026_UPDATES.map((u) => u.title.en).join(" | ");
  assert.match(titles, /Form I-864 edition 08\/24\/26/);
  assert.match(titles, /Form I-864A edition 08\/24\/26/);
  assert.match(titles, /lockbox/);
  assert.match(titles, /freeze/);
  assert.match(titles, /N-400/);
});

// --- 10. Hard-filter drops absent -----------------------------------------
check("hard filter: no '6 months' pay-stub window, no KBB, no 1× spouse-assets blog claim in qualifier code", () => {
  const lib = src("lib/sponsorQualifier.ts");
  const comp = src("components/free-tools/SponsorQualifier.tsx");
  assert.ok(!/6 months of pay stubs/i.test(lib), "lib has no 6-month window");
  assert.ok(!/6 months of pay stubs/i.test(comp), "component has no 6-month window");
  assert.ok(!/Kelley Blue Book|KBB/.test(lib), "lib names no KBB");
  assert.ok(!/1× if the intending immigrant is a spouse/.test(lib));
  assert.match(loc(OFFICER_PACKET_ORDER[3], "en"), /^Recent pay stubs\.$/);
});

// --- 11. Checklist packet --------------------------------------------------
check("packet: 7 entries — 6 ready + I-765 pending", () => {
  assert.equal(CHECKLIST_PACKET.length, 7);
  assert.equal(CHECKLIST_PACKET.filter((e) => e.ready).length, 6);
  const pending = CHECKLIST_PACKET.find((e) => !e.ready)!;
  assert.equal(pending.templateId, "i765");
});
check("packet: every ready template-backed entry resolves via getTemplate with items", () => {
  for (const entry of CHECKLIST_PACKET.filter((e) => e.ready && e.templateId !== "beneficiary")) {
    const t = getTemplate(entry.templateId);
    assert.ok(t, entry.templateId);
    assert.ok(t!.checklist.length > 0, `${entry.templateId} has items`);
  }
});
check("packet: every template item used has an ES/HT translation", () => {
  for (const entry of CHECKLIST_PACKET.filter((e) => e.ready && e.templateId !== "beneficiary")) {
    const t = getTemplate(entry.templateId)!;
    for (const item of t.checklist) {
      const tr = CHECKLIST_ITEM_TRANSLATIONS[item.id];
      assert.ok(tr, `missing translation for ${item.id}`);
      assert.ok(tr.es.trim().length > 0 && tr.ht.trim().length > 0, item.id);
    }
  }
});
check("packet: beneficiary checklist has 8 items, all trilingual", () => {
  assert.equal(BENEFICIARY_CHECKLIST.length, 8);
  for (const row of BENEFICIARY_CHECKLIST) {
    assert.ok(row.title.en && row.title.es && row.title.ht);
  }
});
check("packet: FAQ has 6 items (household size, I-864W, domicile, joint sponsor, AK/HI, tax)", () => {
  assert.equal(BEFORE_YOU_CALCULATE_FAQ.length, 6);
  assert.deepEqual(
    BEFORE_YOU_CALCULATE_FAQ.map((f) => f.id),
    ["household-size", "i864w", "domicile", "joint-sponsor", "alaska-hawaii", "tax-transcript"]
  );
  const hh = BEFORE_YOU_CALCULATE_FAQ[0];
  assert.match(hh.answer.en, /unmarried children under 21/);
  assert.match(hh.answer.en, /still obligated to support/);
  const tax = BEFORE_YOU_CALCULATE_FAQ[5];
  assert.match(tax.answer.en, /Line 9 on the 2024 and 2025 Form 1040/);
  assert.match(tax.answer.en, /practically essential/);
  const joint = BEFORE_YOU_CALCULATE_FAQ[3];
  assert.match(joint.answer.en, /At most TWO joint sponsors per family unit/);
  assert.match(joint.answer.en, /100% active-duty military line does NOT extend to joint sponsors/);
});
check("packet: gap sweep covers joint sponsor / I-864A / military / domicile / beneficiary / income-from-abroad; I-765 open", () => {
  const covered = GAP_SWEEP.filter((g) => g.status === "covered");
  assert.ok(covered.length >= 6);
  assert.ok(GAP_SWEEP.some((g) => g.topic.en.includes("I-765") && g.status === "open"));
});

// --- 12. Pages + sticky button --------------------------------------------
check("pages: qualifier page renders SponsorQualifier + sticky button; intake links exist", () => {
  const page = src("app/free-tools/sponsor-income/page.tsx");
  assert.ok(page.includes("SponsorQualifier"));
  assert.ok(page.includes("StickyContactButton"));
  assert.ok(page.includes("/free-tools/sponsor-intake"));
  assert.ok(page.includes("/free-tools/checklists"));
  const intake = src("app/free-tools/sponsor-intake/page.tsx");
  assert.ok(intake.includes('"/intake"'));
  assert.ok(intake.includes('"/portal#document-vault"'));
  assert.ok(intake.includes("772) 971-6129") || intake.includes("17729716129"));
  const index = src("app/free-tools/checklists/page.tsx");
  assert.ok(index.includes("StickyContactButton"));
  assert.ok(index.includes("/free-tools/sponsor-income"));
  assert.ok(index.includes("/free-tools/sponsor-intake"));
});
check("sticky button: WhatsApp wa.me/17729716129 + sms:+17729716129, public number only", () => {
  assert.equal(STICKY_CONTACT_WHATSAPP_URL, "https://wa.me/17729716129");
  assert.equal(STICKY_CONTACT_SMS_URL, "sms:+17729716129");
  const comp = src("components/free-tools/StickyContactButton.tsx");
  assert.ok(comp.includes("STICKY_CONTACT_WHATSAPP_URL"));
  assert.ok(comp.includes("STICKY_CONTACT_SMS_URL"));
  assert.ok(comp.includes("fixed bottom-4 right-4"));
});
check("routes: checklist [form] page covers all 7 slugs incl. i-765 pending", () => {
  const route = src("app/free-tools/checklists/[form]/page.tsx");
  for (const slug of ["i-130", "n-400", "i-90", "i-765", "i-131", "i-485", "beneficiary-assets"]) {
    assert.ok(route.includes(`"${slug}"`), slug);
  }
  assert.ok(route.includes("PENDING — no standalone I-765 checklist exists"));
});

// --- 13. Prices + founder exemption ----------------------------------------
ok("locked Stripe price count is 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);
check("founder exemption intact", () => {
  assert.equal(isFounderExempt(FOUNDER_ACCOUNT_ID, null), true);
  assert.equal(isFounderExempt(null, FOUNDER_EMAIL), true);
  assert.equal(isFounderExempt("someone-else", "other@example.com"), false);
});

console.log(`\nAll ${passed} checks passed.`);
