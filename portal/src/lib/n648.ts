// Form N-648 Doctor Guide + oath-waiver check + N-400 Part 3 accommodation
// builder (Dec 3, 2026, Phase 1).
//
// FACT BASIS: Phase 0 verification report
// (portal/docs/uscis-phase0-verification-2026-12-03.md §7), checked live
// against uscis.gov on Dec 3, 2026. Only a U.S.-licensed M.D., D.O. or
// clinical psychologist may sign; the condition must have lasted or be
// expected to last ≥12 months; the doctor must sign ≤180 days before the
// N-400 is filed; there is no USCIS fee for Form N-648; it is filed WITH
// the N-400; the oath waiver needs a legal guardian, surrogate or
// designated representative; accommodations are requested in N-400 Part 3.
//
// This is educational information for the applicant and their doctor. It
// never decides whether anyone qualifies, and it never gives legal advice.
// Every result ends with: "Have a document preparer complete this form
// for you."

export const N648_SOURCE_URL = "https://www.uscis.gov/n-648";
export const N648_INSTRUCTIONS_EDITION = "09/25/24";

export const N648_WHO_MAY_SIGN: readonly string[] = [
  "Medical doctor (M.D.), licensed in the United States",
  "Doctor of osteopathy (D.O.), licensed in the United States",
  "Clinical psychologist, licensed in the United States",
];

export const N648_WHO_MAY_NOT_SIGN: readonly string[] = [
  "Physician assistants",
  "Nurse practitioners",
  "Chiropractors",
];

export const N648_DOCTOR_MUST_DOCUMENT: readonly string[] = [
  "The clinical diagnosis, in plain terms a non-medical person can understand.",
  "The diagnostic methods / clinical or laboratory tests used to reach the diagnosis.",
  "How the condition prevents the applicant from learning or demonstrating English and/or U.S. civics — the connection (nexus), not just the diagnosis name. A diagnosis alone is not enough (USCIS tightened review on June 13, 2025).",
  "That the condition has lasted, or is expected to last, at least 12 months.",
  "Whether the applicant can understand the Oath of Allegiance (Form N-648 Part 4) — if not, say so plainly so the oath-waiver check below can run.",
  "An in-person examination, or a real-time telehealth examination where state law permits it. The doctor must verify the applicant's identity.",
];

export const N648_CLOCK_RULE =
  "USCIS may not consider a Form N-648 if the certifying medical professional completed it more than 180 days before the N-400 is filed. " +
  "File the N-648 at the same time as the N-400.";

export type N648ClockStatus = "ok" | "warning" | "red" | "expired";

/**
 * N-648 180-day clock (packet audit thresholds — see src/lib/audit.ts
 * makeN648ClockAuditItem for the audit mapping).
 *
 * Interpretation of the build-plan thresholds (documented here so the
 * audit, the guide and the smoke test agree): elapsed days since the
 * doctor signed. ≤150 days: ok (30+ days of buffer left). 151–165 days:
 * warning (the 15-day mailing buffer is nearly gone). >165 days: red
 * (inside the final 15 days — file now or get a new signature). >180
 * days: expired (USCIS may not consider the form).
 */
export function n648ClockStatus(
  doctorSignatureDateIso: string | null,
  asOfIso: string | null
): { status: N648ClockStatus; daysElapsed: number | null; daysLeft: number | null; note: string } {
  if (!doctorSignatureDateIso) {
    return {
      status: "ok",
      daysElapsed: null,
      daysLeft: null,
      note: "No doctor signature date entered yet — the 180-day clock starts on the day the doctor signs Form N-648.",
    };
  }
  const signed = new Date(`${doctorSignatureDateIso}T00:00:00Z`);
  const asOf = asOfIso ? new Date(`${asOfIso}T00:00:00Z`) : new Date();
  if (Number.isNaN(signed.getTime()) || Number.isNaN(asOf.getTime())) {
    return {
      status: "ok",
      daysElapsed: null,
      daysLeft: null,
      note: "The signature date could not be read — enter it as YYYY-MM-DD.",
    };
  }
  const daysElapsed = Math.floor((asOf.getTime() - signed.getTime()) / (24 * 60 * 60 * 1000));
  const daysLeft = 180 - daysElapsed;
  if (daysElapsed > 180) {
    return {
      status: "expired",
      daysElapsed,
      daysLeft,
      note: `EXPIRED: the doctor signed ${daysElapsed} days ago — more than 180 days. USCIS may not consider this Form N-648. Ask the doctor for a new signature before filing.`,
    };
  }
  if (daysElapsed > 165) {
    return {
      status: "red",
      daysElapsed,
      daysLeft,
      note: `RED ALERT: the doctor signed ${daysElapsed} days ago — only ${daysLeft} day(s) of the 180-day window remain. File now, or get a new doctor signature.`,
    };
  }
  if (daysElapsed > 150) {
    return {
      status: "warning",
      daysElapsed,
      daysLeft,
      note: `Warning: the doctor signed ${daysElapsed} days ago — ${daysLeft} day(s) of the 180-day window remain. Plan the filing now so the packet is mailed inside the window.`,
    };
  }
  return {
    status: "ok",
    daysElapsed,
    daysLeft,
    note: `On track: the doctor signed ${daysElapsed} day(s) ago — ${daysLeft} day(s) of the 180-day window remain.`,
  };
}

// ---------------------------------------------------------------------------
// Oath-waiver check (Phase 0 §7, CORRECTED list).
// ---------------------------------------------------------------------------

export interface OathWaiverInput {
  /** The applicant cannot understand or communicate an understanding of the Oath's meaning. */
  cannotUnderstandOath: boolean;
  /** A legal guardian, surrogate, or designated representative is available. */
  hasGuardianSurrogateOrRepresentative: boolean;
  /** The representative is a U.S. citizen spouse, parent, adult son/daughter, or adult brother/sister who is the primary custodial caregiver. */
  representativeIsUsCitizenCaregiverFamily: boolean | null;
}

export function oathWaiverCheck(input: OathWaiverInput): {
  outcome: "not_applicable" | "may_request" | "missing_representative";
  headline: string;
  detail: string;
} {
  if (!input.cannotUnderstandOath) {
    return {
      outcome: "not_applicable",
      headline: "Oath waiver: not indicated from your answers.",
      detail:
        "An oath waiver applies only when a physical, developmental or mental disability prevents the applicant from understanding, or communicating an understanding of, the meaning of the Oath of Allegiance. If that changes, ask the doctor to note it in Form N-648 Part 4.",
    };
  }
  if (!input.hasGuardianSurrogateOrRepresentative) {
    return {
      outcome: "missing_representative",
      headline: "Oath waiver: a representative is needed first.",
      detail:
        "To obtain an oath waiver, the applicant must have a legal guardian, surrogate, or designated representative to complete the naturalization process. " +
        "Without one, the waiver cannot proceed — talk to a licensed attorney or a DOJ-accredited representative about who can serve. " +
        "Have a document preparer complete this form for you.",
    };
  }
  return {
    outcome: "may_request",
    headline: "Oath waiver: ask the doctor to note it in Form N-648 Part 4.",
    detail:
      "USCIS may waive the Oath of Allegiance when the applicant cannot understand its meaning because of a disability. " +
      "The doctor completes Part 4 of Form N-648. The representative is a legal guardian, surrogate, or designated representative" +
      (input.representativeIsUsCitizenCaregiverFamily === true
        ? " — a U.S. citizen spouse, parent, adult son or daughter, or adult brother or sister who is the primary custodial caregiver can serve as the designated representative."
        : " — in the absence of a legal guardian or surrogate, a U.S. citizen spouse, parent, adult son or daughter, or adult brother or sister who is the primary custodial caregiver can serve as the designated representative.") +
      " Only USCIS decides the waiver.",
  };
}

// ---------------------------------------------------------------------------
// N-400 Part 3 accommodation builder.
// ---------------------------------------------------------------------------

export type AccommodationNeed = "deaf_or_hard_of_hearing" | "blind_or_low_vision" | "other";

export const ACCOMMODATION_NEED_LABELS: Record<AccommodationNeed, string> = {
  deaf_or_hard_of_hearing: "Deaf or hard of hearing",
  blind_or_low_vision: "Blind or have low vision",
  other: "Another type of disability and/or impairment (for example, wheelchair use)",
};

export const ACCOMMODATION_EXAMPLES: Record<AccommodationNeed, string[]> = {
  deaf_or_hard_of_hearing: [
    "Sign-language interpreter at the interview (say which language, for example American Sign Language)",
    "Ask the officer to speak loudly, or captioning / an assistive listening device",
  ],
  blind_or_low_vision: [
    "Take the test orally rather than in writing",
    "Large-print or Braille materials",
  ],
  other: [
    "Oral administration of the test, or extra time",
    "Permission for a caregiver, family member or interpreter to be present in the interview room",
    "Interview at home or in hospital if you cannot travel (USCIS decides case by case)",
  ],
};

/**
 * Builds the plain-language text the applicant (or their preparer) puts
 * in N-400 Part 3, Item 1. Returns the checklist of what to write — the
 * applicant's own words still go on the form; this never fills the form
 * for them and never decides what USCIS will grant.
 */
export function buildAccommodationRequest(args: {
  needs: AccommodationNeed[];
  freeText: string;
}): { part3Checklist: string[]; note: string } {
  const checklist: string[] = [
    "On Form N-400, Part 3 (Accommodations for Individuals with Disabilities and/or Impairments), answer “Yes” to Item 1.",
    "Check every box that applies (A — deaf or hard of hearing; B — blind or low vision; C — another disability or impairment).",
  ];
  for (const need of args.needs) {
    checklist.push(`For ${ACCOMMODATION_NEED_LABELS[need]}: describe the help you need — for example: ${ACCOMMODATION_EXAMPLES[need].join("; ")}.`);
  }
  if (args.freeText.trim()) {
    checklist.push(`In your own words on the form: “${args.freeText.trim()}”`);
  }
  checklist.push(
    "An accommodation changes HOW you meet a requirement — it does not excuse it. If you need a requirement excused entirely, that is the Form N-648 exception, not an accommodation.",
    "You can also request an accommodation online at uscis.gov/accommodations, or ask the USCIS Contact Center — and again after you receive your interview notice."
  );
  return {
    part3Checklist: checklist,
    note: "USCIS considers accommodation requests case by case. Have a document preparer complete this form for you.",
  };
}
