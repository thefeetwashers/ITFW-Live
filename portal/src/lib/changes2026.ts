// 2026 Changes Check — locked data + check logic (Dec 4, 2026).
//
// WHAT THIS IS: the data behind /free-tools/2026-changes. Every
// edition date and every USCIS fee below is locked in the repo
// already — nothing here is invented, and anything the repo does
// NOT lock reads "Confirm the current fee at uscis.gov/fees" /
// "Confirm the current edition at uscis.gov" instead of a guess.
//
// SOURCES (all in this repo):
//   * Editions + I-485 fee: src/lib/bundleSelector.ts EDITION_ALERTS
//     (I-864 08/24/26 mandatory since Oct 1, 2026; I-131 04/22/26
//     mandatory from Dec 21, 2026, 01/20/25 accepted through
//     Dec 20, 2026; I-485 paper only, $1,440, mandatory 09/18/26
//     edition) + src/lib/bundles.ts.
//   * H.R. 1 fees (eff. Oct 16, 2026): src/lib/bundleCheatsheet.ts
//     (TPS I-765 H.R. 1 fee $570 in addition to the regular fee;
//     annual asylum fee $105; parole $1,050; I-821 initial $520
//     + $30 biometrics) + src/lib/intakeCalculator.ts (the $102/yr
//     figure in a pasted draft CONFLICTS with the locked $105/yr
//     and is unverified — it is never shown as a fee here).
//   * PA-2026-05: src/lib/bundleCheatsheet.ts (officers may deny
//     without RFE/NOID when required initial evidence is missing;
//     12 weeks is a maximum RFE response period).
//   * Dec 1, 2026 lockbox change: src/lib/bundleCheatsheet.ts
//     LOCKBOX_NOTE (11 forms incl. I-130, I-485, I-864, I-765,
//     I-131, I-539; prior location accepted if postmarked on or
//     before Jan 4, 2027).
//   * Flat prep prices (Dec 10, 2026): Prepared With You is $250 per
//     form for every form (one shared Stripe Price —
//     src/lib/stripePrices.ts); the buy links below use the
//     existing /buy?item=<kind>:<form>:<tier> pattern from the
//     live Fee Calculator (static-site/index.html fcBuy) and
//     src/lib/feeCalculatorPurchase.ts — the tier segment is a
//     legacy link field the buy page ignores in the flat model.
//     I-130 / I-485 / I-864 are NOT buyable alone, so they link
//     to the Family Adjustment Bundle (bundle:BUNDLE:standard);
//     the buy page re-derives every price server-side and shows
//     the honest next step for any form with no online purchase.
//
// UNLOCK RULE (founder, Dec 3, 2026): DIY is ALWAYS unlocked —
// the client can always file their own forms, including waivers
// (I-601 / I-601A / I-212) and asylum (I-589). A preparer gives
// clerical help only (typing, translating, assembling). ONLY
// Form G-28 stays attorney / DOJ only. Every form on this page
// shows Find Attorney / DOJ + Review $150 (a human always
// checks — the old $199 Human Review is folded into Review).
//
// PRIVACY: the check runs entirely in the browser. Nothing the
// visitor types is stored, sent, or logged — same as the Sponsor
// Qualifier (src/components/free-tools/SponsorQualifier.tsx).

/** The line every step and every scenario ends with. */
export const PICK_YOUR_BUNDLE_LINE =
  "Pick your bundle, see your price, start today.";

/** The educational-not-legal-advice line, shown with the check
 *  and with every result. */
export const CHANGES_2026_NOT_LEGAL_ADVICE =
  "This is educational information, not legal advice. Only a licensed attorney or a DOJ-Accredited Representative gives legal advice or represents you. This check never decides eligibility and never promises an approval.";

export const CHANGES_2026_CONTACT_LINE =
  "Email nipteiapp@gmail.com or text (772) 971-6129";
export const CHANGES_2026_CALL_LINE =
  "Free 15-minute call (772) 971-6129";

export const CHANGES_2026_NON_ATTORNEY_LINE =
  "We are document preparers, not attorneys";

export interface Changes2026Form {
  code: string;
  label: string;
  /** Locked current edition (MM/DD/YY), or null when the repo
   *  locks no edition for this form. */
  currentEdition: string | null;
  /** Known older editions that are rejected once the current
   *  edition is mandatory. */
  olderEditions: string[];
  /** Locked USCIS fee(s) in whole dollars, or [] when the repo
   *  locks no fee for this form. */
  lockedFees: number[];
  /** Display text for the fee — a locked figure, or the honest
   *  "confirm" line. Never a guessed fee. */
  feeLabel: string;
  /** Display text for the edition — a locked date, or the honest
   *  "confirm" line. Never a guessed date. */
  editionLabel: string;
  /** /buy link for this form's bundle/buy flow (existing
   *  /buy?item= pattern). */
  buyHref: string;
  /** Form landing page. */
  formHref: string;
}

/** The eight forms with locked edition/fee data in the repo. */
export const CHANGES_2026_FORMS: readonly Changes2026Form[] = [
  {
    code: "I-485",
    label: "Adjustment of Status (green card)",
    currentEdition: "09/18/26",
    olderEditions: [],
    lockedFees: [1440],
    feeLabel: "$1,440 — paper only",
    editionLabel: "09/18/26 edition (mandatory)",
    buyHref: "/buy?item=bundle:BUNDLE:standard",
    formHref: "/forms/I-485",
  },
  {
    code: "I-130",
    label: "Petition for Alien Relative",
    currentEdition: null,
    olderEditions: [],
    lockedFees: [],
    feeLabel: "Confirm the current fee at uscis.gov/fees",
    editionLabel: "Confirm the current edition at uscis.gov",
    buyHref: "/buy?item=bundle:BUNDLE:standard",
    formHref: "/forms/I-130",
  },
  {
    code: "I-765",
    label: "Application for Employment Authorization (work permit)",
    currentEdition: null,
    olderEditions: [],
    lockedFees: [],
    feeLabel:
      "Confirm the current fee at uscis.gov/fees — TPS: H.R. 1 fee $570 in addition to the regular fee",
    editionLabel: "Confirm the current edition at uscis.gov",
    buyHref: "/buy?item=form:I-765:standard",
    formHref: "/forms/I-765",
  },
  {
    code: "I-131",
    label: "Application for Travel Documents, Parole Documents, and Arrival / Departure Records",
    currentEdition: "04/22/26",
    olderEditions: ["01/20/25"],
    lockedFees: [],
    feeLabel:
      "Confirm the current fee at uscis.gov/fees — parole fee $1,050 (H.R. 1, Oct 16, 2026)",
    editionLabel:
      "04/22/26 edition only from Dec 21, 2026 (01/20/25 accepted through Dec 20, 2026)",
    buyHref: "/buy?item=form:I-131:standard",
    formHref: "/forms/I-131",
  },
  {
    code: "I-864",
    label: "Affidavit of Support",
    currentEdition: "08/24/26",
    olderEditions: [],
    lockedFees: [],
    feeLabel: "Confirm the current fee at uscis.gov/fees",
    editionLabel: "08/24/26 edition (mandatory since Oct 1, 2026)",
    buyHref: "/buy?item=bundle:BUNDLE:standard",
    formHref: "/forms/I-864",
  },
  {
    code: "I-751",
    label: "Petition to Remove Conditions on Residence",
    currentEdition: null,
    olderEditions: [],
    lockedFees: [750],
    feeLabel: "$750 — paper only",
    editionLabel: "Confirm the current edition at uscis.gov",
    buyHref: "/buy?item=form:I-751:standard",
    formHref: "/forms/I-751",
  },
  {
    code: "N-400",
    label: "Application for Naturalization",
    currentEdition: null,
    olderEditions: [],
    lockedFees: [710, 760, 380, 0],
    feeLabel: "$710 online / $760 paper / $380 reduced / $0 waiver",
    editionLabel: "Confirm the current edition at uscis.gov",
    buyHref: "/buy?item=form:N-400:standard",
    formHref: "/forms/N-400",
  },
  {
    code: "I-589",
    label: "Application for Asylum and for Withholding of Removal",
    currentEdition: null,
    olderEditions: [],
    lockedFees: [100],
    feeLabel:
      "$100 filing fee + an annual asylum fee while the case is pending (H.R. 1) — the yearly amount is not yet confirmed; check Form G-1055",
    editionLabel: "Confirm the current edition at uscis.gov",
    buyHref: "/buy?item=form:I-589:standard",
    formHref: "/forms/I-589",
  },
];

export function changes2026Form(code: string): Changes2026Form | null {
  return (
    CHANGES_2026_FORMS.find((f) => f.code === code.toUpperCase()) ?? null
  );
}

/** Normalize a typed edition date to MM/DD/YY, or null when it
 *  cannot be parsed (e.g. "4/22/26" and "04/22/26" are the same). */
export function normalizeEdition(raw: string): string | null {
  const parts = raw.trim().split(/[^0-9]+/).filter(Boolean);
  if (parts.length !== 3) return null;
  const [m, d, y] = parts;
  const month = Number(m);
  const day = Number(d);
  const year = Number(y);
  if (
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    year < 0 ||
    year > 99
  ) {
    return null;
  }
  return `${String(month).padStart(2, "0")}/${String(day).padStart(2, "0")}/${String(year).padStart(2, "0")}`;
}

export type Changes2026Verdict =
  | "likely_rejected"
  | "looks_current"
  | "cannot_confirm";

export interface Changes2026Result {
  verdict: Changes2026Verdict;
  headline: string;
  reasons: string[];
}

/** The check: edition + fee against the locked data for one form.
 *  "Likely rejected" only when a locked fact is actually wrong.
 *  "Looks current" only when every locked fact checks out. Anything
 *  the repo does not lock is "cannot confirm" — never guessed. */
export function checkChanges2026(args: {
  formCode: string;
  editionTyped: string;
  feePaid: number | null;
}): Changes2026Result {
  const form = changes2026Form(args.formCode);
  if (!form) {
    return {
      verdict: "cannot_confirm",
      headline: "Cannot confirm — pick a form from the list.",
      reasons: ["No locked edition or fee data for that form in this check."],
    };
  }
  const reasons: string[] = [];
  const edition = normalizeEdition(args.editionTyped);
  let editionWrong = false;
  let editionOk = false;
  if (!edition) {
    reasons.push(
      "No edition entered — the edition date is printed at the bottom of the form. Enter it to check it."
    );
  } else if (form.currentEdition) {
    if (edition === form.currentEdition) {
      editionOk = true;
      reasons.push(
        `Edition ${edition} matches the locked current edition (${form.currentEdition}).`
      );
    } else if (form.olderEditions.includes(edition)) {
      editionWrong = true;
      reasons.push(
        `Edition ${edition} is an older edition — the current edition is ${form.currentEdition}. ${form.editionLabel}.`
      );
    } else {
      reasons.push(
        `Edition ${edition} is not the locked current edition (${form.currentEdition}) and is not an older edition we have on file — confirm the current edition at uscis.gov before filing.`
      );
    }
  } else {
    reasons.push(
      `No locked edition is stored for Form ${form.code} — confirm the current edition at uscis.gov before filing.`
    );
  }

  let feeWrong = false;
  let feeOk = false;
  if (args.feePaid === null) {
    reasons.push("No fee entered — enter the fee you paid to check it.");
  } else if (form.lockedFees.length > 0) {
    if (form.lockedFees.includes(args.feePaid)) {
      feeOk = true;
      reasons.push(
        `Fee $${args.feePaid.toLocaleString("en-US")} matches a locked fee for Form ${form.code} (${form.feeLabel}).`
      );
    } else {
      feeWrong = true;
      reasons.push(
        `Fee $${args.feePaid.toLocaleString("en-US")} does not match the locked fee for Form ${form.code} (${form.feeLabel}).`
      );
    }
  } else {
    reasons.push(
      `No locked fee is stored for Form ${form.code} — ${form.feeLabel}.`
    );
  }

  if (editionWrong || feeWrong) {
    return {
      verdict: "likely_rejected",
      headline: "Likely rejected — wrong edition/fee",
      reasons,
    };
  }
  if (editionOk && feeOk) {
    return {
      verdict: "looks_current",
      headline: "Looks current — still check the packet",
      reasons: [
        ...reasons,
        "Even with the right edition and fee, a packet can still be rejected for missing evidence — run the free Packet Health Check (Step 3) before you mail it.",
      ],
    };
  }
  return {
    verdict: "cannot_confirm",
    headline:
      "Cannot fully confirm from our locked data — check uscis.gov before filing",
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Scenario examples — every scenario is labelled EXAMPLE, uses no real
// name and no real receipt number, promises nothing, shows ALL FOUR
// choices (DIY $25 / preparer clerical help / attorney / DOJ
// nonprofit) + Review $150, and ends with the
// pick-your-bundle line (rendered by the page).
// ---------------------------------------------------------------------------

export interface Changes2026Scenario {
  id: string;
  title: string;
  /** 3–5 short sentences. The page renders the bold EXAMPLE label
   *  above them and the pick-your-bundle link below them. */
  sentences: string[];
  buyHref: string;
  formHref: string;
}

export const CHANGES_2026_SCENARIOS: readonly Changes2026Scenario[] = [
  {
    id: "vawa",
    title: "VAWA — filing for yourself, without the abuser knowing",
    sentences: [
      "A woman married to a U.S. citizen left after years of abuse and wants to file for herself, without her husband knowing.",
      "VAWA lets some abused spouses, children, and parents of U.S. citizens and lawful permanent residents file Form I-360 on their own, and the I-864 exemption is requested directly on Form I-485 (Form I-864W is discontinued).",
      "If the abuser is the petitioner, don't file without an attorney or DOJ Accredited Representative first.",
      "Four ways to file: do it yourself (DIY $25), get clerical help from a preparer, hire a licensed attorney, or go through a DOJ-accredited nonprofit — and add Review $150 (a human check) before you mail anything.",
    ],
    buyHref: "/buy?item=form:I-360:standard",
    formHref: "/forms/I-360",
  },
  {
    id: "u-visa",
    title: "U visa — a crime victim who helped the police",
    sentences: [
      "A man was robbed at gunpoint, called the police, and helped them with the case; now he wants to know if a U visa could help him stay.",
      "A U visa needs Form I-918 plus a Supplement B certification signed by police, a prosecutor, a judge, or another certifying agency — no agency is required to sign, and USCIS must receive the petition within 6 months of the signature.",
      "A waiver (Form I-192) is only needed if a ground of inadmissibility applies, and an attorney decides that.",
      "Four ways to file: do it yourself (DIY $25), get clerical help from a preparer, hire a licensed attorney, or go through a DOJ-accredited nonprofit — and add Review $150 (a human check) before you mail anything.",
    ],
    buyHref: "/buy?item=form:I-918:standard",
    formHref: "/forms/I-918",
  },
  {
    id: "t-visa",
    title: "T visa — a trafficking victim who escaped",
    sentences: [
      "A woman was brought to the U.S. for work, had her passport taken, and was never paid; she escaped and wants to know if a T visa could help.",
      "A T visa needs Form I-914, evidence of the trafficking, proof she is in the U.S. because of it, and cooperation with law enforcement where it applies — the Form I-914 fee is $0, and the current edition must be verified at uscis.gov before filing.",
      "Family members may qualify as derivatives on Supplement A, if they qualify.",
      "Four ways to file: do it yourself (DIY $25), get clerical help from a preparer, hire a licensed attorney, or go through a DOJ-accredited nonprofit — and add Review $150 (a human check) before you mail anything.",
    ],
    buyHref: "/buy?item=form:I-914:standard",
    formHref: "/forms/I-914",
  },
  {
    id: "sijs",
    title: "SIJS — a child in foster care who cannot safely go home",
    sentences: [
      "A teenager in foster care was abused by one parent, and a state court found she cannot safely return to that parent's care.",
      "SIJS needs a state court order first, then Form I-360, and the court order must come before the child turns 21 — timing matters, so do not wait.",
      "The I-360 fee for SIJS is $0 — confirm the current fee at uscis.gov/fees.",
      "Four ways to file: do it yourself (DIY $25), get clerical help from a preparer, hire a licensed attorney, or go through a DOJ-accredited nonprofit — and add Review $150 (a human check) before you mail anything.",
    ],
    buyHref: "/buy?item=form:I-360:standard",
    formHref: "/forms/I-360",
  },
  {
    id: "tps",
    title: "TPS — renewing status and keeping a work permit",
    sentences: [
      "A man from an active TPS country wants to renew his status and keep his work permit.",
      "TPS needs Forms I-821 and I-765 filed together; the I-821 fee is $520 plus $30 biometrics, and the first TPS I-765 carries a $570 H.R. 1 fee in addition to the regular fee.",
      "El Salvador, Ukraine — designated, decision pending; Lebanon TPS terminated effective Feb 12, 2027; Sudan TPS terminated effective Feb 16, 2027 — Sudan TPS work permits (A12/C19) stay valid through Feb 16, 2027, even if the card date has passed — check uscis.gov/TPS before filing, because designations change.",
      "Four ways to file: do it yourself (DIY $25), get clerical help from a preparer, hire a licensed attorney, or go through a DOJ-accredited nonprofit — and add Review $150 (a human check) before you mail anything.",
    ],
    buyHref: "/buy?item=form:I-821:standard",
    formHref: "/forms/I-821+I-765",
  },
  {
    id: "asylum",
    title: "Asylum — eight months in the U.S., nothing filed yet",
    sentences: [
      "A woman fled her country after threats, arrived in the U.S. eight months ago, and has not filed anything yet.",
      "Asylum (Form I-589) generally must be filed within 1 year of U.S. arrival — the 1-year filing deadline — so she should ask an attorney before the deadline passes.",
      "The I-589 fee is $100 plus an annual asylum fee while the case is pending (the yearly amount is not yet confirmed — check Form G-1055), and a work permit (Form I-765) comes only after the asylum waiting period.",
      "Four ways to file: do it yourself (DIY $25), get clerical help from a preparer, hire a licensed attorney, or go through a DOJ-accredited nonprofit — and add Review $150 (a human check) before you mail anything.",
    ],
    buyHref: "/buy?item=form:I-589:standard",
    formHref: "/forms/I-589",
  },
];
