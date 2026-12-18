// Standalone bundle pages — /bundles/<slug> (Dec 11, 2026).
//
// Founder directive (Dec 11, 2026 ~2:10 PM EST): every bundle stands
// alone with its own pricing, separate from the one-by-one forms, and
// every bundle page carries a powerful, plain-language explanation of
// WHY its forms are filed together ("Why these forms travel
// together"). The explanation copy below is the locked client-facing
// wording — do not weaken the honesty lines (no approval is ever
// promised; preparer help is clerical only where the copy says so;
// crisis / safety information is never gated).
//
// Everything else on the pages is RESOLVED, never re-typed:
//   * prices + Stripe Price IDs from src/lib/bundlePrices.ts, with
//     the charged amount confirmed against the locked Stripe map
//     (src/lib/stripePrices.ts) — the asylum path is $850 all-in
//     there, not billable-forms x $250;
//   * stages, forms, document checklists from
//     src/lib/bundleCheatsheet.ts (the site's locked bundle data);
//   * USCIS / government fee lines from the cheatsheet's VERIFIED
//     per-form fee strings. A form whose fee the data does not state
//     as a confirmed figure shows the honest fallback — "Amount
//     confirmed from the current USCIS fee schedule before you pay"
//     — never an invented fee.
//
// Counting rules stay the locked ones (lib/bundlePrices.ts): I-130A
// free with I-130, I-693 prepared-not-counted, I-907 counts $0,
// supplements / worksheets / conditional forms count 0 in the base
// price. Bundles are PAY IN FULL ONLY and are sold as Prepared With
// You — Prepared For You is not sold on bundles (checkout normalizes
// it and says so; the pages state it plainly too).

import {
  getBundlePrice,
  type BundlePriceDef,
} from "./bundlePrices";
import {
  BUNDLES_CHEATSHEET,
  type CheatsheetBundle,
  type CheatsheetForm,
  type CheatsheetStage,
} from "./bundleCheatsheet";
import { getLockedPriceById } from "./stripePrices";
import { FORM_CHECKLIST_TEMPLATES } from "./formChecklists";

export interface BundlePageDef {
  /** Route slug under /bundles/. */
  slug: string;
  /** lib/bundlePrices.ts + lib/bundleCheatsheet.ts bundle id. */
  bundleId: string;
  /** Humanitarian only: the client buys ONE path, never all three. */
  pathId?: string;
  /** Page H1. */
  title: string;
  metaDescription: string;
  /** "Why these forms travel together" — locked copy, see header. */
  why: string;
  /** Verified policy / status notices shown in a notice box on the
   *  page (verified Dec 11, 2026 — see the resolver notes below). */
  extraNotes?: string[];
  /** Extra line rendered inside the price block (verified figures). */
  priceNote?: string;
  /** Replaces the cheatsheet sequence line when the cheatsheet text
   *  carries a now-stale status claim (TPS designations). */
  sequenceOverride?: string;
}

/** Verified Dec 11, 2026 against uscis.gov / federalregister.gov /
 *  travel.state.gov (founder verification pass): the Family
 *  Reunification Parole programs ended Dec 11, 2026 (91 FR 81505). */
export const FRP_ENDED_NOTE =
  "Family Reunification Parole programs for Colombia, Cuba, Ecuador, El Salvador, Guatemala, Haiti, and Honduras ended December 11, 2026. Standard I-130 family petitions are not affected. FRP parolees whose I-485 was received by USCIS on or before December 11, 2026 and is still pending are excepted; others receive individual notices with parole ending 60 days from their notice.";

/** Verified Dec 11, 2026 (Policy Alert PA-2026-19): USCIS address
 *  guidance effective January 8, 2027. */
export const AR11_GUIDANCE_NOTE =
  "USCIS guidance effective January 8, 2027: if you will be in the U.S. 30 days or more, report every address change to USCIS within 10 days — through your USCIS online account or Form AR-11. USPS mail forwarding does NOT count.";

export const BUNDLE_PAGES: BundlePageDef[] = [
  {
    slug: "family-adjustment",
    bundleId: "family-adjustment",
    title: "Family Adjustment (inside the U.S.)",
    metaDescription:
      "The Family Adjustment bundle: I-130, I-485, I-864, I-765 and I-131 prepared together — $999 for the full set of five forms (save $251), or $250 per form for a smaller selection, Pay in Full only — why these forms travel together, the price breakdown, and your personal checklist.",
    why: "A green card through family is not one form — it is a chain, and the case breaks at its weakest link. The I-130 proves the relationship is real. The I-485 is the green card application itself, and when the two are filed together, your loved one can stay in the United States while USCIS decides. The I-864 proves they will be supported — without it, the case can be denied even when everything else is perfect. The I-765 lets them work while they wait, and the I-131 lets them travel without abandoning the case. The I-693 is the sealed medical exam USCIS requires. File them apart and you buy months of delay and periods with no right to work or travel. Filed together, they protect the whole journey at once.",
  },
  {
    slug: "consular-family",
    bundleId: "consular-family",
    title: "Consular Processing Family",
    metaDescription:
      "The Consular Family bundle: I-130 first, then the DS-260 and I-864 at the National Visa Center — build your bundle at $250 per form (the full set is $500), Pay in Full only. Why the two stages must be filed in order, the price breakdown, and your checklist.",
    why: "When your relative is abroad, two governments handle the case in turn — and the order is everything. First the I-130 proves the relationship to USCIS and holds your place in line. Only then does the State Department open the visa case: the DS-260 is their visa application, the I-864 proves support before the interview is scheduled, and the civil and police records prove who they are and that nothing bars them. Skip a stage or file out of order and the case sits untouched. This bundle walks both stages in the only order that works.",
    extraNotes: [FRP_ENDED_NOTE],
    priceNote:
      "For a one-person case, the Department of State fees come to $445 — $325 DS-260 processing (per person) + $120 Affidavit of Support review (per case) — plus the $235 USCIS Immigrant Fee.",
  },
  {
    slug: "k1-fiance",
    bundleId: "k1-fiance",
    title: "Fiancé(e) K-1 & Marriage",
    metaDescription:
      "The K-1 Fiancé(e) bundle: I-129F, then the consulate stage, then adjustment after marriage — $250 per form, build your bundle (the full set is $1,500), Pay in Full only. Why the three stages are one story, the price breakdown, and your checklist.",
    why: "The K-1 is a journey in three acts. The I-129F asks permission for your fiancé(e) to come. The DS-160 and I-134 carry them through the consulate interview abroad. Then the clock starts: marry within 90 days of arrival, and the I-485 with the I-864 turns the visit into a green card — with the I-765 and I-131 so they can work and travel while it is decided, and the I-693 medical on file. Couples lose cases by treating these as separate errands. They are one story, and this bundle keeps the whole story together from first petition to green card.",
  },
  {
    slug: "cuban-adjustment",
    bundleId: "cuban-adjustment",
    title: "Cuban Adjustment Act (CAA)",
    metaDescription:
      "The Cuban Adjustment bundle: I-485, I-765 and I-131 under the Cuban Adjustment Act — $250 per form, build your bundle (the full set is $750), Pay in Full only, usually no I-864. Why these forms travel together, the price breakdown, and your checklist.",
    why: "The Cuban Adjustment Act gives Cubans a path most immigrants do not have: after one year physically present in the United States, the I-485 can turn parole or entry into a green card. Unlike most family cases, this path usually needs no I-864 affidavit of support — which is why this bundle is built leaner. The I-765 keeps work lawful, the I-131 protects travel, and the I-693 medical completes the file. One law, one filing, done right the first time.",
  },
  {
    slug: "citizenship",
    bundleId: "citizenship",
    title: "Citizenship (N-400)",
    metaDescription:
      "The Citizenship bundle: the N-400 with the I-912 fee waiver, the N-648 disability exception and the N-600 where they apply — $250, Pay in Full only. Why these forms travel together, and your checklist.",
    why: "Naturalization is the last door — and it has side doors people miss. The N-400 is the application itself. If the government fee is the wall standing in front of you, the I-912 fee waiver rides with it. If a medical condition makes the English or civics test impossible, the N-648 asks for the disability exception with a doctor's certification. And some people are already citizens through a parent without knowing it — for them the N-600 is the proof. This bundle exists so you walk through the right door, not just the famous one.",
  },
  {
    slug: "green-card-renewal",
    bundleId: "green-card-renewal",
    title: "Green Card Renewal / Replacement (I-90)",
    metaDescription:
      "The Green Card Renewal bundle: the I-90, with the I-912 fee waiver when the fee is a genuine hardship — $250, Pay in Full only. Why timing matters, the price breakdown, and your checklist.",
    why: "Your status does not expire — your card does, and an expired card can cost you a job, a license, or a trip. The I-90 is the renewal, and the I-912 rides along when the fee is a genuine hardship. It is a small bundle because the case is simple — but simple cases are the ones people lose by waiting too long.",
  },
  {
    slug: "remove-conditions",
    bundleId: "remove-conditions",
    title: "Remove Conditions (I-751)",
    metaDescription:
      "The Remove Conditions bundle: the I-751, filed jointly or as a waiver inside the 90-day window — $250, Pay in Full only. Why the window is everything, the price breakdown, and your checklist.",
    why: "A two-year green card through marriage is conditional — and the I-751 is how the condition comes off. It must be filed in the 90 days before the card expires, jointly, or as a waiver when joint filing is impossible. Miss the window and USCIS can move to end the status entirely. Everything in this bundle serves one thing: proving, inside the window, that the marriage is real.",
  },
  {
    slug: "humanitarian-asylum",
    bundleId: "humanitarian",
    pathId: "asylum",
    title: "Humanitarian — Asylum (I-589)",
    metaDescription:
      "The Asylum bundle: I-589 preparation plus the personal statement report — $850 all-in, Pay in Full only. Why the form and the statement are one case, the 1-year deadline, and your checklist.",
    why: "Asylum is decided on your story — and the story has rules. The I-589 must generally be filed within one year of your last arrival, and the personal statement is where cases are won or lost: what happened, in your own words, complete and consistent. That is why this bundle is $850 all-in: the form preparation and the statement report together, because one without the other is half a case. Later, the I-765 can bring work authorization while you wait, and asylum granted opens the door to the I-485 after one year. We organize and type your words — we never invent them — and we will tell you plainly when your case needs an attorney's hand as well.",
  },
  {
    slug: "humanitarian-u-visa",
    bundleId: "humanitarian",
    pathId: "u-visa",
    title: "Humanitarian — U Visa (I-918)",
    metaDescription:
      "The U Visa bundle: the I-918 with the required Supplement B law-enforcement certification and the I-192 where it applies — $250, Pay in Full only. Why these forms travel together, and your checklist.",
    why: "The U visa protects victims of crime who helped — or are willing to help — law enforcement. The I-918 is the petition, and Supplement B is not optional: a law-enforcement agency must certify the cooperation, and without that signature there is no case. The I-192 asks forgiveness for immigration violations that would otherwise block protection — violations often caused by the very crime that harmed you. The annual cap is 10,000 and the wait is long, but a bona fide determination can bring work authorization while the case waits. These forms travel together because protection, certification, and forgiveness are three legs of the same stand.",
  },
  {
    slug: "humanitarian-vawa",
    bundleId: "humanitarian",
    pathId: "vawa",
    title: "Humanitarian — VAWA Self-Petition (I-360)",
    metaDescription:
      "The VAWA bundle: the I-360 self-petition first, then Stage 2 forms only if your case needs them — $250 per form (the I-360 core is $250), Pay in Full only, confidential by law. Why you need no one's permission to start, the price breakdown, and your checklist.",
    why: "VAWA lets you petition for yourself — the I-360 — without your abuser's signature, knowledge, or permission. That independence is the entire point of the law. Your declaration and evidence tell what happened; later the I-485 turns an approved self-petition into a green card, and the I-765 can bring work authorization on the way. Everything you share for a VAWA case is confidential by law, and this platform never charges for the safety information itself. You do not need anyone's permission to start.",
  },
  {
    slug: "tps",
    bundleId: "tps",
    title: "TPS Bundle",
    metaDescription:
      "The TPS bundle: the I-821 registration with the I-765 work permit and the I-131 — $250 per form, build your bundle (the full set is $750), Pay in Full only, designated countries only. Why status and work permit file together, and your checklist.",
    why: "Temporary Protected Status is a race against a designation window. The I-821 is the registration — but TPS alone does not let you work lawfully, so the I-765 travels with it: status and work permit, one filing. The I-131 matters for those whose travel qualifies them for more later. And it is only for countries USCIS has designated — today that list is short, and filing for a country that is not on it wastes money we will not take. If your country is designated, timing and the pair of forms are everything.",
    // Verified Dec 11, 2026: DHS terminated TPS for Lebanon (USCIS
    // release Dec 10, 2026; termination effective Feb 12, 2027, 60
    // days after the Federal Register notice publishes Dec 14,
    // 2026). Verified Dec 18, 2026: DHS terminated TPS for Sudan
    // (announced Dec 17, 2026; termination effective Feb 16, 2027,
    // 11:59 p.m.) — Sudan TPS work permits (A12/C19) stay valid
    // through Feb 16, 2027, even if the card date has passed.
    // El Salvador and Ukraine have NO new extension — none is
    // claimed. The cheatsheet sequence still lists Lebanon
    // as active, so the sequence is overridden and the designations
    // are stated here instead.
    sequenceOverride:
      "File I-821 and I-765 together at the same time. Check uscis.gov/TPS before filing — designations change.",
    extraNotes: [
      "El Salvador · Ukraine — designated (DHS decision pending; protection and work authorization continue).",
      "Lebanon: TPS terminates February 12, 2027.",
      "Sudan: TPS terminates February 16, 2027 — Sudan TPS work permits (A12/C19) stay valid through February 16, 2027, even if the card date has passed.",
    ],
  },
  {
    slug: "daca-renewal",
    bundleId: "daca-renewal",
    title: "DACA Renewal",
    metaDescription:
      "The DACA Renewal bundle: I-821D, I-765 and the I-765WS worksheet — all three, filed together — $250 per form, build your bundle (the full set is $500), Pay in Full only. Why a renewal missing any of the three is incomplete, and your checklist.",
    why: "DACA is renewed as a trio or not at all: the I-821D is the request, the I-765 is the work permit, and the I-765WS is the worksheet that must accompany it — USCIS treats a renewal missing any of the three as incomplete. File in the window USCIS recommends, 120 to 150 days before your current period expires, and your work authorization never has to lapse. This bundle is the three forms, filed together, on time.",
  },
  {
    slug: "humanitarian-parole",
    bundleId: "humanitarian-parole",
    title: "Humanitarian Parole & Re-Parole",
    metaDescription:
      "The Humanitarian Parole bundle: the I-131 request with the I-134 support declaration, and the I-765 once paroled — $250 per form, build your bundle (the full set is $500), Pay in Full only. Why no step is the whole, and your checklist.",
    why: "Parole is permission to enter or stay for an urgent humanitarian reason — it is granted case by case, never by right. The I-131 makes the request, and the I-134 is your supporter's declaration that you will be cared for; a parole request without support evidence is a story without an ending. Parole alone does not authorize work — once paroled, the I-765 is the separate step that does, and re-parole means asking again with both. This bundle sequences all of it so no step is mistaken for the whole.",
    extraNotes: [FRP_ENDED_NOTE],
  },
  {
    slug: "t-visa",
    bundleId: "t-visa",
    title: "T Nonimmigrant Status (I-914)",
    metaDescription:
      "The T Status bundle: the I-914 with Supplement A, the I-192 where trafficking caused the violation, and the I-765 — $250, Pay in Full only. Why these forms travel together, and your checklist.",
    why: "The T visa protects victims of human trafficking. The I-914 with Supplement A is the petition; a law-enforcement declaration (Supplement B) strengthens it, though unlike the U visa it is not mandatory. The I-192 asks forgiveness for violations that trafficking itself often caused — being smuggled, working without papers, documents taken by traffickers. The I-765 brings work authorization. These forms belong together because trafficking breaks a person's record in ways only the waiver can repair, and protection without that repair can be denied.",
  },
  {
    slug: "inadmissibility-waivers",
    bundleId: "inadmissibility-waivers",
    title: "Inadmissibility Waivers",
    metaDescription:
      "The Waivers bundle: I-601A, I-601 and I-212 — $250, Pay in Full only. DIY is always open, preparer help is clerical only, and an attorney or DOJ representative is recommended for the hardship argument.",
    why: "A waiver asks the government to forgive a specific bar — most often the 3- or 10-year unlawful-presence bar. The I-601A lets you win that forgiveness BEFORE your relative leaves for the consular interview, so a family is separated for weeks instead of years. The I-601 answers a finding made at the consulate, and the I-212 asks permission to return after a removal. The heart of every waiver is the extreme hardship of the qualifying relative — a legal argument, which is why we say plainly: DIY is always open to you, our preparers help clerically only, and an attorney or DOJ representative is recommended for the argument itself. Honesty about that is part of the service.",
  },
  {
    slug: "employment-based",
    bundleId: "employment-based",
    title: "Employment-Based Green Card",
    metaDescription:
      "The Employment-Based bundle: the I-140 petition, then the I-485 with Supplement J, I-765 and I-131 — $250 per form, build your bundle (the full set is $1,000), Pay in Full only; the I-907 counts $0 toward our price. Why the stages travel together, and your checklist.",
    why: "An employment green card stands on the job. Stage one, the I-140 or I-129, proves the position is real and the worker qualifies — the I-907 premium processing can speed that petition's decision (it is a USCIS option and counts $0 toward our bundle price). Stage two is the worker's own adjustment: the I-485, the Supplement J proving the job still stands, the I-693 medical, and the I-765 and I-131 so work and travel continue while USCIS decides. Petition without adjustment strands the case; adjustment without the petition is impossible. Together, in order, they are the whole road.",
  },
  {
    slug: "extend-change-status",
    bundleId: "extend-change-status",
    title: "Extend / Change Nonimmigrant Status (I-539)",
    metaDescription:
      "The Extend / Change Status bundle: the I-539 with an I-539A per co-applicant, the I-134 and the I-765 where they apply — $250 per form: select the forms you need, $250 to $1,000, Pay in Full only. Why this case is a race against the calendar, and your checklist.",
    why: "Staying longer — or changing to a different status — is a timing case. The I-539 must reach USCIS before your current status expires; a timely filing generally keeps you lawfully present while the decision pends. The I-539A covers each family member, the I-134 shows support, and the I-765 applies only in categories that allow work. File one day late and there is often nothing to fix. This bundle exists to beat the calendar.",
  },
  {
    slug: "universal-supporting",
    bundleId: "universal-supporting",
    title: "Universal Supporting Forms",
    metaDescription:
      "The supporting forms that ride with every case — G-1450 / G-1650 payment, G-1145 e-notification, G-639 records request, AR-11 change of address. Included at $0 with any case; the forms themselves are always free.",
    why: "These are the helpers that ride with every case. The G-1450 or G-1650 is how USCIS accepts your payment. The G-1145 gets you a text or email when your filing is received. The G-639 asks for a copy of your own immigration file. And the AR-11 is your legal duty to report a new address within 10 days of moving — small form, real consequences. They are included at $0 with any case, because a case should never fail over a helper.",
    extraNotes: [AR11_GUIDANCE_NOTE],
    // Verified Dec 11, 2026: how paper filings pay USCIS.
    priceNote:
      "Paying USCIS by mail: paper filings pay with Form G-1450 (card) or Form G-1650 (ACH debit) — checks and money orders are accepted only with a Form G-1651 exemption.",
  },
];

export const BUNDLE_PAGE_BY_SLUG: Record<string, BundlePageDef> =
  Object.fromEntries(BUNDLE_PAGES.map((p) => [p.slug, p]));

export function bundlePageDef(slug: string): BundlePageDef | undefined {
  return BUNDLE_PAGE_BY_SLUG[slug];
}

// ---------------------------------------------------------------------------
// Resolution — prices, stages, checklists and fee lines, all from the
// locked data files. Nothing below invents a figure.
// ---------------------------------------------------------------------------

export interface BundleFeeLine {
  code: string;
  label: string;
  /** "Required" / "Optional" / "Only if it applies". */
  requirementLabel: string;
  condition?: string;
  /** The verified fee string from the data, or the honest fallback. */
  feeText: string;
  /** Summable single-amount fee in cents, or null when the data does
   *  not state one confirmed figure (multi-option fees, fees stated
   *  as a sum, or unconfirmed fees are never summed). */
  feeCents: number | null;
  /** Who the money goes to — never to us. */
  paidToNote: string;
}

export interface ResolvedBundlePage {
  def: BundlePageDef;
  price: BundlePriceDef;
  sheet: CheatsheetBundle;
  /** The one bundle price, cents — from the locked Stripe map. */
  priceCents: number;
  /** Real Stripe Price ID; absent for the $0 supporting bundle. */
  priceId?: string;
  /** One-by-one total at $250 a billable form, cents (0 when the
   *  bundle carries no approved-saving comparison). */
  formsTotalCents: number;
  /** Approved saving, cents — only Family Adjustment is non-zero. */
  savingCents: number;
  stages: CheatsheetStage[];
  documents: string[];
  feeLines: BundleFeeLine[];
  /** Sum of the fee lines whose amounts the data states as one
   *  confirmed figure, cents. */
  uscisKnownCents: number;
  /** True when EVERY fee line carries a confirmed figure, so an
   *  exact government-fee subtotal and full total can be shown. */
  uscisComplete: boolean;
  /** True when any form on the page is clerical-help-only for
   *  preparers (the attorney / DOJ boundary box applies). */
  hasClericalOnly: boolean;
  /** The sequence line to print (def override wins over the
   *  cheatsheet's, whose TPS text carries a stale status claim). */
  sequence: string;
  /** Verified notice lines for the page's notice box. */
  extraNotes: string[];
  /** Verified extra line for the price block, when the def has one. */
  priceNote?: string;
  /** Per-form personal-checklist sections — one for EVERY form in
   *  the bundle (founder addition, Dec 11, 2026 ~2:21 PM EST). */
  formChecklists: BundleFormChecklist[];
  /** Bundle documents not tied to one form: first 4 + total. */
  alsoGather: { items: string[]; total: number };
}

/** One form's personal-checklist section on a bundle page. Items are
 *  the site's REAL checklist data: the per-form templates in
 *  src/lib/formChecklists.ts first; the bundle's cheatsheet documents
 *  that name the form as the fallback. The first items show free; the
 *  rest of the form's list opens with membership or the purchase —
 *  the locked access model. Nothing is invented: a form with no
 *  checklist data in either source says so plainly (source "none"). */
export interface BundleFormChecklist {
  /** Display code — "I-693 (Part 1)" where the Part 1 rule applies. */
  code: string;
  label: string;
  /** "Required" / "Optional" / "Only if it applies". */
  requirementLabel: string;
  condition?: string;
  /** First real checklist items, shown free (up to 3). */
  freeItems: string[];
  /** Total real items known for this form in the source data. */
  totalItems: number;
  source: "template" | "documents" | "none";
}

const FEE_CONFIRM_RE = /confirm|to be confirmed/i;
export const FEE_FALLBACK_TEXT =
  "Amount confirmed from the current USCIS fee schedule before you pay";

/** Supporting forms carry no USCIS fee — the cheatsheet labels state
 *  $0 for G-639 and AR-11, and the bundle's locked price note states
 *  these forms carry no USCIS fee at all. */
const NO_FEE_CODES: ReadonlySet<string> = new Set([
  "G-1450",
  "G-1650",
  "G-1145",
  "G-639",
  "AR-11",
  "G-28",
]);

function summableCents(raw: string): number | null {
  // One clean figure only: "$1,440 — paper only", "$750 — paper
  // only", "$0". Anything with options ("$710 online / $760 paper"),
  // parts ("$100 + $105/year") or ranges is shown verbatim but never
  // summed — a subtotal must be exact or not shown as a number.
  if (raw.includes("/") || raw.includes("+")) return null;
  const m = raw.match(/^\$([\d,]+)(\s*[—–-].*)?$/);
  if (!m) return null;
  return parseInt(m[1].replace(/,/g, ""), 10) * 100;
}

function feeLineFor(form: CheatsheetForm): BundleFeeLine {
  const requirementLabel =
    form.requirement === "required"
      ? "Required"
      : form.requirement === "optional"
        ? "Optional"
        : "Only if it applies";
  const base = {
    code: form.code,
    label: form.label,
    requirementLabel,
    condition: form.condition,
  };
  if (form.code === "I-693") {
    return {
      ...base,
      feeText: "No USCIS fee — the medical exam fee is paid to the doctor",
      feeCents: 0,
      paidToNote: "Paid to the doctor, never to us",
    };
  }
  if (NO_FEE_CODES.has(form.code)) {
    return {
      ...base,
      feeText: "No USCIS fee",
      feeCents: 0,
      paidToNote: "Paid to the government, never to us",
    };
  }
  const raw = form.uscisFee?.trim();
  if (raw && !FEE_CONFIRM_RE.test(raw)) {
    return {
      ...base,
      feeText: raw,
      feeCents: summableCents(raw),
      paidToNote: "Paid to the government, never to us",
    };
  }
  return {
    ...base,
    feeText: FEE_FALLBACK_TEXT,
    feeCents: null,
    paidToNote: "Paid to the government, never to us",
  };
}

/** Bundles whose I-693 is labelled "I-693 (Part 1)" with the
 *  civil-surgeon clarification (founder addendum, Dec 11, 2026):
 *  bundles 1, 3, 12 and 16. */
const I693_PART1_BUNDLES: ReadonlySet<string> = new Set([
  "family-adjustment",
  "k1-fiance",
  "cuban-adjustment",
  "employment-based",
]);

export const I693_PART1_NOTE =
  "We prepare only Part 1 (the applicant's own information). The medical exam itself is completed, signed, and sealed by a USCIS-designated civil surgeon — we never touch the surgeon's sections.";

/** DS-260 / DS-160 are Department of State applications, not USCIS
 *  forms (founder addendum, Dec 11, 2026) — labelled wherever they
 *  appear. */
export const DOS_FORM_NOTE =
  "U.S. Department of State application (filed in CEAC) — not a USCIS form";

/** Verified fee figures the cheatsheet data states only as
 *  "confirm" (verified Dec 11, 2026 against uscis.gov /
 *  travel.state.gov). Applied per page + form code; the amount is
 *  never summed into a subtotal (feeCents stays null) because each
 *  carries a condition. */
const FEE_TEXT_OVERRIDES: Record<string, Record<string, string>> = {
  // I-765 filed with a pending fee-paid I-485 (filed after April 1,
  // 2024) costs $260, not the standalone $470 online / $520 paper.
  "family-adjustment": {
    "I-765":
      "$260 — when filed with a pending fee-paid I-485 (filed after April 1, 2024)",
  },
  "k1-fiance": {
    "I-765":
      "$260 — when filed with a pending fee-paid I-485 (filed after April 1, 2024)",
    // $265 is the K-VISA fee only — never a general DS-160 fee.
    "DS-160": "$265 — K visa fee (U.S. Department of State)",
  },
  "cuban-adjustment": {
    "I-765":
      "$260 — when filed with a pending fee-paid I-485 (filed after April 1, 2024)",
  },
  "employment-based": {
    "I-765":
      "$260 — when filed with a pending fee-paid I-485 (filed after April 1, 2024)",
    // Premium processing for I-140 / most I-129: $2,965 since
    // March 1, 2026. Still $0 toward our bundle price.
    "I-907": "$2,965 — USCIS premium processing fee (since March 1, 2026)",
  },
  "humanitarian-vawa": {
    "I-765":
      "$260 — when filed with a pending fee-paid I-485 (filed after April 1, 2024)",
  },
  "consular-family": {
    "DS-260": "$325 per person — U.S. Department of State processing fee",
  },
};

/** Extra government-fee lines for fees that are not cheatsheet
 *  forms (verified Dec 11, 2026): the consular stage's State
 *  Department Affidavit of Support review and the USCIS Immigrant
 *  Fee. Appended to the page's fee lines, never summed. */
const EXTRA_FEE_LINES: Record<string, BundleFeeLine[]> = {
  "consular-family": [
    {
      code: "I-864 — NVC review",
      label: "Affidavit of Support review by the Department of State",
      requirementLabel: "Required",
      feeText: "$120 per case — U.S. Department of State fee",
      feeCents: null,
      paidToNote: "Paid to the government, never to us",
    },
    {
      code: "USCIS Immigrant Fee",
      label: "Paid after the visa is issued, before travel to the U.S.",
      requirementLabel: "Required",
      feeText: "$235",
      feeCents: null,
      paidToNote: "Paid to the government, never to us",
    },
  ],
};

/** Display transform for the stages path (clones — the cheatsheet
 *  data is shared and never mutated): the I-693 (Part 1) label +
 *  civil-surgeon note on bundles 1 / 3 / 12 / 16, and the
 *  Department of State label on DS-260 / DS-160 everywhere. */
function displayStages(
  bundleId: string,
  stages: CheatsheetStage[]
): CheatsheetStage[] {
  return stages.map((stage) => ({
    ...stage,
    forms: stage.forms.map((form) => {
      let next: CheatsheetForm = form;
      if (form.code === "I-693" && I693_PART1_BUNDLES.has(bundleId)) {
        next = { ...next, code: "I-693 (Part 1)", note: I693_PART1_NOTE };
      }
      if (form.code === "DS-260" || form.code === "DS-160") {
        next = {
          ...next,
          note: next.note ? `${next.note} ${DOS_FORM_NOTE}.` : `${DOS_FORM_NOTE}.`,
        };
      }
      return next;
    }),
  }));
}

const HUMANITARIAN_STAGE_MATCH: Record<string, (t: string) => boolean> = {
  asylum: (t) => t.toLowerCase().startsWith("asylum"),
  "u-visa": (t) => t.toLowerCase().startsWith("u visa"),
  vawa: (t) => t.toLowerCase().startsWith("vawa"),
};

const HUMANITARIAN_DOC_PREFIX: Record<string, string> = {
  asylum: "ASYLUM",
  "u-visa": "U VISA",
  vawa: "VAWA",
};

/** Per-form checklist items from the site's real templates
 *  (src/lib/formChecklists.ts), indexed by form code. Where more
 *  than one template carries items for a form, the richest list
 *  wins (e.g. the standalone I-864 template's 8 items over the
 *  family template's 3). */
const TEMPLATE_ITEMS_BY_FORM: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const t of FORM_CHECKLIST_TEMPLATES) {
    const byForm = new Map<string, string[]>();
    for (const item of t.checklist) {
      const text = item.condition
        ? `${item.title} (${item.condition})`
        : item.title;
      const list = byForm.get(item.formCode) ?? [];
      list.push(text);
      byForm.set(item.formCode, list);
    }
    byForm.forEach((items, code) => {
      if (items.length > (map.get(code)?.length ?? 0)) map.set(code, items);
    });
  }
  return map;
})();

/** True when a cheatsheet document names this form — "Form I-693 …",
 *  a leading "AR-11 — …", etc. The boundary check keeps I-130 from
 *  swallowing I-130A's documents. */
function docNamesForm(doc: string, code: string): boolean {
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\bForm )${escaped}(?![A-Za-z0-9])`).test(doc);
}

const FREE_CHECKLIST_ITEMS = 3;

function buildFormChecklists(
  shownStages: CheatsheetStage[],
  documents: string[]
): { formChecklists: BundleFormChecklist[]; alsoGather: { items: string[]; total: number } } {
  const seen = new Set<string>();
  const formChecklists: BundleFormChecklist[] = [];
  const attributed = new Set<string>();
  for (const stage of shownStages) {
    for (const form of stage.forms) {
      if (seen.has(form.code)) continue;
      seen.add(form.code);
      const baseCode = form.code.replace(/ \(Part 1\)$/, "");
      const requirementLabel =
        form.requirement === "required"
          ? "Required"
          : form.requirement === "optional"
            ? "Optional"
            : "Only if it applies";
      const templateItems = TEMPLATE_ITEMS_BY_FORM.get(baseCode);
      if (templateItems && templateItems.length > 0) {
        formChecklists.push({
          code: form.code,
          label: form.label,
          requirementLabel,
          condition: form.condition,
          freeItems: templateItems.slice(0, FREE_CHECKLIST_ITEMS),
          totalItems: templateItems.length,
          source: "template",
        });
        continue;
      }
      const named = documents.filter((d) => docNamesForm(d, baseCode));
      for (const d of named) attributed.add(d);
      if (named.length > 0) {
        formChecklists.push({
          code: form.code,
          label: form.label,
          requirementLabel,
          condition: form.condition,
          freeItems: named.slice(0, FREE_CHECKLIST_ITEMS),
          totalItems: named.length,
          source: "documents",
        });
      } else {
        formChecklists.push({
          code: form.code,
          label: form.label,
          requirementLabel,
          condition: form.condition,
          freeItems: [],
          totalItems: 0,
          source: "none",
        });
      }
    }
  }
  // Documents attributed through a template-sourced form still count
  // as attributed for the "also gather" remainder.
  for (const fc of formChecklists) {
    const baseCode = fc.code.replace(/ \(Part 1\)$/, "");
    for (const d of documents) if (docNamesForm(d, baseCode)) attributed.add(d);
  }
  const rest = documents.filter((d) => !attributed.has(d));
  return {
    formChecklists,
    alsoGather: { items: rest.slice(0, 4), total: rest.length },
  };
}

export function resolveBundlePage(def: BundlePageDef): ResolvedBundlePage {
  const price = getBundlePrice(def.bundleId);
  if (!price) throw new Error(`Unknown bundle id: ${def.bundleId}`);
  const sheet = BUNDLES_CHEATSHEET.find((b) => b.id === def.bundleId);
  if (!sheet) throw new Error(`No cheatsheet bundle for id: ${def.bundleId}`);

  let stages = sheet.stages;
  let documents = sheet.documents ?? [];
  let priceId: string | undefined = price.priceId;
  let formsTotalCents = price.formsTotalCents;
  let savingCents = price.savingCents;

  if (def.pathId) {
    const path = price.paths?.find((p) => p.pathId === def.pathId);
    if (!path) throw new Error(`No path ${def.pathId} on bundle ${def.bundleId}`);
    priceId = path.priceId;
    formsTotalCents = 0;
    savingCents = 0;
    const match = HUMANITARIAN_STAGE_MATCH[def.pathId];
    if (match) stages = sheet.stages.filter((s) => match(s.title));
    const prefix = HUMANITARIAN_DOC_PREFIX[def.pathId];
    if (prefix) {
      documents = documents.filter((d) => d.startsWith(prefix));
    }
  }

  // The charged amount is the locked Stripe amount for the Price ID
  // (asylum is $850 all-in there, not billable x $250). Fall back to
  // the computed bundle price only when there is no Price ID (the $0
  // supporting bundle).
  const locked = priceId ? getLockedPriceById(priceId) : undefined;
  const priceCents = locked ? locked.amountCents : price.priceCents;

  // The saving is COMPUTED from the code data, never hand-typed:
  // billable forms x $250 (the locked counting rules — I-130A free,
  // I-693 not counted, I-907 $0, supplements not counted) minus the
  // one bundle price, shown only when it is greater than $0.
  // Verified against the code Dec 11, 2026: only Family Adjustment
  // is positive ($1,250 − $999 = $251); every other bundle prices
  // exactly at billable x $250. (The pasted table's $751 Family
  // figure — counting I-130A + I-693 as paid forms — is rejected: it
  // violates the locked counting.)
  if (!def.pathId) {
    savingCents = Math.max(0, formsTotalCents - priceCents);
  }

  const feeLines = stages.flatMap((s) => s.forms.map(feeLineFor));
  const overrides = FEE_TEXT_OVERRIDES[def.slug] ?? {};
  for (const line of feeLines) {
    const override = overrides[line.code];
    if (override) {
      line.feeText = override;
      line.feeCents = null;
    }
    if (line.code === "I-693" && I693_PART1_BUNDLES.has(def.bundleId)) {
      line.code = "I-693 (Part 1)";
    }
  }
  const extraLines = EXTRA_FEE_LINES[def.slug] ?? [];
  const allFeeLines = [...feeLines, ...extraLines];
  const uscisKnownCents = allFeeLines.reduce(
    (sum, l) => sum + (l.feeCents ?? 0),
    0
  );
  const uscisComplete = allFeeLines.every((l) => l.feeCents !== null);
  const hasClericalOnly = stages.some((s) =>
    s.forms.some((f) => f.clericalOnly || f.locked)
  );

  const shownStages = displayStages(def.bundleId, stages);
  const { formChecklists, alsoGather } = buildFormChecklists(
    shownStages,
    documents
  );

  return {
    def,
    price,
    sheet,
    priceCents,
    priceId,
    formsTotalCents,
    savingCents,
    stages: shownStages,
    documents,
    formChecklists,
    alsoGather,
    feeLines: allFeeLines,
    uscisKnownCents,
    uscisComplete,
    hasClericalOnly,
    sequence: def.sequenceOverride ?? sheet.sequence,
    extraNotes: def.extraNotes ?? [],
    priceNote: def.priceNote,
  };
}

export function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US")}`;
}
