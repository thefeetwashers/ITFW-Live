// USCIS Filing Guides — the USCIS-question pattern for every form in
// the platform catalog (Dec 4, 2026).
//
// PATTERN (documented in portal/docs/uscis-filing-guides-2026-12-04.md):
//   USCIS source page (uscis.gov/<form>) -> plain-English questions
//   -> this registry -> the Filing Guide tool
//   (/free-tools/filing-guide/[form]) -> the Dynamic Intake Engine
//   (I-589 first; other forms follow the same pattern).
//
// HONESTY RULES (do not weaken):
//   * Every "full" guide was verified against its uscis.gov page on
//     Dec 4, 2026 (edition date, filing methods, where-to-file
//     destination, the questions the form's instructions actually
//     ask). "partial" guides are built from the platform's own
//     verified facts only — the USCIS page could not be loaded
//     (access blocked) and the guide says so. "pending" guides have
//     NO questions at all — they name the form, link to uscis.gov,
//     and say the guide is not built yet. A form is never silently
//     dropped: the registry covers all 105 catalog codes.
//   * Where-to-file is a DESTINATION (lockbox / service center /
//     online account / "filed with Form X") plus the uscis.gov link.
//     NO street address and NO P.O. Box is ever written here — the
//     official address lives on the USCIS page linked below each
//     guide. Never mail to an address from memory.
//   * USCIS government fees are stated ONLY where verified on
//     Dec 4, 2026 (see feeNote). Everywhere else the guide says to
//     confirm the fee on the USCIS Fee Schedule (Form G-1055).
//     Service (preparation) fees are never stated here.
//   * No processing time, approval date, or promised date appears
//     anywhere in this file. The only ranges are the ones USCIS
//     itself states (e.g. the 1-year asylum deadline, the 90-day
//     joint-filing window, the 180-day labor-certification validity).
//   * Language: English first. Spanish and Haitian Creole where the
//     platform has locked translations; other languages show English
//     with a "translation in progress" note — no translation is
//     ever made up (see TRANSLATION_NOTE).
//   * The unlock rule governs every guide: a client can always file
//     their own forms; a preparer gives clerical help only; G-28
//     stays attorney / DOJ-accredited representative only.

import { CATALOG_FORM_CODES } from "./catalogAudit";

export type FilingGuideStatus = "full" | "partial" | "pending";

export type FilingGuideQuestionKind = "yes_no" | "text" | "select" | "date";

export interface FilingGuideQuestion {
  id: string;
  /** Plain-English question, in the client's own words. */
  text: string;
  kind: FilingGuideQuestionKind;
  required: boolean;
  options?: string[];
  /** Plain-English help shown under the question. */
  help?: string;
  /** A warning shown with the question (deadline, rejection risk). */
  warning?: string;
}

export interface FilingGuide {
  formCode: string;
  title: string;
  status: FilingGuideStatus;
  /** Official USCIS page for this form. */
  uscisUrl: string;
  /** Verified edition date (mm/dd/yy) or null when not verified. */
  edition: string | null;
  filingMethods: ("online" | "paper")[];
  /** Where-to-file DESTINATION + how to find the exact address.
   *  Never a street address or P.O. Box. */
  whereToFile: string;
  questions: FilingGuideQuestion[];
  /** The unlock rule for this form type. */
  unlockNote: string;
  warnings: string[];
  /** Verified USCIS government fee, or null (confirm on the Fee
   *  Schedule). Never a service fee. */
  feeNote: string | null;
  /** Where this guide's facts came from, and when. */
  sourceNote: string;
  /** Date the USCIS page was verified (YYYY-MM-DD) or null. */
  verifiedDate: string | null;
}

export const TRANSLATION_NOTE =
  "English first. Spanish and Haitian Creole where the platform has locked translations; other languages show English with a \"translation in progress\" note — no translation is ever made up.";

export const UNLOCK_STANDARD =
  "You can always file your own forms. A preparer gives clerical help only — this is not legal advice, and nothing here guarantees an outcome. For a complex case, talk to a licensed attorney or a DOJ-accredited representative.";

export const UNLOCK_RED_FLAG =
  "This is a red-flag case type. An attorney can protect you — a wrong answer or a missed deadline can hurt your case. We strongly recommend talking to a licensed attorney or a DOJ-accredited representative before you file. This is a warning, not a lock: you can still choose DIY, a preparer, or an attorney.";

export const UNLOCK_G28 =
  "Form G-28 is for attorneys and DOJ-accredited representatives only. A document preparer cannot sign a G-28.";

export const FEE_CONFIRM_NOTE =
  "Confirm the current USCIS fee on the USCIS Fee Schedule (Form G-1055) before you pay — government fees change.";

const VERIFIED = "Verified against uscis.gov on Dec 4, 2026.";
const BLOCKED =
  "Built from the platform's verified facts only — the USCIS page could not be loaded on Dec 4, 2026 (access blocked). Verify every answer on the USCIS page linked below before filing.";
const PENDING_NOTE =
  "Guide pending — not yet verified against uscis.gov. Do not file from this page; use the USCIS page linked below.";

// ---------------------------------------------------------------------------
// FULL GUIDES — verified against uscis.gov on Dec 4, 2026.
// ---------------------------------------------------------------------------

const FULL_GUIDES: FilingGuide[] = [
  {
    formCode: "I-589",
    title: "Application for Asylum and for Withholding of Removal",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-589",
    edition: "07/28/26",
    filingMethods: ["paper"],
    whereToFile:
      "By mail to the USCIS lockbox for your state — Dallas lockbox if you live in Florida, Georgia, Maryland, New Jersey, Pennsylvania, or Texas; Chicago lockbox for all other states. Nunc Pro Tunc cases go to the Asylum Intake Unit; final-action cases (already decided by USCIS or the immigration court) go to the lockbox. Check the exact address on the USCIS page linked below — never mail to an address from memory. You can also use the USCIS Filing Instructions Tool linked on that page to check where to file.",
    questions: [
      {
        id: "i589-proceedings",
        text: "Are you currently in removal proceedings before an immigration judge?",
        kind: "yes_no",
        required: true,
        help: "If yes, you usually file with the immigration court (EOIR), not USCIS — call the EOIR hotline at 800-898-7180 to check where your case is. Exception: unaccompanied children file with USCIS even in proceedings.",
      },
      {
        id: "i589-uac",
        text: "Are you an unaccompanied alien child (under 18, arrived without a parent or guardian)?",
        kind: "yes_no",
        required: false,
        help: "A child who arrived without a parent or guardian files with USCIS even if in proceedings.",
      },
      {
        id: "i589-ms-l",
        text: "Are you a member of the Ms. L. settlement class?",
        kind: "yes_no",
        required: false,
        help: "If yes, file by mail and write \"Ms. L Settlement Class Member\" on the first page of your application.",
      },
      {
        id: "i589-final-action",
        text: "Was your asylum case already decided by USCIS or the immigration court (a final-action case)?",
        kind: "yes_no",
        required: false,
        help: "Final-action cases file by mail to the lockbox — postmarked on or after Oct 15, 2026.",
      },
      {
        id: "i589-state",
        text: "What state do you live in?",
        kind: "select",
        required: true,
        options: [
          "Florida",
          "Georgia",
          "Maryland",
          "New Jersey",
          "Pennsylvania",
          "Texas",
          "Another state",
        ],
        help: "Florida, Georgia, Maryland, New Jersey, Pennsylvania, and Texas file to the Dallas lockbox; all other states to the Chicago lockbox.",
      },
      {
        id: "i589-last-arrival",
        text: "When did you last arrive in the United States?",
        kind: "date",
        required: true,
        warning:
          "Asylum generally must be filed within 1 year of your last arrival. If the year has passed, talk to an attorney before you file — there are narrow exceptions for changed or extraordinary circumstances.",
      },
      {
        id: "i589-filed-before",
        text: "Have you filed Form I-589 before?",
        kind: "yes_no",
        required: false,
      },
      {
        id: "i589-a-number",
        text: "Do you have an A-Number (Alien Registration Number)?",
        kind: "yes_no",
        required: false,
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "Asylum generally must be filed within 1 year of your last arrival in the United States (INA 208(a)(2)(B)). If the year has passed, get an attorney before you file.",
      "A preparer gives clerical help only. Asylum is a red-flag case type — an attorney or DOJ-accredited representative is strongly recommended.",
    ],
    feeNote:
      "$100 filing fee + $105 per year Asylum Application Fee while the case is pending. H.R. 1 fees were paused Feb 5, 2026 — confirm the current fee on the USCIS Fee Schedule.",
    sourceNote:
      VERIFIED +
      " Source: uscis.gov Form I-589 page + Form I-589 Filing Instructions Tool.",
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-130",
    title: "Petition for Alien Relative",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-130",
    edition: "04/01/24",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail to the Chicago or Phoenix lockbox — the Direct Filing Addresses page (linked from the USCIS page below) shows which one for your case.",
    questions: [
      {
        id: "i130-beneficiary",
        text: "Who are you petitioning for?",
        kind: "select",
        required: true,
        options: [
          "Spouse",
          "Unmarried child under 21",
          "Unmarried son or daughter 21 or older",
          "Married son or daughter",
          "Parent",
          "Sibling",
        ],
      },
      {
        id: "i130-petitioner-status",
        text: "Are you a U.S. citizen or a lawful permanent resident?",
        kind: "select",
        required: true,
        options: ["U.S. citizen", "Lawful permanent resident"],
      },
      {
        id: "i130-beneficiary-location",
        text: "Is the person you are petitioning for inside the United States or outside?",
        kind: "select",
        required: true,
        options: ["Inside the United States", "Outside the United States"],
        help: "Inside the United States, adjustment of status may follow. Outside, the case goes through consular processing at the National Visa Center (NVC).",
      },
      {
        id: "i130-part4",
        text: "Part 4 of the form — Question 61 or Question 62: which ONE did you answer?",
        kind: "select",
        required: true,
        options: ["Question 61", "Question 62"],
        help: "Answer only one of the two — answering both can delay the petition.",
      },
      {
        id: "i130-proof-status",
        text: "Do you have proof of your U.S. citizenship or permanent residence?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i130-proof-relationship",
        text: "Do you have proof of the family relationship (birth certificate, marriage certificate)?",
        kind: "yes_no",
        required: true,
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-485",
    title: "Application to Register Permanent Residence or Adjust Status",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-485",
    edition: "09/18/26",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail — the mailing address depends on your eligibility category. Use the Direct Filing Addresses for Form I-485 page linked below. This platform previously described Form I-485 as paper-only; USCIS accepts it online or by mail.",
    questions: [
      {
        id: "i485-category",
        text: "What is your eligibility category?",
        kind: "select",
        required: true,
        options: [
          "Family-based (relative petition approved)",
          "Asylum",
          "Refugee",
          "Employment-based",
          "Other",
        ],
      },
      {
        id: "i485-visa-available",
        text: "Is a visa immediately available for your category?",
        kind: "yes_no",
        required: true,
        help: "Check the Visa Bulletin — a visa must be immediately available or USCIS will reject the application. Ask your preparer or attorney if you are not sure.",
      },
      {
        id: "i485-i693",
        text: "Are you filing Form I-693 (medical exam) with this application?",
        kind: "yes_no",
        required: true,
        warning:
          "You must submit Form I-693 with Form I-485 or USCIS may reject your application.",
      },
      {
        id: "i485-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
        help: "USCIS accepts Form I-485 online or by mail. The mailing address depends on your category — use the Direct Filing Addresses page linked below, never an address from memory.",
      },
      {
        id: "i485-with-i765-i131",
        text: "Are you filing Form I-765 (work permit) and/or Form I-131 (travel document) with this application?",
        kind: "yes_no",
        required: false,
      },
      {
        id: "i485-supplement-j",
        text: "Do you need a Supplement J (job offer confirmation)?",
        kind: "yes_no",
        required: false,
        help: "Only for certain employment-based categories.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Form I-693 (medical exam) must be filed with Form I-485 — otherwise USCIS may reject the application.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-765",
    title: "Application for Employment Authorization",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-765",
    edition: "08/21/25",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail — the mailing address depends on your eligibility category. Use the Direct Filing Addresses page linked below.",
    questions: [
      {
        id: "i765-category",
        text: "What is your eligibility category?",
        kind: "select",
        required: true,
        options: [
          "(c)(8) — asylum applicant",
          "(c)(9) — adjustment of status applicant",
          "(c)(3) — student (OPT)",
          "(a)(12) — Temporary Protected Status",
          "Other",
        ],
      },
      {
        id: "i765-c8-wait",
        text: "If you are a (c)(8) asylum applicant — has it been at least 150 days since you filed your asylum application?",
        kind: "yes_no",
        required: false,
        help: "You cannot file for a work permit until 150 days after filing asylum, and USCIS cannot grant it until 180 days.",
      },
      {
        id: "i765-with-i485",
        text: "Are you filing with Form I-485?",
        kind: "yes_no",
        required: false,
        help: "(c)(9) applicants file with their adjustment application.",
      },
      {
        id: "i765-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
        help: "The mailing address depends on your category — use the Direct Filing Addresses page linked below.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "The 09/15/26 edition of Form I-765 is NOT accepted — use the 08/21/25 edition.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-131",
    title: "Application for Travel Document (Advance Parole / Re-entry Permit)",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-131",
    edition: "04/22/26",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account (only for the Part 1 categories USCIS lists as eligible), or by mail — the mailing address is on the Direct Filing Addresses page linked below.",
    questions: [
      {
        id: "i131-document",
        text: "Which travel document do you need?",
        kind: "select",
        required: true,
        options: [
          "Advance Parole Document",
          "Re-entry Permit",
          "Refugee Travel Document",
          "Emergency Advance Parole",
        ],
      },
      {
        id: "i131-status",
        text: "What is your current status?",
        kind: "select",
        required: true,
        options: [
          "Adjustment of status pending (I-485)",
          "Temporary Protected Status (TPS)",
          "Asylum applicant (pending)",
          "Lawful permanent resident",
          "Other",
        ],
      },
      {
        id: "i131-travel-before-approval",
        text: "Do you plan to travel before your Advance Parole is approved?",
        kind: "yes_no",
        required: true,
        warning:
          "Do not travel outside the United States before Advance Parole is approved unless an attorney tells you it is safe — travelling without it can end your pending case. If you have more than 180 days of unlawful presence, leaving — even with Advance Parole — can make you inadmissible. Talk to an attorney first.",
      },
      {
        id: "i131-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
        help: "Online filing is available for some categories only — it depends on which box you check in Part 1. Check the USCIS page linked below.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Only the 04/22/26 edition is accepted from Dec 21, 2026.",
      "Departure with Advance Parole after more than 180 days of unlawful presence can make you inadmissible (Delcarmen-Lara). Talk to an attorney before you travel.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "N-400",
    title: "Application for Naturalization",
    status: "full",
    uscisUrl: "https://www.uscis.gov/n-400",
    edition: "01/20/25",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail to the lockbox for your state. Reduced-fee and fee-waiver applications must be filed on paper — online filing is not available for them.",
    questions: [
      {
        id: "n400-years-lpr",
        text: "How long have you been a lawful permanent resident?",
        kind: "text",
        required: true,
        help: "Most people file after 5 years (3 years if married to a U.S. citizen). You can file up to 90 days before you complete the required continuous residence.",
      },
      {
        id: "n400-long-trips",
        text: "Have you been outside the United States for more than 6 months at a time?",
        kind: "yes_no",
        required: true,
        help: "Long trips can break continuous residence — tell your preparer or attorney.",
      },
      {
        id: "n400-reduced-fee",
        text: "Are you asking for a reduced fee or a fee waiver?",
        kind: "yes_no",
        required: false,
        help: "Reduced fee ($380) and fee waiver ($0) applications must be filed on paper — online filing is not available for them.",
      },
      {
        id: "n400-disability",
        text: "Do you need an exception to the English or civics test because of a disability?",
        kind: "yes_no",
        required: false,
        help: "If yes, Form N-648 (medical certification) is filed with your application.",
      },
      {
        id: "n400-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [],
    feeNote:
      "$760 paper / $710 online / $380 reduced fee / $0 with an approved fee waiver.",
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-90",
    title: "Application to Replace Permanent Resident Card",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-90",
    edition: "01/20/25",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail to the Phoenix lockbox.",
    questions: [
      {
        id: "i90-reason",
        text: "Why do you need a new card?",
        kind: "select",
        required: true,
        options: [
          "My card is expiring (or has expired)",
          "My card was lost",
          "My card was stolen",
          "My card was damaged",
          "My card has incorrect information",
          "I never received my card",
          "Other",
        ],
      },
      {
        id: "i90-conditional",
        text: "Are you a conditional resident?",
        kind: "yes_no",
        required: true,
        warning:
          "Conditional residents must file Form I-751, not Form I-90.",
      },
      {
        id: "i90-expiry",
        text: "When does (or did) your current card expire?",
        kind: "date",
        required: false,
      },
      {
        id: "i90-police-report",
        text: "If the card was stolen, do you have a police report?",
        kind: "yes_no",
        required: false,
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: ["Never file Form I-90 if you are a conditional resident — file Form I-751."],
    feeNote:
      "$415–$465 depending on how you file — confirm the exact fee on the USCIS Fee Schedule.",
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-751",
    title: "Petition to Remove Conditions on Residence",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-751",
    edition: "04/01/24",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail — the mailing address is on the Direct Filing Addresses page linked below. This platform previously described Form I-751 as paper-only; USCIS accepts it online or by mail.",
    questions: [
      {
        id: "i751-joint-or-waiver",
        text: "Are you filing jointly with your spouse, or asking for a waiver of the joint-filing requirement?",
        kind: "select",
        required: true,
        options: [
          "Jointly with my spouse",
          "Waiver — my spouse died",
          "Waiver — divorce",
          "Waiver — battery or extreme cruelty",
          "Waiver — extreme hardship",
        ],
      },
      {
        id: "i751-expiry",
        text: "When does your conditional green card expire?",
        kind: "date",
        required: true,
        help: "A joint petition is filed in the 90 days before the card expires.",
      },
      {
        id: "i751-proof-marriage",
        text: "Do you have evidence your marriage was real (joint bank accounts, lease, photos, children)?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i751-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
        help: "USCIS accepts Form I-751 online or by mail.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [],
    feeNote: "$750.",
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-821",
    title: "Application for Temporary Protected Status",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-821",
    edition: "01/20/25",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account (available for all eligible TPS applicants), or by mail — the paper address is on the TPS page for your country.",
    questions: [
      {
        id: "i821-designated",
        text: "Is your country currently designated for TPS?",
        kind: "yes_no",
        required: true,
        help: "TPS is only for countries the government has designated — check the TPS page for your country on uscis.gov.",
      },
      {
        id: "i821-first-or-renewal",
        text: "Are you registering for the first time or re-registering?",
        kind: "select",
        required: true,
        options: ["First time", "Re-registering"],
      },
      {
        id: "i821-continuous-presence",
        text: "Have you been continuously present in the United States since the date in the Federal Register notice for your country?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i821-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
        help: "Online filing is available for all eligible TPS applicants. The paper address is on your country's TPS page.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [],
    feeNote: "$520 + $30 biometrics.",
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-864",
    title: "Affidavit of Support Under Section 213A of the INA",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-864",
    edition: "08/24/26",
    filingMethods: ["paper"],
    whereToFile:
      "Filed together with Form I-485 (adjustment of status) or with the DS-260 at NVC (consular processing) — never on its own. If the sponsored person files Form I-485 online, upload Form I-864 as evidence with the application.",
    questions: [
      {
        id: "i864-petitioning-sponsor",
        text: "Are you the petitioning sponsor?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i864-income",
        text: "Does your household income meet 125% of the Federal Poverty Guidelines (100% for active-duty military)?",
        kind: "yes_no",
        required: true,
        help: "Use the sponsor qualifier tool to check — /free-tools/sponsor-income.",
      },
      {
        id: "i864-joint-or-household",
        text: "Do you need a joint sponsor or a household member (Form I-864A)?",
        kind: "select",
        required: false,
        options: ["No", "Joint sponsor", "Household member (Form I-864A)"],
      },
      {
        id: "i864-filed-with",
        text: "Are you filing this with Form I-485 or with the NVC (DS-260)?",
        kind: "select",
        required: true,
        options: ["With Form I-485", "With the NVC (DS-260)"],
      },
      {
        id: "i864-credit-freeze",
        text: "Do you have a credit or security freeze on your credit report?",
        kind: "yes_no",
        required: false,
        warning:
          "The form includes a privacy release that lets USCIS request your credit report. A freeze can delay the case — release it if USCIS asks.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Form I-864 is a legally binding contract — if the person you sponsor receives certain means-tested public benefits, you may have to repay the government.",
      "Only the 08/24/26 edition is accepted from Oct 1, 2026 (the 10/17/24 edition was accepted during a 30-day grace period).",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-539",
    title: "Application to Extend/Change Nonimmigrant Status",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-539",
    edition: "08/28/24",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail — the mailing address is on the Direct Filing Addresses for Form I-539 page linked below.",
    questions: [
      {
        id: "i539-current-status",
        text: "What is your current nonimmigrant status?",
        kind: "select",
        required: true,
        options: [
          "B-1/B-2 visitor",
          "F-1 student",
          "J-1 exchange visitor",
          "Other",
        ],
      },
      {
        id: "i539-extend-or-change",
        text: "Are you asking to extend your stay or change to a different status?",
        kind: "select",
        required: true,
        options: ["Extend my stay", "Change to a different status"],
      },
      {
        id: "i539-expires-soon",
        text: "Does your current stay expire within 45 days?",
        kind: "yes_no",
        required: true,
        warning:
          "File at least 45 days before your stay expires. Filing late is excused only for extraordinary circumstances.",
      },
      {
        id: "i539-wrong-form",
        text: "Is your status E-1, E-2, E-3, H, L, O, P, Q, R, or TN?",
        kind: "yes_no",
        required: true,
        warning:
          "Do NOT file Form I-539 for those statuses — use Form I-129 instead. Filing the wrong form means rejection or denial with no refund.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "The 09/15/26 edition of Form I-539 is NOT accepted — use the 08/28/24 edition.",
      "You cannot extend or change from C, D, K-1, K-2, S, TWOV, WT, or WB status. J-1 and M-1 have restrictions — check the USCIS page linked below.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-601A",
    title: "Application for Provisional Unlawful Presence Waiver",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-601a",
    edition: "01/20/25",
    filingMethods: ["paper"],
    whereToFile:
      "By mail to the Chicago lockbox. Check the exact address on the USCIS page linked below — never mail to an address from memory.",
    questions: [
      {
        id: "i601a-approved-petition",
        text: "Are you the beneficiary of an approved immigrant visa petition (Form I-130, I-140, or I-360) or a Diversity Visa selectee?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i601a-iv-receipt-paid",
        text: "Is your Department of State immigrant visa fee receipt marked PAID?",
        kind: "yes_no",
        required: true,
        warning:
          "The receipt must show PAID in full — \"In Process\" is not enough and will delay or reject the case.",
      },
      {
        id: "i601a-qualifying-relative",
        text: "Who is your qualifying relative?",
        kind: "select",
        required: true,
        options: [
          "U.S. citizen spouse",
          "U.S. citizen parent",
          "Lawful permanent resident spouse",
          "Lawful permanent resident parent",
        ],
      },
      {
        id: "i601a-extreme-hardship",
        text: "Can you show extreme hardship to your qualifying relative if you cannot return?",
        kind: "yes_no",
        required: true,
        help: "Extreme hardship is more than sadness at separation — medical, financial, educational, and country-conditions evidence all count. An attorney should review this.",
      },
      {
        id: "i601a-in-us",
        text: "Are you currently in the United States?",
        kind: "yes_no",
        required: true,
        help: "The provisional waiver is filed BEFORE you leave for your consular interview — you must be in the United States to file it.",
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "A preparer gives clerical help only. Waivers are red-flag case types — an attorney or DOJ-accredited representative is strongly recommended.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-601",
    title: "Application for Waiver of Grounds of Inadmissibility",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-601",
    edition: "01/20/25",
    filingMethods: ["paper"],
    whereToFile:
      "By mail — the address depends on the benefit you are seeking. Use the Direct Filing Addresses page linked below.",
    questions: [
      {
        id: "i601-ground",
        text: "Which ground of inadmissibility are you asking USCIS to waive?",
        kind: "select",
        required: true,
        options: [
          "Unlawful presence",
          "Fraud or misrepresentation",
          "Criminal grounds",
          "Health-related",
          "Other",
        ],
      },
      {
        id: "i601-qualifying-relative",
        text: "Who is your qualifying relative?",
        kind: "select",
        required: true,
        options: [
          "U.S. citizen spouse, parent, son, or daughter",
          "Lawful permanent resident spouse, parent, son, or daughter",
          "VAWA self-petitioner",
        ],
      },
      {
        id: "i601-extreme-hardship",
        text: "Can you show extreme hardship to your qualifying relative?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i601-benefit",
        text: "Are you filing with an adjustment application, an immigrant visa, or another benefit?",
        kind: "select",
        required: true,
        options: [
          "Adjustment of status",
          "Immigrant visa",
          "Another benefit",
        ],
        help: "Where you file depends on the benefit you are seeking — use the Direct Filing Addresses page linked below.",
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "You must submit all 11 pages of the form.",
      "A fee waiver is accepted only for VAWA self-petitioners, T visa applicants, battered spouses or children, TPS applicants, Special Immigrant Juveniles, and others not subject to a public-charge determination.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-212",
    title: "Application for Permission to Reapply for Admission into the United States After Deportation or Removal",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-212",
    edition: "01/20/25",
    filingMethods: ["paper"],
    whereToFile:
      "By mail — use the Direct Filing Addresses for Form I-212 page linked below. Nonimmigrant admission at a port of entry or consulate goes to CBP (e-SAFE), not USCIS. If you are in removal proceedings, follow the special filing instructions the immigration court gave you.",
    questions: [
      {
        id: "i212-removed",
        text: "Were you removed or deported from the United States?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i212-ground",
        text: "Are you inadmissible under INA 212(a)(9)(A) or (C)?",
        kind: "yes_no",
        required: true,
        help: "(A) is a prior removal; (C) is re-entering without permission after a removal or after more than 1 year of unlawful presence. If you are not sure, ask an attorney.",
      },
      {
        id: "i212-in-proceedings",
        text: "Are you in removal proceedings now?",
        kind: "yes_no",
        required: true,
        warning:
          "If yes, follow the special filing instructions the immigration court gave you — USCIS cannot decide an application that belongs to the court.",
      },
      {
        id: "i212-nonimmigrant-entry",
        text: "Are you asking to enter as a nonimmigrant at a port of entry or consulate?",
        kind: "yes_no",
        required: false,
        help: "Those applications go to CBP (e-SAFE), not USCIS.",
      },
      {
        id: "i212-removal-orders",
        text: "Do you have copies of every removal order and proceeding?",
        kind: "yes_no",
        required: true,
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "USCIS only adjudicates applications correctly filed with USCIS — it cannot adjudicate applications that must be filed with CBP or the immigration court (EOIR).",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-360",
    title: "Petition for Amerasian, Widow(er), or Special Immigrant",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-360",
    edition: "01/20/25",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online (certain petitions) or by mail — the mailing address depends on your category. The filing location changed on Dec 1, 2026 — use the Direct Filing Addresses for Form I-360 page linked below. Forms postmarked on or before Jan 4, 2027 to a prior address are still accepted.",
    questions: [
      {
        id: "i360-category",
        text: "Which category are you filing under?",
        kind: "select",
        required: true,
        options: [
          "VAWA self-petitioner",
          "Widow(er) of a U.S. citizen",
          "Special Immigrant Juvenile",
          "Religious worker",
          "Afghan or Iraqi special immigrant",
          "Amerasian",
          "Other special immigrant",
        ],
      },
      {
        id: "i360-widow-two-years",
        text: "If you are a widow(er) — did your spouse die less than 2 years ago?",
        kind: "yes_no",
        required: false,
        help: "You must file no later than 2 years after your spouse's death. Remarriage before you immigrate ends eligibility.",
      },
      {
        id: "i360-sij-under-21",
        text: "If you are a Special Immigrant Juvenile — are you under 21?",
        kind: "yes_no",
        required: false,
        warning:
          "The petition must be properly filed before your 21st birthday.",
      },
      {
        id: "i360-vawa-safe-address",
        text: "If you are a VAWA self-petitioner — do you need a safe address for mail about your case?",
        kind: "yes_no",
        required: false,
        help: "You can give an alternate safe address so mail about your case does not go to the abuser. You file a VAWA self-petition without the abuser's knowledge or consent.",
      },
      {
        id: "i360-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
        help: "The mailing address changed on Dec 1, 2026 — use the Direct Filing Addresses page linked below.",
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "VAWA self-petitioners file without the abuser's knowledge or consent. If you are in danger, get help first — the National Domestic Violence Hotline is 1-800-799-7233.",
    ],
    feeNote:
      "$0 for VAWA self-petitioners and Special Immigrant Juveniles; $515 for other categories.",
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-914",
    title: "Application for T Nonimmigrant Status",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-914",
    edition: "09/14/26",
    filingMethods: ["paper"],
    whereToFile:
      "By mail to the lockbox for your state — Elgin lockbox for northern states, Phoenix lockbox for southern states including Florida. See the state table on the USCIS page linked below — never mail to an address from memory.",
    questions: [
      {
        id: "i914-victim",
        text: "Are you a victim of a severe form of trafficking in persons?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i914-present",
        text: "Are you physically present in the United States, American Samoa, the Commonwealth of the Northern Mariana Islands, or at a port of entry because you were trafficked?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i914-cooperation",
        text: "Have you complied with reasonable requests from law enforcement, or were you under 18 or unable to cooperate because of trauma?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i914-hardship",
        text: "Would you suffer extreme hardship involving unusual and severe harm if removed?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i914-state",
        text: "What state do you live in?",
        kind: "select",
        required: true,
        options: [
          "Northern state (Elgin lockbox)",
          "Southern state, including Florida (Phoenix lockbox)",
          "Outside the United States",
        ],
        help: "The lockbox depends on your state — Elgin for northern states, Phoenix for southern states including Florida. See the USCIS page linked below.",
      },
      {
        id: "i914-family",
        text: "Are you filing for a family member (Supplement A)?",
        kind: "yes_no",
        required: false,
      },
      {
        id: "i914-i192",
        text: "Are you inadmissible and need Form I-192?",
        kind: "yes_no",
        required: false,
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "Only the 09/14/26 edition is accepted from Nov 27, 2026 (the 01/20/25 edition was also accepted until then).",
      "Include a signed personal statement and evidence you are or have been a victim of a severe form of trafficking.",
    ],
    feeNote: null,
    sourceNote:
      VERIFIED +
      " This verifies the 09/14/26 edition — the platform previously showed this edition as unverified.",
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-918",
    title: "Petition for U Nonimmigrant Status",
    status: "partial",
    uscisUrl: "https://www.uscis.gov/i-918",
    edition: null,
    filingMethods: ["paper"],
    whereToFile:
      "By mail — check the filing address on the USCIS page linked below (the page could not be loaded on Dec 4, 2026).",
    questions: [
      {
        id: "i918-victim",
        text: "Are you a victim of a qualifying crime?",
        kind: "yes_no",
        required: true,
        help: "U status is for victims of certain crimes who suffered substantial abuse.",
      },
      {
        id: "i918-supplement-b",
        text: "Do you have a law enforcement certification (Supplement B)?",
        kind: "yes_no",
        required: true,
        help: "A law enforcement agency must certify that you were helpful, are being helpful, or are likely to be helpful in the investigation or prosecution.",
      },
      {
        id: "i918-family",
        text: "Are you filing for a qualifying family member (Supplement A)?",
        kind: "yes_no",
        required: false,
      },
      {
        id: "i918-i192",
        text: "Are you inadmissible and need Form I-192?",
        kind: "yes_no",
        required: false,
      },
      {
        id: "i918-i765",
        text: "Do you need a work permit (Form I-765) with this petition?",
        kind: "yes_no",
        required: false,
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "This guide is partial — the USCIS page could not be loaded on Dec 4, 2026. Verify the edition date and filing address at uscis.gov/i-918 before filing.",
    ],
    feeNote: null,
    sourceNote: BLOCKED,
    verifiedDate: null,
  },
  {
    formCode: "I-821D",
    title: "Consideration of Deferred Action for Childhood Arrivals",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-821d",
    edition: "01/20/25",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail — the filing address is on the USCIS page linked below.",
    questions: [
      {
        id: "i821d-renewal-or-initial",
        text: "Are you renewing DACA or asking for the first time?",
        kind: "select",
        required: true,
        options: ["Renewal", "Initial request"],
        warning:
          "USCIS accepts initial requests but is NOT processing them at this time (court order, Jan 17, 2025). Renewals are processed.",
      },
      {
        id: "i821d-expiry",
        text: "When does your current DACA period expire?",
        kind: "date",
        required: false,
      },
      {
        id: "i821d-with-i765",
        text: "Are you filing Form I-765 and Form I-765WS with this request?",
        kind: "yes_no",
        required: true,
        warning:
          "You must file Form I-765 and the I-765WS worksheet with Form I-821D.",
      },
      {
        id: "i821d-replace-ead-only",
        text: "Are you filing only to replace a lost, stolen, or damaged work permit?",
        kind: "yes_no",
        required: false,
        warning:
          "Do NOT file Form I-821D for that — file Form I-765 alone (box 1.b). Filing I-821D for a replacement will be denied and the $85 fee is not refunded.",
      },
      {
        id: "i821d-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "There is NO fee waiver for DACA. Do not file Form I-912 for DACA.",
      "Current grants of DACA and related work permits remain valid until they expire, unless individually terminated.",
    ],
    feeNote: "$85.",
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "N-600",
    title: "Application for Certificate of Citizenship",
    status: "full",
    uscisUrl: "https://www.uscis.gov/n-600",
    edition: "01/20/25",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail to the Phoenix or Elgin lockbox depending on your state. Online filing is not available if you apply from outside the United States, request a fee waiver, or are a military member or veteran filing on your own behalf.",
    questions: [
      {
        id: "n600-how-citizen",
        text: "How did you become a U.S. citizen?",
        kind: "select",
        required: true,
        options: [
          "Born to a U.S. citizen parent",
          "Parent naturalized before I turned 18",
          "Adopted by a U.S. citizen",
          "Other",
        ],
      },
      {
        id: "n600-outside-us",
        text: "Are you applying from outside the United States?",
        kind: "yes_no",
        required: true,
        help: "You cannot file online from outside the United States — file by mail, and include 2 passport-style photos.",
      },
      {
        id: "n600-fee-waiver",
        text: "Are you asking for a fee waiver?",
        kind: "yes_no",
        required: false,
        help: "Fee-waiver applications must be filed by mail, not online.",
      },
      {
        id: "n600-state",
        text: "What state do you live in?",
        kind: "select",
        required: true,
        options: [
          "Western state (Phoenix lockbox)",
          "Eastern state, including Florida (Elgin lockbox)",
          "Outside the United States",
        ],
        help: "The lockbox depends on your state — Phoenix or Elgin. See the USCIS page linked below.",
      },
      {
        id: "n600-child-under-14",
        text: "Are you filing for a child under 14?",
        kind: "yes_no",
        required: false,
        help: "A parent or legal guardian signs Part 8 for a child under 14.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Part 1, Question 1 and Question 2: check only ONE box in each. Checking more than one box means USCIS rejects the form and returns it.",
      "No photographs are needed if you live in the United States — you will get an appointment at an application support center to take your photo.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-912",
    title: "Request for Fee Waiver",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-912",
    edition: "07/22/25",
    filingMethods: ["paper"],
    whereToFile:
      "Attached to the application or petition you are asking for a fee waiver for — mailed to that form's address, or uploaded as a PDF with certain online filings. Never file Form I-912 on its own, and never after USCIS has already received your application.",
    questions: [
      {
        id: "i912-for-form",
        text: "Which form are you asking for a fee waiver for?",
        kind: "select",
        required: true,
        options: [
          "N-400",
          "I-90",
          "I-485",
          "I-751",
          "I-765",
          "I-821",
          "N-600",
          "N-565",
          "Other eligible form",
        ],
      },
      {
        id: "i912-hr1",
        text: "Are you asking for a waiver of a fee created by H.R.-1?",
        kind: "yes_no",
        required: false,
        warning:
          "H.R.-1 fees cannot be waived. You can still ask for a waiver of the separate DHS fee — submit the H.R.-1 fee payment with your request.",
      },
      {
        id: "i912-daca",
        text: "Are you asking for a fee waiver for DACA (Form I-821D)?",
        kind: "yes_no",
        required: false,
        warning:
          "There is NO fee waiver for DACA. Do not file Form I-912 for DACA.",
      },
      {
        id: "i912-means-tested",
        text: "Do you receive a means-tested benefit, or is your household income at or below 150% of the Federal Poverty Guidelines?",
        kind: "yes_no",
        required: true,
        help: "Evidence must show your name, the agency, the benefit type, and that you currently receive it.",
      },
      {
        id: "i912-with-application",
        text: "Are you filing Form I-912 WITH the application, at the same time?",
        kind: "yes_no",
        required: true,
        warning:
          "Attach Form I-912 to the application. You cannot file it after USCIS has already received your application.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Prior editions (or a written request) are also accepted.",
      "You do not need Form I-912 for applications that do not require a filing fee.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "AR-11",
    title: "Alien's Change of Address Card",
    status: "full",
    uscisUrl: "https://www.uscis.gov/ar-11",
    edition: "11/02/22",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account (fastest — updates almost immediately), or by mail on a paper Form AR-11. VAWA self-petitioners, T or U nonimmigrant cases, and I-751 abuse-waiver cases use the special change-of-address procedures on uscis.gov — do not use the standard address for those cases.",
    questions: [
      {
        id: "ar11-moved-10-days",
        text: "Did you move within the last 10 days?",
        kind: "yes_no",
        required: true,
        warning:
          "You must report a change of address within 10 days of moving (except A and G visa holders and Visa Waiver visitors).",
      },
      {
        id: "ar11-online-account",
        text: "Do you have a USCIS online account?",
        kind: "yes_no",
        required: false,
        help: "Changing your address in your USCIS online account is the fastest way — it updates USCIS systems almost immediately and you do not need a paper AR-11.",
      },
      {
        id: "ar11-vawa-tu",
        text: "Is your case a VAWA self-petition, T or U nonimmigrant status, or an I-751 abuse waiver?",
        kind: "yes_no",
        required: true,
        warning:
          "Do NOT use the standard AR-11 address for those cases — follow the special Change of Address Procedures for VAWA/T/U cases on uscis.gov.",
      },
      {
        id: "ar11-pending-request",
        text: "Have you filed any immigration benefit request with USCIS?",
        kind: "yes_no",
        required: true,
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "A paper Form AR-11 meets the legal requirement but does NOT update your address in USCIS systems automatically — use your USCIS online account when you can.",
      "Do not submit any other forms or fees to the AR-11 address.",
    ],
    feeNote: null,
    sourceNote: VERIFIED + " The 08/31/21 edition is also accepted.",
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-140",
    title: "Immigrant Petition for Alien Workers",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-140",
    edition: "06/07/24",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online in your USCIS account, or by mail — the address depends on whether you file Form I-140 alone or with another form. With Form I-907 (premium processing), file by mail.",
    questions: [
      {
        id: "i140-who-files",
        text: "Who is filing this petition?",
        kind: "select",
        required: true,
        options: [
          "My employer",
          "I am self-petitioning (extraordinary ability / national interest waiver)",
        ],
      },
      {
        id: "i140-category",
        text: "What is the petition category?",
        kind: "select",
        required: true,
        options: ["EB-1", "EB-2", "EB-3", "Other"],
      },
      {
        id: "i140-labor-cert",
        text: "Is this petition based on an approved labor certification?",
        kind: "yes_no",
        required: true,
        warning:
          "A labor certification expires 180 days after it is certified — USCIS must receive Form I-140 before it expires.",
      },
      {
        id: "i140-premium",
        text: "Are you filing Form I-907 (premium processing) with this petition?",
        kind: "yes_no",
        required: false,
        help: "If yes, you must file by mail.",
      },
      {
        id: "i140-with-i485",
        text: "Are you filing Form I-485 with this petition?",
        kind: "yes_no",
        required: false,
        help: "If yes, do NOT combine the supporting documents — assemble each form's package separately, in the order USCIS lists.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Sign the form with a handwritten signature on the original. USCIS does not accept a typed name, a stamp, an autopen, or a commercial e-signature.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-129",
    title: "Petition for a Nonimmigrant Worker",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-129",
    edition: "09/09/26",
    filingMethods: ["online", "paper"],
    whereToFile:
      "Online (certain classifications only) or by mail — the filing address depends on the classification. Petitions for employment or services in the Commonwealth of the Northern Mariana Islands (CNMI) go to the Texas Service Center.",
    questions: [
      {
        id: "i129-who-files",
        text: "Who is filing this petition?",
        kind: "select",
        required: true,
        options: ["An employer", "An agent", "Other petitioner"],
        help: "Form I-129 is filed by the petitioner (usually the employer), not by the worker.",
      },
      {
        id: "i129-classification",
        text: "What classification are you petitioning for?",
        kind: "select",
        required: true,
        options: [
          "H-1B",
          "H-2A",
          "H-2B",
          "L-1",
          "O-1",
          "P-1",
          "R-1",
          "Other",
        ],
      },
      {
        id: "i129-blanket-l",
        text: "Is this a blanket L petition (or an extension or change of status based on one)?",
        kind: "yes_no",
        required: false,
        help: "Blanket L extensions and changes of status must include Form I-129S.",
      },
      {
        id: "i129-covered-employer",
        text: "Does the petitioner employ 50 or more people in the United States, with more than 50% in H-1B or L-1 status?",
        kind: "yes_no",
        required: false,
        help: "Covered employers must include the 9-11 Biometric Fee for H-1B and L-1 petitions (rule effective Sept 9, 2026).",
      },
      {
        id: "i129-filing-method",
        text: "Are you filing online or by mail?",
        kind: "select",
        required: true,
        options: ["Online", "By mail"],
        help: "Only certain classifications can be filed online — check the Forms Available to File Online page.",
      },
      {
        id: "i129-dependents",
        text: "Are dependents filing Form I-539 (H-4/L-2) with this petition?",
        kind: "yes_no",
        required: false,
        help: "File them together, in the same package, so USCIS adjudicates them together.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "The $100,000 payment requirement for certain H-1B petitions was vacated by a court order on June 8, 2026 (State of California v. Mullin). DHS disagrees with the order and says it still plans to collect the payment if the order is lifted — confirm the current requirement on the USCIS page linked below before you pay.",
      "An approved petition is not a visa — the worker must still have the right nonimmigrant visa before applying for admission.",
      "If the I-94 expires before the petition's validity period ends, the worker must extend, apply for another benefit, or depart — dependents must do the same.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-864A",
    title: "Contract Between Sponsor and Household Member",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-864a",
    edition: "08/24/26",
    filingMethods: ["paper"],
    whereToFile:
      "Filed together with the sponsor's Form I-864 — never on its own.",
    questions: [
      {
        id: "i864a-household-member",
        text: "Are you a household member whose income or assets will be used to support the immigrant?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i864a-related",
        text: "Are you related to the sponsor or the intending immigrant?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i864a-with-i864",
        text: "Are you filing this contract with Form I-864?",
        kind: "yes_no",
        required: true,
        help: "Form I-864A is filed together with the sponsor's Form I-864 — never on its own.",
      },
      {
        id: "i864a-credit-freeze",
        text: "Do you have a credit or security freeze on your credit report?",
        kind: "yes_no",
        required: false,
        warning:
          "The form includes a privacy release that lets USCIS request your credit report. A freeze can delay the case — release it if USCIS asks.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Only the 08/24/26 edition is accepted from Oct 1, 2026 (the 10/17/24 edition was accepted during a 30-day grace period).",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-693",
    title: "Report of Immigration Medical Examination and Vaccination Record",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-693",
    edition: "01/20/25",
    filingMethods: ["paper"],
    whereToFile:
      "Submitted with Form I-485 — by mail in the sealed envelope from the civil surgeon, or uploaded if you file Form I-485 online. Keep the original envelope until USCIS makes a final decision.",
    questions: [
      {
        id: "i693-exam-done",
        text: "Have you had your immigration medical exam with a USCIS civil surgeon?",
        kind: "yes_no",
        required: true,
        help: "Only a USCIS-designated civil surgeon can complete Form I-693. The exam fee is set by the civil surgeon and varies.",
      },
      {
        id: "i693-sealed",
        text: "Did the civil surgeon give you the completed form in a SEALED envelope?",
        kind: "yes_no",
        required: true,
        warning:
          "Do not accept the form if the envelope is not sealed. You — not the civil surgeon — submit Form I-693 to USCIS.",
      },
      {
        id: "i693-i485-method",
        text: "Are you filing Form I-485 by mail or online?",
        kind: "select",
        required: true,
        options: ["By mail", "Online"],
        help: "By mail — send the sealed envelope with your I-485 package. Online — open the envelope, upload the form, and keep the original envelope until USCIS makes a final decision.",
      },
      {
        id: "i693-panel-exam",
        text: "Did you already have a medical exam outside the United States (panel physician)?",
        kind: "yes_no",
        required: false,
        help: "Refugees, asylees, and K-1/K-2/K-3/K-4 applicants with a recent panel-physician exam may only need a partial Form I-693 (vaccination record).",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "You must submit Form I-693 with Form I-485 (effective Dec 2, 2024) or USCIS may reject your I-485.",
      "If USCIS rejects your I-485 and returns your package with the I-693 envelope opened, you may refile the opened I-693 with a copy of the rejection notice.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-134",
    title: "Declaration of Financial Support",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-134",
    edition: "01/20/25",
    filingMethods: ["paper"],
    whereToFile:
      "Filed with the application or petition it supports — where you submit it depends on whether the beneficiary is inside or outside the United States and which application it goes with. Follow the instructions for that application.",
    questions: [
      {
        id: "i134-supporter",
        text: "Are you the supporter (the person agreeing to provide financial support)?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i134-beneficiary-location",
        text: "Is the beneficiary inside or outside the United States?",
        kind: "select",
        required: true,
        options: ["Inside the United States", "Outside the United States"],
        help: "Where you submit Form I-134 depends on where the beneficiary is and which application it goes with — follow the instructions for that application.",
      },
      {
        id: "i134-separate-per-beneficiary",
        text: "Are you filing a separate Form I-134 for each beneficiary?",
        kind: "yes_no",
        required: true,
        warning:
          "You must file a separate Form I-134 for each beneficiary.",
      },
      {
        id: "i134-income-proof",
        text: "Do you have documentation of sufficient income or financial resources?",
        kind: "yes_no",
        required: true,
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "Sign with your full name under penalty of perjury. You do not need a notary.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "I-192",
    title: "Application for Advance Permission to Enter as a Nonimmigrant",
    status: "full",
    uscisUrl: "https://www.uscis.gov/i-192",
    edition: "01/20/25",
    filingMethods: ["paper"],
    whereToFile:
      "By mail — with Form I-914 (T status) the lockbox depends on your state (Elgin or Phoenix); filed separately, or with a U petition, use the VAWA/T/U filing addresses page linked from the USCIS page below. Direct CBP filings go through e-SAFE.",
    questions: [
      {
        id: "i192-who",
        text: "Are you an inadmissible nonimmigrant, or a T or U nonimmigrant applicant?",
        kind: "select",
        required: true,
        options: [
          "Inadmissible nonimmigrant",
          "T nonimmigrant applicant",
          "U nonimmigrant applicant",
        ],
      },
      {
        id: "i192-vwp",
        text: "Are you seeking admission under the Visa Waiver Program?",
        kind: "yes_no",
        required: true,
        warning:
          "You CANNOT file Form I-192 for Visa Waiver Program admission — apply for a visa at a U.S. embassy or consulate instead.",
      },
      {
        id: "i192-with-i914",
        text: "Are you filing Form I-192 together with Form I-914 (T status)?",
        kind: "yes_no",
        required: false,
        help: "Filed together with I-914, the lockbox depends on your state — Elgin or Phoenix. Filed separately, or with a U petition, use the VAWA/T/U filing addresses page linked below.",
      },
      {
        id: "i192-statement",
        text: "Do you have a written statement, signed under penalty of perjury, explaining why you are inadmissible and why you should be admitted?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i192-criminal-records",
        text: "If you have criminal convictions — do you have the official record and all court dispositions?",
        kind: "yes_no",
        required: false,
      },
    ],
    unlockNote: UNLOCK_RED_FLAG,
    warnings: [
      "For CBP filings, wait at least 180 days from submission before making a status inquiry.",
    ],
    feeNote: null,
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
  {
    formCode: "N-648",
    title: "Medical Certification for Disability Exceptions",
    status: "full",
    uscisUrl: "https://www.uscis.gov/n-648",
    edition: "09/25/24",
    filingMethods: ["paper"],
    whereToFile:
      "Filed with Form N-400 (naturalization).",
    questions: [
      {
        id: "n648-unable",
        text: "Are you applying for naturalization and unable to learn English and civics because of a physical or developmental disability or mental impairment?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "n648-certifier",
        text: "Has a medical doctor, doctor of osteopathy, or clinical psychologist licensed in the United States examined you?",
        kind: "yes_no",
        required: true,
        warning:
          "Only those professionals can certify Form N-648. Check the license with your state medical board.",
      },
      {
        id: "n648-exam",
        text: "Did the medical professional evaluate you in person (or by real-time telehealth where your state allows it)?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "n648-attestation",
        text: "Have you read and signed the Applicant's Attestation / Release of Information?",
        kind: "yes_no",
        required: true,
        help: "A legal guardian, surrogate, or designated representative can sign if you cannot.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "There is NO filing fee for Form N-648 — but a medical professional may charge for the exam. Beware of scams: USCIS has prosecuted people selling fraudulent N-648 certifications.",
    ],
    feeNote: "No USCIS filing fee for Form N-648 (a medical professional may charge for the exam).",
    sourceNote: VERIFIED,
    verifiedDate: "2026-12-04",
  },
];

// ---------------------------------------------------------------------------
// PARTIAL GUIDES — USCIS page could not be loaded (access blocked) on
// Dec 4, 2026. Built from the platform's own verified facts only.
// ---------------------------------------------------------------------------

const PARTIAL_GUIDES: FilingGuide[] = [
  {
    formCode: "I-129F",
    title: "Petition for Alien Fiancé(e)",
    status: "partial",
    uscisUrl: "https://www.uscis.gov/i-129f",
    edition: null,
    filingMethods: ["paper"],
    whereToFile:
      "By mail — check the filing address on the USCIS page linked below (the page could not be loaded on Dec 4, 2026). After USCIS approves the petition, NVC sends the case to the U.S. embassy or consulate.",
    questions: [
      {
        id: "i129f-usc",
        text: "Are you a U.S. citizen petitioning for your fiancé(e)?",
        kind: "yes_no",
        required: true,
        help: "Only U.S. citizens can petition for a fiancé(e) — lawful permanent residents cannot use Form I-129F.",
      },
      {
        id: "i129f-met",
        text: "Have you and your fiancé(e) met in person in the last 2 years?",
        kind: "yes_no",
        required: true,
        help: "You must have met in person within the last 2 years, unless meeting would violate strict cultural customs or cause extreme hardship.",
      },
      {
        id: "i129f-free-to-marry",
        text: "Are you both legally free to marry?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i129f-marry-90-days",
        text: "Do you plan to marry within 90 days after your fiancé(e) enters the United States?",
        kind: "yes_no",
        required: true,
        warning:
          "A K-1 fiancé(e) must marry the petitioner within 90 days of entry.",
      },
      {
        id: "i129f-outside-us",
        text: "Is your fiancé(e) outside the United States?",
        kind: "yes_no",
        required: false,
        help: "After USCIS approves the petition, NVC sends the case to the U.S. embassy or consulate — the fiancé(e) completes Form DS-160 and the petitioner completes Form I-134.",
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "This guide is partial — the USCIS page could not be loaded on Dec 4, 2026. Verify the edition date, filing address, and fee at uscis.gov/i-129f before filing.",
    ],
    feeNote: null,
    sourceNote: BLOCKED,
    verifiedDate: null,
  },
  {
    formCode: "I-130A",
    title: "Supplemental Information for Spouse Beneficiary",
    status: "partial",
    uscisUrl: "https://www.uscis.gov/i-130a",
    edition: null,
    filingMethods: ["paper"],
    whereToFile:
      "Filed together with Form I-130 — never on its own. Check the USCIS page linked below (the page could not be loaded on Dec 4, 2026).",
    questions: [
      {
        id: "i130a-spouse",
        text: "Are you the spouse of a U.S. citizen or lawful permanent resident?",
        kind: "yes_no",
        required: true,
      },
      {
        id: "i130a-with-i130",
        text: "Are you filing this supplement with Form I-130?",
        kind: "yes_no",
        required: true,
        help: "Form I-130A is filed together with the Form I-130 petition for a spouse — never on its own.",
      },
      {
        id: "i130a-proof",
        text: "Do you have your marriage certificate and proof of your spouse's status?",
        kind: "yes_no",
        required: true,
      },
    ],
    unlockNote: UNLOCK_STANDARD,
    warnings: [
      "This guide is partial — the USCIS page could not be loaded on Dec 4, 2026. Verify the edition date at uscis.gov/i-130a before filing.",
    ],
    feeNote: null,
    sourceNote: BLOCKED,
    verifiedDate: null,
  },
];

// ---------------------------------------------------------------------------
// PENDING GUIDES — every remaining catalog code gets an entry with NO
// questions, the USCIS link, and the honest "guide pending" note.
// A form is never silently dropped; the remainder is a named follow-up
// (see portal/docs/uscis-filing-guides-2026-12-04.md).
// ---------------------------------------------------------------------------

/** Official USCIS titles the platform is confident about, for pending
 *  entries only. A code with no title here shows the code alone —
 *  no title is ever invented. */
const PENDING_TITLES: Record<string, string> = {
  "I-864W": "Intending Immigrant's Affidavit of Support Exemption",
  "I-539A": "Supplemental Information for Application to Extend/Change Nonimmigrant Status",
  "I-290B": "Notice of Appeal or Motion",
  "I-824": "Application for Action on an Approved Application or Petition",
  "I-102": "Application for Replacement/Initial Nonimmigrant Arrival-Departure Document",
  "I-730": "Refugee/Asylee Relative Petition",
  "N-565": "Application for Replacement Naturalization/Citizenship Document",
  "I-907": "Request for Premium Processing Service",
  "I-526": "Immigrant Petition by Standalone Investor",
  "I-526E": "Immigrant Petition by Regional Center Investor",
  "I-829": "Petition by Investor to Remove Conditions on Residence",
  "G-28": "Notice of Entry of Appearance as Attorney or Accredited Representative",
  "G-28I": "Notice of Entry of Appearance as Attorney In Matters Outside the Geographical Confines of the United States",
  "G-639": "Freedom of Information/Privacy Act Request",
  "G-325R": "Biographic Information (Registration)",
  "G-325A": "Biographic Information",
  "G-1145": "E-Notification of Application/Petition Acceptance",
  "G-1450": "Authorization for Credit Card Transactions",
  "G-1650": "Authorization for ACH Transactions",
  "G-1651": "Exemption for Paper Fee Payment",
  "G-1055": "Fee Schedule",
  "G-845": "Verification Request",
  "G-884": "Request for the Return of Original Documents",
  "G-1041": "Genealogy Index Search Request",
  "G-1041A": "Genealogy Records Request",
  "G-1256": "Declaration for Interpreted USCIS Interview",
  "G-1566": "Request for a Certificate of Non-Existence",
  "I-134A": "Online Request to be a Supporter and Declaration of Financial Support",
  "I-765WS": "Worksheet (Deferred Action for Childhood Arrivals)",
  "I-765V": "Application for Employment Authorization for Abused Nonimmigrant Spouse",
  "I-193": "Application for Waiver of Passport and/or Visa",
  "I-191": "Application for Relief Under Former Section 212(c) of the Immigration and Nationality Act (INA)",
  "I-129CW": "Petition for a CNMI-Only Nonimmigrant Transitional Worker",
  "I-129S": "Nonimmigrant Petition Based on Blanket L Petition",
  "I-131A": "Application for Travel Document (Carrier Documentation)",
  "I-407": "Record of Abandonment of Lawful Permanent Resident Status",
  "I-508": "Waiver of Rights, Privileges, Exemptions and Immunities",
  "I-600": "Petition to Classify Orphan as an Immediate Relative",
  "I-600A": "Application for Advance Processing of an Orphan Petition",
  "I-602": "Application By Refugee For Waiver of Grounds of Excludability",
  "I-612": "Application for Waiver of the Foreign Residence Requirement",
  "I-687": "Application for Status as a Temporary Resident Under Section 245A",
  "I-690": "Application for Waiver of Grounds of Inadmissibility",
  "I-694": "Notice of Appeal of Decision Under Sections 210 or 245A of the Immigration and Nationality Act",
  "I-698": "Application to Adjust Status From Temporary to Permanent Resident",
  "I-800": "Petition to Classify Convention Adoptee as an Immediate Relative",
  "I-800A": "Application for Determination of Suitability to Adopt a Child from a Convention Country",
  "I-817": "Application for Family Unity Benefits",
  "I-854": "Inter-Agency Alien Witness and Informant Record",
  "I-864EZ": "Affidavit of Support Under Section 213A of the INA",
  "I-864P": "HHS Poverty Guidelines for Affidavit of Support",
  "I-865": "Sponsor's Notice of Change of Address",
  "I-881": "Application for Suspension of Deportation or Special Rule Cancellation of Removal",
  "I-905": "Application for Authorization to Issue Certification for Health Care Workers",
  "I-910": "Application for Civil Surgeon Designation",
  "I-929": "Petition for Qualifying Family Member of a U-1 Nonimmigrant",
  "I-941": "Application for Entrepreneur Parole",
  "I-945": "Public Charge Bond",
  "I-956": "Application for Regional Center Designation",
  "I-956F": "Application for Approval of an Investment in a Commercial Enterprise",
  "I-956G": "Regional Center Annual Statement",
  "I-956H": "Bona Fides of Persons Involved with Regional Center Program",
  "I-956K": "Registration for Direct and Third-Party Promoters",
  "N-300": "Application to File Declaration of Intention",
  "N-336": "Request for a Hearing on a Decision in Naturalization Proceedings",
  "N-426": "Request for Certification of Military or Naval Service",
  "N-470": "Application to Preserve Residence for Naturalization Purposes",
  "N-600K": "Application for Citizenship and Issuance of Certificate under Section 322",
  "N-644": "Application for Posthumous Citizenship",
  "I-9": "Employment Eligibility Verification",
  "EOIR-29": "Notice of Appeal to the Board of Immigration Appeals from a Decision of a DHS Officer",
};

function pendingGuide(code: string): FilingGuide {
  const isG28 = code === "G-28" || code === "G-28I";
  const uscisUrl =
    code === "EOIR-29"
      ? "https://www.justice.gov/eoir"
      : code === "I-140G"
        ? "https://www.uscis.gov/i-140"
        : code === "I-912P"
          ? "https://www.uscis.gov/i-912"
          : `https://www.uscis.gov/${code.toLowerCase()}`;
  const whereToFile =
    code === "I-140G"
      ? "The platform lists an \"I-140G — flat\" service; the underlying USCIS form is Form I-140 — see the Form I-140 guide. This guide is pending."
      : code === "I-912P"
        ? "See the Form I-912 guide. This guide is pending."
        : "Check the filing instructions on the official USCIS page for this form — the guide for this form is not built yet.";
  return {
    formCode: code,
    title: PENDING_TITLES[code] ?? code,
    status: "pending",
    uscisUrl,
    edition: null,
    filingMethods: [],
    whereToFile,
    questions: [],
    unlockNote: isG28 ? UNLOCK_G28 : UNLOCK_STANDARD,
    warnings: [],
    feeNote: null,
    sourceNote: PENDING_NOTE,
    verifiedDate: null,
  };
}

// ---------------------------------------------------------------------------
// REGISTRY + HELPERS
// ---------------------------------------------------------------------------

const BUILT_CODES = new Set([
  ...FULL_GUIDES.map((g) => g.formCode),
  ...PARTIAL_GUIDES.map((g) => g.formCode),
]);

export const USCIS_FILING_GUIDES: Record<string, FilingGuide> = {};
for (const guide of [...FULL_GUIDES, ...PARTIAL_GUIDES]) {
  USCIS_FILING_GUIDES[guide.formCode] = guide;
}
for (const code of CATALOG_FORM_CODES) {
  if (!BUILT_CODES.has(code)) {
    USCIS_FILING_GUIDES[code] = pendingGuide(code);
  }
}

export function getFilingGuide(formCode: string): FilingGuide | null {
  return USCIS_FILING_GUIDES[formCode] ?? null;
}

export function allFilingGuideCodes(): string[] {
  return [...CATALOG_FORM_CODES];
}

export interface GuideCoverage {
  total: number;
  full: string[];
  partial: string[];
  pending: string[];
}

export function guideCoverage(): GuideCoverage {
  const full: string[] = [];
  const partial: string[] = [];
  const pending: string[] = [];
  for (const code of CATALOG_FORM_CODES) {
    const guide = USCIS_FILING_GUIDES[code];
    if (!guide) continue;
    if (guide.status === "full") full.push(code);
    else if (guide.status === "partial") partial.push(code);
    else pending.push(code);
  }
  return { total: CATALOG_FORM_CODES.length, full, partial, pending };
}

/** The Filing Guide tool never decides eligibility and never
 *  promises an outcome — shown on every guide page. */
export const FILING_GUIDE_DISCLAIMER =
  "This tool asks the questions from the official USCIS instructions so you can prepare — it does not decide eligibility and does not promise an approval. Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS or the Department of State.";

