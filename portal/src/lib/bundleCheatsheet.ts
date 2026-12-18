// Bundles Cheatsheet — all 16 USCIS filing bundles, every form, every
// stage. Reference view only: it changes no prices and creates no cases.
// Brand rule (founder, Dec 3, 2026 ~4:15 PM): NO hard-coded brand on
// this cheatsheet — no brand name, no phone number, nothing baked in.
// The cheatsheet is a tool for ALL professionals, so the viewing
// professional's own brand comes from their profile
// (professional_profiles.display_name / company_name) and their own
// phone (public_phone), passed in as props by the mounting dashboard.
// When nothing is set, the panel falls back to the neutral
// "Your practice" (see BundlesCheatsheet.tsx). The "{PHONE}" token in
// priceNote strings is substituted at render time; it is never a
// literal phone number in this file.
//
// SOURCES (verified Dec 3, 2026 — see portal/docs/
// tier-bundle-clarification-2026-12-03.md §9):
//  * TPS designated countries: El Salvador, Ukraine ONLY — designated, decision pending;
//    Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS terminated effective
//    Feb 16, 2027 (DHS announced Dec 17, 2026) — Sudan TPS work permits (A12/C19)
//    stay valid through Feb 16, 2027, even if the card date has passed.
//    Always show "check uscis.gov/TPS before filing".
//  * Oct 16, 2026 H.R. 1 fees (91 FR 62540): I-821 initial $520
//    statutory + $30 biometrics; initial TPS I-765 H.R. 1 fee $570;
//    annual asylum fee $105; parole $1,050. H.R. 1 fees are IN ADDITION
//    to regular fees, paid separately, non-waivable.
//  * Form I-942 is ELIMINATED — the N-400 reduced fee ($380) is built
//    into N-400 Part 10. I-942 is never listed anywhere in this file.
//  * Form I-864W is DISCONTINUED — the VAWA Affidavit of Support
//    exemption is requested directly on Form I-485. I-864W is never
//    listed as a form to file.
//  * PRICES: only the Family Adjustment Bundle has a locked combined
//    price ($999 — one price). Every other bundle shows
//    "combined bundle price not set" and the locked single-form tier
//    prices — never an invented combined price.
//  * Dec 1, 2026 lockbox change: USCIS changed the mailing location
//    for 11 forms (incl. I-130, I-485, I-864, I-765, I-131, I-539).
//    Grace period: forms sent to a prior location are accepted if
//    postmarked on or before Jan 4, 2027. Always check the current
//    "Where to File" chart for the form before mailing.
//  * USCIS Policy Alert PA-2026-05 (Aug 5, 2026, effective
//    immediately): officers may deny without RFE / NOID when required
//    initial evidence is missing; 12 weeks is a maximum RFE response
//    period; no extra 14 days for notices mailed outside the U.S.; any
//    response, even partial, is treated as a request for a decision.
//    Refugee / asylum applications sit outside this update. The policy
//    is being challenged in court but remains in effect. This is why
//    the 4-gate "Before you mail" check matters.
//  * Form I-131 edition 04/22/26 mandatory from Dec 21, 2026
//    (published Nov 19, 2026; 01/20/25 accepted through Dec 20, 2026).
//    Re-parole applicants now file I-765 separately for a work permit.
//  * Form I-914 edition date in the founder's paste UNVERIFIED — the
//    cheatsheet says "verify the current edition at uscis.gov", never
//    a date.
//
// ROLE RULE (standing rule — do not weaken) + UNLOCK RULE (founder,
// Dec 3, 2026 ~4:21 PM): attorney and DOJ views show all forms as
// fileable. DIY is ALWAYS unlocked — the client can always file their
// own forms, including waivers (I-601 / I-601A / I-212) and asylum
// (I-589). Preparer and law-student views show I-601, I-601A, I-212,
// I-589 and complex RFE/NOID as CLERICAL HELP ONLY (typing from the
// client's own information, translating, assembling) with the boundary
// in plain language and "Attorney / DOJ recommended — Find Attorney /
// DOJ" beside the preparer path — never as a hard lock, never forcing
// a handoff. ONLY Form G-28 stays attorney / DOJ only (see
// G28_EXPLAINER): it is the representative's entry of appearance, not
// the client's application.
export type BundlesCheatsheetRole =
  | "preparer"
  | "law_student"
  | "attorney"
  | "doj";

export type FormRequirement = "required" | "optional" | "conditional";

export interface CheatsheetForm {
  code: string;
  label: string;
  requirement: FormRequirement;
  /** Shown after the requirement, e.g. "only if spouse". */
  condition?: string;
  /** Locked for preparers / law students: G-28 ONLY. Form G-28 is the
   *  Notice of Entry of Appearance as Attorney or Accredited
   *  Representative — only a licensed attorney or DOJ-accredited
   *  representative can file it. A preparer can never file one, and a
   *  client filing for themselves does not file one at all. */
  locked?: boolean;
  /** Clerical-help-only for preparers / law students: I-601, I-601A,
   *  I-212, I-589, complex RFE/NOID. The client can always file these
   *  themselves (DIY $25, always unlocked); a preparer may help ONLY
   *  with clerical work — typing from the client's own information,
   *  translating, assembling the packet — never choosing the form,
   *  never advising on qualification, never writing the legal argument.
   *  Always shown with "Attorney / DOJ recommended". */
  clericalOnly?: boolean;
  note?: string;
  /** (a) USCIS government fee — VERIFIED figures only. Anything else
   *  reads "Confirm at uscis.gov/fees" — never an invented fee. */
  uscisFee?: string;
  /** (c) Online vs paper-only, where verified (e.g. "Paper only",
   *  "Online or paper"). Unverified forms omit this. */
  filing?: string;
}

export interface CheatsheetStage {
  title: string;
  forms: CheatsheetForm[];
}

export interface CheatsheetBundle {
  id: string;
  number: number;
  title: string;
  /** /forms/<code> landing page for this bundle, or /portal for the
   *  Family Adjustment Bundle (its checkout lives in the catalog). */
  href: string;
  hrefLabel: string;
  /** One line: filing order / sequence. */
  sequence: string;
  stages: CheatsheetStage[];
  /** Combined-price line: the flat-model bundle total (lib/bundlePrices.ts). */
  priceNote: string;
  /** (f) Proof to gather for this bundle, one line. */
  proofToGather?: string;
  /** (2) FULL document checklist for this bundle — every document
   *  needed, not just the forms. Folded in from the uploaded
   *  trilingual checklist PDFs (bundles 3, 4, 8a, 11, 12, 13) and the
   *  existing form-checklist templates (formChecklists.ts) for the
   *  rest. Every item traces to an official USCIS requirement or to
   *  those files; nothing unverified is listed. */
  documents?: string[];
}

/** (b) "Before you mail — 4 gates" box. Why it matters: USCIS Policy
 *  Alert PA-2026-05 (Aug 5, 2026) lets officers deny without an RFE /
 *  NOID when required initial evidence is missing. */
export const BEFORE_YOU_MAIL_GATES: readonly string[] = [
  "Gate 1 — Current edition + wet-ink signatures + N-648 180-day check (a medical certification older than 180 days is stale).",
  "Gate 2 — Fees + sponsor income math (the right fee, paid the right way, and the I-864 household income meets the threshold — run the 2026 Sponsor Qualifier calculator for every I-864 case).",
  "Gate 3 — Certified translations + sealed I-693 + front-and-back copies of every card and document.",
  "Gate 4 — Red-flag sign-offs (see the red-flags strip — any 'yes' goes to an attorney before mailing).",
];

/** (c) Dec 1, 2026 lockbox change — verified Dec 3, 2026. */
export const LOCKBOX_NOTE =
  "Dec 1, 2026 lockbox change: USCIS changed the mailing location for 11 forms (including I-130, I-485, I-864, I-765, I-131, I-539). Forms sent to a prior filing location are accepted if postmarked on or before Jan 4, 2027. Always check the current 'Where to File' chart for the form before mailing — never mail to an old address from memory.";

/** (d) Red-flags / traps strip. */
export const RED_FLAGS_STRIP: readonly string[] = [
  "Lift any credit freeze before I-864 / I-485 — a frozen report can stall the sponsor check.",
  "90-day rule on B-1 / B-2 / ESTA — acts soon after entry can be read as misrepresentation.",
  "No travel without Advance Parole — leaving without it can abandon a pending adjustment.",
  "A single trip of 181+ days presumes a break in continuous residence for N-400.",
  "Never file Form G-28 as a preparer — G-28 is attorney / accredited-representative appearance only.",
];

/** (e) Deadlines strip. */
export const DEADLINES_STRIP: readonly string[] = [
  "I-751: 90-day filing window before the 2-year conditional card expires.",
  "N-400: 90-day early filing — no earlier.",
  "AR-11 change of address: within 10 days of moving.",
  "TPS: re-registration windows are short — file inside the window USCIS announces.",
];

/** (g) UNLOCK RULE (founder, Dec 3, 2026 ~4:21 PM — replaces the old
 *  "locked forms = Attorney / DOJ only" presentation for I-601, I-601A,
 *  I-212, I-589 and complex RFE/NOID). Three parts:
 *  (1) DIY — ALWAYS UNLOCKED: the client can always file their own
 *  forms, including waivers and asylum. DIY $25 + warning + the
 *  attorney/DOJ option beside it. No lock on the client, ever.
 *  (2) PREPARER HELP — UNLOCKED FOR CLERICAL HELP ONLY: typing from
 *  the client's own information, translating, assembling the packet.
 *  The preparer does NOT choose the form, does NOT advise whether the
 *  client qualifies, and does NOT write the legal argument (for
 *  waivers, the hardship statement; for asylum, the legal claim).
 *  Always shown with "Attorney / DOJ recommended — Find Attorney /
 *  DOJ" and Review $150 beside the preparer path.
 *  Asylum gets the 1-year filing deadline warning.
 *  (3) G-28 — STAYS ATTORNEY / DOJ ONLY, no exception (see
 *  G28_EXPLAINER). */
export const UNLOCK_CLIENT_CHOOSES_BANNER =
  "The client always chooses: file it themselves (DIY $25), get clerical help from a preparer (typing, translating, assembling the packet), or hand it to a licensed attorney / DOJ-accredited representative. Nothing here locks the client out of their own case.";

export const CLERICAL_BOUNDARY =
  "Clerical help only: the preparer types the form from the client's own information, translates, and assembles the packet. The preparer does NOT choose the form, does NOT advise whether the client qualifies, and does NOT write the legal argument (for waivers, the hardship statement; for asylum, the legal claim).";

export const ATTORNEY_RECOMMENDED_LABEL =
  "Attorney / DOJ recommended — Find Attorney / DOJ";

export const ASYLUM_ONE_YEAR_WARNING =
  "Asylum warning: generally file within 1 year of U.S. arrival — the 1-year filing deadline. Ask an attorney before the deadline passes.";

export const G28_EXPLAINER =
  "Form G-28 alone stays attorney / DOJ only: it is the Notice of Entry of Appearance as Attorney or Accredited Representative — only a licensed attorney or DOJ-accredited representative can file it. A preparer can never file one, and a client filing for themselves does not file one at all.";

/** (f) Sponsor Qualifier pointer, shown on every I-864 case. */
export const SPONSOR_QUALIFIER_POINTER =
  "Every I-864 case: run the 2026 Sponsor Qualifier calculator before filing — the sponsor income math is Gate 2 of the 'Before you mail' check.";

/** Form codes that have a real /forms/<code> landing page (mirrors
 *  BUNDLE_TEMPLATES formCodes in src/lib/bundles.ts). Any other code
 *  (I-130A, I-693, I-864A, I-765WS, DS-260, DS-160, I-134, N-600,
 *  N-648, I-912, G-1145, G-639, AR-11, G-1650, Supplement A/B) has no
 *  landing page and is shown as plain text. */
export const BUNDLE_FORM_LANDING_CODES: readonly string[] = [
  "I-130",
  "I-130+NVC",
  "I-485",
  "N-400",
  "I-589",
  "I-821",
  "I-821+I-765",
  "I-821D+I-765",
  "I-90",
  "I-131",
  "I-864",
  "I-765",
  "I-751",
  "I-539",
  "I-129F",
  "I-129F+K1",
  "I-918",
  "I-360",
  "I-485+CAA",
  "I-131+PAROLE",
  "I-914",
  "I-601A",
  "I-140+I-485",
  "G-1450",
];

/** The ONLY form that stays attorney / DOJ only: G-28. */
export const BUNDLES_CHEATSHEET_LOCKED_CODES: readonly string[] = [
  "G-28",
];

/** Clerical-help-only for preparers / law students (DIY always
 *  unlocked; attorney / DOJ recommended beside the preparer path). */
export const BUNDLES_CHEATSHEET_CLERICAL_ONLY_CODES: readonly string[] = [
  "I-601",
  "I-601A",
  "I-212",
  "I-589",
];

export const BUNDLES_CHEATSHEET: CheatsheetBundle[] = [
  {
    id: "family-adjustment",
    number: 1,
    title: "Family Adjustment (inside the U.S.)",
    href: "/portal",
    hrefLabel: "Open the catalog — Family Adjustment Bundle",
    sequence:
      "File together (concurrent): I-130 + I-485, with I-130A, I-864, I-693, and I-765 / I-131 if wanted.",
    stages: [
      {
        title: "File together",
        forms: [
          { code: "I-130", label: "Petition for Alien Relative", requirement: "required", uscisFee: "TO BE CONFIRMED — confirm at uscis.gov/fees" },
          { code: "I-130A", label: "Supplemental Information for Spouse Beneficiary", requirement: "conditional", condition: "only if spouse — included free with I-130" },
          { code: "I-485", label: "Adjustment of Status (green card)", requirement: "required", uscisFee: "$1,440 — paper only", filing: "Paper only" },
          { code: "I-864", label: "Affidavit of Support (08/24/26 edition mandatory)", requirement: "required", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "I-864A", label: "Contract Between Sponsor and Household Member", requirement: "conditional", condition: "only if a household member joins — $150 add-on" },
          { code: "I-693", label: "Medical Examination (sealed envelope, upfront)", requirement: "required", note: "Free booking — the doctor's fee ($250–$500) is paid to the doctor." },
          { code: "I-765", label: "Work permit, category (c)(9)", requirement: "optional", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "I-131", label: "Travel document / Advance Parole", requirement: "optional", uscisFee: "Confirm at uscis.gov/fees" },
        ],
      },
    ],
    proofToGather:
      "Marriage certificate, spouse\u2019s proof of U.S. status / citizenship, joint-life evidence (joint taxes, bank, lease, insurance, photos), sponsor\u2019s tax returns + pay stubs, sealed I-693 medical exam, passport photos. " + SPONSOR_QUALIFIER_POINTER,
    documents: [
      "Petitioner passport / ID; beneficiary passport / ID.",
      "Proof of relationship — birth / marriage certificate (+ certified English translation if foreign).",
      "5-year address, work & travel history (petitioner + beneficiary).",
      "Passport photos (2x2) — petitioner + beneficiary.",
      "Form I-130A — Supplemental Information for Spouse Beneficiary (included with I-130 at no extra charge).",
      "Birth certificate (+ certified translation if foreign).",
      "Form I-693 sealed medical exam (from the doctor) — free booking; doctor's fee ($250–$500) paid to the doctor.",
      "Form I-864 Affidavit of Support + sponsor tax returns (most recent year; past 3 years recommended if income recently increased).",
      "Current employment proof — most recent pay stubs + employment verification letter (job title and annual salary).",
      "Household size + 125% 2026 threshold check — run the 2026 Sponsor Qualifier calculator.",
      "Joint sponsor I-864 + I-864A — only if the petitioner's household income is below 125%.",
      "Temporarily lift credit freezes at Equifax, Experian, and TransUnion before filing.",
      "Asset proof if using assets to close an income gap (3x shortfall for spouse or child (age 18+) of a U.S. citizen, 5x most other cases; net value, convertible to cash within 12 months).",
      "Certified English translation for every non-English document.",
    ],
    priceNote:
      "Bundle price (locked): $999 — one price (5 billable forms x $250 = $1,250, minus the approved $251 saving). Pay in Full only. Or file just one form at $250.",
  },
  {
    id: "consular-family",
    number: 2,
    title: "Consular Processing Family",
    href: "/forms/I-130+NVC",
    hrefLabel: "Open the I-130 + NVC bundle",
    sequence:
      "Sequential, not concurrent: Stage 1 first, then Stage 2 only after I-130 approval.",
    stages: [
      {
        title: "Stage 1 — Petition",
        forms: [
          { code: "I-130", label: "Petition for Alien Relative", requirement: "required", uscisFee: "TO BE CONFIRMED — confirm at uscis.gov/fees" },
          { code: "I-130A", label: "Supplemental Information for Spouse Beneficiary", requirement: "conditional", condition: "only if spouse — included free with I-130" },
        ],
      },
      {
        title: "Stage 2 — NVC (after I-130 approval)",
        forms: [
          { code: "DS-260", label: "Immigrant Visa Application (online, in CEAC)", requirement: "required" },
          { code: "I-864", label: "Affidavit of Support", requirement: "required", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "Civil documents", label: "Civil + police certificates uploaded to CEAC", requirement: "required" },
          { code: "I-601A", label: "Provisional Unlawful Presence Waiver", requirement: "conditional", condition: "only if it applies — get an attorney", clericalOnly: true },
          { code: "I-212", label: "Permission to Reapply After Removal", requirement: "conditional", condition: "only if it applies — get an attorney", clericalOnly: true },
        ],
      },
    ],
    documents: [
      "Petitioner passport / ID; beneficiary passport / ID.",
      "Proof of relationship — birth / marriage certificate (+ certified English translation if foreign).",
      "5-year address & work history (petitioner + beneficiary).",
      "Passport photos (2x2).",
      "Form I-130A — Supplemental Information for Spouse Beneficiary (included with I-130 at no extra charge).",
      "NVC case number + Invoice ID (CEAC).",
      "DS-260 confirmation page.",
      "Form I-864 + IRS transcripts (petitioner).",
      "Joint sponsor I-864 + I-864A — only if below 125% HHS Poverty Guidelines.",
      "Civil documents uploaded to CEAC (birth / marriage certificates).",
      "Police clearance certificate(s).",
      "Embassy interview + medical exam readiness.",
      "Certified English translation for every non-English document.",
    ],
    priceNote:
      "Bundle price: $500 — 2 billable forms (I-130 + I-864) x $250, no saving. Pay in Full only. DS-260 is filed by you in CEAC.",
    proofToGather:
      "Marriage / birth certificates, civil + police certificates for CEAC, sponsor\u2019s tax returns + pay stubs, passport photos. " + SPONSOR_QUALIFIER_POINTER,
  },
  {
    id: "k1-fiance",
    number: 3,
    title: "Fiancé(e) K-1 & Marriage",
    href: "/forms/I-129F+K1",
    hrefLabel: "Open the K-1 bundle",
    sequence:
      "Three stages in order: petition, then embassy, then adjustment after marriage in the U.S.",
    stages: [
      {
        title: "Stage 1 — Petition",
        forms: [
          { code: "I-129F", label: "Petition for Alien Fiancé(e)", requirement: "required", note: "Petitioner must be a U.S. citizen; you must have met in person within 2 years." },
        ],
      },
      {
        title: "Stage 2 — Embassy",
        forms: [
          { code: "DS-160", label: "Online Nonimmigrant Visa Application", requirement: "required" },
          { code: "I-134", label: "Declaration of Financial Support (K-1; separate from I-864)", requirement: "required" },
        ],
      },
      {
        title: "Stage 3 — After entry and marriage (within 90 days)",
        forms: [
          { code: "I-485", label: "Adjustment of Status (green card)", requirement: "required", uscisFee: "$1,440 — paper only", filing: "Paper only" },
          { code: "I-864", label: "Affidavit of Support", requirement: "required", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "I-693", label: "Medical Examination", requirement: "required", note: "Free booking — the doctor's fee ($250–$500) is paid to the doctor." },
          { code: "I-765", label: "Work permit", requirement: "optional" },
          { code: "I-131", label: "Travel document / Advance Parole", requirement: "optional" },
        ],
      },
    ],
    documents: [
      "Petitioner proof of U.S. citizenship — U.S. birth certificate, valid U.S. passport, Naturalization Certificate, or Certificate of Citizenship.",
      "Free to marry (both parties) — final divorce decrees, annulments, or death certificates for every prior marriage of both petitioner and fiancé(e).",
      "Passport-style photos — one 2x2 color photo of the U.S. citizen and one of the fiancé(e), taken within 30 days.",
      "Proof of in-person meeting (past 2 years) — passport entry/exit stamps, airline boarding passes, hotel receipts, and dated photos together.",
      "Intent to marry statements — signed letters from both petitioner and fiancé(e) stating intent to marry within 90 days of U.S. entry.",
      "Relationship & prior history — ongoing communication proof, beneficiary's children's info (if any), and certified court/police dispositions for any arrests.",
      "After marriage in the U.S. — I-485 + I-864 + I-693 (medical) + I-765 / I-131 if wanted; sponsor tax returns + pay stubs.",
      "Certified English translations for all foreign civil/court records.",
    ],
    priceNote:
      "Bundle price: $1,500 — 6 billable forms x $250, no saving. Pay in Full only.",
    proofToGather:
      "Proof you met in person within 2 years (photos together, travel stamps, boarding passes), intent-to-marry statements, petitioner\u2019s U.S. citizenship proof, then joint-life evidence for adjustment. " + SPONSOR_QUALIFIER_POINTER,
  },
  {
    id: "remove-conditions",
    number: 4,
    title: "Remove Conditions",
    href: "/forms/I-751",
    hrefLabel: "Open Form I-751",
    sequence:
      "File inside the 90-day window before the 2-year conditional card expires.",
    stages: [
      {
        title: "File in the 90-day window",
        forms: [
          { code: "I-751", label: "Petition to Remove Conditions on Residence", requirement: "required", note: "File within the 90 days before the conditional card expires.", uscisFee: "$750 — paper only", filing: "Paper only" },
          { code: "Joint evidence", label: "Joint bona fide marriage evidence (joint taxes, bank, lease, insurance, photos, children's birth certificates, 2+ affidavits)", requirement: "conditional", condition: "joint filing" },
          { code: "Waiver evidence", label: "Waiver evidence — divorce decree, police / court / medical records, or hardship evidence", requirement: "conditional", condition: "waiver filing (divorce / abuse / hardship)" },
        ],
      },
    ],
    documents: [
      "Conditional green card — clear front & back copy of the 2-year Permanent Resident Card (plus any dependent children's cards included).",
      "Marriage & identity — marriage certificate, passports, and driver's licenses showing the same marital address.",
      "Joint financial evidence (since marriage) — joint IRS tax return transcripts (last 2 years); joint bank account & credit card statements covering the full marriage; joint lease, mortgage deed, or property tax bills; joint auto/health/life insurance policies & utility bills.",
      "Family proof — birth certificates of children born to the marriage, family photos with dates/names, and 2+ sworn affidavits from friends/family.",
      "If filing a waiver (divorce/abuse) — final divorce decree, annulment, or police/court/medical records.",
      "Certified English translation for any non-English document.",
    ],
    priceNote:
      "Bundle price: $250 — 1 billable form (I-751) x $250, no saving. Or file the I-751 on its own at the same $250.",
    proofToGather:
      "Joint bona fide marriage evidence (joint taxes, bank, lease, insurance, photos, children\u2019s birth certificates, 2+ affidavits) — or waiver evidence (divorce decree, police / court / medical records, hardship evidence).",
  },
  {
    id: "citizenship",
    number: 5,
    title: "Citizenship",
    href: "/forms/N-400",
    hrefLabel: "Open Form N-400",
    sequence:
      "N-400 first; the fee waiver or reduced fee rides with it; N-600 is a separate certificate filing.",
    stages: [
      {
        title: "Naturalization",
        forms: [
          { code: "N-400", label: "Application for Naturalization", requirement: "required", uscisFee: "$710 online / $760 paper / $380 reduced / $0 waiver — confirm at uscis.gov/fees", filing: "Online or paper" },
          { code: "I-912", label: "Fee waiver — $0 if income at/below 150% FPG, means-tested benefit, or hardship", requirement: "conditional", condition: "only if eligible" },
          { code: "N-400 Part 10", label: "Reduced fee $380 — built into N-400 Part 10 (income 150–400% FPG)", requirement: "conditional", condition: "only if eligible — Form I-942 no longer exists" },
          { code: "N-648", label: "Medical Certification for Disability Exceptions", requirement: "conditional", condition: "only if a medical condition prevents the English / civics test" },
          { code: "N-600", label: "Application for Certificate of Citizenship (separate filing)", requirement: "conditional", condition: "only if a certificate — not naturalization — is what is needed" },
        ],
      },
    ],
    documents: [
      "Green card (front and back).",
      "5-year address, work & travel history.",
      "Tax returns.",
      "Marriage / divorce certificates if applicable.",
      "Disclose any arrests, citations, or removals (if any apply).",
      "Passport photos (2x2).",
      "Form N-648 medical certification — only if a medical condition prevents the English / civics test; doctor-signed, completed no more than 180 days before the N-400 is filed (see the N-648 Doctor Guide).",
      "Form I-912 fee waiver evidence — only if eligible (income at/below 150% FPG, means-tested benefit, or hardship).",
    ],
    priceNote:
      "Bundle price: $250 — 1 billable form (N-400) x $250, no saving.",
    proofToGather:
      "Green card, tax transcripts, travel history (every trip — a single 181+ day trip presumes a break in continuous residence), child-support proof if it applies, proof of any I-864 duties you signed for.",
  },
  {
    id: "green-card-renewal",
    number: 6,
    title: "Green Card Renewal / Replacement",
    href: "/forms/I-90",
    hrefLabel: "Open Form I-90",
    sequence: "One form, plus the fee waiver if eligible.",
    stages: [
      {
        title: "Renew or replace",
        forms: [
          { code: "I-90", label: "Application to Replace Permanent Resident Card", requirement: "required" },
          { code: "I-912", label: "Fee waiver — if eligible (income at/below 150% FPG, means-tested benefit, or hardship)", requirement: "conditional", condition: "only if eligible" },
        ],
      },
    ],
    documents: [
      "Current green card (front and back) or proof of LPR status.",
      "Passport / government-issued ID.",
      "Reason for replacement (lost / stolen / expired / damaged).",
      "Passport photos (2x2).",
      "Police report (if card was stolen).",
      "Form I-912 fee waiver evidence — only if eligible.",
    ],
    priceNote:
      "Bundle price: $250 — 1 billable form (I-90) x $250, no saving.",
    proofToGather:
      "Expiring / expired green card, the reason for replacement, passport photos.",
  },
  {
    id: "tps",
    number: 7,
    title: "TPS Bundle",
    href: "/forms/I-821+I-765",
    hrefLabel: "Open the TPS bundle",
    sequence:
      "File I-821 and I-765 together at the same time. TPS countries: El Salvador, Ukraine — designated, decision pending; Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS terminated effective Feb 16, 2027 — Sudan TPS work permits (A12/C19) stay valid through Feb 16, 2027, even if the card date has passed — check uscis.gov/TPS before filing; designations change and litigation is ongoing.",
    stages: [
      {
        title: "File together",
        forms: [
          { code: "I-821", label: "Temporary Protected Status", requirement: "required", uscisFee: "Initial $520 + $30 biometrics (H.R. 1, Oct 16, 2026)" },
          { code: "I-765", label: "Work permit, category (a)(12) TPS granted or (c)(19) TPS pending", requirement: "required", uscisFee: "First TPS I-765: H.R. 1 fee $570 IN ADDITION to the regular fee — confirm at uscis.gov/fees" },
          { code: "I-131", label: "Travel document / Advance Parole", requirement: "optional" },
          { code: "I-601", label: "Waiver of Inadmissibility", requirement: "conditional", condition: "only if it applies — get an attorney", clericalOnly: true },
        ],
      },
    ],
    documents: [
      "Passport / identity documents.",
      "Proof of nationality + continuous residence since the designation date.",
      "Proof of continuous physical presence.",
      "I-765 eligibility category + prior EAD (if renewing).",
      "Passport photos (2x2) for EAD.",
      "180-day EAD / TPS renewal window check — file inside the re-registration window USCIS announces.",
      "Check uscis.gov/TPS before filing — designated countries are El Salvador, Ukraine ONLY (designated, decision pending); Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS terminated effective Feb 16, 2027.",
    ],
    priceNote:
      "Bundle price: $750 — 3 billable forms (I-821 + I-765 + I-131) x $250, no saving. Pay in Full only.",
    proofToGather:
      "Proof of nationality + continuous residence since the designation date; check uscis.gov/TPS first — designated countries are El Salvador, Ukraine ONLY (designated, decision pending); Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS terminated effective Feb 16, 2027.",
  },
  {
    id: "humanitarian",
    number: 8,
    title: "Humanitarian",
    href: "/forms/I-589",
    hrefLabel: "Open Form I-589 (asylum)",
    sequence:
      "Three separate paths — asylum, U visa, VAWA. Each has its own forms and its own timing. Asylum and VAWA are attorney / DOJ paths.",
    stages: [
      {
        title: "Asylum — I-589",
        forms: [
          { code: "I-589", label: "Application for Asylum and for Withholding of Removal", requirement: "required", clericalOnly: true, note: "Generally must file within 1 year of U.S. arrival.", uscisFee: "$100 + annual asylum fee (H.R. 1; yearly amount not yet confirmed — check Form G-1055)" },
          { code: "I-765", label: "Work permit, category (c)(8) — only after the asylum waiting period", requirement: "conditional", condition: "after the waiting period — timing rules change; ask before filing" },
        ],
      },
      {
        title: "U visa",
        forms: [
          { code: "I-918", label: "Petition for U Nonimmigrant Status", requirement: "required" },
          { code: "I-918 Supplement B", label: "Law enforcement certification — signed by police, prosecutor, judge, or other certifying agency", requirement: "required", note: "No agency is required to sign. USCIS must receive the petition within 6 months of the Supplement B signature." },
          { code: "I-192", label: "Waiver of inadmissibility", requirement: "conditional", condition: "only if a ground of inadmissibility applies — attorney decides" },
          { code: "I-765", label: "Work permit — as USCIS instructs after a bona fide determination / waiting-list placement", requirement: "conditional", condition: "as USCIS instructs" },
        ],
      },
      {
        title: "VAWA self-petition",
        forms: [
          { code: "I-360", label: "VAWA self-petition (confidential by statute)", requirement: "required", note: "Filed on your own, without the abuser's knowledge, participation, or consent.", uscisFee: "$0 VAWA / SIJS, $515 other — confirm at uscis.gov/fees" },
          { code: "I-485", label: "Adjustment of Status — when eligible", requirement: "required", note: "Immediate relative (abuser is a U.S. citizen): adjust right away. Abuser is a lawful permanent resident: may wait for a visa number.", uscisFee: "$1,440 — paper only", filing: "Paper only" },
          { code: "I-864 exemption", label: "Affidavit of Support exemption — requested directly ON Form I-485 (Form I-864W is discontinued; do not file it)", requirement: "required" },
          { code: "I-192", label: "Waiver of inadmissibility", requirement: "conditional", condition: "only if a ground of inadmissibility applies — attorney decides" },
          { code: "I-765", label: "Work permit, category (c)(31) after I-360 approval, or (c)(9) once I-485 is pending", requirement: "conditional", condition: "after I-360 approval or once I-485 is pending" },
          { code: "I-131", label: "Travel document / Advance Parole", requirement: "optional" },
        ],
      },
    ],
    documents: [
      "ASYLUM (I-589) — Identity & entry records: passport (all pages), national ID, birth certificate, Form I-94, and Notice to Appear (if in court proceedings).",
      "ASYLUM — Included family (if in U.S.): marriage certificate and children's birth certificates / passports / I-94s (unmarried children under 21 in the U.S.).",
      "ASYLUM — Passport photos: one 2x2 color photo for the principal applicant and each dependent included.",
      "ASYLUM — 5-year history details: complete dates/addresses of residences, schools, and employment for the past 5 years, plus parents' and siblings' details.",
      "ASYLUM — Applicant's written statement: your personal written account explaining what happened, dates/locations, and why you fear returning.",
      "ASYLUM — Supporting corroboration: police/medical reports, threatening messages, news articles, or witness letters (with certified English translations).",
      "ASYLUM — 1-year filing deadline check: generally file within 1 year of U.S. arrival.",
      "U VISA (I-918) — Form I-918 Supplement B law enforcement certification (signed by police, prosecutor, judge, or other certifying agency; USCIS must receive the petition within 6 months of the signature).",
      "U VISA — Petition + personal statement + evidence of substantial harm; Form I-192 waiver only if a ground of inadmissibility applies; Supplement A for derivatives.",
      "VAWA (I-360) — Proof of qualifying relationship to the abuser (U.S. citizen or lawful permanent resident); evidence of battery / extreme cruelty (police, medical, court records, witness letters); Form I-485 when eligible; Affidavit of Support exemption requested ON Form I-485.",
    ],
    priceNote:
      "Priced per path, by selection (Dec 11, 2026): Asylum Stage 1 (I-589) $850 all-in (form preparation + personal statement report), Stage 2 forms $250 each · U Visa core (I-918) $250, Stage 2 forms $250 each · VAWA core (I-360) $250, Stage 2 forms $250 each — no flat VAWA bundle price. Attorney / DOJ recommended on every path — preparer help is clerical only.",
    proofToGather:
      "Asylum: arrival date + persecution evidence. U visa: Supplement B + evidence of substantial harm. VAWA: proof of qualifying relationship + evidence of battery / extreme cruelty.",
  },
  {
    id: "daca-renewal",
    number: 9,
    title: "DACA Renewal (current / prior recipients only)",
    href: "/forms/I-821D+I-765",
    hrefLabel: "Open the DACA bundle",
    sequence:
      "Renewals only are processed right now — check uscis.gov/i-821d. All three forms file together.",
    stages: [
      {
        title: "File together",
        forms: [
          { code: "I-821D", label: "Consideration of Deferred Action for Childhood Arrivals", requirement: "required" },
          { code: "I-765", label: "Work permit, category (c)(33)", requirement: "required" },
          { code: "I-765WS", label: "Worksheet — required with every I-821D filing", requirement: "required" },
        ],
      },
    ],
    documents: [
      "Prior DACA approval (renewals only are processed right now — check uscis.gov/i-821d).",
      "Proof of continuous residence since the last DACA grant.",
      "Education / military proof (school records, diploma, or military service records).",
      "Passport / identity documents.",
      "Passport photos (2x2).",
      "Form I-765WS worksheet — required with every I-821D filing.",
    ],
    priceNote:
      "Bundle price: $500 — 2 billable forms (I-821D + I-765) x $250, no saving. Pay in Full only.",
    proofToGather:
      "Prior DACA approval, continuous residence, education / military proof, passport photos.",
  },
  {
    id: "universal-supporting",
    number: 10,
    title: "Universal Supporting (added to any bundle)",
    href: "/forms/G-1450",
    hrefLabel: "Open the universal supporting forms",
    sequence:
      "Rides with any bundle. USCIS no longer accepts paper checks or money orders for paper filings — every mailed request must be paid electronically.",
    stages: [
      {
        title: "Add to any bundle",
        forms: [
          { code: "G-1450", label: "Electronic card payment (U.S.-issued card; sign in ink)", requirement: "conditional", condition: "one payment form per benefit request, on top of each application" },
          { code: "G-1650", label: "Electronic ACH debit (U.S. bank account; sign in ink)", requirement: "conditional", condition: "one payment form per benefit request, on top of each application" },
          { code: "G-1145", label: "E-Notification of application / petition acceptance", requirement: "optional" },
          { code: "G-639", label: "FOIA / Privacy Act records request ($0)", requirement: "optional" },
          { code: "AR-11", label: "Change of address ($0; file online for fastest processing)", requirement: "optional" },
          { code: "G-28", label: "Notice of Entry of Appearance as Attorney or Accredited Representative — ATTORNEY / DOJ ONLY (see the note below: it is the representative's entry of appearance, not the client's application)", requirement: "conditional", condition: "only when an attorney or DOJ-accredited representative appears for the client", locked: true },
        ],
      },
    ],
    documents: [
      "Payment card (U.S.-issued) or U.S. bank details for Form G-1450 (card) / G-1650 (ACH) — one payment form per benefit request, placed on top of each application.",
      "Receipt numbers for Form G-1145 e-Notification tracking.",
    ],
    priceNote:
      "Locked: $0 — these supporting forms carry no USCIS fee and no separate prep fee; they are included with any bundle.",
    proofToGather:
      "Payment card or U.S. bank details (G-1450 / G-1650), receipt numbers for G-1145 tracking.",
  },
  {
    id: "extend-change-status",
    number: 11,
    title: "Extend / Change Nonimmigrant Status",
    href: "/forms/I-539",
    hrefLabel: "Open Form I-539",
    sequence:
      "File BEFORE the current I-94 expires. One I-539A per co-applicant; I-134 only if a host / sponsor covers expenses; I-765 only for OPT / CPT or an eligible dependent work authorization.",
    stages: [
      {
        title: "File before the I-94 expires",
        forms: [
          { code: "I-539", label: "Application to Extend / Change Nonimmigrant Status", requirement: "required", uscisFee: "$420 online / $470 paper — TO BE CONFIRMED, confirm at uscis.gov/fees" },
          { code: "I-539A", label: "Supplemental Information for Application to Extend / Change Nonimmigrant Status — one per co-applicant", requirement: "conditional", condition: "each co-applicant" },
          { code: "I-134", label: "Declaration of Financial Support", requirement: "conditional", condition: "only if a host / sponsor covers expenses" },
          { code: "I-765", label: "Work permit — OPT / CPT or eligible dependent work authorization", requirement: "conditional", condition: "only for OPT / CPT or an eligible dependent" },
        ],
      },
    ],
    documents: [
      "Current Form I-94 — Arrival/Departure Record printout from the CBP website.",
      "Passport & visa pages — valid passport biographic page + U.S. visa stamp and entry stamp.",
      "Written explanation statement — detailed letter explaining why you need the extension/change, why the stay is temporary, and return arrangements.",
      "Financial support proof — recent bank statements (or host's Form I-134 + bank/income proof) showing funds for the stay and return ticket.",
      "Status-specific proof — Form I-20 (F-1 students), marriage/birth certificates (dependents), or medical records (medical extension).",
      "Form I-539A for each co-applicant + their passports / I-94s.",
      "Passport photos (2x2).",
    ],
    priceNote:
      "Bundle price: $250 per form — select your forms. I-539, I-539A, I-134 and I-765 each count $250 in this bundle (founder decision, Dec 11, 2026; in this bundle only, I-539A counts like any other form). Tick the forms you need; the total is the forms you select x $250 ($250-$1,000), Pay in Full only.",
    proofToGather:
      "Passport, current I-94 (record + expiry date), evidence of current status (visa, prior approvals, school / employer letter), financial support evidence.",
  },
  {
    id: "cuban-adjustment",
    number: 12,
    title: "Cuban Adjustment Act (CAA)",
    href: "/forms/I-485+CAA",
    hrefLabel: "Open the CAA bundle",
    sequence:
      "Adjustment under the Cuban Adjustment Act: I-485 + I-693 + I-765 + I-131. CAA applicants are generally exempt from Form I-864 — check uscis.gov before filing.",
    stages: [
      {
        title: "File together",
        forms: [
          { code: "I-485", label: "Adjustment of Status under the Cuban Adjustment Act", requirement: "required", uscisFee: "$1,440 — paper only", filing: "Paper only" },
          { code: "I-693", label: "Medical Examination (sealed envelope, upfront)", requirement: "required", note: "Free booking — the doctor's fee ($250–$500) is paid to the doctor." },
          { code: "I-765", label: "Work permit", requirement: "required", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "I-131", label: "Travel document / Advance Parole", requirement: "optional", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "I-864", label: "Affidavit of Support — generally NOT required for CAA", requirement: "conditional", condition: "generally exempt — check uscis.gov before filing", uscisFee: "Confirm at uscis.gov/fees" },
        ],
      },
    ],
    documents: [
      "Proof of Cuban citizenship/birth — Cuban birth certificate, Cuban passport, or consular ID.",
      "Inspection / admission or parole — Form I-94, parole stamp, or DHS release record showing entry into the U.S.",
      "1-year physical presence — lease, utility bills, pay stubs, bank statements, or school/medical records covering at least 1 year in the U.S.",
      "Government photo ID & photos — passport biographic page + 2 passport-style photos (2x2 in.).",
      "Family relationship proof (if spouse/child) — marriage certificate / birth certificates + prior divorce decrees.",
      "Form I-693 sealed medical exam (upfront) — free booking; doctor's fee ($250–$500) paid to the doctor.",
      "Form I-864 — generally NOT required for CAA; do not file it without checking uscis.gov first.",
      "Certified English translation for every non-English document.",
    ],
    priceNote:
      "Bundle price: $750 — 3 billable forms (I-485 + I-765 + I-131) x $250, no saving. Pay in Full only.",
    proofToGather:
      "Cuban birth / nationality proof, entry + 1-year physical-presence proof, sealed I-693 medical exam, passport photos.",
  },
  {
    id: "humanitarian-parole",
    number: 13,
    title: "Humanitarian Parole & Re-Parole",
    href: "/forms/I-131+PAROLE",
    hrefLabel: "Open the parole bundle",
    sequence:
      "I-131 first (04/22/26 edition mandatory from Dec 21, 2026), I-134 required for initial parole, I-765 separately once paroled.",
    stages: [
      {
        title: "Parole request",
        forms: [
          { code: "I-131", label: "Application for Travel Documents, Parole Documents, and Arrival / Departure Records — 04/22/26 edition ONLY from Dec 21, 2026", requirement: "required", uscisFee: "Parole fee $1,050 (H.R. 1, Oct 16, 2026) — confirm at uscis.gov/fees", note: "01/20/25 edition accepted through Dec 20, 2026; prior editions are rejected on or after Dec 21, 2026." },
          { code: "I-134", label: "Declaration of Financial Support", requirement: "required", note: "Required for initial parole." },
          { code: "I-765", label: "Work permit — filed separately once paroled", requirement: "conditional", condition: "once paroled (re-parole applicants file I-765 separately too)", uscisFee: "Confirm at uscis.gov/fees" },
        ],
      },
    ],
    documents: [
      "Beneficiary identity & passport — valid passport biographic page + 2 passport-style photos (2x2 in.).",
      "Urgent humanitarian / public benefit proof — medical records, doctor letters, court/safety records, or affidavits explaining the urgent reason for parole.",
      "Financial sponsor proof (Form I-134) — sponsor's U.S. passport/Green Card, IRS Tax Transcript, recent pay stubs, and bank statements.",
      "For re-parole (inside U.S.) — copy of prior Form I-94 parole record and EAD card showing ongoing urgent need.",
      "Form I-131 — 04/22/26 edition ONLY from Dec 21, 2026 (01/20/25 accepted through Dec 20, 2026).",
      "Certified English translations — signed translation certificate for all foreign records.",
    ],
    priceNote:
      "Bundle price: $500 — 2 billable forms (I-131 + I-134) x $250, no saving. Pay in Full only.",
    proofToGather:
      "Evidence of urgent humanitarian reasons / significant public benefit, sponsor's I-134 financial-support proof, identity + travel documents.",
  },
  {
    id: "t-visa",
    number: 14,
    title: "T Nonimmigrant Status (Victim of Human Trafficking)",
    href: "/forms/I-914",
    hrefLabel: "Open Form I-914",
    sequence:
      "I-914 + Supplement A, then I-765 on a Bona Fide Determination; I-192 only if a ground of inadmissibility applies. Verify the current I-914 edition at uscis.gov before filing.",
    stages: [
      {
        title: "T visa petition",
        forms: [
          { code: "I-914", label: "Application for T Nonimmigrant Status", requirement: "required", uscisFee: "$0", note: "Verify the current edition at uscis.gov before filing — do not rely on any edition date from a paste." },
          { code: "I-914 Supplement A", label: "Derivatives (qualifying family members), if any", requirement: "conditional", condition: "qualifying family members", uscisFee: "$0" },
          { code: "I-765", label: "Work permit — Bona Fide Determination EAD", requirement: "conditional", condition: "after a Bona Fide Determination", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "I-192", label: "Waiver of inadmissibility", requirement: "conditional", condition: "only if a ground of inadmissibility applies — attorney decides", uscisFee: "TO BE CONFIRMED — confirm on Form G-1055" },
        ],
      },
    ],
    documents: [
      "Identity documents — passport / government-issued ID.",
      "Evidence of human trafficking (what happened, when, where).",
      "Physical presence in the U.S. on account of trafficking.",
      "Cooperation with law enforcement where applicable (or an explanation where it does not apply).",
      "Form I-914 Supplement A — derivatives (qualifying family members), if any.",
      "Form I-765 work permit — Bona Fide Determination EAD.",
      "Form I-192 waiver — only if a ground of inadmissibility applies (attorney decides).",
      "Verify the current Form I-914 edition at uscis.gov before filing.",
    ],
    priceNote:
      "Bundle price: $250 — 1 billable form (I-914) x $250, no saving.",
    proofToGather:
      "Evidence of human trafficking, physical presence in the U.S., cooperation with law enforcement where applicable, identity documents.",
  },
  {
    id: "inadmissibility-waivers",
    number: 15,
    title: "Inadmissibility Waivers",
    href: "/forms/I-601A",
    hrefLabel: "Open the waivers bundle",
    sequence:
      "Attorney / DOJ only — all three waivers are preparer-locked. I-601A is filed inside the U.S. before departing; I-601 is the general waiver; I-212 is permission to reapply after removal.",
    stages: [
      {
        title: "Waivers — attorney / DOJ only",
        forms: [
          { code: "I-601A", label: "Provisional Unlawful Presence Waiver — filed inside the U.S. before departing", requirement: "required", clericalOnly: true, uscisFee: "TO BE CONFIRMED — confirm on Form G-1055" },
          { code: "I-601", label: "Waiver of Grounds of Inadmissibility (general)", requirement: "conditional", condition: "if the ground of inadmissibility requires it — attorney decides", clericalOnly: true, uscisFee: "TO BE CONFIRMED — confirm on Form G-1055" },
          { code: "I-212", label: "Permission to Reapply for Admission After Removal", requirement: "conditional", condition: "only if it applies — attorney decides", clericalOnly: true, uscisFee: "TO BE CONFIRMED — confirm on Form G-1055" },
        ],
      },
    ],
    documents: [
      "Extreme hardship evidence — qualifying relative, medical / financial / country-conditions proof (the core of a waiver case).",
      "Proof of qualifying relationship to the U.S. citizen / lawful permanent resident relative.",
      "The underlying petition / approval the waiver rides with.",
      "Identity documents — passport / government-issued ID.",
      "Clerical help only for preparers — the hardship statement itself is a legal argument (attorney / DOJ). DIY $25 always available; attorney / DOJ recommended.",
    ],
    priceNote:
      "Bundle price: $250 — 1 billable form (I-601A) x $250, no saving. Attorney / DOJ path — preparers give clerical help only.",
    proofToGather:
      "Extreme hardship evidence for the qualifying relative (medical, financial, country-conditions proof), the underlying petition / approval, identity documents.",
  },
  {
    id: "employment-based",
    number: 16,
    title: "Employment-Based Green Card",
    href: "/forms/I-140+I-485",
    hrefLabel: "Open the employment bundle",
    sequence:
      "I-140 first (or concurrent with I-485 when the priority date is current), then I-485 + Supplement J + I-693 + I-765 + I-131. I-129 + I-907 optional premium processing where it applies.",
    stages: [
      {
        title: "Petition + adjustment",
        forms: [
          { code: "I-140", label: "Immigrant Petition for Alien Worker (employer-sponsored)", requirement: "required", note: "Counts at the locked $250 per-form price in this bundle.", uscisFee: "TO BE CONFIRMED — confirm at uscis.gov/fees" },
          { code: "I-485", label: "Adjustment of Status — when the priority date is current", requirement: "required", uscisFee: "$1,440 — paper only", filing: "Paper only" },
          { code: "I-485 Supplement J", label: "Confirmation of Bona Fide Job Offer / job portability", requirement: "required" },
          { code: "I-693", label: "Medical Examination (sealed envelope, upfront)", requirement: "required", note: "Free booking — the doctor's fee ($250–$500) is paid to the doctor." },
          { code: "I-765", label: "Work permit", requirement: "optional", uscisFee: "Confirm at uscis.gov/fees" },
          { code: "I-131", label: "Travel document / Advance Parole", requirement: "optional", uscisFee: "Confirm at uscis.gov/fees" },
        ],
      },
      {
        title: "Optional premium processing",
        forms: [
          { code: "I-129", label: "Petition for a Nonimmigrant Worker — where it applies", requirement: "conditional", condition: "where a nonimmigrant petition rides along", note: "Conditional — not counted in this bundle's price.", uscisFee: "TO BE CONFIRMED — confirm at uscis.gov/fees" },
          { code: "I-907", label: "Request for Premium Processing Service", requirement: "optional", note: "Counts $0 — not counted in this bundle's price.", uscisFee: "TO BE CONFIRMED — confirm at uscis.gov/fees" },
        ],
      },
    ],
    documents: [
      "Job offer / labor certification (employer-sponsored).",
      "Employer's petition support for Form I-140.",
      "Priority-date proof — the priority date must be current to file Form I-485.",
      "Form I-485 Supplement J — confirmation of bona fide job offer / job portability.",
      "Form I-693 sealed medical exam (upfront) — free booking; doctor's fee ($250–$500) paid to the doctor.",
      "Passport photos (2x2).",
      "Form I-765 work permit + Form I-131 travel document — optional.",
      "Form I-129 support — where a nonimmigrant petition rides along (conditional — not counted in the bundle price); Form I-907 premium processing — counts $0 in this bundle.",
    ],
    priceNote:
      "Bundle price: $1,000 — 4 billable forms (I-140 + I-485 + I-765 + I-131) x $250, no saving. Pay in Full only. I-129 and I-907 are conditional — not counted.",
    proofToGather:
      "Job offer / labor certification, employer's petition support, priority-date proof, sealed I-693 medical exam, passport photos.",
  },
];
