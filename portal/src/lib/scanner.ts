// Instant Eligibility & Savings Scanner — Phase 1 (Dec 3, 2026).
//
// Public, free, no-account 6-question scanner. PURE LOGIC ONLY — no I/O,
// no storage, no network. The UI lives in
// src/components/scanner/Scanner.tsx; the route is /scanner.
//
// FACT BASIS: every figure here comes from the Phase 0 verification
// report (portal/docs/uscis-phase0-verification-2026-12-03.md), checked
// live against uscis.gov on Dec 3, 2026. N-400 fees $710 online / $760
// paper / $380 reduced / $0 waiver (I-912); reduced fee in N-400 Part 10;
// I-942 eliminated. The June 23, 2026 DHS proposed fee rule (91 FR 37500)
// would raise N-400 to $1,330/$1,280 and end the reduced fee and waivers,
// but it is NOT final — current fees still apply, so the scanner shows
// current fees only, with a one-line note about the proposal.
//
// STANDING RULES (non-negotiable):
//   * Clerical/educational only. The scanner NEVER decides eligibility,
//     relief, or "you qualify", and never gives legal advice. Every fee
//     tier is an ESTIMATE; only USCIS decides a waiver or reduced fee.
//   * Red-flag answers route to an attorney / DOJ-accredited
//     representative, never to DIY. Every result ends with the next step:
//     "Have a document preparer complete this form for you."
//   * No DOB, A-Number, SSN or passport number is asked for, stored,
//     logged, or emailed. Dates asked for here (green-card date, marriage
//     date, entry date) are dates only, never identifiers.
//   * Locked platform prices only: Review $150 (a human always checks)
//     (attorney option). No pasted prices, no "Zero-RFE", no guarantee
//     wording — the completeness promise only.
import { fpgThreshold, type SponsorRegion } from "./formChecklists";

export const SCANNER_FEE_SOURCE =
  "https://www.uscis.gov/n-400 (checked Dec 3, 2026)";

export const SCANNER_ESTIMATE_LABEL =
  "ESTIMATE — only USCIS decides whether you get a fee waiver or a reduced fee. " +
  "Confirm the current fee at uscis.gov/fees before you pay.";

export const SCANNER_NOT_LEGAL_ADVICE =
  "This scanner is general information, not legal advice. It does not decide " +
  "whether you are eligible for any benefit. If anything below is flagged, " +
  "talk to a licensed immigration attorney or a DOJ-accredited representative " +
  "before you file.";

export const SCANNER_NEXT_STEP =
  "Next step: Have a document preparer complete this form for you.";

export const SCANNER_PROPOSED_FEE_RULE_NOTE =
  "Note: DHS proposed a rule on June 23, 2026 that would raise the N-400 fee " +
  "to $1,330 (paper) / $1,280 (online) and end the reduced fee and fee " +
  "waivers. It is a proposal only — no final rule has been published, so the " +
  "current fees above still apply.";

export const SCANNER_FOUNDER_SLUG = "ernaj";

export type ScannerApplicationType = "n400" | "i130_i485" | "i90";

export const SCANNER_APPLICATION_LABELS: Record<ScannerApplicationType, string> = {
  n400: "U.S. Citizenship (Form N-400)",
  i130_i485: "Family Green Card inside the U.S. (Forms I-130 + I-485)",
  i90: "Green Card Renewal / Replacement (Form I-90)",
};

export type YesNoUnsure = "yes" | "no" | "not_sure";

export interface ScannerAnswers {
  applicationType: ScannerApplicationType;
  /** Q2 — anyone in the household receives Medicaid, SNAP, SSI or TANF. */
  meansTestedBenefit: YesNoUnsure;
  /** Q3 — household income below 400% of the Federal Poverty Guidelines. */
  incomeBelow400Fpg: YesNoUnsure;
  /** Household size + region, for the exact 150%/400% lines. */
  householdSize: number;
  region: SponsorRegion;
  /** Optional exact annual household income (stays in the browser). */
  annualHouseholdIncome: number | null;
  /** Q4 — any single trip outside the U.S. of 181+ days. */
  trip181PlusDays: YesNoUnsure;
  /** Q5 — medical, cognitive or vision condition affecting reading, writing or civics. */
  medicalCondition: YesNoUnsure;
  /** Q6 — credit freeze with Equifax, Experian or TransUnion. */
  creditFreeze: YesNoUnsure;
  // --- Optional date fields (N-400 early-filing calculator) ---
  /** N-400 only: date the green card was issued ("Resident Since"). */
  greenCardSince: string | null;
  /** N-400 only: "5-year general" or "3-year marriage" pathway. */
  pathway: "five_year" | "three_year" | null;
  /** 3-year pathway only: marriage date to the U.S.-citizen spouse. */
  marriageDate: string | null;
  // --- Optional entry fields (I-130+I-485 90-day entry check) ---
  /** Most recent entry date, YYYY-MM-DD, or null. */
  lastEntryDate: string | null;
  /** Entry type at the most recent entry. */
  entryType: "b1_b2" | "esta" | "other" | null;
}

export type ScannerFeeTier = "fee_waiver_i912" | "reduced_fee_380" | "standard" | "unknown";

export interface ScannerFeeEstimate {
  tier: ScannerFeeTier;
  /** Estimated USCIS fee in dollars: 0 / 380 / 710 (online) — paper is 760. */
  estimatedFeeOnline: number | null;
  estimatedFeePaper: number | null;
  headline: string;
  detail: string;
  /** Dollars saved vs the $760 paper fee, or null when not computable. */
  savingsVsPaper: number | null;
}

export type ScannerRiskId =
  | "trip_181_plus"
  | "credit_freeze"
  | "n648_flag"
  | "entry_90_day"
  | "income_unsure";

export interface ScannerRiskFlag {
  id: ScannerRiskId;
  headline: string;
  detail: string;
  /** Red-flag answers route to an attorney/DOJ, never to DIY. */
  routeToAttorney: boolean;
}

export interface ScannerResult {
  fee: ScannerFeeEstimate;
  /** Earliest legal N-400 filing date (YYYY-MM-DD) or null when not computable. */
  earliestFilingDate: string | null;
  earliestFilingNote: string | null;
  flags: ScannerRiskFlag[];
  /** Always present: the attorney / DOJ path. */
  attorneyOption: {
    headline: string;
    detail: string;
    reviewPrice: string;
    humanReviewPrice: string;
  };
  estimateLabel: string;
  notLegalAdvice: string;
  nextStep: string;
  proposedFeeRuleNote: string;
}

// ---------------------------------------------------------------------------
// Date helpers (UTC, calendar-day math — no timezone drift).
// ---------------------------------------------------------------------------

function parseDateIso(iso: string | null): Date | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (
    d.getUTCFullYear() !== Number(m[1]) ||
    d.getUTCMonth() !== Number(m[2]) - 1 ||
    d.getUTCDate() !== Number(m[3])
  ) {
    return null;
  }
  return d;
}

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addYears(d: Date, years: number): Date {
  const out = new Date(d.getTime());
  out.setUTCFullYear(out.getUTCFullYear() + years);
  return out;
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Earliest legal N-400 filing date (Phase 0 §9, VERIFIED).
 * 5-year path: greenCardSince + 5 years − 90 calendar days.
 * 3-year path: MAX(greenCardSince + 3 years − 90 days, marriageDate + 3 years)
 * — the marriage-trap rule: you cannot file 90 days before the 3-year
 * marriage anniversary, only 90 days before the 3-year green-card
 * anniversary. Returns null when the dates needed are missing/invalid.
 */
export function earliestFilingDate(args: {
  greenCardSince: string | null;
  pathway: "five_year" | "three_year" | null;
  marriageDate: string | null;
}): string | null {
  const gc = parseDateIso(args.greenCardSince);
  if (!gc || !args.pathway) return null;
  if (args.pathway === "five_year") {
    return toIso(addDays(addYears(gc, 5), -90));
  }
  const marriage = parseDateIso(args.marriageDate);
  if (!marriage) return null;
  const byGreenCard = addDays(addYears(gc, 3), -90);
  const byMarriage = addYears(marriage, 3);
  return toIso(byGreenCard.getTime() >= byMarriage.getTime() ? byGreenCard : byMarriage);
}

/**
 * Fee-tier estimate (Phase 0 §1 + §12, VERIFIED). Uses the exact income
 * when given (150% / 400% lines from the verified 2026 FPG table);
 * otherwise falls back to the visitor's own Yes/No/Not-sure answer.
 * I-90 has no fee tier in this scanner — the N-400 figures do not apply.
 */
export function estimateFeeTier(a: ScannerAnswers): ScannerFeeEstimate {
  if (a.applicationType === "i90") {
    return {
      tier: "unknown",
      estimatedFeeOnline: null,
      estimatedFeePaper: null,
      headline: "No USCIS fee estimate for Form I-90 in this scanner.",
      detail:
        "This scanner estimates N-400 fees only. Confirm the current I-90 fee at uscis.gov/fees before you pay.",
      savingsVsPaper: null,
    };
  }
  const threshold150 = fpgThreshold(a.householdSize, a.region, 150);
  const threshold400 = fpgThreshold(a.householdSize, a.region, 400);
  const income = a.annualHouseholdIncome;
  const below150 =
    income !== null ? income <= threshold150 : a.meansTestedBenefit === "yes";
  const below400 =
    income !== null ? income <= threshold400 : a.incomeBelow400Fpg === "yes";

  if (a.meansTestedBenefit === "yes" || (income !== null && income <= threshold150)) {
    return {
      tier: "fee_waiver_i912",
      estimatedFeeOnline: 0,
      estimatedFeePaper: 0,
      headline: "ESTIMATE: $0 USCIS fee — you may be able to ask for a full fee waiver (Form I-912).",
      detail:
        `You said someone in the household receives a means-tested benefit${income !== null ? `, or your household income is at or below 150% of the Federal Poverty Guidelines ($${threshold150.toLocaleString("en-US")} for a household of ${a.householdSize})` : ""}. ` +
        "A waiver is requested on paper Form I-912 with proof — it cannot be filed online. Only USCIS decides.",
      savingsVsPaper: 760,
    };
  }
  if (below400) {
    return {
      tier: "reduced_fee_380",
      estimatedFeeOnline: 380,
      estimatedFeePaper: 380,
      headline: "ESTIMATE: $380 USCIS fee — you may be able to ask for the reduced N-400 fee.",
      detail:
        `Your household income appears to be at or below 400% of the Federal Poverty Guidelines ($${threshold400.toLocaleString("en-US")} for a household of ${a.householdSize}). ` +
        "The reduced fee is requested in Part 10 of a paper Form N-400, with income documentation. It cannot be filed online. Only USCIS decides.",
      savingsVsPaper: 380,
    };
  }
  if (a.incomeBelow400Fpg === "not_sure" && income === null) {
    return {
      tier: "standard",
      estimatedFeeOnline: 710,
      estimatedFeePaper: 760,
      headline: "ESTIMATE: $710 online / $760 paper — and check the income lines, you may pay less.",
      detail:
        `You were not sure about your income. For a household of ${a.householdSize}, the 150% line is $${threshold150.toLocaleString("en-US")} and the 400% line is $${threshold400.toLocaleString("en-US")}. ` +
        "If your income is at or below one of those lines, ask about a fee waiver ($0) or the reduced fee ($380) before you pay the full fee.",
      savingsVsPaper: 0,
    };
  }
  return {
    tier: "standard",
    estimatedFeeOnline: 710,
    estimatedFeePaper: 760,
    headline: "ESTIMATE: $710 online / $760 paper USCIS fee.",
    detail:
      "Based on your answers, the standard N-400 fee applies. Filing online costs $50 less than paper. Reduced-fee and fee-waiver requests must be filed on paper.",
    savingsVsPaper: 0,
  };
}

/**
 * Risk flags (Phase 0 §§5, 6, 7, 10 — VERIFIED / CORRECTED wording).
 * Every flag is a "check this before you file" note, never a decision.
 */
export function scannerRiskFlags(a: ScannerAnswers, todayIso: string): ScannerRiskFlag[] {
  const flags: ScannerRiskFlag[] = [];
  if (a.trip181PlusDays === "yes") {
    flags.push({
      id: "trip_181_plus",
      headline: "Trip of 6+ months (181+ days): continuous residence needs a closer look.",
      detail:
        "USCIS presumes a single absence of more than 6 months (more than 180 days) breaks continuous residence. " +
        "That presumption can be answered with evidence — tax transcripts, lease or mortgage statements, pay statements, " +
        "bank statements showing regular transactions, car registration and insurance, and passport entry/exit stamps. " +
        "Have a document preparer or an attorney review your travel history before you file.",
      routeToAttorney: true,
    });
  }
  if (a.creditFreeze === "yes" || a.creditFreeze === "not_sure") {
    flags.push({
      id: "credit_freeze",
      headline: "Credit freeze: check it before filing an I-864.",
      detail:
        "The current Form I-864 (edition 08/24/26) authorises USCIS to request information from consumer reporting " +
        "agencies. If the sponsor has a credit or security freeze, USCIS may not be able to access what it needs and " +
        "review can be delayed — respond promptly to any USCIS request to release the freeze. " +
        (a.creditFreeze === "not_sure"
          ? "You were not sure — check your freeze status with Equifax, Experian and TransUnion."
          : "Consider lifting the freeze temporarily before filing, and keep proof of the freeze status."),
      routeToAttorney: false,
    });
  }
  if (a.medicalCondition === "yes") {
    flags.push({
      id: "n648_flag",
      headline: "Medical, cognitive or vision condition: the N-648 guide below is unlocked.",
      detail:
        "A condition that prevents learning or demonstrating English or civics may be covered by a medical disability " +
        "exception (Form N-648), and interview accommodations can be requested in Part 3 of Form N-400. " +
        "Illiteracy alone is not a qualifying reason. Read the N-648 Doctor Guide in your result below.",
      routeToAttorney: false,
    });
  }
  const entry = parseDateIso(a.lastEntryDate);
  const today = parseDateIso(todayIso);
  if (
    a.applicationType === "i130_i485" &&
    entry &&
    today &&
    (a.entryType === "b1_b2" || a.entryType === "esta")
  ) {
    const daysSinceEntry = Math.floor((today.getTime() - entry.getTime()) / (24 * 60 * 60 * 1000));
    if (daysSinceEntry >= 0 && daysSinceEntry < 90) {
      flags.push({
        id: "entry_90_day",
        headline: `Timing alert: you entered ${daysSinceEntry} day(s) ago on a ${a.entryType === "esta" ? "ESTA" : "B-1/B-2 visitor"} entry.`,
        detail:
          "Under State Department guidance (9 FAM 302.9-4(B)(3)(g)), conduct inconsistent with a visitor entry within " +
          "90 days of entry — such as marrying and settling in the U.S. — may give a consular officer a rebuttable " +
          "presumption of misrepresentation. USCIS is not bound by that guidance and decides on all the evidence, " +
          "and filing alone does not trigger the presumption — but the timing matters. " +
          "Do not file on this timing without an attorney or DOJ-accredited representative reviewing it first.",
        routeToAttorney: true,
      });
    }
  }
  if (a.incomeBelow400Fpg === "not_sure" && a.annualHouseholdIncome === null) {
    flags.push({
      id: "income_unsure",
      headline: "Income not confirmed: the fee estimate above may be too high.",
      detail:
        "You were not sure whether your household income is below 400% of the Federal Poverty Guidelines. " +
        "Check the 150% and 400% lines for your household size before you pay — a waiver ($0) or reduced fee ($380) may apply.",
      routeToAttorney: false,
    });
  }
  return flags;
}

/** Full scanner run: fee estimate + earliest filing date + flags + attorney option. */
export function runScanner(a: ScannerAnswers, todayIso: string): ScannerResult {
  const fee = estimateFeeTier(a);
  const earliest =
    a.applicationType === "n400"
      ? earliestFilingDate({
          greenCardSince: a.greenCardSince,
          pathway: a.pathway,
          marriageDate: a.marriageDate,
        })
      : null;
  return {
    fee,
    earliestFilingDate: earliest,
    earliestFilingNote:
      earliest === null
        ? a.applicationType === "n400"
          ? "Enter your green-card date (and marriage date for the 3-year path) to see the earliest legal filing date — filing even one day early risks rejection."
          : null
        : "You may file Form N-400 up to 90 days before you complete the continuous-residence requirement. This date is an ESTIMATE — confirm it with a document preparer before you file.",
    flags: scannerRiskFlags(a, todayIso),
    attorneyOption: {
      headline: "Want a professional to check this instead?",
      detail:
        "A licensed immigration attorney or DOJ-accredited representative can review your answers and your packet before anything is filed. " +
        "Red-flag results above should always go to an attorney or DOJ representative, never to a do-it-yourself filing.",
      reviewPrice: "Review $150",
      humanReviewPrice: "Human check included in Review",
    },
    estimateLabel: SCANNER_ESTIMATE_LABEL,
    notLegalAdvice: SCANNER_NOT_LEGAL_ADVICE,
    nextStep: SCANNER_NEXT_STEP,
    proposedFeeRuleNote: SCANNER_PROPOSED_FEE_RULE_NOTE,
  };
}

/** Plain-text result email body (SES). No identifiers, no income figure — categories only. */
export function scannerResultEmailText(args: {
  firstName: string;
  result: ScannerResult;
  applicationLabel: string;
}): string {
  const lines: string[] = [];
  lines.push(`Hi ${args.firstName},`);
  lines.push("");
  lines.push(`Here is your USCIS Readiness & Savings Report (ESTIMATE) for ${args.applicationLabel}:`);
  lines.push("");
  lines.push(`Estimated USCIS fee: ${args.result.fee.headline}`);
  lines.push(args.result.fee.detail);
  lines.push("");
  if (args.result.earliestFilingDate) {
    lines.push(`Earliest legal filing date (ESTIMATE): ${args.result.earliestFilingDate}`);
    lines.push(args.result.earliestFilingNote ?? "");
    lines.push("");
  }
  if (args.result.flags.length > 0) {
    lines.push(`Flags to check before you file (${args.result.flags.length}):`);
    for (const f of args.result.flags) lines.push(`- ${f.headline}`);
    lines.push("");
  } else {
    lines.push("No risk flags came up in your answers.");
    lines.push("");
  }
  lines.push(args.result.attorneyOption.headline);
  lines.push(`${args.result.attorneyOption.detail} (${args.result.attorneyOption.reviewPrice} / ${args.result.attorneyOption.humanReviewPrice}).`);
  lines.push("");
  lines.push(args.result.nextStep);
  lines.push("");
  lines.push("This is general information, not legal advice, and it does not decide whether you are eligible for any benefit. Only USCIS decides a fee waiver or reduced fee.");
  lines.push("Confirm the current USCIS fee at uscis.gov/fees before you pay.");
  lines.push("");
  lines.push("Immigration with NIPTEI — (772) 971-6129");
  return lines.join("\n");
}
