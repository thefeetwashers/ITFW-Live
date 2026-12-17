// Sponsor Qualifier — the full free tool (Dec 3, 2026).
//
// One unified page with an instant English / Español / Kreyòl Ayisyen
// switcher at the top (no separate pages; the switcher takes
// QualifierLang, so the other four platform languages are a
// dictionary addition later). Structure follows the verified
// reference: 2026 table + unified income + asset calculator with
// auto-filled shortfall + proof checklist + home-country rules + four
// worked examples + beneficiary section + officer section + Dec 2026
// updates + "Before You Calculate" FAQ. Dec 11, 2026 restructure:
// the page now walks the client journey — Step 0 exemption door
// first, the four no-joint-sponsor gap doors around the questionnaire
// + calculator, the joint-sponsor door, and a personal document list
// assembled from the visitor's own answers as the page's output.
// All journey copy lives in src/lib/sponsorQualifier.ts and restates
// locked content only.
//
// PRIVACY: every figure stays in browser state by default. Nothing
// is posted, stored, logged or emailed unless the visitor chooses
// to save the result ("Save my result to my account", opt-in) or
// asks for follow-up. The follow-up capture (ToolLeadCapture)
// asks only for name / phone / email / service — never the income or
// asset figures. The result is a checklist check, not legal advice:
// it never decides eligibility and never promises an approval.
// All math comes from src/lib/sponsorQualifier.ts, which reuses the
// single locked FPG table — this component types no figure of its own.
"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import ToolLeadCapture from "@/components/leads/ToolLeadCapture";
import QualifierResultSaveButton from "@/components/qualifier/QualifierResultSaveButton";
import QualifierHumanHelpHandoff from "@/components/qualifier/QualifierHumanHelpHandoff";
import {
  ASSET_TYPES,
  assetTypeDef,
  BENEFICIARY_CALLOUT,
  BENEFICIARY_CHECKLIST,
  BEFORE_YOU_CALCULATE_FAQ,
  beneficiaryIncomeCounts,
  buildPersonalDocList,
  CHECKLIST_PACKET,
  countableAssetValue,
  countHouseholdSize,
  DEC_2026_UPDATES,
  DOMICILE_REESTABLISH_CHECKLIST,
  EXEMPTION_NAMED_DOORS,
  FOREIGN_ACCOUNTS_ANSWER,
  FOREIGN_ACCOUNTS_QUESTION,
  GAP_DOORS,
  GAP_SWEEP,
  HOME_COUNTRY_CALLOUT,
  HOME_COUNTRY_TIP,
  HOME_EQUITY_DEF,
  HOUSEHOLD_MEMBER_DOCS,
  HOUSEHOLD_SIZE_HELP,
  I864W_NOTE,
  JOINT_DOMICILE_LINE,
  JOINT_SPONSOR_OBLIGATION,
  loc,
  netAssetValue,
  NEVER_COUNTED_LIST,
  newAssetEntry,
  OFFICER_BINDING_NOTE,
  OFFICER_COVER_OUTLINE,
  OFFICER_FREEZE_REMINDER,
  OFFICER_LOCKBOX_REMINDER,
  OFFICER_PACKET_ORDER,
  ASSET_PROOF_CHECKLIST,
  PROOF_TRANSLATION_ROW,
  QUALIFIER_LANGS,
  QUALIFIER_SOURCES,
  qualifierAssetCheck,
  qualifierFeeWaiver150Threshold,
  qualifierIncomeCheck,
  qualifierReducedFee400Threshold,
  qualifierVerdict,
  qs,
  requiredSponsorIncome,
  RELATIONSHIP_3X_LABEL,
  RELATIONSHIP_5X_LABEL,
  RETIREMENT_ESTIMATE_RATE,
  retirementEstimatePenalty,
  TRANSLATION_REVIEW_NOTE,
  VERDICT_FLOOR_NOTE,
  VERDICT_NOTYET_LABEL,
  VERDICT_PAPER_LABEL,
  VERDICT_PASS_LABEL,
  WORKED_EXAMPLES,
  FEE_WAIVER_SCOPE_NOTE,
  checkFeeWaiver,
  type AssetEntry,
  type AssetOwner,
  type AssetTypeId,
  type DomicileStatus,
  type GapDoor,
  type HouseholdCountParts,
  type QualifierLang,
  type RelationshipCategory,
  type SponsorRegion,
} from "@/lib/sponsorQualifier";

function dollars(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function num(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

const REGIONS: { id: SponsorRegion; key: "regionContiguous" | "regionAlaska" | "regionHawaii" }[] = [
  { id: "contiguous", key: "regionContiguous" },
  { id: "alaska", key: "regionAlaska" },
  { id: "hawaii", key: "regionHawaii" },
];

export default function SponsorQualifier() {
  const [lang, setLang] = useState<QualifierLang>("en");

  // --- Deep flow (Dec 17, 2026): domicile first, then the
  // household count walked line by line. The count is BUILT from
  // the answers below — there is no bare household-size box.
  const [domicile, setDomicile] = useState<DomicileStatus | null>(null);
  const [countParts, setCountParts] = useState<HouseholdCountParts>({
    spouse: false,
    childrenUnder21: 0,
    taxDependents: 0,
    priorI864Obligations: 0,
    derivativesWithin6Months: 0,
  });

  // --- Household members (Form I-864A): each adds their income AND
  // +1 to the household size; the worksheet re-runs live.
  const [members, setMembers] = useState<{ category: string; income: string }[]>([]);

  // --- The home bucket: the home the sponsor lives in, kept out of
  // the conservative total by design (its own step, below).
  const [homeHas, setHomeHas] = useState<boolean | null>(null);
  const [homeGross, setHomeGross] = useState("");
  const [homeDebt, setHomeDebt] = useState("");

  // --- Step 1: income ---
  const [region, setRegion] = useState<SponsorRegion>("contiguous");
  const [military, setMilitary] = useState(false);
  const [income, setIncome] = useState("");
  const [relationship, setRelationship] = useState<RelationshipCategory>("spouseOrChild18Plus");
  const [checked, setChecked] = useState(false);
  const [incomeError, setIncomeError] = useState<string | null>(null);

  // --- Beneficiary continuing income ---
  const [benIncome, setBenIncome] = useState("");
  const [benIsSpouse, setBenIsSpouse] = useState(false);
  const [benSameResidence, setBenSameResidence] = useState(false);
  const [benLawful, setBenLawful] = useState(false);
  const [benWillContinue, setBenWillContinue] = useState(false);

  // --- Step 2: fee waiver ---
  const [waiverBenefit, setWaiverBenefit] = useState<boolean | null>(null);
  const [waiverHardship, setWaiverHardship] = useState<boolean | null>(null);

  // --- Step 3: questionnaire (one asset at a time) ---
  const [qIndex, setQIndex] = useState(0);
  const [qDone, setQDone] = useState(false);
  const [confirmed, setConfirmed] = useState<AssetTypeId[]>([]);
  const [foreignAccounts, setForeignAccounts] = useState<boolean | null>(null);

  // --- Step 4: calculator entries ---
  const [entries, setEntries] = useState<AssetEntry[]>([]);

  const counted = countHouseholdSize(countParts);
  const memberIncomeTotal = members.reduce((sum, m) => sum + num(m.income), 0);
  const size = counted.size + members.length;
  const benCounts = beneficiaryIncomeCounts({
    isSpouse: benIsSpouse,
    samePrincipalResidence: benSameResidence,
    lawfulSource: benLawful,
    willContinueSameSource: benWillContinue,
  });

  const incomeCheck = useMemo(
    () =>
      qualifierIncomeCheck({
        householdSize: size,
        region,
        military,
        annualHouseholdIncome: num(income) + memberIncomeTotal,
        relationship,
        beneficiaryIncome: num(benIncome),
        beneficiaryIncomeCounts: benCounts,
      }),
    [size, region, military, income, memberIncomeTotal, relationship, benIncome, benCounts]
  );

  // The one verdict (lib): PASS is earned on the conservative total
  // only; the home can produce PASS ON PAPER, never a clean PASS.
  const verdict = useMemo(
    () =>
      qualifierVerdict({
        householdSize: size,
        region,
        military,
        sponsorIncome: num(income),
        memberIncome: memberIncomeTotal,
        beneficiaryIncome: num(benIncome),
        beneficiaryIncomeCounts: benCounts,
        relationship,
        entries,
        home:
          homeHas === true
            ? { gross: num(homeGross), debt: num(homeDebt) }
            : null,
        domicile,
      }),
    [
      size,
      region,
      military,
      income,
      memberIncomeTotal,
      benIncome,
      benCounts,
      relationship,
      entries,
      homeHas,
      homeGross,
      homeDebt,
      domicile,
    ]
  );

  const assetCheck = useMemo(
    () => qualifierAssetCheck(incomeCheck.shortfall, incomeCheck.multiplier, entries),
    [incomeCheck.shortfall, incomeCheck.multiplier, entries]
  );

  const waiver = useMemo(
    () =>
      checkFeeWaiver({
        householdSize: size,
        region,
        annualHouseholdIncome: income.trim() === "" ? null : num(income) + memberIncomeTotal,
        hasMeansTestedBenefit: waiverBenefit,
        hasFinancialHardship: waiverHardship,
      }),
    [size, region, income, waiverBenefit, waiverHardship]
  );

  const threshold150 = qualifierFeeWaiver150Threshold(size, region);
  const threshold400 = qualifierReducedFee400Threshold(size, region);

  function checkIncome() {
    setIncomeError(null);
    if (income.trim() === "" || !Number.isFinite(num(income)) || num(income) < 0) {
      setIncomeError("Enter your annual household income in dollars (numbers only).");
      return;
    }
    setChecked(true);
  }

  function answerQuestion(yes: boolean) {
    const type = ASSET_TYPES[qIndex].id;
    if (yes && !confirmed.includes(type)) {
      setConfirmed([...confirmed, type]);
      setEntries([...entries, newAssetEntry(type)]);
    }
    if (qIndex + 1 < ASSET_TYPES.length) {
      setQIndex(qIndex + 1);
    } else {
      setQDone(true);
    }
  }

  function updateEntry(index: number, patch: Partial<AssetEntry>) {
    setEntries(entries.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  }

  function removeEntry(index: number) {
    const entry = entries[index];
    setEntries(entries.filter((_, i) => i !== index));
    setConfirmed(confirmed.filter((t) => t !== entry.type));
  }

  const currentQuestion = ASSET_TYPES[qIndex];
  const result = checked ? incomeCheck : null;

  // --- The journey (Dec 11, 2026): the Step 0 exemption door, the
  // joint-sponsor door, and the personal document list assembled
  // from what the visitor actually used. All content comes from the
  // locked lib — the two FAQ items below are rendered verbatim in
  // their journey position as well as in the FAQ section.
  const i864wFaq = BEFORE_YOU_CALCULATE_FAQ.find((f) => f.id === "i864w")!;
  const jointFaq = BEFORE_YOU_CALCULATE_FAQ.find((f) => f.id === "joint-sponsor")!;
  const docList = buildPersonalDocList({
    entries,
    foreignAccounts,
    beneficiaryIncomeCounts: benCounts,
    beneficiaryIncome: num(benIncome),
    includeHomeProof: verdict.homeNet > 0,
  });
  const FREE_DOC_ITEMS = 6;
  const docVisible = docList.items.slice(0, FREE_DOC_ITEMS);
  const docHiddenCount = docList.items.length - docVisible.length;

  function ownerLabel(owner: AssetOwner): string {
    return owner === "sponsor"
      ? qs("ownerSponsor", lang)
      : owner === "beneficiary"
        ? qs("ownerBeneficiary", lang)
        : qs("ownerHouseholdMember", lang);
  }

  function doorDocLines(door: GapDoor): string[] {
    switch (door.docSource) {
      case "assetProof":
        return ASSET_PROOF_CHECKLIST.map(
          (row) => `${loc(assetTypeDef(row.asset).label, lang)}: ${loc(row.docs, lang)}`
        );
      case "beneficiaryAssets":
        return [3, 4, 5, 6].map((i) => loc(BENEFICIARY_CHECKLIST[i].title, lang));
      case "beneficiaryIncome":
        return [0, 1, 2, 7].map((i) => loc(BENEFICIARY_CHECKLIST[i].title, lang));
      case "householdMember":
        return HOUSEHOLD_MEMBER_DOCS.map((t) => loc(t, lang));
    }
  }

  function faqSourceLine(faq: (typeof BEFORE_YOU_CALCULATE_FAQ)[number]) {
    const source = QUALIFIER_SOURCES[faq.sourceKey] ?? QUALIFIER_SOURCES.i864;
    return (
      <p className="mt-2 text-xs text-slate-500">
        {loc(faq.sourceLabel, lang)} —{" "}
        <a href={source.url} target="_blank" rel="noreferrer" className="text-blue-700 underline">
          {source.label}
        </a>
      </p>
    );
  }

  return (
    <div>
      {/* Language switcher — instant, one page, EN/ES/HT */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Language / Idioma / Lang">
        {QUALIFIER_LANGS.map((l) => (
          <button
            key={l.code}
            type="button"
            onClick={() => setLang(l.code)}
            aria-pressed={lang === l.code}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${
              lang === l.code ? "bg-slate-900 text-white" : "bg-white text-slate-800 ring-1 ring-slate-300"
            }`}
          >
            {l.native}
          </button>
        ))}
        <span className="text-xs text-slate-500">{qs("langComing", lang)}</span>
      </div>
      {lang !== "en" && (
        <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {TRANSLATION_REVIEW_NOTE[lang]}
        </p>
      )}

      <p className="mt-4 text-slate-700">{qs("pageIntro", lang)}</p>
      <p className="mt-2 text-xs text-slate-500">{qs("privacyNote", lang)}</p>
      <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        {qs("notLegalAdvice", lang)}
      </p>

      {/* --------------------------------------- Step 0: exemption door */}
      <section aria-labelledby="sq-exempt" className="mt-8">
        <h2 id="sq-exempt" className="text-xl font-bold text-niptei-navy">
          {qs("secExemption", lang)}
        </h2>
        <p className="mt-2 text-sm font-semibold text-slate-800">{qs("exemptionIntro", lang)}</p>
        <div className="mt-3 rounded-lg border border-green-300 bg-green-50 p-4 shadow-sm">
          <h3 className="text-base font-semibold">{loc(i864wFaq.question, lang)}</h3>
          <p className="mt-1 text-sm text-slate-700">{loc(i864wFaq.answer, lang)}</p>
          {faqSourceLine(i864wFaq)}
        </div>
        <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold">{qs("exemptionNamedTitle", lang)}</h3>
          <p className="mt-1 text-sm text-slate-700">{loc(EXEMPTION_NAMED_DOORS, lang)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href="tel:+17729716129"
              className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
            >
              {qs("ctaCallButton", lang)}
            </a>
            <Link
              href="/bundles/cuban-adjustment"
              className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-800 ring-1 ring-slate-300"
            >
              {qs("crossCuban", lang)}
            </Link>
          </div>
        </div>
      </section>

      {/* --------------------------------- Domicile — before the math */}
      <section aria-labelledby="sq-domicile" className="mt-8">
        <h2 id="sq-domicile" className="text-xl font-bold text-niptei-navy">
          {qs("secDomicile", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("domicileIntro", lang)}</p>
        <div className="mt-3 space-y-2 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          {(
            [
              { v: "us" as DomicileStatus, k: "domicileUs" as const },
              { v: "reestablish" as DomicileStatus, k: "domicileReestablish" as const },
              { v: "noplan" as DomicileStatus, k: "domicileNoPlan" as const },
            ] as const
          ).map((opt) => (
            <label key={opt.v} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="sq-domicile"
                className="mt-0.5"
                checked={domicile === opt.v}
                onChange={() => setDomicile(opt.v)}
              />
              <span>{qs(opt.k, lang)}</span>
            </label>
          ))}
          {(domicile === "reestablish" || domicile === "noplan") && (
            <div className="mt-2">
              <h3 className="text-sm font-semibold">{qs("domicileChecklistTitle", lang)}</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {DOMICILE_REESTABLISH_CHECKLIST.map((item, i) => (
                  <li key={i}>{loc(item, lang)}</li>
                ))}
              </ul>
            </div>
          )}
          {domicile === "noplan" && (
            <p role="alert" className="rounded border border-red-400 bg-red-50 p-3 text-sm font-medium text-red-900">
              {qs("domicileBlocker", lang)}
            </p>
          )}
        </div>
      </section>

      {/* ------------------------------------------------ Step 1: income */}
      <section aria-labelledby="sq-income" className="mt-8">
        <h2 id="sq-income" className="text-xl font-bold text-niptei-navy">
          {qs("secIncome", lang)}
        </h2>
        <form
          className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            checkIncome();
          }}
        >
          {/* Household count wizard — the count is built line by
              line, never guessed as a bare number (Dec 17, 2026). */}
          <div className="rounded border border-slate-200 bg-slate-50 p-3">
            <h3 className="text-sm font-semibold">{qs("secCount", lang)}</h3>
            <p className="mt-1 text-xs text-slate-600">{qs("countIntro", lang)}</p>
            <div className="mt-3 space-y-3 text-sm">
              <p className="flex items-center justify-between gap-2">
                <span>{qs("countYou", lang)}</span>
                <strong className="font-mono">+1</strong>
              </p>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={countParts.spouse}
                  onChange={(e) => setCountParts({ ...countParts, spouse: e.target.checked })}
                />
                <span>{qs("countSpouseQ", lang)}</span>
              </label>
              {(
                [
                  { key: "childrenUnder21", q: "countChildrenQ" },
                  { key: "taxDependents", q: "countTaxDepsQ" },
                  { key: "priorI864Obligations", q: "countPriorQ" },
                  { key: "derivativesWithin6Months", q: "countDerivativesQ" },
                ] as const
              ).map((row) => (
                <div key={row.key}>
                  <label className="block">
                    <span>{qs(row.q, lang)}</span>
                    <input
                      type="number"
                      min={0}
                      max={50}
                      step={1}
                      inputMode="numeric"
                      className="mt-1 w-24 rounded border border-slate-300 p-2"
                      value={countParts[row.key]}
                      onChange={(e) =>
                        setCountParts({
                          ...countParts,
                          [row.key]: Math.max(0, Math.min(50, Math.floor(Number(e.target.value) || 0))),
                        })
                      }
                    />
                  </label>
                  {row.key === "priorI864Obligations" && countParts.priorI864Obligations > 0 && (
                    <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900">
                      {qs("trapPrior", lang)}
                    </p>
                  )}
                </div>
              ))}
              <p className="flex items-center justify-between gap-2">
                <span>{qs("countBeneficiary", lang)}</span>
                <strong className="font-mono">+1</strong>
              </p>
            </div>
            <div className="mt-3 rounded bg-slate-900 px-3 py-2 text-white">
              <p className="text-sm">
                {qs("countRunningLabel", lang)}:{" "}
                <strong className="font-mono text-lg">{size}</strong>
                {members.length > 0 && (
                  <span className="text-xs text-slate-300">
                    {" "}
                    · {members.length} × I-864A
                  </span>
                )}
              </p>
              <p className="text-sm">
                {qs("countLineLabel", lang)}:{" "}
                <strong className="font-mono text-lg">
                  {dollars(requiredSponsorIncome(size, region, military))}
                </strong>{" "}
                ({military ? "100%" : "125%"})
              </p>
            </div>
            <details className="mt-2 text-xs text-slate-600">
              <summary className="cursor-pointer font-medium text-blue-700 underline">
                {qs("householdSizeHelp", lang)}
              </summary>
              <p className="mt-1">{loc(HOUSEHOLD_SIZE_HELP, lang)}</p>
            </details>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium">{qs("regionLabel", lang)}</span>
              <select
                className="mt-1 w-full rounded border border-slate-300 p-2"
                value={region}
                onChange={(e) => setRegion(e.target.value as SponsorRegion)}
              >
                {REGIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {qs(r.key, lang)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="font-medium">{qs("incomeLabel", lang)} *</span>
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                className="mt-1 w-full rounded border border-slate-300 p-2"
                value={income}
                onChange={(e) => setIncome(e.target.value)}
                placeholder="e.g. 41250"
              />
              <span className="text-xs text-slate-500">{qs("privacyNote", lang)}</span>
            </label>
            <label className="block text-sm">
              <span className="font-medium">{qs("relationshipLabel", lang)}</span>
              <select
                className="mt-1 w-full rounded border border-slate-300 p-2"
                value={relationship}
                onChange={(e) => setRelationship(e.target.value as RelationshipCategory)}
              >
                <option value="spouseOrChild18Plus">
                  {RELATIONSHIP_3X_LABEL[lang]} — 3×
                </option>
                <option value="other">{RELATIONSHIP_5X_LABEL[lang]} — 5×</option>
              </select>
              <span className="text-xs text-slate-500">{loc(I864W_NOTE, lang)}</span>
            </label>
          </div>

          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={military} onChange={(e) => setMilitary(e.target.checked)} />
            {qs("militaryLabel", lang)}
          </label>

          {/* Beneficiary continuing income */}
          <fieldset className="mt-4 rounded border border-slate-200 bg-slate-50 p-3">
            <legend className="px-1 text-sm font-semibold">{qs("beneficiaryIncomeLabel", lang)}</legend>
            <input
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              className="mt-1 w-full rounded border border-slate-300 p-2 sm:w-64"
              value={benIncome}
              onChange={(e) => setBenIncome(e.target.value)}
              placeholder="0"
              aria-label={qs("beneficiaryIncomeLabel", lang)}
            />
            <p className="mt-1 text-xs text-slate-600">{qs("beneficiaryIncomeHelp", lang)}</p>
            <div className="mt-2 space-y-1 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={benIsSpouse} onChange={(e) => setBenIsSpouse(e.target.checked)} />
                {qs("beneficiaryIsSpouse", lang)}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={benSameResidence} onChange={(e) => setBenSameResidence(e.target.checked)} />
                {qs("beneficiarySameResidence", lang)}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={benLawful} onChange={(e) => setBenLawful(e.target.checked)} />
                {qs("beneficiaryLawful", lang)}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={benWillContinue} onChange={(e) => setBenWillContinue(e.target.checked)} />
                {qs("beneficiaryWillContinue", lang)}
              </label>
            </div>
            <p className="mt-2 text-xs text-slate-500">{qs("beneficiaryIncomeNotCounted", lang)}</p>
            <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900">
              {qs("trapBeneficiaryForeign", lang)}
            </p>
          </fieldset>

          {incomeError && (
            <p role="status" className="mt-3 rounded border border-amber-400 bg-amber-50 p-3 text-sm font-medium text-amber-900">
              {incomeError}
            </p>
          )}
          <button type="submit" className="mt-3 rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
            {qs("checkButton", lang)}
          </button>
        </form>

        {result && (
          <section aria-label="Result" className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-base font-semibold">
              {result.meetsIncome ? qs("incomeMeets", lang) : qs("incomeBelow", lang)}
            </h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              <li>
                {qs("requiredLabel", lang)}: <strong>{dollars(result.required)}</strong> (
                {military ? "100%" : "125%"})
              </li>
              {num(benIncome) > 0 && (
                <li>
                  {qs("beneficiaryIncomeLabel", lang)}:{" "}
                  <strong>{benCounts ? dollars(num(benIncome)) : dollars(0)}</strong>
                  {!benCounts && <> — {qs("beneficiaryIncomeNotCounted", lang)}</>}
                </li>
              )}
              {result.shortfall > 0 ? (
                <>
                  <li>
                    {qs("shortfallLabel", lang)}: <strong>{dollars(result.shortfall)}</strong>
                  </li>
                  <li>
                    {qs("assetsNeededLabel", lang)}: <strong>{dollars(result.assetsNeeded)}</strong> (
                    {qs("shortfallLabel", lang)} × {result.multiplier})
                  </li>
                </>
              ) : (
                <li>{qs("noShortfall", lang)}</li>
              )}
            </ul>
            <p className="mt-2 text-xs text-slate-500">{qs("notLegalAdvice", lang)}</p>
          </section>
        )}
      </section>

      {/* --------------------------------------------- Step 2: fee waiver */}
      <section aria-labelledby="sq-waiver" className="mt-8">
        <h2 id="sq-waiver" className="text-xl font-bold text-niptei-navy">
          {qs("secWaiver", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("waiverIntro", lang)}</p>
        <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <p className="text-sm">
            {qs("waiverThreshold", lang)}: <strong>{dollars(threshold150)}</strong>
          </p>
          <p className="mt-1 text-sm">
            {qs("waiverReducedFee", lang)}: <strong>{dollars(threshold400)}</strong>
          </p>
          <fieldset className="mt-3 space-y-2 text-sm">
            <legend className="font-medium">{qs("waiverBenefitQ", lang)}</legend>
            <label className="mr-4 inline-flex items-center gap-1">
              <input type="radio" name="waiver-benefit" checked={waiverBenefit === true} onChange={() => setWaiverBenefit(true)} />
              {qs("yesButton", lang)}
            </label>
            <label className="inline-flex items-center gap-1">
              <input type="radio" name="waiver-benefit" checked={waiverBenefit === false} onChange={() => setWaiverBenefit(false)} />
              {qs("noButton", lang)}
            </label>
          </fieldset>
          <fieldset className="mt-3 space-y-2 text-sm">
            <legend className="font-medium">{qs("waiverHardshipQ", lang)}</legend>
            <label className="mr-4 inline-flex items-center gap-1">
              <input type="radio" name="waiver-hardship" checked={waiverHardship === true} onChange={() => setWaiverHardship(true)} />
              {qs("yesButton", lang)}
            </label>
            <label className="inline-flex items-center gap-1">
              <input type="radio" name="waiver-hardship" checked={waiverHardship === false} onChange={() => setWaiverHardship(false)} />
              {qs("noButton", lang)}
            </label>
          </fieldset>
          <p className="mt-3 text-sm font-semibold">
            {waiver.outcome === "may_qualify"
              ? qs("waiverMay", lang)
              : waiver.outcome === "no_ground_indicated"
                ? qs("waiverNo", lang)
                : qs("waiverCannotTell", lang)}
          </p>
          {waiver.proofToGather.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
              {waiver.proofToGather.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-medium text-blue-700 underline">
              {qs("waiverScopeTitle", lang)}
            </summary>
            <p className="mt-1 text-slate-700">{FEE_WAIVER_SCOPE_NOTE}</p>
          </details>
          <p className="mt-2 text-xs text-slate-500">{waiver.disclaimer}</p>
        </div>
      </section>

      {/* ----------------------- Four ways to close the gap (no joint) */}
      <section aria-labelledby="sq-doors" className="mt-8">
        <h2 id="sq-doors" className="text-xl font-bold text-niptei-navy">
          {qs("secGapDoors", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("gapDoorsIntro", lang)}</p>
        <div className="mt-3 space-y-3">
          {GAP_DOORS.map((door) => (
            <article key={door.id} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
              <h3 className="text-base font-semibold">{loc(door.title, lang)}</h3>
              <p className="mt-2 text-sm">
                <span className="font-semibold">{qs("doorFitsLabel", lang)}:</span>{" "}
                {loc(door.fits, lang)}
              </p>
              <p className="mt-1 text-sm">
                <span className="font-semibold">{qs("doorRuleLabel", lang)}:</span>{" "}
                {loc(door.rule, lang)}
              </p>
              <h4 className="mt-3 text-sm font-semibold">{qs("doorDocsLabel", lang)}</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {doorDocLines(door).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      {/* ------------------------------------------ Step 3: questionnaire */}
      <section aria-labelledby="sq-questions" className="mt-8">
        <h2 id="sq-questions" className="text-xl font-bold text-niptei-navy">
          {qs("secQuestionnaire", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("questionnaireIntro", lang)}</p>
        {!qDone ? (
          <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-slate-500">
              {qIndex + 1} / {ASSET_TYPES.length}
            </p>
            <p className="mt-2 text-base font-medium">{loc(currentQuestion.question, lang)}</p>
            <p className="mt-1 text-sm text-slate-700">{loc(currentQuestion.rule, lang)}</p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => answerQuestion(true)}
                className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
              >
                {qs("yesButton", lang)}
              </button>
              <button
                type="button"
                onClick={() => answerQuestion(false)}
                className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-800 ring-1 ring-slate-300"
              >
                {qs("noButton", lang)}
              </button>
              <button
                type="button"
                onClick={() => setQDone(true)}
                className="ml-auto text-sm text-blue-700 underline"
              >
                {qs("questionnaireSkip", lang)}
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-sm text-green-900">
            {qs("questionnaireDone", lang)}
          </p>
        )}

        {/* Foreign accounts — the second home-country question */}
        <div className="mt-4 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold">{qs("foreignAccountsTitle", lang)}</h3>
          <p className="mt-1 text-sm font-medium">{loc(FOREIGN_ACCOUNTS_QUESTION, lang)}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              aria-pressed={foreignAccounts === true}
              onClick={() => setForeignAccounts(true)}
              className={`rounded px-4 py-2 text-sm font-semibold ${foreignAccounts === true ? "bg-slate-900 text-white" : "bg-white text-slate-800 ring-1 ring-slate-300"}`}
            >
              {qs("yesButton", lang)}
            </button>
            <button
              type="button"
              aria-pressed={foreignAccounts === false}
              onClick={() => setForeignAccounts(false)}
              className={`rounded px-4 py-2 text-sm font-semibold ${foreignAccounts === false ? "bg-slate-900 text-white" : "bg-white text-slate-800 ring-1 ring-slate-300"}`}
            >
              {qs("noButton", lang)}
            </button>
          </div>
          {foreignAccounts === true && (
            <p className="mt-2 text-sm text-slate-700">{loc(FOREIGN_ACCOUNTS_ANSWER, lang)}</p>
          )}
        </div>
      </section>

      {/* -------------------------------------------- Step 4: calculator */}
      <section aria-labelledby="sq-calculator" className="mt-8">
        <h2 id="sq-calculator" className="text-xl font-bold text-niptei-navy">
          {qs("secCalculator", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("calcIntro", lang)}</p>
        {entries.length === 0 ? (
          <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {qs("questionnaireIntro", lang)}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {entries.map((entry, i) => {
              const def = assetTypeDef(entry.type);
              const net = netAssetValue(entry.gross, entry.debt);
              const countable = countableAssetValue(entry);
              const isRetirement = entry.type === "retirement";
              const isForeign = entry.isForeign;
              return (
                <div key={`${entry.type}-${i}`} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold">{loc(def.label, lang)}</h3>
                    <button
                      type="button"
                      onClick={() => removeEntry(i)}
                      className="text-sm text-red-700 underline"
                      aria-label={`Remove ${loc(def.label, lang)}`}
                    >
                      ×
                    </button>
                  </div>
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm">
                      <span className="font-medium">{qs("ownerLabel", lang)}</span>
                      <select
                        className="mt-1 w-full rounded border border-slate-300 p-2"
                        value={entry.owner}
                        onChange={(e) => updateEntry(i, { owner: e.target.value as AssetEntry["owner"] })}
                      >
                        <option value="sponsor">{qs("ownerSponsor", lang)}</option>
                        <option value="beneficiary">{qs("ownerBeneficiary", lang)}</option>
                        <option value="householdMember">{qs("ownerHouseholdMember", lang)}</option>
                      </select>
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium">{qs("grossLabel", lang)}</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        className="mt-1 w-full rounded border border-slate-300 p-2"
                        value={entry.gross || ""}
                        onChange={(e) => updateEntry(i, { gross: num(e.target.value) })}
                        placeholder="0"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium">
                        {isRetirement ? qs("retirementPenaltyLabel", lang) : qs("debtLabel", lang)}
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        inputMode="numeric"
                        className="mt-1 w-full rounded border border-slate-300 p-2"
                        value={entry.debt || ""}
                        onChange={(e) => updateEntry(i, { debt: num(e.target.value) })}
                        placeholder="0"
                      />
                      {isRetirement && (
                        <button
                          type="button"
                          onClick={() =>
                            updateEntry(i, { debt: retirementEstimatePenalty(entry.gross) })
                          }
                          className="mt-1 text-xs font-medium text-blue-700 underline"
                        >
                          {qs("retirementUseEstimate", lang)} ({Math.round(RETIREMENT_ESTIMATE_RATE * 100)}% —{" "}
                          {loc(def.rule, lang).includes("ESTIMATE") ? "ESTIMATE" : "estimate"})
                        </button>
                      )}
                    </label>
                    {(entry.type === "bankCash" || entry.type === "stocks") && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={entry.isForeign}
                          onChange={(e) =>
                            updateEntry(i, {
                              isForeign: e.target.checked,
                              foreignTransferable: e.target.checked ? entry.foreignTransferable : null,
                              foreignAnnualCap: e.target.checked ? entry.foreignAnnualCap : null,
                            })
                          }
                        />
                        {qs("foreignLabel", lang)}
                      </label>
                    )}
                  </div>
                  {isForeign && (
                    <fieldset className="mt-3 rounded border border-amber-300 bg-amber-50 p-3">
                      <legend className="px-1 text-sm font-semibold">{qs("foreignAccountsTitle", lang)}</legend>
                      <p className="text-sm font-medium">{qs("foreignTransferableQ", lang)}</p>
                      <div className="mt-1 flex gap-2">
                        <button
                          type="button"
                          aria-pressed={entry.foreignTransferable === true}
                          onClick={() => updateEntry(i, { foreignTransferable: true })}
                          className={`rounded px-3 py-1 text-sm font-semibold ${entry.foreignTransferable === true ? "bg-slate-900 text-white" : "bg-white ring-1 ring-slate-300"}`}
                        >
                          {qs("yesButton", lang)}
                        </button>
                        <button
                          type="button"
                          aria-pressed={entry.foreignTransferable === false}
                          onClick={() => updateEntry(i, { foreignTransferable: false })}
                          className={`rounded px-3 py-1 text-sm font-semibold ${entry.foreignTransferable === false ? "bg-slate-900 text-white" : "bg-white ring-1 ring-slate-300"}`}
                        >
                          {qs("noButton", lang)}
                        </button>
                      </div>
                      {entry.foreignTransferable === true && (
                        <label className="mt-2 block text-sm">
                          <span className="font-medium">{qs("foreignCapLabel", lang)}</span>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            className="mt-1 w-full rounded border border-slate-300 p-2 sm:w-64"
                            value={entry.foreignAnnualCap ?? ""}
                            onChange={(e) =>
                              updateEntry(i, {
                                foreignAnnualCap: e.target.value.trim() === "" ? null : num(e.target.value),
                              })
                            }
                            placeholder=""
                          />
                          <span className="text-xs text-slate-600">{qs("foreignCapNote", lang)}</span>
                        </label>
                      )}
                      {entry.foreignTransferable === false && (
                        <p className="mt-2 text-sm text-amber-900">{qs("foreignNotCounted", lang)}</p>
                      )}
                    </fieldset>
                  )}
                  <p className="mt-2 text-sm text-slate-700">
                    {qs("netLabel", lang)}: <strong>{dollars(net)}</strong> ·{" "}
                    {qs("totalCountable", lang)}: <strong>{dollars(countable)}</strong>
                  </p>
                </div>
              );
            })}
          </div>
        )}

        {/* Calculator result — shortfall auto-filled from Step 1 */}
        <div className="mt-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li>
              {qs("shortfallLabel", lang)}: <strong>{dollars(incomeCheck.shortfall)}</strong> ×{" "}
              {incomeCheck.multiplier} = {qs("assetsNeededLabel", lang)}:{" "}
              <strong>{dollars(assetCheck.assetsNeeded)}</strong>
            </li>
            <li>
              {qs("totalCountable", lang)}: <strong>{dollars(assetCheck.totalCountable)}</strong>
            </li>
          </ul>
          <p className="mt-1 text-xs text-slate-500">{qs("calcHomeNote", lang)}</p>
          <p className="mt-2 text-base font-semibold">
            {incomeCheck.shortfall === 0
              ? qs("incomeMeets", lang)
              : assetCheck.covers
                ? qs("gapClosed", lang)
                : `${qs("stillShort", lang)} ${dollars(assetCheck.gap)}`}
          </p>
          {incomeCheck.shortfall > 0 && !assetCheck.covers && (
            <p className="mt-2 text-sm text-slate-700">{qs("nextStepJoint", lang)}</p>
          )}
          <p className="mt-1 text-xs text-slate-500">{qs("nextStep864A", lang)}</p>
          <h3 className="mt-4 text-sm font-semibold">{qs("neverCountedTitle", lang)}</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {NEVER_COUNTED_LIST.map((item) => (
              <li key={item.en}>{loc(item, lang)}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* --------------------------- The home bucket — its own step */}
      <section aria-labelledby="sq-home-bucket" className="mt-8">
        <h2 id="sq-home-bucket" className="text-xl font-bold text-niptei-navy">
          {qs("secHomeBucket", lang)}
        </h2>
        <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-700">{loc(HOME_EQUITY_DEF.rule, lang)}</p>
          <p className="mt-2 text-sm font-semibold">{loc(HOME_EQUITY_DEF.question, lang)}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => setHomeHas(true)}
              aria-pressed={homeHas === true}
              className={`rounded px-4 py-2 text-sm font-semibold ${
                homeHas === true ? "bg-slate-900 text-white" : "bg-white text-slate-800 ring-1 ring-slate-300"
              }`}
            >
              {qs("yesButton", lang)}
            </button>
            <button
              type="button"
              onClick={() => setHomeHas(false)}
              aria-pressed={homeHas === false}
              className={`rounded px-4 py-2 text-sm font-semibold ${
                homeHas === false ? "bg-slate-900 text-white" : "bg-white text-slate-800 ring-1 ring-slate-300"
              }`}
            >
              {qs("noButton", lang)}
            </button>
          </div>
          {homeHas === true && (
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="font-medium">{qs("grossLabel", lang)}</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  className="mt-1 w-full rounded border border-slate-300 p-2"
                  value={homeGross}
                  onChange={(e) => setHomeGross(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="font-medium">{qs("debtLabel", lang)}</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  inputMode="numeric"
                  className="mt-1 w-full rounded border border-slate-300 p-2"
                  value={homeDebt}
                  onChange={(e) => setHomeDebt(e.target.value)}
                />
              </label>
              <p className="text-sm text-slate-700 sm:col-span-2">
                {qs("netLabel", lang)}: <strong>{dollars(verdict.homeNet)}</strong> ·{" "}
                <span className="text-xs text-amber-900">{loc(HOME_EQUITY_DEF.note, lang)}</span>
              </p>
            </div>
          )}
        </div>
      </section>

      {/* --------------------- Household members — Form I-864A step */}
      <section aria-labelledby="sq-member" className="mt-8">
        <h2 id="sq-member" className="text-xl font-bold text-niptei-navy">
          {qs("secMember", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("memberIntro", lang)}</p>
        <div className="mt-3 space-y-3">
          {members.length === 0 && (
            <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600 shadow-sm">
              {qs("memberEmpty", lang)}
            </p>
          )}
          {members.map((member, i) => {
            const beforeSize = counted.size + i;
            const beforeLine = requiredSponsorIncome(beforeSize, region, military);
            const afterLine = requiredSponsorIncome(beforeSize + 1, region, military);
            return (
              <div key={i} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="font-medium">{qs("memberCategoryLabel", lang)}</span>
                    <select
                      className="mt-1 w-full rounded border border-slate-300 p-2"
                      value={member.category}
                      onChange={(e) =>
                        setMembers(members.map((m, j) => (j === i ? { ...m, category: e.target.value } : m)))
                      }
                    >
                      <option value="spouse">{qs("memberCatSpouse", lang)}</option>
                      <option value="relativeResidence">{qs("memberCatRelative", lang)}</option>
                      <option value="taxDependent">{qs("memberCatDependent", lang)}</option>
                    </select>
                  </label>
                  <label className="block text-sm">
                    <span className="font-medium">{qs("memberIncomeLabel", lang)}</span>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className="mt-1 w-full rounded border border-slate-300 p-2"
                      value={member.income}
                      onChange={(e) =>
                        setMembers(members.map((m, j) => (j === i ? { ...m, income: e.target.value } : m)))
                      }
                    />
                  </label>
                </div>
                <p className="mt-2 text-sm text-slate-700">
                  {qs("memberAddsLabel", lang)} <strong>{dollars(num(member.income))}</strong>{" "}
                  {qs("memberRaisesLabel", lang)} {beforeSize} → {beforeSize + 1},{" "}
                  {qs("memberLineMovesLabel", lang)} {dollars(beforeLine)} → {dollars(afterLine)}.
                </p>
                <button
                  type="button"
                  className="mt-2 rounded bg-white px-3 py-1 text-sm font-semibold text-red-700 ring-1 ring-red-300"
                  onClick={() => setMembers(members.filter((_, j) => j !== i))}
                >
                  {qs("memberRemove", lang)}
                </button>
              </div>
            );
          })}
          <button
            type="button"
            className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
            onClick={() => setMembers([...members, { category: "relativeResidence", income: "" }])}
          >
            {qs("memberAdd", lang)}
          </button>
          {members.length > 0 && (
            <p className="text-xs text-slate-500">{qs("memberCountedNote", lang)}</p>
          )}
        </div>
      </section>

      {/* ------------------------------ The verdict — full worksheet */}
      <section aria-labelledby="sq-verdict" className="mt-8">
        <h2 id="sq-verdict" className="text-xl font-bold text-niptei-navy">
          {qs("secVerdict", lang)}
        </h2>
        <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          {verdict.domicileBlocks ? (
            <>
              <h3 className="text-lg font-bold text-red-800">{qs("domicileVerdictTitle", lang)}</h3>
              <p className="mt-1 text-sm text-slate-700">{qs("domicileBlocker", lang)}</p>
            </>
          ) : (
            <>
              <h3
                className={`text-lg font-bold ${
                  verdict.state === "pass"
                    ? "text-green-800"
                    : verdict.state === "passOnPaper"
                      ? "text-amber-800"
                      : "text-red-800"
                }`}
              >
                {loc(
                  verdict.state === "pass"
                    ? VERDICT_PASS_LABEL
                    : verdict.state === "passOnPaper"
                      ? VERDICT_PAPER_LABEL
                      : VERDICT_NOTYET_LABEL,
                  lang
                )}
              </h3>
              <p className="mt-1 text-sm text-slate-700">
                {verdict.state === "pass"
                  ? qs("passBody", lang)
                  : verdict.state === "passOnPaper"
                    ? qs("paperBody", lang)
                    : qs("notYetBody", lang)}
              </p>
            </>
          )}

          <table className="mt-4 w-full text-sm">
            <tbody>
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-2">{qs("requiredLabel", lang)}</td>
                <td className="py-1 text-right font-mono font-semibold">{dollars(verdict.required)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-2">{qs("wsSponsorIncome", lang)}</td>
                <td className="py-1 text-right font-mono">{dollars(verdict.sponsorIncome)}</td>
              </tr>
              {verdict.memberIncome > 0 && (
                <tr className="border-b border-slate-200">
                  <td className="py-1 pr-2">{qs("wsMemberIncome", lang)}</td>
                  <td className="py-1 text-right font-mono">{dollars(verdict.memberIncome)}</td>
                </tr>
              )}
              {verdict.countedBeneficiaryIncome > 0 && (
                <tr className="border-b border-slate-200">
                  <td className="py-1 pr-2">{qs("wsBeneficiaryCounted", lang)}</td>
                  <td className="py-1 text-right font-mono">{dollars(verdict.countedBeneficiaryIncome)}</td>
                </tr>
              )}
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-2">{qs("wsCombined", lang)}</td>
                <td className="py-1 text-right font-mono font-semibold">{dollars(verdict.combinedIncome)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-2">{qs("shortfallLabel", lang)}</td>
                <td className="py-1 text-right font-mono">{dollars(verdict.shortfall)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-2">
                  {qs("assetsNeededLabel", lang)} (×{verdict.multiplier} —{" "}
                  {relationship === "spouseOrChild18Plus"
                    ? qs("wsMultiplierWhy3", lang)
                    : qs("wsMultiplierWhy5", lang)}
                  )
                </td>
                <td className="py-1 text-right font-mono font-semibold">{dollars(verdict.assetsNeeded)}</td>
              </tr>
              <tr className="border-b border-slate-200">
                <td className="py-1 pr-2">{qs("wsCleanAssets", lang)}</td>
                <td className="py-1 text-right font-mono">{dollars(verdict.conservativeTotal)}</td>
              </tr>
              {verdict.homeNet > 0 && (
                <tr className="border-b border-slate-200">
                  <td className="py-1 pr-2">{qs("wsHomeEquityLine", lang)}</td>
                  <td className="py-1 text-right font-mono">{dollars(verdict.homeNet)}</td>
                </tr>
              )}
              {verdict.homeNet > 0 && (
                <tr className="border-b border-slate-200">
                  <td className="py-1 pr-2">{qs("wsLiteralAssets", lang)}</td>
                  <td className="py-1 text-right font-mono">{dollars(verdict.literalTotal)}</td>
                </tr>
              )}
            </tbody>
          </table>

          {verdict.state === "notYet" && (
            <div className="mt-4">
              <h3 className="text-sm font-semibold">{qs("verdictRoutesTitle", lang)}</h3>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                <li>{qs("routeAssets", lang)}</li>
                <li>{qs("routeMember", lang)}</li>
                <li>{qs("routeJoint", lang)}</li>
                <li>{qs("routeReview", lang)}</li>
              </ol>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href="/forms/I-864"
                  className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
                >
                  {qs("reviewButton", lang)}
                </Link>
                <Link
                  href="/free-tools/sponsor-intake"
                  className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-800 ring-1 ring-slate-300"
                >
                  {qs("sponsorHandlingTitle", lang)}
                </Link>
              </div>
            </div>
          )}
          {verdict.state === "passOnPaper" && (
            <div className="mt-3">
              <Link
                href="/forms/I-864"
                className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
              >
                {qs("reviewButton", lang)}
              </Link>
            </div>
          )}

          <p className="mt-4 text-xs text-slate-500">{loc(VERDICT_FLOOR_NOTE, lang)}</p>
          <button
            type="button"
            className="mt-3 rounded bg-white px-4 py-2 text-sm font-semibold text-slate-800 ring-1 ring-slate-300 print:hidden"
            onClick={() => window.print()}
          >
            {qs("printButton", lang)}
          </button>
        </div>
      </section>

      {/* --------------------------------------- Home-country 4-rule callout */}
      <section aria-labelledby="sq-home" className="mt-8">
        <h2 id="sq-home" className="text-xl font-bold text-niptei-navy">
          {qs("secHomeCountry", lang)}
        </h2>
        <div className="mt-3 space-y-3">
          {HOME_COUNTRY_CALLOUT.map((rule) => (
            <div key={rule.id} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
              <h3 className="text-base font-semibold">{loc(rule.title, lang)}</h3>
              <p className="mt-1 text-sm text-slate-700">{loc(rule.body, lang)}</p>
            </div>
          ))}
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
            <h3 className="text-base font-semibold">{loc(HOME_COUNTRY_TIP.title, lang)}</h3>
            <p className="mt-1 text-sm text-amber-900">{loc(HOME_COUNTRY_TIP.body, lang)}</p>
          </div>
        </div>
      </section>

      {/* -------------------------------------------- Beneficiary callout */}
      <section aria-labelledby="sq-beneficiary" className="mt-8">
        <h2 id="sq-beneficiary" className="text-xl font-bold text-niptei-navy">
          {qs("secBeneficiary", lang)}
        </h2>
        <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-base font-semibold">{loc(BENEFICIARY_CALLOUT.title, lang)}</h3>
          <p className="mt-1 text-sm text-slate-700">{loc(BENEFICIARY_CALLOUT.body, lang)}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {BENEFICIARY_CALLOUT.bullets.map((b) => (
              <li key={b.en}>{loc(b, lang)}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* ------------------------------------------------ Worked examples */}
      <section aria-labelledby="sq-examples" className="mt-8">
        <h2 id="sq-examples" className="text-xl font-bold text-niptei-navy">
          {qs("secExamples", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("examplesIntro", lang)}</p>
        <div className="mt-3 space-y-3">
          {WORKED_EXAMPLES.map((ex) => (
            <article key={ex.id} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
              <h3 className="text-base font-semibold">
                <span className="mr-2 rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                  {qs("exampleLabel", lang)}
                </span>
                {loc(ex.title, lang)}
              </h3>
              <p className="mt-1 text-sm text-slate-700">{loc(ex.story, lang)}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {ex.lines.map((line) => (
                  <li key={line.label.en}>
                    {loc(line.label, lang)}
                    {line.amount !== null && (
                      <>
                        : <strong>{dollars(line.amount)}</strong>
                      </>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm font-semibold">{loc(ex.verdict, lang)}</p>
              <p className="mt-1 text-sm text-slate-600">{loc(ex.proof, lang)}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ------------------------------------------- Joint sponsor door */}
      <section aria-labelledby="sq-joint" className="mt-8">
        <h2 id="sq-joint" className="text-xl font-bold text-niptei-navy">
          {qs("secJoint", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("jointIntro", lang)}</p>
        <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <p className="text-sm text-slate-700">{loc(jointFaq.answer, lang)}</p>
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
            {loc(JOINT_SPONSOR_OBLIGATION, lang)}
          </p>
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
            {loc(JOINT_DOMICILE_LINE, lang)}
          </p>
          {faqSourceLine(jointFaq)}
        </div>
      </section>

      {/* --------------------------------------------- Your document list */}
      <section aria-labelledby="sq-yourlist" className="mt-8">
        <h2 id="sq-yourlist" className="text-xl font-bold text-niptei-navy">
          {qs("secYourList", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("yourListIntro", lang)}</p>
        {docList.assetCount === 0 && !benCounts && (
          <p className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {qs("yourListEmpty", lang)}
          </p>
        )}
        <div className="mt-3 rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold">{qs("yourListBaseTitle", lang)}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {docVisible.map((item, i) =>
              item.kind === "asset" ? (
                <li key={`asset-${item.type}-${item.owner}-${i}`}>
                  <strong>
                    {ownerLabel(item.owner)} — {loc(assetTypeDef(item.type).label, lang)}:
                  </strong>{" "}
                  {loc(item.docs, lang)}
                </li>
              ) : (
                <li key={`line-${i}`}>{loc(item.text, lang)}</li>
              )
            )}
          </ul>
          {docHiddenCount > 0 && (
            <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="text-sm font-semibold">
                +{docHiddenCount} {qs("yourListMoreLabel", lang)}
              </p>
              <p className="mt-1 text-sm text-slate-600">{qs("yourListGateNote", lang)}</p>
            </div>
          )}
        </div>
        <div className="mt-3 rounded-lg border border-blue-300 bg-blue-50 p-4">
          <h3 className="text-base font-semibold">{qs("sponsorHandlingTitle", lang)}</h3>
          <p className="mt-1 text-sm text-slate-700">{qs("sponsorHandlingBody", lang)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/free-tools/sponsor-intake"
              className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
            >
              {qs("ctaIntakeButton", lang)}
            </Link>
            <a
              href="tel:+17729716129"
              className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-800 ring-1 ring-slate-300"
            >
              {qs("ctaCallButton", lang)}
            </a>
          </div>
        </div>
      </section>

      {/* ----------------------------------------- Document proof checklist */}
      <section aria-labelledby="sq-proof" className="mt-8">
        <h2 id="sq-proof" className="text-xl font-bold text-niptei-navy">
          {qs("secProof", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("proofIntro", lang)}</p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-300 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-3 py-2 font-semibold">{qs("secCalculator", lang)}</th>
                <th className="px-3 py-2 font-semibold">{qs("secProof", lang)}</th>
              </tr>
            </thead>
            <tbody>
              {ASSET_PROOF_CHECKLIST.map((row) => (
                <tr key={row.asset} className="border-b border-slate-100 align-top">
                  <td className="px-3 py-2 font-medium">{loc(assetTypeDef(row.asset).label, lang)}</td>
                  <td className="px-3 py-2 text-slate-700">{loc(row.docs, lang)}</td>
                </tr>
              ))}
              <tr className="align-top bg-amber-50">
                <td className="px-3 py-2 font-medium">Translations</td>
                <td className="px-3 py-2 text-slate-700">{loc(PROOF_TRANSLATION_ROW, lang)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------------------------------- Present it to the USCIS officer */}
      <section aria-labelledby="sq-officer" className="mt-8">
        <h2 id="sq-officer" className="text-xl font-bold text-niptei-navy">
          {qs("secOfficer", lang)}
        </h2>
        <h3 className="mt-3 text-base font-semibold">{qs("officerPacketTitle", lang)}</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
          {OFFICER_PACKET_ORDER.map((item) => (
            <li key={item.en}>{loc(item, lang)}</li>
          ))}
        </ol>
        <h3 className="mt-4 text-base font-semibold">{qs("officerCoverTitle", lang)}</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
          {OFFICER_COVER_OUTLINE.map((item) => (
            <li key={item.en}>{loc(item, lang)}</li>
          ))}
        </ol>
        <div className="mt-4 space-y-3">
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {loc(OFFICER_FREEZE_REMINDER, lang)}
          </p>
          <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {loc(OFFICER_LOCKBOX_REMINDER, lang)}{" "}
            <a
              href={QUALIFIER_SOURCES.lockboxChart.url}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-blue-700 underline"
            >
              {QUALIFIER_SOURCES.lockboxChart.label}
            </a>
          </p>
          <p className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {loc(OFFICER_BINDING_NOTE, lang)}
          </p>
        </div>
      </section>

      {/* ---------------------------------------------- December 2026 updates */}
      <section aria-labelledby="sq-updates" className="mt-8">
        <h2 id="sq-updates" className="text-xl font-bold text-niptei-navy">
          {qs("secUpdates", lang)}
        </h2>
        <div className="mt-3 space-y-3">
          {DEC_2026_UPDATES.map((u) => (
            <div key={u.title.en} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
              <h3 className="text-base font-semibold">{loc(u.title, lang)}</h3>
              <p className="mt-1 text-sm text-slate-700">{loc(u.body, lang)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* --------------------------- Before You Calculate — trilingual FAQ */}
      <section aria-labelledby="sq-faq" className="mt-8">
        <h2 id="sq-faq" className="text-xl font-bold text-niptei-navy">
          {qs("secFaq", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-700">{qs("faqIntro", lang)}</p>
        <div className="mt-3 space-y-2">
          {BEFORE_YOU_CALCULATE_FAQ.map((item) => (
            <details
              key={item.id}
              className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm"
            >
              <summary className="cursor-pointer text-base font-semibold">
                {loc(item.question, lang)}
              </summary>
              <p className="mt-2 text-sm text-slate-700">{loc(item.answer, lang)}</p>
              <p className="mt-2 text-xs text-slate-500">
                {loc(item.sourceLabel, lang)} —{" "}
                <a
                  href={QUALIFIER_SOURCES[item.sourceKey]?.url ?? QUALIFIER_SOURCES.i864.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-700 underline"
                >
                  {(QUALIFIER_SOURCES[item.sourceKey] ?? QUALIFIER_SOURCES.i864).label}
                </a>
              </p>
            </details>
          ))}
        </div>
      </section>

      {/* -------------------------------------------------------- Gap sweep */}
      <section aria-labelledby="sq-gap" className="mt-8">
        <h2 id="sq-gap" className="text-xl font-bold text-niptei-navy">
          {qs("secGap", lang)}
        </h2>
        <ul className="mt-3 space-y-2">
          {GAP_SWEEP.map((g) => (
            <li key={g.topic.en} className="rounded-lg border border-slate-300 bg-white p-4 shadow-sm">
              <p className="text-sm font-semibold">
                {loc(g.topic, lang)}{" "}
                <span
                  className={`ml-1 rounded px-2 py-0.5 text-xs font-bold ${
                    g.status === "covered" ? "bg-green-100 text-green-900" : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {g.status === "covered" ? qs("gapCovered", lang) : qs("gapOpen", lang)}
                </span>
              </p>
              <p className="mt-1 text-sm text-slate-700">{loc(g.note, lang)}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* ------------------------------------------------- Cross-links */}
      <section aria-labelledby="sq-cross" className="mt-8">
        <h2 id="sq-cross" className="text-xl font-bold text-niptei-navy">
          {qs("crossTitle", lang)}
        </h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li>
            <Link href="/forms/I-864" className="font-medium text-blue-700 underline">
              {qs("crossForm", lang)}
            </Link>
          </li>
          <li>
            <Link href="/bundles/family-adjustment" className="font-medium text-blue-700 underline">
              {qs("crossFamily", lang)}
            </Link>
          </li>
          <li>
            <Link href="/bundles/consular-family" className="font-medium text-blue-700 underline">
              {qs("crossConsular", lang)}
            </Link>
          </li>
          <li>
            <a href="/#moneydebts" className="font-medium text-blue-700 underline">
              {qs("crossMoney", lang)}
            </a>
          </li>
        </ul>
        <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {loc(OFFICER_BINDING_NOTE, lang)}
        </p>
      </section>

      {/* ------------------------------------------------------------ Next step */}
      <section aria-labelledby="sq-next" className="mt-8 rounded-lg border border-slate-900 bg-slate-900 p-4 text-white">
        <h2 id="sq-next" className="text-xl font-bold">
          {qs("ctaTitle", lang)}
        </h2>
        <p className="mt-2 text-sm text-slate-200">{qs("ctaBody", lang)}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href="/free-tools/sponsor-intake"
            className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-900"
          >
            {qs("ctaIntakeButton", lang)}
          </Link>
          <a
            href="tel:+17729716129"
            className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-900"
          >
            {qs("ctaCallButton", lang)}
          </a>
          <Link
            href="/free-tools/checklists"
            className="rounded bg-white px-4 py-2 text-sm font-semibold text-slate-900"
          >
            {qs("ctaChecklistsButton", lang)}
          </Link>
        </div>
      </section>

      {/* Lead capture — offered, never forced (after a result) */}
      {checked && (
        <>
          <Suspense
            fallback={
              <p className="mt-6 rounded border border-slate-200 bg-slate-50 p-3 text-sm">
                Loading the follow-up form…
              </p>
            }
          >
            <ToolLeadCapture toolId="sponsor_income" />
          </Suspense>
          {/* Save the result to your account + get human help — both
              opt-in; nothing is sent until the visitor taps. Mounted
              by the stay-and-return coordinator, Dec 3, 2026 (Streams
              A + D): the save button turns the result into a case
              file; the handoff routes to the founder by default and
              always offers an attorney / DOJ nonprofit. */}
          <div className="mt-4 space-y-4">
            <QualifierResultSaveButton
              result={{
                toolId: "sponsor_income",
                householdSize: size,
                region,
                military,
                relationship,
                annualHouseholdIncome:
                  income.trim() === "" ? null : num(income),
                beneficiaryIncome: num(benIncome),
                beneficiaryIncomeCounts: benCounts,
                assets: entries,
                feeWaiverOutcome: waiver.outcome,
                feeWaiverThreshold150: threshold150,
                examplesShown: WORKED_EXAMPLES.map((ex) => ex.id),
                caseId: null,
                sourcePage: "/free-tools/sponsor-income",
              }}
            />
            <QualifierHumanHelpHandoff
              result={{
                tool: "sponsor_qualifier",
                forms: ["I-864"],
                applicationType: "I-130 + I-485 (sponsor income)",
                shortfallCategory: incomeCheck.meetsIncome
                  ? "income_confirmed"
                  : "below_125_fpg",
                assetCategories:
                  incomeCheck.shortfall > 0
                    ? assetCheck.covers
                      ? ["assets_cover_shortfall"]
                      : ["assets_may_help"]
                    : [],
              }}
            />
          </div>
        </>
      )}

      {/* Sources — official only */}
      <section aria-labelledby="sq-sources" className="mt-8">
        <h2 id="sq-sources" className="text-base font-semibold">
          {qs("sourcesTitle", lang)}
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {Object.values(QUALIFIER_SOURCES).map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="text-blue-700 underline">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          {CHECKLIST_PACKET.length > 0 && (
            <Link href="/free-tools/checklists" className="text-blue-600 underline">
              {qs("ctaChecklistsButton", lang)}
            </Link>
          )}
        </p>
      </section>
    </div>
  );
}
