// Consular Journey — the full path to a green card for overseas
// clients, in the client dashboard, per case (Dec 4, 2026).
//
// WHAT IT REUSES (nothing rebuilt):
//   * src/lib/nvc.ts — CEAC_STEPS (6 steps), CEAC_FEE_AMOUNTS
//     ($120 AOS + $325 IV), CEAC_LOGIN_URL, K1_NVC_STEPS (the K-1
//     track: DS-160 + I-134, NOT DS-260 / I-864).
//   * src/lib/caseTracking.ts — NVC_PAGE_URL, USEMBASSY_DIRECTORY_URL,
//     NVC_PUBLIC_CONTACT, CEAC_PASSWORD_RULE.
//   * src/lib/lifecycle.ts — STAGE_5B_GUIDANCE (Stage 5B — USCIS
//     Approved → At NVC) and Stage 6 clientNext (travel, the $235
//     USCIS Immigrant Fee, the sealed packet, Green Card & SSN
//     30–90 days after entry).
//
// HONESTY RULES (do not weaken):
//   * Runs on the client's OWN stored case data only (forms, status,
//     interview date, entry date, immigrant-fee flag, missing items).
//     No case -> the honest empty state, never an invented journey.
//   * A step is "done" only when the case is provably past it (a
//     later step is current — NVC cannot schedule an interview before
//     the fees, DS-260, and documents are in). A step with no recorded
//     basis is "not_recorded", never "done".
//   * The interview date is shown ONLY when stored (from the client's
//     own interview letter). No date is promised or guessed.
//   * NVC schedules the interview once the case is documentarily
//     qualified — we do not schedule it and cannot move the date.
//   * NEVER ask for, store, or transmit a CEAC password. The client
//     logs in to CEAC themself, on the official CEAC site.
//   * No invented embassy address, fee, or processing time. The only
//     fees are the ones already locked in the code ($120 AOS + $325 IV
//     on CEAC; $235 USCIS Immigrant Fee before flying). Embassy
//     contact details are found through the U.S. Department of State
//     embassy directory linked below — never stored here.
//   * The only timing anywhere is the locked 30–90 day range after
//     U.S. entry (Stage 6) and the 90-day K-1 marriage window.
//     No other date is promised.

import { CEAC_FEE_AMOUNTS, CEAC_LOGIN_URL } from "./nvc";
import {
  CEAC_PASSWORD_RULE,
  NVC_PAGE_URL,
  NVC_PUBLIC_CONTACT,
  USEMBASSY_DIRECTORY_URL,
} from "./caseTracking";
import { STAGE_5B_GUIDANCE } from "./lifecycle";

export { CEAC_PASSWORD_RULE };

/** Forms that put a case on the consular track. */
export const CONSULAR_TRACK_FORMS = [
  "I-130",
  "I-129F",
  "I-864",
  "DS-260",
  "I-601A",
  "I-212",
  "I-360",
] as const;

export function isConsularCase(forms: string[] | null | undefined): boolean {
  if (!forms) return false;
  return forms.some((f) => (CONSULAR_TRACK_FORMS as readonly string[]).includes(f));
}

export type ConsularTrack = "immigrant-visa" | "k1";

export function consularTrackFor(forms: string[]): ConsularTrack {
  if (forms.includes("I-129F") && !forms.includes("I-130") && !forms.includes("DS-260")) {
    return "k1";
  }
  return "immigrant-visa";
}

export type ConsularStepState = "done" | "current" | "upcoming" | "not_recorded";

export interface ConsularJourneyStep {
  id: string;
  position: number;
  title: string;
  detail: string;
  /** What is needed FROM the client now, at this step. */
  neededFromClient: string[];
  /** Who does what — NVC schedules, the client uploads, and so on.
   *  Never claims a power we do not have. */
  howItHappens: string;
  whatToBring?: string[];
  state: ConsularStepState;
  /** Locked basis in this codebase. */
  source: string;
}

export interface ConsularJourneyCaseInput {
  caseId: string;
  forms: string[];
  /** Stored case status (cases.status). */
  status: string;
  createdAt: string;
  /** Interview date from the client's own interview letter, or null. */
  interviewDate: string | null;
  /** $235 USCIS Immigrant Fee paid before flying. */
  immigrantFeePaid: boolean;
  /** Date the client entered the United States, or null. */
  usEntryAt: string | null;
  /** Documents still missing — labels only, never file contents. */
  missingItems: { id: string; label: string }[];
}

export interface ConsularJourney {
  caseId: string;
  forms: string[];
  track: ConsularTrack;
  currentStepId: string | null;
  currentStepLabel: string | null;
  /** What is needed FROM the client right now. */
  neededNow: string[];
  whatIsNext: string;
  steps: ConsularJourneyStep[];
  interviewDate: string | null;
  greenCardLine: string;
  immigrantFeePaid: boolean;
  missingItems: { id: string; label: string }[];
  ceacPasswordRule: string;
  links: {
    nvcPage: string;
    embassyDirectory: string;
    ceacLogin: string;
    nvcContact: { email: string; phone: string };
  };
  /** True when the journey promises no dates. Always true. */
  noPromisedDates: boolean;
}

export const CONSULAR_JOURNEY_EMPTY_STATE =
  "No consular case on file yet. Your Consular Journey appears here once your case is created — it shows, step by step, where your case is on the path from USCIS approval to your embassy interview, travel, and green card, and what is needed from you now. Nothing here is invented, and no date is ever promised.";

export const CONSULAR_JOURNEY_NO_STEP =
  "Your provider has not recorded which consular step your case is on yet. The steps below are the full path — ask your provider to update your case, or check the step list to see what is coming.";

export const CONSULAR_JOURNEY_NO_INTERVIEW_DATE =
  "No interview date on file yet. Your interview date comes from your own interview letter — when NVC sends it, your provider records it here. NVC schedules the interview once your case is documentarily qualified. No date is promised before then.";

const SRC_NVC = (step: string) => `Locked: src/lib/nvc.ts CEAC_STEPS — ${step}`;
const SRC_K1 = (step: string) => `Locked: src/lib/nvc.ts K1_NVC_STEPS — ${step}`;
const SRC_5B = `Locked: src/lib/lifecycle.ts Stage 5B — ${STAGE_5B_GUIDANCE.heading}`;
const SRC_STAGE6 = "Locked: src/lib/lifecycle.ts Stage 6 — Visa Approved, Travel & Flight Prep / Closed";

const IMMIGRANT_VISA_STEPS: Omit<ConsularJourneyStep, "state">[] = [
  {
    id: "petition-approved",
    position: 1,
    title: "USCIS approves the petition — your case goes to NVC",
    detail:
      "USCIS approved the petition and sent the case to the National Visa Center (NVC). NVC mails a welcome letter with your NVC case number and Invoice ID. Keep the Invoice ID — it is needed to log in to CEAC.",
    neededFromClient: [
      "Keep your USCIS approval notice (Form I-797) safe.",
      "Tell your preparer if you move — NVC mails the welcome letter to the address on file.",
    ],
    howItHappens:
      "USCIS sends the approved petition to NVC. NVC creates the case and mails the welcome letter. We do not create the NVC case — NVC does.",
    source: `${SRC_5B}; ${SRC_NVC("case-created")}`,
  },
  {
    id: "nvc-fees",
    position: 2,
    title: `Pay the NVC fees on CEAC — $${CEAC_FEE_AMOUNTS.aos} + $${CEAC_FEE_AMOUNTS.iv}`,
    detail:
      `Pay the Affidavit of Support (AOS) fee of $${CEAC_FEE_AMOUNTS.aos} and the Immigrant Visa (IV) fee of $${CEAC_FEE_AMOUNTS.iv} per applicant. These are two separate NVC government fees — pay them as two separate amounts on CEAC, and keep both receipts. They are paid to the U.S. Department of State, not to us, and they are separate from our preparation fee.`,
    neededFromClient: [
      "Your NVC case number and Invoice ID from the welcome letter.",
      "A way to pay online — the two fees are paid separately on CEAC.",
    ],
    howItHappens:
      "You log in to CEAC yourself, on the official CEAC site, and pay the two fees. Never share or store a CEAC password with anyone — you log in with the NVC case number and Invoice ID from your welcome letter.",
    source: SRC_NVC("fees"),
  },
  {
    id: "ds260",
    position: 3,
    title: "Submit Form DS-260 on CEAC",
    detail:
      "Complete and submit the DS-260 immigrant visa application online in CEAC, one for each applicant. Check every name, date, and address before you submit — it must match your passport and your filed forms.",
    neededFromClient: [
      "Passport, birth and marriage certificates, address and work history.",
      "Check every name, date, and address before you submit — it must match your passport.",
    ],
    howItHappens:
      "The DS-260 is completed and submitted online in CEAC, one per applicant.",
    source: SRC_NVC("ds260"),
  },
  {
    id: "i864-docs",
    position: 4,
    title: "Upload Form I-864 and your civil documents on CEAC",
    detail:
      "Upload the I-864 Affidavit of Support with the sponsor's tax returns / tax transcripts, plus civil documents: birth certificate, marriage certificate, police certificate(s), passport bio page, and any other document CEAC asks for. Upload clear scans — blurry pages are rejected and delay the case.",
    neededFromClient: [
      "Form I-864 with the sponsor's tax returns / tax transcripts (joint sponsor + Form I-864A if household income is below 125% of the poverty guidelines).",
      "Birth certificate, marriage certificate, police certificate(s), passport bio page — clear scans.",
    ],
    howItHappens:
      "Documents are uploaded as scans in CEAC. If CEAC rejects a document, fix only that document and re-upload it — do not start over.",
    source: `${SRC_NVC("i864")}; ${SRC_NVC("civil-docs")}`,
  },
  {
    id: "dq",
    position: 5,
    title: "Documentarily Qualified (DQ) — NVC schedules your interview",
    detail:
      "When NVC accepts everything, your case becomes Documentarily Qualified (DQ). NVC then schedules the visa interview at the U.S. embassy or consulate and sends the interview letter. Go to the medical exam before the interview, as the letter instructs, and bring the originals of every document you uploaded.",
    neededFromClient: [
      "Nothing new from you right now — wait for NVC to review.",
      "When the interview letter arrives, send us a photo of every page the same day.",
    ],
    howItHappens:
      "NVC reviews the uploads and marks the case Documentarily Qualified (DQ), then schedules the interview. NVC schedules the interview — we do not, and we cannot move the date.",
    source: SRC_NVC("dq"),
  },
  {
    id: "interview",
    position: 6,
    title: "Embassy interview — your visa is decided",
    detail:
      "You go to the interview at the U.S. embassy or consulate on the date in your letter. The officer decides the visa. If approved, the embassy keeps your passport to place the visa inside it.",
    neededFromClient: [
      "Medical exam with an embassy-approved panel physician BEFORE the interview.",
      "Passport, interview letter, and the ORIGINALS of every document you uploaded.",
    ],
    whatToBring: [
      "Passport",
      "Interview letter",
      "Originals of every document uploaded to CEAC",
      "Medical exam results (sealed — do not open the envelope)",
      "Passport photos, if the embassy asks for them",
    ],
    howItHappens:
      "You attend the interview at the embassy or consulate named in your letter. Find your embassy's immigrant-visa instructions through the U.S. Department of State embassy directory linked below — no embassy address is stored here.",
    source: SRC_5B,
  },
  {
    id: "travel-green-card",
    position: 7,
    title: "Travel, enter the United States, receive your green card",
    detail:
      "Pay the $235 USCIS Immigrant Fee online at my.uscis.gov BEFORE you fly. Pick up your passport with the visa inside it and check that your name, date of birth, and visa dates are correct before you leave. Carry your sealed immigration packet and your medical records in your carry-on bag — never in checked luggage, and do not open the sealed packet. After you enter the United States, your Green Card and your Social Security card are mailed to your U.S. address, usually 30–90 days after entry.",
    neededFromClient: [
      "Pay the $235 USCIS Immigrant Fee at my.uscis.gov BEFORE you fly.",
      "Keep your sealed immigration packet and medical records in your carry-on — never open the packet.",
      "Tell us if you move in the 90 days after entry.",
    ],
    howItHappens:
      "You travel, enter the United States, and hand the sealed packet to the officer exactly as it was given to you. Your Green Card and Social Security card are mailed to your U.S. address, usually 30–90 days after entry. That 30–90 day range is the only timing here — no exact date is promised.",
    source: SRC_STAGE6,
  },
];

const K1_STEPS: Omit<ConsularJourneyStep, "state">[] = [
  {
    id: "uscis-approved",
    position: 1,
    title: "USCIS approves the I-129F",
    detail:
      "USCIS approval notice received. The approved petition is sent to NVC — you do nothing yet except wait for the NVC letter.",
    neededFromClient: [
      "Keep your USCIS approval notice (Form I-797) safe.",
      "Tell your preparer if you move — NVC mails the case letter to the address on file.",
    ],
    howItHappens:
      "USCIS sends the approved petition to NVC. The petitioner does nothing yet except wait for the NVC letter.",
    source: SRC_K1("uscis-approved"),
  },
  {
    id: "nvc-case-created",
    position: 2,
    title: "NVC creates the case — case number + Invoice ID issued",
    detail:
      "NVC issues the case number and the Invoice ID. Log both here so the petitioner and the fiancé(e) abroad track the same case.",
    neededFromClient: [
      "Your NVC case number and Invoice ID from the NVC letter.",
    ],
    howItHappens:
      "NVC creates the case and mails the letter. We do not create the NVC case — NVC does.",
    source: SRC_K1("nvc-case-created"),
  },
  {
    id: "nvc-to-embassy",
    position: 3,
    title: "NVC forwards the case to the embassy",
    detail:
      "NVC sends the case to the U.S. embassy or consulate in the city named on the I-129F. The embassy then sends the interview instructions.",
    neededFromClient: [
      "Nothing new from you right now — wait for the embassy's instructions.",
    ],
    howItHappens:
      "NVC forwards the case to the embassy. The embassy sends the interview instructions to the fiancé(e).",
    source: SRC_K1("nvc-to-embassy"),
  },
  {
    id: "ds160-i134",
    position: 4,
    title: "DS-160 + I-134 Affidavit of Support",
    detail:
      "The fiancé(e) completes Form DS-160 (online nonimmigrant visa application). The petitioner completes Form I-134 (Affidavit of Support) — the K-1 uses an I-134, NOT an I-864, and a DS-160, NOT a DS-260.",
    neededFromClient: [
      "Fiancé(e): complete Form DS-160 online and print the confirmation page.",
      "Petitioner: complete Form I-134 with proof of income or financial resources.",
    ],
    howItHappens:
      "The fiancé(e) submits the DS-160 online; the petitioner prepares the I-134. No CEAC fees are paid on the K-1 track.",
    source: SRC_K1("ds160-i134"),
  },
  {
    id: "medical-exam",
    position: 5,
    title: "Panel-physician medical exam",
    detail:
      "Medical exam with an embassy-approved panel physician. Bring vaccination records. The sealed medical envelope goes to the embassy unopened — opening it can void the exam.",
    neededFromClient: [
      "Book the exam with an embassy-approved panel physician.",
      "Bring your vaccination records.",
      "Do NOT open the sealed medical envelope.",
    ],
    howItHappens:
      "The fiancé(e) attends the medical exam before the interview. The sealed envelope goes to the embassy unopened.",
    source: SRC_K1("medical-exam"),
  },
  {
    id: "interview",
    position: 6,
    title: "Embassy interview — K-1 visa issued",
    detail:
      "Embassy interview for the fiancé(e). After the visa is issued, the fiancé(e) enters the United States and must marry the petitioner within 90 days of entry.",
    neededFromClient: [
      "Passport, interview letter, and the originals of every document submitted.",
      "DS-160 confirmation page printed.",
    ],
    whatToBring: [
      "Passport",
      "Interview letter",
      "DS-160 confirmation page",
      "Originals of every document submitted",
      "Medical exam results (sealed — do not open the envelope)",
    ],
    howItHappens:
      "The fiancé(e) attends the interview at the embassy or consulate. The visa fee is paid at the embassy — confirm the amount on the embassy's page; no fee is stored here.",
    source: SRC_K1("interview"),
  },
  {
    id: "marry-adjust",
    position: 7,
    title: "Enter, marry within 90 days, then file Form I-485",
    detail:
      "A K-1 visa is not a green card. After you marry, you adjust status with Form I-485. Marry the petitioner within 90 days of entry — the K-1 visa does not allow a different marriage or a longer wait.",
    neededFromClient: [
      "Marry the petitioner within 90 days of entry.",
      "After the marriage, file Form I-485 to adjust status (see the Form I-485 filing guide).",
    ],
    howItHappens:
      "You enter the United States, marry within 90 days, and then adjust status with Form I-485. Your green card comes through adjustment of status — no date is promised.",
    source: `${SRC_K1("interview")}; ${SRC_STAGE6}`,
  },
];

/**
 * Derive the current consular step from the case's OWN stored data.
 * Conservative: only explicit markers count. Anything else is null
 * ("not recorded yet") — never guessed.
 */
export function deriveConsularStep(
  input: Pick<ConsularJourneyCaseInput, "forms" | "status" | "interviewDate" | "usEntryAt">
): string | null {
  const track = consularTrackFor(input.forms);
  if (input.usEntryAt) {
    return track === "k1" ? "marry-adjust" : "travel-green-card";
  }
  if (input.interviewDate) return "interview";
  const status = (input.status ?? "").toLowerCase();
  if (track === "k1") {
    if (status.includes("visa issued") || status.includes("visa approved")) return "marry-adjust";
    if (status.includes("interview")) return "interview";
    if (status.includes("embassy")) return "nvc-to-embassy";
    if (status.includes("nvc")) return "nvc-case-created";
    if (status.includes("approved") || status.includes("approval")) return "uscis-approved";
    return null;
  }
  if (status.includes("visa issued") || status.includes("visa approved")) return "travel-green-card";
  if (status.includes("interview")) return "interview";
  if (status.includes("documentarily qualified") || status.includes("dq")) return "dq";
  if (status.includes("nvc")) return "nvc-fees";
  if (status.includes("approved") || status.includes("approval")) return "petition-approved";
  return null;
}

/**
 * Build one case's Consular Journey from its own stored data only.
 * Returns null when there is no case — the caller shows
 * CONSULAR_JOURNEY_EMPTY_STATE. A step before the current step is
 * "done" (it must have happened for the case to be past it); a step
 * after it is "upcoming"; with no current step recorded, every step
 * is "not_recorded".
 */
export function buildConsularJourney(
  input: ConsularJourneyCaseInput | null
): ConsularJourney | null {
  if (!input) return null;
  const track = consularTrackFor(input.forms);
  const base = track === "k1" ? K1_STEPS : IMMIGRANT_VISA_STEPS;
  const currentStepId = deriveConsularStep(input);
  const currentIndex = currentStepId
    ? base.findIndex((s) => s.id === currentStepId)
    : -1;
  const steps: ConsularJourneyStep[] = base.map((s, idx) => {
    let state: ConsularStepState;
    if (currentIndex === -1) state = "not_recorded";
    else if (idx < currentIndex) state = "done";
    else if (idx === currentIndex) state = "current";
    else state = "upcoming";
    return { ...s, state };
  });
  const currentStep = currentIndex >= 0 ? steps[currentIndex] : null;
  const nextStep = currentIndex >= 0 && currentIndex + 1 < steps.length ? steps[currentIndex + 1] : null;
  const neededNow: string[] = currentStep
    ? [
        ...currentStep.neededFromClient,
        ...input.missingItems.map((m) => `Still missing: ${m.label}`),
      ]
    : [
        CONSULAR_JOURNEY_NO_STEP,
        ...input.missingItems.map((m) => `Still missing: ${m.label}`),
      ];
  const whatIsNext = nextStep
    ? `Next: ${nextStep.title} — ${nextStep.detail}`
    : currentStep && currentStep.id === "travel-green-card"
      ? "Your case is at the final step. After entry, your Green Card and Social Security card are mailed to your U.S. address, usually 30–90 days after entry."
      : currentStep && currentStep.id === "marry-adjust"
        ? "Your case is at the final step. After the marriage, file Form I-485 to adjust status."
        : CONSULAR_JOURNEY_NO_STEP;
  const greenCardLine =
    track === "k1"
      ? "After you marry and file Form I-485, your green card comes through adjustment of status — no date is promised."
      : input.usEntryAt
        ? `You entered the United States on ${input.usEntryAt.slice(0, 10)}. Your Green Card and Social Security card are mailed to your U.S. address, usually 30–90 days after entry — that range is the only timing on this journey, and no exact date is promised.`
        : "After you enter the United States, your Green Card and Social Security card are mailed to your U.S. address, usually 30–90 days after entry. That 30–90 day range is the only timing on this journey — it is the range already locked in Stage 6, not a promised date.";
  return {
    caseId: input.caseId,
    forms: input.forms,
    track,
    currentStepId,
    currentStepLabel: currentStep
      ? `Step ${currentStep.position} of ${steps.length} — ${currentStep.title}`
      : null,
    neededNow,
    whatIsNext,
    steps,
    interviewDate: input.interviewDate,
    greenCardLine,
    immigrantFeePaid: input.immigrantFeePaid,
    missingItems: input.missingItems,
    ceacPasswordRule: CEAC_PASSWORD_RULE,
    links: {
      nvcPage: NVC_PAGE_URL,
      embassyDirectory: USEMBASSY_DIRECTORY_URL,
      ceacLogin: CEAC_LOGIN_URL,
      nvcContact: { ...NVC_PUBLIC_CONTACT },
    },
    noPromisedDates: true,
  };
}

/** True when a built journey promises no calendar dates. The smoke
 *  test asserts this on the built steps: no year (20xx) and no
 *  month-name + day anywhere in the steps or the next-step line.
 *  The green-card line is NOT scanned here — it may contain the
 *  client's own stored entry date, which is their date, not a
 *  promise. */
export function consularJourneyHasNoPromisedDates(journey: ConsularJourney): boolean {
  const text = JSON.stringify(journey.steps) + journey.whatIsNext;
  if (/\b20\d\d\b/.test(text)) return false;
  if (
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}\b/.test(
      text
    )
  )
    return false;
  return true;
}
