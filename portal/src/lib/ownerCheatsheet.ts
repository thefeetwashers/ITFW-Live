// Owner Cheatsheet — the founder's USCIS Filing Bundles desk
// reference (all 16 bundles), ported Dec 10, 2026 from the
// founder's uploaded sheet
// (USCIS_Filing_Bundles_Cheatsheet_9_f9t2.html) into the app as an
// OWNER / ADMIN ONLY tool at /admin/cheatsheet.
//
// PRIVACY SHAPE — identical to the Money Ladder (Dec 3, 2026):
// the content lives ONLY in this server-only lib. The page at
// /admin/cheatsheet contains none of it; it fetches
// GET /api/admin/cheatsheet, which serves the content ONLY after
// the existing admin gate (resolveAdminCaller -> requireAdmin,
// role 'admin' — the same gate as /api/admin/money-ladder,
// /api/admin/payments, /api/admin/verifications), PLUS one
// cheatsheet-only widening (founder decision Dec 10, 2026): the
// founder's OWN preparer account also passes, matched by her
// exact account id via isFounderAccountId (src/lib/founder.ts) —
// never by role 'preparer' in general. requireAdmin itself and
// every other admin tool's gate are unchanged. No client
// component imports this lib at runtime (the page imports types
// only), so nothing here ships in a browser bundle, and the route
// is under /admin/ — already disallowed in robots.txt and excluded
// from the sitemap via PRIVATE_PATH_PREFIXES in src/lib/seo.ts.
//
// FEE HONESTY (locked rules):
//   * OUR service fees come from the locked Dec 10, 2026 flat
//     model — joined at build time from src/lib/bundlePrices.ts
//     (billable forms x $250, Family $999 approved saving, bundles
//     Pay in Full only). They are ALWAYS rendered on their own
//     line, never combined with a government fee.
//   * GOVERNMENT fees are the USCIS / Dept. of State fees exactly
//     as the founder's sheet states them. They are labelled
//     "government fee — verify current amount before quoting" in
//     the UI: government fees change, and a stale government fee
//     must never be quoted to a client as current.
//   * CORRECTIONS applied to the uploaded sheet (Dec 10, 2026 —
//     the sheet still carried the retired tier prices):
//       1. N-565 service fee "Basic $250 / Standard $425 /
//          Premium $599" -> Prepared With You $250 flat (tiers retired).
//       2. N-600 service fee "Basic $350 / Standard $475 /
//          Premium $599" -> Prepared With You $250 flat.
//       3. I-907 "office service is quoted — no locked price" ->
//          $0: I-907 is not a billable form in the flat model; it
//          rides on the I-140 / I-129 it speeds up (the Employment
//          bundle's locked $1,000 = 4 billable forms, I-907
//          excluded — bundlePrices.ts counting rules).
//     Every corrected line carries a serviceNote saying so.

import { BUNDLE_PRICES, type BundlePriceDef } from "./bundlePrices";
import { requireAdmin, type AdminCaller } from "./adminVerifications";
import { isFounderAccountId } from "./founder";

/** Which government's fee a form carries. "state" = U.S. Dept. of
 *  State / NVC (DS-260, DS-160) — the uploaded sheet labelled
 *  these "USCIS fee"; the fee itself is a State Department fee,
 *  so the tool labels it accurately. "none" = evidence / payment
 *  items with no government form fee of their own. */
export type GovFeeKind = "uscis" | "state" | "none";

export interface CheatsheetForm {
  code: string;
  name: string;
  description: string;
  /** e.g. "Required", "Optional", "If it applies" — as the sheet states. */
  requirement: string;
  /** Humanitarian bundle only: "Path A — Affirmative asylum" etc. */
  path?: string;
  /** True where the sheet gives the DIY / preparer-clerical /
   *  Attorney-DOJ choice for this form. */
  optionsNote?: boolean;
  /** Government fee exactly as the sheet states it ("$1,440",
   *  "$710 online / $760 paper"). null = the sheet itself says
   *  "confirm fee" — the UI renders the confirm-at-uscis.gov/fees
   *  line instead of a figure. */
  govFee: string | null;
  govFeeNote?: string;
  govFeeKind: GovFeeKind;
  /** Platform service-fee note for this form — used ONLY where
   *  the sheet stated a service fee that needed correcting to
   *  the locked flat model (N-565, N-600, I-907, AR-11). */
  serviceNote?: string;
}

export interface CheatsheetStage {
  title: string;
  detail: string;
}

export interface CheatsheetBundle {
  number: number;
  /** Key into BUNDLE_PRICES (src/lib/bundlePrices.ts). */
  bundlePriceId: string;
  title: string;
  category: string;
  intro: string;
  /** The sheet's "Filing stage" summary line. */
  stagesSummary: string;
  stages: CheatsheetStage[];
  forms: CheatsheetForm[];
  notes: string[];
  proofToGather?: string;
  sponsorCheck?: boolean;
}

export interface CheatsheetServiceFee {
  /** "$999" / "$250 · $250 · $750 by path" / "$0 — included". */
  headline: string;
  detail: string;
}

export interface ServedBundle extends CheatsheetBundle {
  serviceFee: CheatsheetServiceFee;
  billableForms: string[];
}

export interface OwnerCheatsheet {
  title: string;
  /** The standing warning rendered at the top of the tool. */
  ownerNote: string;
  headerAlerts: { title: string; body: string }[];
  policyAlert: { title: string; body: string };
  howToRead: string[];
  clientChooses: { title: string; points: string[] };
  fourGates: { title: string; body: string }[];
  redFlags: string[];
  deadlines: { label: string; body: string }[];
  lockboxNote: string;
  bundles: ServedBundle[];
  n565: {
    title: string;
    intro: string;
    forms: CheatsheetForm[];
    notes: string[];
  };
  singleFormFinder: { form: string; when: string; watchOut: string }[];
  feeSpotChecks: { label: string; value: string }[];
  feeSpotCheckNote: string;
  /** Staff seat facts (founder rulings, Dec 12, 2026). */
  staffSeatFacts: { label: string; value: string }[];
  disclosure: string;
}

const dollars = (cents: number): string =>
  `$${(cents / 100).toLocaleString("en-US")}`;

function serviceFeeFor(def: BundlePriceDef): CheatsheetServiceFee {
  if (def.paths) {
    return {
      headline: def.paths
        .map((p) => dollars(p.billableForms.length * 25000))
        .join(" · "),
      detail:
        "Priced per path — the client buys ONE path, never all three: " +
        def.paths
          .map(
            (p) =>
              `${p.title} ${dollars(p.billableForms.length * 25000)} (${p.billableForms.length} billable form${p.billableForms.length === 1 ? "" : "s"} x $250)`
          )
          .join(" · ") +
        ". Pay in Full only.",
    };
  }
  if (def.priceCents === 0 && !def.priceId) {
    return {
      headline: "$0 — included",
      detail:
        "Included with any bundle — no separate service fee (locked rule).",
    };
  }
  const formsPart = `${def.billableForms.length} billable form${def.billableForms.length === 1 ? "" : "s"} x $250 = ${dollars(def.formsTotalCents)}`;
  const savingPart =
    def.savingCents > 0
      ? ` - ${dollars(def.savingCents)} approved saving`
      : "";
  return {
    headline: dollars(def.priceCents),
    detail: `${formsPart}${savingPart}. Pay in Full only — no Pay in 3 on bundles.`,
  };
}

const FRONT = {
  title: "USCIS Filing Bundles Cheatsheet — All 16 Bundles",
  ownerNote:
    "Owner desk reference. Government fees below are USCIS / Dept. of State fees exactly as the founder's sheet states them — government fees change, so verify the current amount at uscis.gov/fees before quoting any figure to a client. Our service fees are the locked Dec 10, 2026 prices and are always shown on their own line — never combined with a government fee into one number.",
  headerAlerts: [
    {
      title: "Payment — No Paper Checks",
      body: "Paper filings: Form G-1450 (card) or Form G-1650 (ACH) only. No personal checks, cashier's checks, or money orders. One separate payment per form — never combine fees, never mix G-1450 + G-1650 in one envelope.",
    },
    {
      title: "Edition Dates — Check Before You Mail",
      body: "I-864 edition 08/24/26 is mandatory since Oct 1, 2026. I-485 edition 09/18/26 is mandatory — paper only, $1,440. I-131 edition 04/22/26 (published Nov 19, 2026): from Dec 21, 2026 USCIS accepts only that edition — the 01/20/25 edition is accepted through Dec 20, 2026. Old editions are rejected. Verify the edition on the USCIS form page the day you file.",
    },
    {
      title: "Your Options — Nothing Is Locked From the Client",
      body: "I-601, I-601A, I-212, I-589 and complex RFE / NOID responses: the client can always file these themselves (DIY), or get clerical help from a document preparer — typing, translating, assembling. Attorney / DOJ is recommended beside both options. Only G-28 stays Attorney / DOJ only.",
    },
  ],
  policyAlert: {
    title:
      "Policy Alert PA-2026-05 — No Automatic RFE Second Chances (Aug 5, 2026)",
    body: "Under USCIS Policy Alert PA-2026-05 (issued Aug 5, 2026, effective immediately, for requests pending or filed on or after Aug 5, 2026), officers may deny a case without first issuing a Request for Evidence (RFE) or Notice of Intent to Deny when required initial evidence is missing. 12 weeks is the maximum RFE response period, not a standard. There is no extra 14 days for notices mailed outside the U.S. Any response — even a partial one — is treated as a request for a decision. Refugee and asylum applications follow different regulations and sit outside this update. The policy is being challenged in court but remains in effect. That is why the 4-gate check below matters: every required document and the exact current edition must be in the envelope on day one.",
  },
  howToRead: [
    "REQUIRED — must be in the packet",
    "OPTIONAL — client chooses",
    "IF IT APPLIES — only in that situation",
    "DIY — CLIENT CAN FILE — always open, never locked",
    "PREPARER — CLERICAL HELP ONLY — typing / translation / assembly only",
    "G-28 — ATTORNEY / DOJ ONLY — the one true exception",
    "FREE / NO FEE",
  ],
  clientChooses: {
    title: "The Client Chooses — DIY, Preparer Help, or Attorney / DOJ",
    points: [
      "1 · File it yourself (DIY) — always unlocked. You can always file your own forms, including waivers and asylum. No one can lock you out of your own case. For asylum, note the 1-year filing deadline — generally within 1 year of arrival.",
      "2 · Get clerical help from a document preparer — unlocked for clerical help only. A preparer can type the form from your information, translate your documents, and assemble your packet in filing order. The preparer does not choose the form for you, does not advise whether you qualify, and does not write the legal argument — for waivers, the hardship statement is yours; for asylum, the legal claim is yours.",
      "3 · Attorney / DOJ — recommended. A licensed attorney or DOJ accredited representative can choose the form, advise on eligibility, and write the legal argument.",
      "The one exception — Form G-28: it is the representative's official entry of appearance, not the client's application. Only a licensed attorney or DOJ accredited representative can sign and file it; a preparer can never file one, and a client filing for themselves does not file a G-28 at all.",
    ],
  },
  fourGates: [
    {
      title: "Gate 1 · Edition",
      body: "Every form is the current edition, checked on the USCIS form page the day you file. Watch: I-864 Ed. 08/24/26 · I-485 Ed. 09/18/26 · I-131 Ed. 04/22/26 only from Dec 21, 2026.",
    },
    {
      title: "Gate 2 · Signatures",
      body: "Every form signed (original ink where required), every supplement included, and — for I-864 cases — the sponsor's credit freeze lifted so USCIS / NVC can verify.",
    },
    {
      title: "Gate 3 · Fees & Payment",
      body: "Fee for each form confirmed at uscis.gov/fees. Paper filings pay by G-1450 (card) or G-1650 (ACH) only — one separate payment per form, H.R. 1 statutory fees on their own payment form, never mix the two methods in one envelope.",
    },
    {
      title: "Gate 4 · Evidence & Translations",
      body: "All required initial evidence is in the packet, and every foreign-language document has a certified English translation with the signed Translator's Certification (8 CFR 103.2(b)(3)) behind it.",
    },
  ],
  redFlags: [
    "Leaving the U.S. without Advance Parole can abandon a pending I-485.",
    "Sponsor credit freeze left on = I-864 verification stalls.",
    "I-90 is not for a 2-year card — that is I-751 (Bundle 4), inside its 90-day window.",
    "VAWA files I-864W, never an I-864.",
    "U cases die without the signed I-918 Supplement B.",
    "TPS: El Salvador, Ukraine — designated, decision pending; Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS terminated effective Feb 16, 2027. Do not file TPS for a terminated country.",
    "Never mix G-1450 + G-1650 in one envelope, and never combine two forms' fees in one payment.",
  ],
  deadlines: [
    { label: "I-751", body: "file inside the 90 days before the 2-year card expires." },
    { label: "AR-11", body: "address change due within 10 days of moving." },
    { label: "DACA renewal", body: "file 120-150 days before expiry." },
    { label: "I-589 asylum", body: "generally within 1 year of arrival." },
    { label: "I-539", body: "must be filed before the I-94 expires." },
    { label: "Cuban Adjustment", body: "1 year of physical presence after admission / parole before filing." },
    { label: "I-90", body: "file up to 6 months before a 10-year card expires." },
  ],
  lockboxNote:
    "USCIS updated Form I-864 Lockbox filing addresses on December 1, 2026. Lockbox and filing addresses change without notice — verify the current mailing address on the official USCIS page for that form before shipping any packet, and assemble paper packets in the top-to-bottom order shown in Bundle 10.",
};

const CONFIRM = null; // sheet says "confirm fee" — no figure stated

const BUNDLES: CheatsheetBundle[] = [
  {
    number: 1,
    bundlePriceId: "family-adjustment",
    title: "Family-Based Adjustment of Status — Inside the U.S.",
    category: "Family",
    intro:
      "For an eligible relative already in the U.S. — most often an immediate relative of a U.S. citizen — applying for a Green Card without leaving the country. For immediate relatives, the whole bundle is usually filed together at once (concurrent filing).",
    stagesSummary:
      "1 stage — file together, concurrent: I-130 + I-130A (if spouse) + I-485 + I-864 + I-693 + I-765 + I-131.",
    stages: [
      { title: "Stage 1 · File together", detail: "Petition + Adjustment packet — I-130 + I-485 + I-864 + sealed I-693 in one envelope (or online where allowed)." },
      { title: "Stage 2 · While pending", detail: "Biometrics + work / travel — fingerprints appointment. I-765 work permit and I-131 Advance Parole are decided while the case waits." },
      { title: "Stage 3 · Finish", detail: "Interview -> Decision — USCIS interview, then approval and Green Card by mail." },
    ],
    forms: [
      { code: "I-130", name: "Petition for Alien Relative", description: "Proves the family relationship.", requirement: "Required", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-130A", name: "Supplemental Information for Spouse Beneficiary", description: "Added when the beneficiary is a spouse.", requirement: "If spouse", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-485", name: "Application to Register Permanent Residence or Adjust Status", description: "The Green Card application itself. Edition 09/18/26 mandatory · paper only.", requirement: "Required", govFee: "$1,440", govFeeNote: "Paper only · Ed. 09/18/26", govFeeKind: "uscis" },
      { code: "I-864", name: "Affidavit of Support", description: "Sponsor's financial promise. Edition 08/24/26 mandatory since Oct 1, 2026. Add I-864A if a household member's income is used, or a second I-864 from a joint sponsor.", requirement: "Required", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-693", name: "Medical Exam & Vaccination Record", description: "Sealed civil-surgeon envelope, filed upfront with the I-485. Do not open the seal. Valid only while that I-485 stays pending.", requirement: "Required upfront", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization — category (c)(9)", description: "Work permit while the I-485 is pending.", requirement: "Optional", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-131", name: "Travel Document — Advance Parole", description: "Permission to travel and return while the I-485 is pending. Leaving without it can abandon the case.", requirement: "Optional", govFee: CONFIRM, govFeeNote: "Advance Parole — see also Bundle 13 for the 04/22/26 edition rule", govFeeKind: "uscis" },
    ],
    notes: [
      "Client's options inside this bundle: file with or without the work permit (I-765) and with or without Advance Parole (I-131). The I-130, I-485, I-864, and I-693 are not optional.",
    ],
    proofToGather:
      "IDs and civil documents (birth / marriage certificates + certified translations), proof of the relationship, sponsor tax transcripts, W-2s and pay evidence, and the sealed I-693 medical envelope.",
    sponsorCheck: true,
  },
  {
    number: 2,
    bundlePriceId: "consular-family",
    title: "Consular Processing — Family, Beneficiary Outside the U.S.",
    category: "Family",
    intro:
      "For a relative who lives abroad. There is no I-485 — the case moves USCIS -> National Visa Center (NVC) -> embassy/consulate interview in their country.",
    stagesSummary:
      "Stage 1: I-130 + I-130A (petition). Stage 2: NVC — DS-260 + I-864 + civil documents + police certificates (after the I-130 is approved).",
    stages: [
      { title: "Stage 1 · USCIS", detail: "Petition — file I-130 (+ I-130A if spouse). Wait for approval." },
      { title: "Stage 2 · NVC", detail: "Visa application + support — DS-260 online, I-864, civil documents and police certificates uploaded to CEAC." },
      { title: "Stage 3 · Consulate", detail: "Medical + Interview — panel-physician medical abroad, interview, immigrant visa issued, then travel to the U.S." },
    ],
    forms: [
      { code: "I-130", name: "Petition for Alien Relative", description: "Stage 1 — filed with USCIS.", requirement: "Required · Stage 1", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-130A", name: "Supplemental Information for Spouse Beneficiary", description: "Added when the beneficiary is a spouse.", requirement: "If spouse", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "DS-260", name: "Immigrant Visa Electronic Application", description: "Stage 2 — filed online with the Department of State / NVC, not USCIS.", requirement: "Required · Stage 2", govFee: CONFIRM, govFeeNote: "Online — Dept. of State / NVC", govFeeKind: "state" },
      { code: "I-864", name: "Affidavit of Support", description: "Stage 2 — edition 08/24/26, with tax transcripts and income evidence. + I-864A for a household member, or a joint sponsor I-864 if needed.", requirement: "Required · Stage 2", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "CIVIL", name: "Civil & police certificates", description: "Birth, marriage, divorce, and police certificates per the NVC country list — with certified English translations.", requirement: "Required · Stage 2", govFee: CONFIRM, govFeeNote: "Evidence — gather per NVC country list; no USCIS form fee", govFeeKind: "none" },
    ],
    notes: [
      "Key difference clients miss: no work permit and no Advance Parole in consular processing — the beneficiary waits outside the U.S. until the visa is issued.",
    ],
    proofToGather:
      "Passport, civil and police certificates exactly as listed for the beneficiary's country by NVC, sponsor tax transcripts and income evidence, and certified English translations of every foreign-language document.",
    sponsorCheck: true,
  },
  {
    number: 3,
    bundlePriceId: "k1-fiance",
    title: "Fiancé(e) K-1 Visa & Marriage Adjustment",
    category: "Family",
    intro:
      "A U.S. citizen petitions for a fiancé(e) abroad. Three separate stages — the Green Card bundle only starts after entry and marriage in the U.S.",
    stagesSummary:
      "Stage 1: I-129F. Stage 2: DS-160 + I-134 (consulate). Stage 3: I-485 + I-864 + I-693 + I-765 + I-131 (after the marriage, in the U.S.).",
    stages: [
      { title: "Stage 1 · USCIS Petition", detail: "I-129F — prove the relationship and that you met in person within the last 2 years." },
      { title: "Stage 2 · Consulate", detail: "K-1 visa interview — DS-160 + I-134 + medical abroad. Visa issued -> fiancé(e) enters the U.S." },
      { title: "Stage 3 · In the U.S.", detail: "Marry within 90 days -> Adjust — marriage must happen within 90 days of entry, then file the full I-485 bundle." },
    ],
    forms: [
      { code: "I-129F", name: "Petition for Alien Fiancé(e)", description: "Stage 1.", requirement: "Required · Stage 1", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "DS-160", name: "Online Nonimmigrant Visa Application", description: "Stage 2 — Department of State.", requirement: "Required · Stage 2", govFee: CONFIRM, govFeeNote: "Online — Dept. of State", govFeeKind: "state" },
      { code: "I-134", name: "Declaration of Financial Support", description: "Stage 2 — support declaration for the K-1 interview (this is not the I-864).", requirement: "Required · Stage 2", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-485 +", name: "Full Adjustment Bundle — Stage 3", description: "I-485 + I-864 (Ed. 08/24/26) + I-693 sealed medical + optional I-765 + optional I-131. Same rules as Bundle 1. The government fee shown is the I-485 fee.", requirement: "Required · Stage 3", govFee: "$1,440", govFeeNote: "Paper only · Ed. 09/18/26 (the I-485 fee)", govFeeKind: "uscis" },
    ],
    notes: [],
    proofToGather:
      "Proof you met in person within the last 2 years, relationship evidence (photos, messages, travel records), and — for Stage 3 — the U.S. marriage certificate plus the full Bundle 1 evidence set.",
    sponsorCheck: true,
  },
  {
    number: 4,
    bundlePriceId: "remove-conditions",
    title: "Remove Conditions on Residence — 2-Year Green Card",
    category: "Family",
    intro:
      "For marriage-based conditional residents. This is a deadline case: file inside the 90-day window before the 2-year card expires — not before, not after.",
    stagesSummary:
      "1 stage: file in the 90-day window before the 2-year card expires (joint filing, or waiver with evidence).",
    stages: [
      { title: "Window opens", detail: "90 days before expiry — count back 90 days from the card's expiration date." },
      { title: "File", detail: "I-751 + evidence packet — receipt notice extends the card while USCIS decides; carry it with the expired card." },
      { title: "Finish", detail: "Biometrics -> 10-year card — interview is possible. Approval issues the 10-year Green Card." },
    ],
    forms: [
      { code: "I-751", name: "Petition to Remove Conditions on Residence", description: "Joint filing with the spouse, or a waiver filing (see below).", requirement: "Required", govFee: "$750", govFeeNote: "Paper only", govFeeKind: "uscis" },
      { code: "EVID.", name: "Joint bona fide marriage evidence", description: "Joint taxes, lease/mortgage, joint bank accounts, insurance, children's birth certificates, photos — covering the full 2 years, not just recent months.", requirement: "Required — joint filing", govFee: CONFIRM, govFeeNote: "Evidence — no USCIS form fee", govFeeKind: "none" },
      { code: "WAIVER", name: "Waiver evidence — divorced, widowed, or abused", description: "Final divorce decree, death certificate, or abuse evidence replaces the joint filing. Abuse-based waivers: the client may file DIY or use a preparer for clerical help only — Attorney / DOJ recommended.", requirement: "If it applies", optionsNote: true, govFee: CONFIRM, govFeeNote: "Evidence — no USCIS form fee", govFeeKind: "none" },
    ],
    notes: [
      "Miss the window = status at risk. Late filings need a good-cause explanation — route any late or waiver case to an Attorney / DOJ rep before filing.",
    ],
    proofToGather:
      "Bona fide marriage evidence covering the full 2 years — joint taxes, lease / mortgage, joint bank and insurance records, children's birth certificates, and photos spread across the whole period, not just recent months.",
  },
  {
    number: 5,
    bundlePriceId: "citizenship",
    title: "Naturalization & Citizenship",
    category: "Citizenship & Cards",
    intro:
      "Two different cases live here: a Green Card holder applying to become a citizen (N-400), and a person who already derived or acquired citizenship through a parent and needs the certificate to prove it (N-600).",
    stagesSummary:
      "1 stage: N-400 (plus I-912 if income is at or below 150% of the Federal Poverty Guidelines, or the reduced fee; plus N-648 if a medical exception is needed). N-600 is a separate path — see the 'Lost Your Proof of Citizenship?' section below.",
    stages: [
      { title: "N-400 · Stage 1", detail: "File + biometrics — file online or by paper, then fingerprints." },
      { title: "N-400 · Stage 2", detail: "Interview + civics test — English and civics testing at the interview (exceptions via N-648)." },
      { title: "N-400 · Stage 3", detail: "Oath ceremony — Certificate of Naturalization issued at the oath." },
    ],
    forms: [
      { code: "N-400", name: "Application for Naturalization", description: "Option A — standard naturalization. The $380 reduced fee is requested inside N-400 Part 10 — there is no separate reduced-fee form.", requirement: "Required", govFee: "$710 online / $760 paper", govFeeNote: "$380 reduced · $0 with approved waiver · Online or paper", govFeeKind: "uscis" },
      { code: "I-912", name: "Request for Fee Waiver", description: "If household income is at or below 150% of the 2026 Federal Poverty Guidelines, or a qualifying hardship/means-tested benefit applies. If approved, the N-400 fee is $0.", requirement: "If eligible — choose waiver OR reduced fee, not both", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "N-648", name: "Medical Certification for Disability Exceptions", description: "Completed by a medical professional when a disability prevents meeting the English/civics requirements.", requirement: "If needed", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "N-600", name: "Application for Certificate of Citizenship", description: "Option B — certificate of citizenship (derived / acquired). For a person who became a citizen automatically through a U.S. citizen parent. This proves citizenship — it does not grant it. Can be filed on its own (standalone).", requirement: "Required for Option B", govFee: CONFIRM, govFeeKind: "uscis", serviceNote: "Our service fee: Prepared With You $250 flat. (Corrected Dec 10, 2026 — the uploaded sheet's tier prices $350 / $475 / $599 are retired.)" },
    ],
    notes: [],
    proofToGather:
      "Copy of the Green Card, tax returns, travel / trip records, and Selective Service proof where it applies. For N-600: the parent's citizenship proof and proof of the parent–child relationship.",
  },
  {
    number: 6,
    bundlePriceId: "green-card-renewal",
    title: "Green Card Renewal / Replacement",
    category: "Citizenship & Cards",
    intro:
      "For 10-year Green Cards that are expiring, expired, lost, stolen, damaged, or need a legal name change. One form does the job — this is the most common standalone filing.",
    stagesSummary: "1 stage: I-90.",
    stages: [],
    forms: [
      { code: "I-90", name: "Application to Replace Permanent Resident Card", description: "Renewal or replacement. File up to 6 months before a 10-year card expires.", requirement: "Required · Often filed standalone", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-912", name: "Request for Fee Waiver", description: "Added only if the client qualifies financially.", requirement: "If eligible", govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "Do not use I-90 for a 2-year conditional card — that is Bundle 4 (I-751). Do not use I-90 if removal proceedings or certain criminal issues exist — route to Attorney / DOJ first.",
    ],
    proofToGather:
      "Copy of the current Green Card (front and back), plus the court order for any legal name change.",
  },
  {
    number: 7,
    bundlePriceId: "tps",
    title: "Temporary Protected Status (TPS)",
    category: "Protection",
    intro:
      "Registration or re-registration for nationals who already hold TPS under a still-active designation. Designations change — always check uscis.gov/TPS before filing.",
    stagesSummary:
      "1 stage: I-821 + I-765 (I-131 optional; I-601 only if applicable).",
    stages: [
      { title: "Stage 1", detail: "Register / Re-register — file I-821 online via myUSCIS or by mail during the designation's open window." },
      { title: "Stage 2", detail: "Biometrics — $30 biometrics fee (re-registration)." },
      { title: "Stage 3", detail: "Work permit (EAD) — I-765 decided with the TPS case — categories (a)(12) approved TPS / (c)(19) pending prima facie." },
    ],
    forms: [
      { code: "I-821", name: "Application for Temporary Protected Status", description: "Every initial registration and re-registration. Oct 16, 2026 fees: $520 initial (H.R. 1 statutory fee, cannot be waived) + $30 biometrics — for filings postmarked on or after Oct 16, 2026. Statutory and regular fees are paid separately.", requirement: "Required", govFee: "$520 + $30 biometrics", govFeeNote: "Online (myUSCIS) or mail · H.R. 1 fee cannot be waived", govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization — (a)(12) or (c)(19)", description: "Almost always bundled with the I-821. First-time TPS work permit: H.R. 1 fee $570 in addition to the regular I-765 fee (Oct 16, 2026 rule). H.R. 1 fees cannot be waived.", requirement: "Optional — usually filed", govFee: "First TPS EAD: + $570 H.R. 1", govFeeNote: "On top of the regular I-765 fee · Paid separately · cannot be waived", govFeeKind: "uscis" },
      { code: "I-131", name: "Travel Document — TPS travel authorization", description: "Only if the client must travel and return.", requirement: "Optional", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-912", name: "Request for Fee Waiver — limited", description: "May cover the $30 biometrics / standard regulatory fees where applicable. It can never waive H.R. 1 statutory fees.", requirement: "Limited scope", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-601", name: "Waiver of Grounds of Inadmissibility", description: "Only if an inadmissibility ground applies and was not already waived.", requirement: "If it applies", optionsNote: true, govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "TPS is designated for only these 2 countries (per the sheet): El Salvador, Ukraine — designated, decision pending. Only individuals who already hold TPS under one of these designations keep protection and work authorization while DHS's decision is pending. Lebanon TPS is terminated effective Feb 12, 2027. Sudan TPS is terminated effective Feb 16, 2027 — work permits under Sudan TPS (A12/C19) stay valid through Feb 16, 2027, even if the card date has passed.",
      "Not active — do not file TPS (terminated in 2025–2026 per the sheet): Haiti, Venezuela, Honduras, Nicaragua, Afghanistan, Cameroon, Nepal, Yemen, Syria, Burma/Myanmar, South Sudan, Somalia, and Ethiopia. Former holders need other pathways — family petition, asylum, or adjustment — reviewed with a qualified immigration attorney.",
      "Supporting documents — every TPS packet: identity & nationality (passport, birth certificate with photo ID, or national ID from the TPS country); date of entry (passport entry stamp, Form I-94, or other entry record); continuous residence (rent receipts, utility bills, school / medical records, pay stubs, bank statements covering the required period); certified English translations for every foreign-language document (8 CFR 103.2(b)(3)).",
    ],
    proofToGather:
      "Identity and nationality proof, date-of-entry proof (passport stamp or Form I-94), continuous-residence proof, and certified English translations — the full supporting-documents checklist above goes in every TPS packet.",
  },
  {
    number: 8,
    bundlePriceId: "humanitarian",
    title: "Asylum & Humanitarian",
    category: "Protection",
    intro:
      "Three separate humanitarian paths. The client chooses how to file each one: file it themselves (DIY) — always open; get clerical help from a preparer (typing, formatting declarations, and organizing exhibits from the client's own records — no legal advice, no choosing the form, no writing the legal claim); or use an Attorney / DOJ representative — recommended.",
    stagesSummary:
      "Stage 1: the petition (I-589 asylum, I-918 + Supplement B for U, or I-360 for VAWA/SIJS). Stage 2: work permit / adjustment — I-765 (c)(8) after the waiting period for asylum; I-192 + I-765 for U; I-485 + I-864W + I-765 + I-131 for VAWA/SIJS.",
    stages: [
      { title: "Path A · Step 1", detail: "File I-589 — generally within 1 year of arrival. No USCIS filing fee for the I-589 itself beyond the statutory fee shown below." },
      { title: "Path A · Step 2", detail: "Waiting period — the work-permit clock counts from the filed I-589. Delays caused by the applicant can stop the clock." },
      { title: "Path A · Step 3", detail: "Then file I-765 (c)(8) — work permit becomes fileable after the waiting period (150 days to file; EAD eligibility at 180 days on the clock)." },
      { title: "Path B · U status", detail: "I-918 + Supplement B law-enforcement certification; I-192 and I-765 as the case needs." },
      { title: "Path C · VAWA / SIJS", detail: "I-360 self-petition, then I-485 + I-864W + I-765 + I-131 when a visa is available." },
    ],
    forms: [
      { code: "I-589", name: "Application for Asylum and for Withholding of Removal", description: "Followed later — not on day one — by the I-765. Deadline: asylum is generally due within 1 year of arrival. For asylum, the preparer does not write the legal claim — the claim must be in the client's own words and facts.", requirement: "Required", path: "Path A — Affirmative asylum", optionsNote: true, govFee: "$100 + $105/yr", govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization — category (c)(8)", description: "Filed after the waiting period above.", requirement: "After waiting period", path: "Path A — Affirmative asylum", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-918", name: "Petition for U Nonimmigrant Status", description: "Client may file DIY, or use a preparer for clerical help only. Attorney / DOJ recommended.", requirement: "Required", path: "Path B — U nonimmigrant status (crime victims)", optionsNote: true, govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-918B", name: "Supplement B — Law Enforcement Certification", description: "Signed by the certifying law-enforcement agency. Without it, there is no U case.", requirement: "Required", path: "Path B — U nonimmigrant status (crime victims)", govFee: CONFIRM, govFeeNote: "Must be signed by law enforcement", govFeeKind: "uscis" },
      { code: "I-192", name: "Advance Permission / Waiver", description: "If an inadmissibility ground applies.", requirement: "If needed", path: "Path B — U nonimmigrant status (crime victims)", optionsNote: true, govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization", description: "Work permit tied to the U petition / bona fide determination.", requirement: "Bundled", path: "Path B — U nonimmigrant status (crime victims)", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-360", name: "Petition for Amerasian, Widow(er), or Special Immigrant — VAWA self-petition", description: "Client may file DIY, or use a preparer for clerical help only. Attorney / DOJ recommended.", requirement: "Required", path: "Path C — VAWA self-petition (abused spouse / child / parent)", optionsNote: true, govFee: "$0 VAWA / SIJS · $515 other", govFeeKind: "uscis" },
      { code: "I-485", name: "Adjustment of Status", description: "Filed with or after the approved I-360, when a visa is available.", requirement: "Required", path: "Path C — VAWA self-petition (abused spouse / child / parent)", govFee: "$1,440", govFeeNote: "Paper only · Ed. 09/18/26", govFeeKind: "uscis" },
      { code: "I-864W", name: "Affidavit of Support Exemption", description: "VAWA self-petitioners are exempt from the I-864 — this form documents the exemption. Do not file an I-864 instead.", requirement: "Required — replaces I-864", path: "Path C — VAWA self-petition (abused spouse / child / parent)", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765 / I-131", name: "Work Permit + Travel Document", description: "Bundled with the I-485.", requirement: "Optional", path: "Path C — VAWA self-petition (abused spouse / child / parent)", govFee: CONFIRM, govFeeNote: "Confirm each at uscis.gov/fees", govFeeKind: "uscis" },
    ],
    notes: [
      "Client's options for all of Bundle 8: DIY — always unlocked (the client can file I-589, I-601, I-601A, I-212, I-192, and complex RFE / NOID responses themselves). Preparer — clerical help only (typing from the client's own information, translation, and assembly — never choosing the form, advising on eligibility, or writing the hardship statement or asylum legal claim). Attorney / DOJ recommended beside both options.",
      "Asylum warning: generally file within 1 year of arrival. Never give a VAWA or asylum client a filing promise as a preparer.",
    ],
    proofToGather:
      "The client's personal declaration, and the records the client provides — police, court, medical, and country-condition evidence. U cases cannot move without the signed Supplement B certification.",
  },
];

BUNDLES.push(
  {
    number: 9,
    bundlePriceId: "daca-renewal",
    title: "DACA Renewal",
    category: "Protection",
    intro:
      "Renewals only, for current or prior DACA recipients. No first-time DACA requests in this bundle. File early — USCIS recommends 120–150 days before expiry.",
    stagesSummary: "1 stage: I-821D + I-765 (c)(33) + I-765WS. Renewal only.",
    stages: [
      { title: "When", detail: "120–150 days before expiry — all three forms go together in one renewal packet." },
      { title: "Then", detail: "Biometrics -> New EAD — approval renews both DACA and the work permit." },
    ],
    forms: [
      { code: "I-821D", name: "Consideration of Deferred Action for Childhood Arrivals", description: "The DACA renewal request itself.", requirement: "Required", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization — category (c)(33)", description: "The work permit renewed with the DACA grant.", requirement: "Required", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765WS", name: "I-765 Worksheet", description: "Explains the economic necessity for working. A renewal without the worksheet is incomplete.", requirement: "Required", govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "New arrests, charges, or long trips outside the U.S. since the last grant? Stop and route to Attorney / DOJ before renewing.",
    ],
    proofToGather:
      "Prior DACA approval notices, a copy of the prior work permit (EAD), and passport-style photos exactly as the current form instructions require.",
  },
  {
    number: 10,
    bundlePriceId: "universal-supporting",
    title: "Universal Supporting Forms — Added to Any Bundle",
    category: "Support",
    intro:
      "These do not belong to one case type. They ride on top of almost every packet — payment, receipt alerts, records requests, and address changes.",
    stagesSummary:
      "Filed with any case, as needed: G-1450/G-1650 payment, G-1145 e-notification, G-639 records request, AR-11 address change within 10 days.",
    stages: [],
    forms: [
      { code: "G-1450", name: "Authorization for Credit Card Transactions", description: "Pay by U.S. card. One G-1450 per form / per fee — statutory H.R. 1 fees get their own separate payment form.", requirement: "Paper filings — choose G-1450 or G-1650", govFee: CONFIRM, govFeeNote: "Payment form — it pays the fee; no fee of its own", govFeeKind: "none" },
      { code: "G-1650", name: "Authorization for ACH Transactions", description: "Pay from a U.S. bank account. Never mix G-1450 and G-1650 in the same envelope.", requirement: "Paper filings — choose one method", govFee: CONFIRM, govFeeNote: "Payment form — it pays the fee; no fee of its own", govFeeKind: "none" },
      { code: "G-1145", name: "E-Notification of Application / Petition Acceptance", description: "Free text / email receipt alert for Lockbox filings. Clip it directly behind the payment form.", requirement: "Free · Always recommended", govFee: "Free", govFeeNote: "Paper Lockbox filings", govFeeKind: "uscis" },
      { code: "G-639", name: "FOIA / Privacy Act Request", description: "Request the client's prior immigration file before filing when history is unclear. Often filed standalone, ahead of any bundle.", requirement: "Standalone or pre-filing", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "AR-11", name: "Alien's Change of Address Card", description: "Required within 10 days of moving — online or by mail. Also update the address on every pending case.", requirement: "Within 10 days of a move · Free", govFee: "Free", govFeeNote: "Online or by mail", govFeeKind: "uscis", serviceNote: "Our service fee: $19.70 flat for AR-11 (the locked exception to the $250 per-form price)." },
      { code: "G-28", name: "Notice of Entry of Appearance as Attorney or Accredited Representative", description: "Only a licensed attorney or DOJ accredited representative can sign and file a G-28. A document preparer can never file one. Unlike waivers and asylum — the client's own applications — the G-28 is the representative's official entry of appearance; a client filing for themselves (DIY) does not file a G-28 at all.", requirement: "Attorney / DOJ only — no exception", govFee: CONFIRM, govFeeNote: "Attorney / DOJ only", govFeeKind: "none" },
    ],
    notes: [
      "Paper packet assembly order — top to bottom: (1) Payment form(s) on top — signed G-1450 or G-1650, one per form, separate forms for H.R. 1 statutory fees. (2) G-1145 — clipped directly behind the payment form(s). (3) Cover letter / packet index — itemized list of every form and exhibit inside. (4) Primary form(s) — current edition verified, original ink signatures where required. (5) Supporting evidence — clear single-sided copies; never send original civil certificates unless USCIS specifically requires them. (6) Certified English translations — signed Translator's Certification (8 CFR 103.2(b)(3)) behind each foreign-language document.",
      "Final check before mailing: confirm the current Lockbox / filing address on the official USCIS page for that form — addresses change without notice.",
    ],
    proofToGather:
      "Keep a copy of every payment form, the G-1145, and the mailing / tracking receipt in the case file for every packet sent.",
  },
  {
    number: 11,
    bundlePriceId: "extend-change-status",
    title: "Extend or Change Nonimmigrant Status — Visitors, Students, Dependents",
    category: "Status & Work",
    intro:
      "For someone in the U.S. on a temporary visa — B-1/B-2 visitor, F-1 student, or an H-4 / L-2 dependent — who needs to extend their stay or switch to another nonimmigrant category. Timing is everything: the filing must reach USCIS before the Form I-94 expires.",
    stagesSummary:
      "1 stage: I-539 + I-539A for each co-applicant (plus I-134 if a host/sponsor covers expenses; I-765 for OPT/CPT or eligible dependent work authorization).",
    stages: [
      { title: "Stage 1 · Check first", detail: "Read the I-94 — confirm the current status and the exact I-94 expiration date. The whole bundle is built around that date." },
      { title: "Stage 2 · File", detail: "I-539 packet — I-539 + one I-539A per co-applying spouse or child, with support and status evidence — filed before the I-94 expires." },
      { title: "Stage 3 · Wait", detail: "Biometrics -> Decision — a timely filing generally lets the applicant stay while USCIS decides — but no work unless separately authorized (see the I-765 option)." },
    ],
    forms: [
      { code: "I-539", name: "Application to Extend / Change Nonimmigrant Status", description: "The main application — one per family filing.", requirement: "Required", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-539A", name: "Supplemental Information for Co-Applicants", description: "One for each co-applying spouse or child riding on the same I-539.", requirement: "Per co-applicant", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-134", name: "Declaration of Financial Support", description: "When a U.S. host or sponsor is covering the visitor's expenses during an extended stay.", requirement: "If a host / sponsor pays", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization", description: "Only where the category allows it — student OPT/CPT-related filings or an eligible dependent work permit.", requirement: "If the category allows", govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "Client's options inside this bundle: extend the current status or change to a different nonimmigrant category; add co-applicants on I-539A; add the I-134 when a host is paying; add the I-765 only if the new/current category allows work.",
      "Late or after the I-94 expired? Stop — a late filing can end the option entirely. Route late, overstay, or status-violation cases to an Attorney / DOJ rep before filing anything.",
    ],
    proofToGather:
      "Passport and Form I-94, proof of current valid status, the reason and length of the extension/change, host/sponsor financial evidence when an I-134 is used, and certified translations of any foreign-language document.",
  },
  {
    number: 12,
    bundlePriceId: "cuban-adjustment",
    title: "Cuban Adjustment Act (CAA) Green Card — High Demand in Florida",
    category: "Family",
    intro:
      "For eligible Cuban natives/citizens — and their qualifying spouses and children — who were inspected and admitted or paroled into the U.S. and have been physically present for at least 1 year. This is its own adjustment path: it does not use the family-petition bundle.",
    stagesSummary:
      "1 stage: I-485 + I-693 + I-765 + I-131. Generally exempt from I-864 — confirm the current requirement at uscis.gov before filing.",
    stages: [
      { title: "Stage 1 · Qualify", detail: "Admission / parole + 1 year — confirm Cuban nationality/citizenship, an inspection, admission or parole, and 1 full year of physical presence." },
      { title: "Stage 2 · File", detail: "I-485 packet — I-485 + sealed I-693, with optional I-765 work permit and I-131 travel document filed together." },
      { title: "Stage 3 · Finish", detail: "Biometrics -> Interview -> Card — fingerprints, possible interview, then the Green Card by mail." },
    ],
    forms: [
      { code: "I-485", name: "Application to Register Permanent Residence or Adjust Status — CAA basis", description: "Filed on the Cuban Adjustment basis, not on an I-130. Edition 09/18/26 · paper only.", requirement: "Required", govFee: "$1,440", govFeeNote: "Paper only · Ed. 09/18/26", govFeeKind: "uscis" },
      { code: "I-693", name: "Medical Exam & Vaccination Record", description: "Sealed civil-surgeon envelope, filed with the I-485. Do not open the seal.", requirement: "Required", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization — Work Permit", description: "Work while the CAA adjustment is pending.", requirement: "Optional — usually filed", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-131", name: "Travel Document", description: "Travel authorization tied to the pending adjustment.", requirement: "Optional", govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "No Form I-864: Cuban Adjustment applicants are generally exempt from the public-charge Affidavit of Support (Form I-864) requirement — do not add an I-864 to this packet. Confirm the current requirement at uscis.gov before filing.",
    ],
    proofToGather:
      "Cuban birth certificate, passport, or other nationality proof; the parole or admission record (Form I-94 / parole document); proof of 1 year of physical presence (leases, bills, school/medical records); and certified English translations.",
  },
  {
    number: 13,
    bundlePriceId: "humanitarian-parole",
    title: "Humanitarian Parole & Re-Parole",
    category: "Protection",
    intro:
      "To request temporary entry into the U.S. for urgent humanitarian reasons or significant public benefit — or to extend (re-parole) someone already paroled. Parole is temporary permission to be in the U.S.; it is not a visa and not a Green Card.",
    stagesSummary:
      "Stage 1: I-131 + I-134 (initial parole). Stage 2: I-765 once paroled. Re-parole: I-131 + I-765 filed separately.",
    stages: [
      { title: "Stage 1 · Request", detail: "Sponsor files I-131 + I-134 — the U.S.-based supporter files the parole request with the financial support declaration and the humanitarian evidence." },
      { title: "Stage 2 · Review", detail: "USCIS decides -> Travel — if approved, USCIS issues the parole authorization / travel document so the beneficiary can travel to the U.S. and be paroled in." },
      { title: "Stage 3 · After entry", detail: "Work permit (I-765) — once paroled into the U.S., the parolee files Form I-765 for a work permit. Re-parole applicants file the I-765 separately as well." },
    ],
    forms: [
      { code: "I-131", name: "Application for Travel Documents, Parole Documents, and Arrival/Departure Records", description: "Edition rule — verified on the sheet: the 04/22/26 edition was published Nov 19, 2026. Starting Dec 21, 2026, USCIS accepts only the 04/22/26 edition and rejects prior editions submitted or postmarked on or after that date; the 01/20/25 edition is accepted through Dec 20, 2026.", requirement: "Required · Watch the edition", govFee: CONFIRM, govFeeNote: "Ed. 04/22/26 only from Dec 21, 2026", govFeeKind: "uscis" },
      { code: "I-134", name: "Declaration of Financial Support", description: "The supporter's financial declaration — required for initial parole requests.", requirement: "Required — initial parole", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization — Work Permit", description: "Filed once the person is paroled into the U.S. — not before entry. Re-parole applicants file it separately.", requirement: "After parole / with re-parole", govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "Edition trap: a parole packet mailed on the old I-131 edition on or after Dec 21, 2026 is rejected on sight. Check the edition date printed on the form before the envelope is sealed — Gate 1.",
    ],
    proofToGather:
      "Evidence of the urgent humanitarian reason or significant public benefit, the supporter's financial documents for the I-134, and copies of the beneficiary's passport / ID — with certified translations.",
  },
  {
    number: 14,
    bundlePriceId: "t-visa",
    title: "T Nonimmigrant Status — Human Trafficking Survivors",
    category: "Protection",
    intro:
      "For survivors of a severe form of trafficking in persons (labor or sex trafficking) who are in the U.S. because of the trafficking. Safety and confidentiality come first. The client may file DIY, use a preparer for clerical help only, or use an Attorney / DOJ representative — recommended.",
    stagesSummary:
      "Stage 1: I-914 + Supplement A (plus I-192 if needed). Stage 2: I-765 Bona Fide Determination EAD.",
    stages: [
      { title: "Stage 1 · File", detail: "I-914 packet — I-914 + personal declaration + trafficking evidence; Supplement A for each qualifying family member; I-765 filed at the same time." },
      { title: "Stage 2 · While pending", detail: "Bona Fide Determination -> EAD — a bona fide determination can bring a work permit while the full case is still being decided." },
      { title: "Stage 3 · Decision", detail: "T status granted — approval grants T nonimmigrant status for the principal and any approved family members." },
    ],
    forms: [
      { code: "I-914", name: "Application for T Nonimmigrant Status", description: "Edition: a 09/14/26 edition has been reported — not confirmed on this sheet. Verify the current edition at uscis.gov before filing.", requirement: "Required", optionsNote: true, govFee: CONFIRM, govFeeNote: "Verify edition at uscis.gov", govFeeKind: "uscis" },
      { code: "I-914A", name: "Supplement A — Application for Family Member of a T-1 Recipient", description: "One for each qualifying family member.", requirement: "Per family member", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765", name: "Employment Authorization — Bona Fide Determination EAD", description: "Filed concurrently with the I-914 so the work permit can issue on a bona fide determination.", requirement: "Filed concurrently", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-192", name: "Advance Permission to Enter as a Nonimmigrant — Waiver", description: "Only if an inadmissibility ground applies.", requirement: "If needed", optionsNote: true, govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "Client's options: the client can file DIY, or use a preparer for clerical help only — typing, formatting the declaration, and organizing exhibits from the client's own information. The preparer does not choose the form, advise on eligibility, or write the legal argument. Attorney / DOJ recommended — especially where a waiver is involved.",
    ],
    proofToGather:
      "The survivor's personal declaration, trafficking evidence and records the client provides, any law-enforcement cooperation records, ID documents, and certified translations.",
  },
  {
    number: 15,
    bundlePriceId: "inadmissibility-waivers",
    title: "Inadmissibility Waivers — Unlawful Presence & Prior Violations",
    category: "Waivers",
    intro:
      "When an applicant needs a waiver before or during consular or adjustment processing — unlawful presence, fraud/misrepresentation, or a prior deportation/removal. The client chooses the path: file it themselves (DIY — always unlocked), get clerical help from a preparer (typing, translation, assembly only), or use an Attorney / DOJ representative — recommended. A preparer does not choose the waiver, does not advise whether the client qualifies, and does not write the hardship argument.",
    stagesSummary:
      "Stage 1: I-601A (provisional, before leaving the U.S.) or I-601 / I-212. DIY is always allowed; a preparer gives clerical help only; attorney / DOJ-accredited representative recommended.",
    stages: [
      { title: "Stage 1 · Identify", detail: "Name the ground — name the exact ground of inadmissibility: unlawful presence, fraud, criminal, medical, or prior removal. The ground determines which waiver fits. An Attorney / DOJ rep can advise on this; a preparer cannot." },
      { title: "Stage 2 · Build", detail: "Hardship + equities evidence — extreme-hardship evidence for the qualifying relative, plus rehabilitation and equities records, assembled into the packet." },
      { title: "Stage 3 · File", detail: "Waiver decision — I-601A is decided before the applicant departs for the consular interview. I-601 is filed in the consular/adjustment flow for the case. I-212 asks permission to reapply after removal." },
    ],
    forms: [
      { code: "I-601A", name: "Provisional Unlawful Presence Waiver", description: "Filed inside the U.S. before departing for the consular interview, with extreme-hardship evidence for the qualifying relative. For waivers, the hardship statement must be the client's own — a preparer types it, but does not write the legal argument.", requirement: "Path A — provisional", optionsNote: true, govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-601", name: "Waiver of Grounds of Inadmissibility", description: "The general waiver — fraud, misrepresentation, unlawful presence, or medical/criminal grounds.", requirement: "Path B — general", optionsNote: true, govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-212", name: "Permission to Reapply for Admission After Deportation or Removal", description: "For an applicant with a prior deportation/removal order who needs consent to reapply.", requirement: "Path C — after removal", optionsNote: true, govFee: CONFIRM, govFeeKind: "uscis" },
    ],
    notes: [
      "Your options — pick one for every waiver in Bundle 15: (1) File it yourself (DIY) — always unlocked, with your own information and your own hardship statement. (2) Preparer — clerical help only: type the form from your information, translate, and assemble the packet; they do not choose the waiver, advise whether you qualify, or write the hardship argument. (3) Attorney / DOJ — recommended: choosing between I-601A, I-601, and I-212 — and arguing extreme hardship — is legal work an attorney or DOJ rep can do for you.",
    ],
    proofToGather:
      "Extreme-hardship evidence for the qualifying relative (medical, financial, educational, country conditions), court and police records, and rehabilitation / equities evidence — assembled in the packet. If an Attorney / DOJ rep is helping, follow their direction; if filing DIY or with preparer clerical help, the evidence and hardship statement are the client's own.",
  },
  {
    number: 16,
    bundlePriceId: "employment-based",
    title: "Employment-Based Green Card & Worker Petitions",
    category: "Status & Work",
    intro:
      "For employers and professionals. Two paths: the immigrant-worker path that ends in a Green Card (I-140 -> I-485), and the temporary-worker petition (I-129) that brings or extends a worker in a nonimmigrant category.",
    stagesSummary:
      "Stage 1: I-140 (or I-129 + I-907 premium processing). Stage 2: I-485 + Supplement J + I-693 + I-765 + I-131.",
    stages: [
      { title: "Path A · Stage 1", detail: "Petition — I-140: employer petitions for the worker (labor certification first, where the category requires it)." },
      { title: "Path A · Stage 2", detail: "Adjust — I-485 + Supplement J: when a visa number is available: I-485 + Supp J job-offer confirmation + sealed I-693." },
      { title: "Path A · Stage 3", detail: "While pending — work / travel -> Card: optional I-765 and I-131 while the I-485 waits, then the Green Card." },
      { title: "Path B", detail: "Temporary worker petition — I-129 (with I-907 premium processing where eligible and chosen)." },
    ],
    forms: [
      { code: "I-140", name: "Immigrant Petition for Alien Workers", description: "Stage 1 — the employer's petition for the worker.", requirement: "Required · Stage 1", path: "Path A — Immigrant worker adjustment", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-485", name: "Adjustment of Status — employment-based", description: "Stage 2. Edition 09/18/26 · paper only.", requirement: "Required · Stage 2", path: "Path A — Immigrant worker adjustment", govFee: "$1,440", govFeeNote: "Paper only · Ed. 09/18/26", govFeeKind: "uscis" },
      { code: "I-485J", name: "Supplement J — Confirmation of Bona Fide Job Offer or Request for Job Portability", description: "Confirms the job offer behind the I-485 is real and still open.", requirement: "Required with I-485", path: "Path A — Immigrant worker adjustment", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-693", name: "Medical Exam & Vaccination Record", description: "Sealed civil-surgeon envelope, filed with the I-485.", requirement: "Required", path: "Path A — Immigrant worker adjustment", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-765 / I-131", name: "Work Permit + Travel Document", description: "Optional filings while the employment-based I-485 is pending.", requirement: "Optional", path: "Path A — Immigrant worker adjustment", govFee: CONFIRM, govFeeNote: "Confirm each at uscis.gov/fees", govFeeKind: "uscis" },
      { code: "I-129", name: "Petition for a Nonimmigrant Worker", description: "The employer's petition to bring in, extend, or change a temporary worker.", requirement: "Required · Path B", path: "Path B — Temporary worker petition", govFee: CONFIRM, govFeeKind: "uscis" },
      { code: "I-907", name: "Request for Premium Processing", description: "Optional speed-up for eligible I-140 / I-129 petitions.", requirement: "Optional", path: "Path B — Temporary worker petition", govFee: CONFIRM, govFeeNote: "USCIS premium fee itself is confirmed at filing", govFeeKind: "uscis", serviceNote: "Our service fee: $0 — I-907 is not a billable form in the flat model (Dec 10, 2026); it rides on the I-140 / I-129 it speeds up. (Corrected — the uploaded sheet's 'quoted, no locked price' wording is superseded.)" },
    ],
    notes: [
      "Client's options inside this bundle: Path A, Path B, or both in sequence (I-129 worker first, I-140 -> I-485 later); premium processing (I-907) is the employer's choice on eligible petitions.",
    ],
    proofToGather:
      "The bona fide job offer and Supplement J support, employer business documents, the worker's credentials and prior status records, and certified translations.",
  }
);

const N565 = {
  title: "Lost Your Proof of Citizenship? — Form N-565",
  intro:
    "If you lost, had stolen, or damaged your Certificate of Naturalization or Certificate of Citizenship — or it has wrong information on it — file Form N-565, Application for Replacement Naturalization/Citizenship Document. It replaces proof USCIS already issued — it does NOT grant citizenship.",
  forms: [
    {
      code: "N-565",
      name: "Application for Replacement Naturalization/Citizenship Document",
      description:
        "Replaces a lost, stolen, damaged, or incorrect Certificate of Naturalization or Certificate of Citizenship. Form edition 02/27/25. Fee waiver possible with Form I-912.",
      requirement: "The replacement form",
      govFee: "$505 online / $555 paper",
      govFeeNote:
        "$0 if USCIS made the error · Form G-1055, ed. 09/09/26 · verified Dec 4, 2026 (per the sheet) · always confirm the current fee at uscis.gov/fees before you pay",
      govFeeKind: "uscis" as GovFeeKind,
      serviceNote:
        "Our service fee: Prepared With You $250 flat. (Corrected Dec 10, 2026 — the uploaded sheet's 'Basic $250 / Standard $425 / Premium $599' tier prices are retired.)",
    },
    {
      code: "N-600",
      name: "Application for Certificate of Citizenship — never had a certificate?",
      description:
        "If you never had a certificate and need to prove you are a U.S. citizen (for example, born abroad to a U.S. citizen parent), file Form N-600 instead — see also Bundle 5, Option B.",
      requirement: "If you never had a certificate",
      govFee: CONFIRM,
      govFeeKind: "uscis" as GovFeeKind,
      serviceNote:
        "Our service fee: Prepared With You $250 flat. (Corrected Dec 10, 2026 — the uploaded sheet's tier prices $350 / $475 / $599 are retired.)",
    },
  ] as CheatsheetForm[],
  notes: [
    "Lost your green card instead? That is Form I-90 (Bundle 6), not N-565. N-565 is only for citizenship certificates USCIS already issued.",
  ],
};

const SINGLE_FORM_FINDER = [
  { form: "I-90", when: "Only the 10-year Green Card needs renewal / replacement.", watchOut: "2-year card? That's I-751 (Bundle 4)." },
  { form: "I-765", when: "Only a work-permit renewal under an existing category (e.g., pending I-485 (c)(9), TPS, DACA (c)(33) with its bundle).", watchOut: "Category controls eligibility — confirm the (c)( ) code first." },
  { form: "I-131", when: "Only travel authorization is needed on an existing pending case / status.", watchOut: "Travel can affect the underlying case — Attorney / DOJ check if unsure." },
  { form: "N-600", when: "The client is already a citizen through a parent and only needs proof.", watchOut: "It proves citizenship; it does not grant it." },
  { form: "N-565", when: "The client's Certificate of Naturalization or Certificate of Citizenship was lost, stolen, damaged, or has wrong information — they need a replacement.", watchOut: "It replaces proof USCIS already issued; it does not grant citizenship. Lost green card? That's I-90, not N-565." },
  { form: "G-639", when: "The office needs the client's prior file before choosing a bundle.", watchOut: "FOIA can take months — order it early." },
  { form: "AR-11", when: "The client moved. Nothing else is being filed.", watchOut: "Due within 10 days; also update every pending receipt number." },
  { form: "I-539", when: "Only an extension of stay or change of status is needed (Bundle 11, without co-applicants or work).", watchOut: "Must be filed before the I-94 expires." },
  { form: "I-129 / I-907", when: "An employer files only the temporary-worker petition, with premium processing if chosen (Bundle 16, Path B).", watchOut: "I-907 is not a billable form in the flat model — $0 service fee; it rides on the I-129. (Corrected Dec 10, 2026 — the sheet's 'quoted, no locked price' wording is superseded.)" },
  { form: "I-864 only", when: "NVC / consular stage asks for the Affidavit of Support by itself (Bundle 2, Stage 2).", watchOut: "Edition 08/24/26 only." },
  { form: "Translation only", when: "Client needs a certified English translation + Translator's Certification for any filing.", watchOut: "Certification language: 8 CFR 103.2(b)(3)." },
];

const FEE_SPOT_CHECKS = [
  { label: "I-485", value: "$1,440 paper (09/18/26 ed.)" },
  { label: "I-751", value: "$750 paper only" },
  { label: "N-400", value: "$710 online / $760 paper / $380 reduced / $0 waiver" },
  { label: "I-821 TPS initial", value: "$520 + $30 biometrics" },
  { label: "First TPS I-765", value: "$570 H.R. 1 fee plus the regular I-765 fee" },
  { label: "I-589", value: "$100 + $105/yr" },
  { label: "I-360", value: "$0 VAWA/SIJS, $515 other" },
  { label: "I-130", value: "to be confirmed" },
  { label: "Every other form", value: "confirm at uscis.gov/fees" },
];

/** Staff seat facts — founder rulings, Dec 12, 2026 (migration
 *  0064, src/lib/staffSeat.ts). The DOJ line is NOT decided: the
 *  rulings named the $49 and $99 rows only, so DOJ / nonprofit
 *  plans carry no seat until the founder rules otherwise. */
const STAFF_SEAT_FACTS = [
  {
    label: "Preparer rent $49/mo",
    value: "One staff seat included — your helper works in your shop, under your name.",
  },
  {
    label: "Attorney rent $99/mo",
    value: "One staff seat included — your assistant works in your office, under your name.",
  },
  {
    label: "Second seat",
    value: "Not sold. One seat is included in your rent. Additional seats are not offered yet.",
  },
  {
    label: "DOJ / nonprofit plans",
    value: "Not decided — the Dec 12, 2026 rulings named the $49 and $99 rows only, so DOJ plans carry no staff seat yet.",
  },
];

const DISCLOSURE =
  "We are document preparers, not attorneys. We provide clerical form preparation and document assembly from information you provide. We do not give legal advice, do not represent you before USCIS, and cannot tell you which immigration benefit you qualify for. You may always file your own forms yourself (DIY), including waivers and asylum, and you may use a document preparer for clerical help only — typing from your information, translation, and packet assembly; a preparer does not choose your form, advise whether you qualify, or write your legal argument, and Attorney / DOJ help is recommended for those cases. Form G-28 is the exception: only a licensed immigration attorney or DOJ accredited representative can file it. Government fees change. Confirm the current fee at uscis.gov/fees before you pay — and confirm TPS designations at uscis.gov/TPS and form editions on each form's USCIS page on the day you file. This cheatsheet reflects the rules stated on it, including the October 16, 2026 fee adjustments; it is a preparation reference, not legal advice.";

function buildCheatsheet(): OwnerCheatsheet {
  const byId = new Map(BUNDLE_PRICES.map((d) => [d.id, d]));
  const bundles: ServedBundle[] = BUNDLES.map((b) => {
    const def = byId.get(b.bundlePriceId);
    if (!def) {
      throw new Error(
        `ownerCheatsheet: bundle ${b.number} references unknown bundlePrices id "${b.bundlePriceId}"`
      );
    }
    return {
      ...b,
      serviceFee: serviceFeeFor(def),
      billableForms: def.paths
        ? def.paths.flatMap((p) => p.billableForms)
        : def.billableForms,
    };
  });
  return {
    ...FRONT,
    bundles,
    n565: N565,
    singleFormFinder: SINGLE_FORM_FINDER,
    feeSpotChecks: FEE_SPOT_CHECKS,
    staffSeatFacts: STAFF_SEAT_FACTS,
    feeSpotCheckNote:
      "Fee spot-checks (Oct 16, 2026 rules, per the sheet). H.R. 1 statutory fees cannot be waived and are paid separately. Every figure here is a government fee — verify the current amount before quoting.",
    disclosure: DISCLOSURE,
  };
}

/** The whole cheatsheet, served to the owner only. Base gate is
 *  the same as getMoneyLadderExample: requireAdmin (role 'admin'
 *  — the admin login, nipteiapp@gmail.com). ONE cheatsheet-only
 *  widening, by the founder's own decision (Dec 10, 2026): her
 *  founder preparer account (thefeetwashers@gmail.com) also
 *  passes, so she can open the tool from either of her logins.
 *  The match is to HER account specifically — isFounderAccountId
 *  compares the caller's resolved account id to FOUNDER_ACCOUNT_ID
 *  (src/lib/founder.ts, the founder-routing source of truth) —
 *  never to role 'preparer' in general: every other preparer is
 *  still blocked. requireAdmin is NOT modified, and no other
 *  admin tool's gate changes. Blocked callers get an error body
 *  only — never any cheatsheet content. */
export function getOwnerCheatsheet(caller: AdminCaller | null): {
  status: number;
  body:
    | { ok: true; cheatsheet: OwnerCheatsheet }
    | { ok: false; error: string };
} {
  if (!caller) {
    return {
      status: 401,
      body: { ok: false, error: requireAdmin(null) as string },
    };
  }
  const error = requireAdmin(caller);
  if (error && !isFounderAccountId(caller.accountId)) {
    return { status: 403, body: { ok: false, error } };
  }
  return { status: 200, body: { ok: true, cheatsheet: buildCheatsheet() } };
}
