// Online Filing Companion (Dec 4, 2026).
//
// THE HONEST PREMISE — read this before changing anything here:
// USCIS does NOT let any outside software file into
// myaccount.uscis.gov. There is no link, no API, no filing
// integration for third parties, and no platform — ours or anyone's
// — can file into USCIS from its own system. This companion is a
// GUIDED WALKTHROUGH, not a filing integration: the platform
// prepares everything (the forms, the answers, the documents), then
// walks the client through filing in THEIR OWN myUSCIS account,
// step by step. The client signs into their own myUSCIS account
// themselves, in their own browser. This code NEVER asks for, stores,
// or transmits a myUSCIS password or any USCIS account credential,
// and it NEVER claims the platform files into USCIS or submits
// anything to USCIS. A plain link to myaccount.uscis.gov (opened by
// the client, in their own browser) is the only contact with USCIS
// here — there is no API call, no form post, no credential.
//
// What this lib does (pure functions — no Supabase, no secrets — so
// the smoke test can prove them with fake data):
//   * filing method per form, derived ONLY from the locked cheatsheet
//     data (bundleCheatsheet.ts `filing` field): I-485 and I-751 are
//     paper-only; N-400 is online or paper; every other form is
//     "unverified" and the companion says so plainly.
//   * the per-form walkthrough steps (online / paper / unverified),
//     built from the prepared case: the client's own intake answers
//     (questionnaire_responses, sensitive keys already stripped at
//     save and filtered again here), the vault documents on the case,
//     the locked government fee line, the cover-letter lockbox note.
//   * the role gate: the case's own client, the assigned provider,
//     or admin/founder. A family helper is NOT allowed — the
//     companion shows the client's own prepared answers.
//   * the honesty copy, in plain English, short sentences. It never
//     chooses a form, never advises on qualification, never writes a
//     legal argument — it walks through filing the forms already on
//     the case. If the client is not sure a form is right for them,
//     the companion says to talk to a licensed attorney or a
//     DOJ-accredited representative.
//
// Language: the walkthrough is written in English. Translations do
// not exist for this new feature, so a visitor who picks another
// language sees the English text with TRANSLATION_PENDING_NOTE —
// never an invented translation. (The same rule the qualifier and
// the checker follow for agent-drafted, unreviewed translations.)
import {
  BEFORE_YOU_MAIL_GATES,
  BUNDLES_CHEATSHEET,
  type FormRequirement,
} from "./bundleCheatsheet";
import {
  COVER_LETTER_FORM_CODES,
  coverLetterLockboxNote,
} from "./coverLetters";
import { isForbiddenDraftKey } from "./diyDrafts";
import {
  DYNAMIC_INTAKE_SCHEMAS,
  GOV_FEE_DISCLAIMER,
} from "./dynamicIntakeSchemas";
import { TRANSLATION_PENDING_NOTE } from "./lockedTranslations";
import type { MyCasesScope } from "./caseReadiness";

export { TRANSLATION_PENDING_NOTE };

/** The client's own USCIS account — opened by the client, in their
 *  own browser. A plain link only: no API, no form post, no
 *  credential. */
export const MYUSCIS_URL = "https://myaccount.uscis.gov/";
export const MYUSCIS_ACCOUNT_LABEL = "myaccount.uscis.gov";

export type FilingMethod = "paper" | "online_or_paper" | "unverified";

/** Plain-English honesty copy — shown at the top of every companion
 *  view, in English, always. Never soften it, never hide it. */
export const FILING_COMPANION_INTRO =
  "This companion walks you through filing in your own USCIS account, step by step. " +
  "It prepares everything — the forms, the answers, the documents — and then you file it yourself. " +
  "It does not file anything for you.";

export const FILING_COMPANION_MYUSCIS_HONESTY =
  "USCIS does not let any outside software file into myaccount.uscis.gov. " +
  "There is no connection between this platform and your USCIS account. " +
  "You sign into your own myUSCIS account yourself, in your own browser. " +
  "We never ask for your myUSCIS password, and we never store it or send it anywhere.";

export const FILING_COMPANION_NO_FILING_CLAIM =
  "This platform does not file anything with USCIS and does not submit anything to USCIS. " +
  "Filing happens in your own myUSCIS account, or on paper to a USCIS lockbox.";

export const FILING_COMPANION_NO_ADVICE =
  "This companion does not choose your forms and does not tell you whether you qualify. " +
  "It walks you through filing the forms already on your case. " +
  "If you are not sure a form is right for you, talk to a licensed attorney or a DOJ-accredited representative.";

export const FILING_COMPANION_AFTER_FILING =
  "Save the receipt number USCIS gives you. Come back to your dashboard and enter it in " +
  "Case Status Online so you and your preparer can track it. USCIS will also mail you a receipt notice — keep it with your copies.";

export const FILING_COMPANION_ALREADY_FILED =
  "This case is already filed — use this walkthrough for your records only. Do not file these forms again.";

/** Case statuses where the packet is already with USCIS or decided
 *  (same frozen set as the bundle-selection route). */
export const FILING_COMPANION_FROZEN_STATUSES: readonly string[] = [
  "filed",
  "uscis_pending",
  "rfe",
  "interview",
  "approved",
  "denied",
  "closed",
];

export function isFrozenCaseStatus(status: string): boolean {
  return (FILING_COMPANION_FROZEN_STATUSES as readonly string[]).includes(
    status
  );
}

/** Codes that are never a walkthrough: G-28 is attorney / DOJ only;
 *  G-1450 / G-1650 are payment methods, not applications; I-942 no
 *  longer exists as a separate form. */
export const FILING_COMPANION_ATTORNEY_ONLY_CODES: readonly string[] = [
  "G-28",
];

export const FILING_COMPANION_SKIPPED_CODES: Record<string, string> = {
  "G-1450":
    "Payment form — used to pay the government fee by card. It is not an application you file.",
  "G-1650":
    "Payment form — used to pay the government fee by bank transfer. It is not an application you file.",
  "I-942":
    "Form I-942 no longer exists as a separate form — the reduced fee is built into the form itself. It is never filed.",
};

export const FILING_COMPANION_G28_NOTE =
  "Form G-28 is filed only by a licensed attorney or a DOJ-accredited representative. " +
  "It is the form that says a lawyer or accredited representative is acting for you. " +
  "A preparer can never file one, and a client filing for themselves does not file one at all.";

/** Filing method per form, derived ONLY from the locked cheatsheet
 *  data (`filing` on each bundle form entry). "Paper only" → paper;
 *  "Online or paper" → online_or_paper; anything else, or a form
 *  the cheatsheet never states a filing method for → unverified.
 *  A code whose entries disagree fails closed to unverified. */
function filingMethodFromCheatsheet(): Map<string, FilingMethod> {
  const seen = new Map<string, FilingMethod>();
  for (const bundle of BUNDLES_CHEATSHEET) {
    for (const stage of bundle.stages) {
      for (const form of stage.forms) {
        const code = (form.code ?? "").trim();
        if (!code) continue;
        const raw = (form.filing ?? "").trim().toLowerCase();
        const method: FilingMethod =
          raw === "paper only"
            ? "paper"
            : raw === "online or paper"
              ? "online_or_paper"
              : "unverified";
        const prev = seen.get(code);
        if (prev === undefined) {
          seen.set(code, method);
        } else if (prev !== method) {
          // Conflicting locked data — fail closed, never guess.
          seen.set(code, "unverified");
        }
      }
    }
  }
  return seen;
}

const FILING_METHOD_BY_CODE = filingMethodFromCheatsheet();

export function filingMethodForForm(formCode: string): FilingMethod {
  return FILING_METHOD_BY_CODE.get((formCode ?? "").trim()) ?? "unverified";
}

export interface CompanionFormInfo {
  code: string;
  label: string;
  requirement: FormRequirement | null;
  note: string | null;
  feeLine: string | null;
}

/** First locked cheatsheet entry for a form code (label, requirement,
 *  note, government fee line). Null when the code is not in the
 *  cheatsheet at all — the companion then shows the code itself and
 *  no fee line, never an invented label or fee. */
export function formInfoForCode(formCode: string): CompanionFormInfo | null {
  const code = (formCode ?? "").trim();
  if (!code) return null;
  for (const bundle of BUNDLES_CHEATSHEET) {
    for (const stage of bundle.stages) {
      for (const form of stage.forms) {
        if ((form.code ?? "").trim() === code) {
          return {
            code,
            label: form.label ?? code,
            requirement: form.requirement ?? null,
            note: form.note ?? null,
            feeLine: form.uscisFee ?? null,
          };
        }
      }
    }
  }
  return null;
}

export function coverLetterAvailableForForm(formCode: string): boolean {
  return COVER_LETTER_FORM_CODES.includes((formCode ?? "").trim());
}

export function isSkippedCompanionCode(formCode: string): string | null {
  return (
    FILING_COMPANION_SKIPPED_CODES[(formCode ?? "").trim()] ?? null
  );
}

export function isAttorneyOnlyCompanionCode(formCode: string): boolean {
  return (FILING_COMPANION_ATTORNEY_ONLY_CODES as readonly string[]).includes(
    (formCode ?? "").trim()
  );
}

/** Who may see the companion for a case: admin/founder (every
 *  case), the case's own client, or the case's assigned provider.
 *  A family helper is NOT allowed — the companion shows the client's
 *  own prepared answers. A law student is not the assigned
 *  professional; their supervisor sees it. Anyone else is a stranger
 *  to the case (the route answers 404, the same as a missing case). */
export function canViewFilingCompanionForCase(
  scope: MyCasesScope,
  isCaseClient: boolean,
  isAssignedProvider: boolean
): boolean {
  if (scope.kind === "admin") return true;
  if (scope.kind === "client" && isCaseClient) return true;
  if (scope.kind === "provider" && isAssignedProvider) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Prepared answers — labelled in plain English, sensitive values never
// shown in full.
// ---------------------------------------------------------------------------

/** Plain-English label for an intake question key, from the Dynamic
 *  Intake Engine schemas (15 forms). Unknown keys are humanised
 *  ("i130_petitioner_name" → "I130 petitioner name") — never
 *  invented, never a guessed form-field name. */
const FIELD_LABEL_BY_KEY: Map<string, string> = (() => {
  const map = new Map<string, string>();
  for (const schema of DYNAMIC_INTAKE_SCHEMAS) {
    for (const section of schema.sections ?? []) {
      for (const field of section.fields ?? []) {
        if (field.key && field.label && !map.has(field.key)) {
          map.set(field.key, field.label);
        }
      }
    }
  }
  return map;
})();

export function fieldLabelForKey(key: string): string {
  const found = FIELD_LABEL_BY_KEY.get(key);
  if (found) return found;
  return key
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface CompanionAnswer {
  key: string;
  label: string;
  /** The value to copy, or the masked hint when the value is
   *  sensitive. Never a full identifier, never a full date of birth. */
  display: string;
  masked: boolean;
}

function looksLikeIdentifier(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length >= 6) return true;
  // ISO / US dates — a date of birth or expiry is never shown full.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value.trim())) return true;
  return false;
}

function looksLikeBirthKey(key: string): boolean {
  const lower = key.toLowerCase();
  return (
    lower.includes("dob") ||
    lower.includes("birth") ||
    lower.includes("date_of_birth") ||
    lower.includes("dateofbirth")
  );
}

/**
 * One prepared answer, ready to display — or null when it must not
 * be shown at all. Sensitive keys (SSN, A-Number, passport, green
 * card) are already stripped when the intake is saved; they are
 * filtered again here, so a stored value can never leak through this
 * companion. Identifier-like values and dates of birth are masked:
 * the client copies them from their own records.
 */
export function displayAnswerFor(
  key: string,
  value: string
): CompanionAnswer | null {
  if (isForbiddenDraftKey(key)) return null;
  const trimmed = (value ?? "").trim();
  if (!trimmed) return null;
  const label = fieldLabelForKey(key);
  if (looksLikeBirthKey(key) || looksLikeIdentifier(trimmed)) {
    return {
      key,
      label,
      display: "Hidden — copy it from your own records. We do not show it on screen.",
      masked: true,
    };
  }
  const shown = trimmed.length > 120 ? `${trimmed.slice(0, 117)}...` : trimmed;
  return { key, label, display: shown, masked: false };
}

export interface CompanionAnswerRow {
  question_key: unknown;
  form_code: unknown;
  mapped_english_value: unknown;
  field_name?: unknown;
}

/** Prepared answers for one form, from questionnaire_responses rows.
 *  Deduplicated by question key (first non-empty value wins), in the
 *  order the rows arrive. */
export function companionAnswersForForm(
  rows: CompanionAnswerRow[],
  formCode: string
): CompanionAnswer[] {
  const out: CompanionAnswer[] = [];
  const seen = new Set<string>();
  for (const row of rows ?? []) {
    if (String(row.form_code ?? "") !== formCode) continue;
    const key = String(row.question_key ?? "").trim();
    if (!key || seen.has(key)) continue;
    const value = String(row.mapped_english_value ?? "");
    const answer = displayAnswerFor(key, value);
    if (!answer) continue;
    seen.add(key);
    out.push(answer);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Vault documents + bundle info (read-only views of stored rows).
// ---------------------------------------------------------------------------

export interface CompanionVaultDocument {
  id: string;
  fileName: string;
  vaultCategory: string;
  reviewStatus: string;
  retakeNote: string | null;
  uploadedAt: string | null;
}

export function vaultDocumentLine(doc: CompanionVaultDocument): string {
  const status = doc.reviewStatus;
  if (status === "accepted") return `${doc.fileName} — ready to upload.`;
  if (status === "retake_requested")
    return `${doc.fileName} — needs attention: ${doc.retakeNote ?? "your preparer asked for a retake"}. Fix it before you upload it.`;
  if (status === "under_review")
    return `${doc.fileName} — under review. Check with your preparer before you upload it.`;
  return `${doc.fileName} — uploaded. Check with your preparer before you upload it.`;
}

export interface CompanionBundleInfo {
  id: string;
  title: string;
  proofToGather: string | null;
  documents: string[];
}

export function bundleInfoForId(bundleId: string): CompanionBundleInfo | null {
  const bundle = BUNDLES_CHEATSHEET.find((b) => b.id === bundleId);
  if (!bundle) return null;
  return {
    id: bundle.id,
    title: bundle.title,
    proofToGather: bundle.proofToGather ?? null,
    documents: [...(bundle.documents ?? [])],
  };
}

// ---------------------------------------------------------------------------
// Walkthrough steps.
// ---------------------------------------------------------------------------

export interface CompanionStep {
  id: string;
  title: string;
  body: string;
  bullets?: string[];
  /** The answers step carries the prepared answers to copy. */
  answers?: CompanionAnswer[];
  /** True only on the myUSCIS sign-in step: the panel renders a
   *  plain link to myaccount.uscis.gov (new tab, opened by the
   *  client). No credential, no form post, no API call. */
  myuscisLink?: boolean;
  kind: "action" | "info" | "warning";
}

export interface CompanionFormPlan {
  code: string;
  label: string;
  requirement: FormRequirement | null;
  note: string | null;
  feeLine: string | null;
  filingMethod: FilingMethod;
  attorneyOnly: boolean;
  coverLetterAvailable: boolean;
  steps: CompanionStep[];
}

export interface BuildCompanionFormPlanInput {
  code: string;
  answers: CompanionAnswer[];
  vaultDocuments: CompanionVaultDocument[];
  /** Lockbox note for the paper path (the [VERIFY BEFORE MAILING]
   *  placeholder unless a verified address applies). */
  lockboxNote: string;
}

function answersStep(answers: CompanionAnswer[]): CompanionStep {
  return {
    id: "answers",
    title: "Answer each question — copy your prepared answers",
    body:
      "Type each answer exactly as it is written below. These are the answers you already gave us, " +
      "so you do not have to remember them or guess. If an answer below says it is hidden, copy it " +
      "from your own records — we do not show it on screen.",
    answers,
    kind: "action",
  };
}

function documentsStep(
  vaultDocuments: CompanionVaultDocument[],
  filingWord: string
): CompanionStep {
  const bullets = vaultDocuments.map(vaultDocumentLine);
  return {
    id: "documents",
    title: "Upload your documents",
    body:
      vaultDocuments.length > 0
        ? `When the form asks for a document, upload the file listed below. Upload a clear scan or photo of the original — never a photo of a photocopy. ${filingWord}`
        : "No documents are in your vault for this case yet. Upload them in the Document Vault first, then come back here — do not file without them.",
    bullets: bullets.length > 0 ? bullets : undefined,
    kind: "action",
  };
}

function feeStep(feeLine: string | null): CompanionStep {
  return {
    id: "fee",
    title: "Pay the government fee",
    body:
      (feeLine ? `The government fee for this form is ${feeLine}. ` : "") +
      GOV_FEE_DISCLAIMER +
      " Your service fee is separate from the government fee.",
    kind: "info",
  };
}

function reviewStep(): CompanionStep {
  return {
    id: "review",
    title: "Check before you submit",
    body:
      "Read every answer once more before you press submit. USCIS can deny a case without asking " +
      "for more evidence when required evidence is missing — check these four gates first:",
    bullets: [...BEFORE_YOU_MAIL_GATES],
    kind: "warning",
  };
}

function afterStep(filedHow: string): CompanionStep {
  return {
    id: "after",
    title: "After you submit",
    body:
      filedHow === "paper"
        ? "USCIS will mail you a receipt notice. " + FILING_COMPANION_AFTER_FILING
        : FILING_COMPANION_AFTER_FILING,
    kind: "info",
  };
}

/** The full walkthrough for one form on a case. Never claims the
 *  platform files anything; never asks for a credential; the filing
 *  method comes from the locked facts, never a guess. */
export function buildCompanionFormPlan(
  input: BuildCompanionFormPlanInput
): CompanionFormPlan {
  const code = (input.code ?? "").trim();
  const info = formInfoForCode(code);
  const label = info?.label ?? code;
  const filingMethod = filingMethodForForm(code);
  const coverLetterAvailable = coverLetterAvailableForForm(code);

  if (isAttorneyOnlyCompanionCode(code)) {
    return {
      code,
      label,
      requirement: info?.requirement ?? null,
      note: FILING_COMPANION_G28_NOTE,
      feeLine: info?.feeLine ?? null,
      filingMethod,
      attorneyOnly: true,
      coverLetterAvailable,
      steps: [],
    };
  }

  const common = {
    code,
    label,
    requirement: info?.requirement ?? null,
    note: info?.note ?? null,
    feeLine: info?.feeLine ?? null,
    filingMethod,
    attorneyOnly: false,
    coverLetterAvailable,
  };

  if (filingMethod === "paper") {
    return {
      ...common,
      steps: [
        {
          id: "packet",
          title: "Print your prepared packet",
          body:
            (coverLetterAvailable
              ? "Print the completed form and the cover letter from your packet. "
              : "Print the completed form from your packet. No cover letter was prepared for this form. ") +
            "Print single-sided, and do not shrink the pages. The cover letter goes on top.",
          kind: "action",
        },
        {
          id: "sign",
          title: "Sign the form",
          body:
            "Sign your own form in ink where it asks for a signature. Nobody else signs for you — " +
            "not your preparer, not a family member. Use the name exactly as it is printed on the form.",
          kind: "action",
        },
        {
          id: "assemble",
          title: "Assemble the packet in order",
          body:
            "Put the packet together in this order: cover letter on top, then the signed form, then your " +
            "evidence documents, then the fee payment. For the fee, use Form G-1450 (card) or Form G-1650 " +
            "(bank transfer). Never send a paper check — USCIS does not take one.",
          kind: "action",
        },
        {
          id: "mail",
          title: "Mail it to the lockbox",
          body:
            "Mail the packet to the USCIS lockbox. " +
            input.lockboxNote +
            " Send it with tracking and keep the tracking number.",
          kind: "action",
        },
        {
          id: "copies",
          title: "Keep copies of everything",
          body:
            "Keep a full copy of everything you mailed — the form, the cover letter, every document, the " +
            "fee payment form — plus the mailing receipt and tracking number. If USCIS asks for anything later, you will need these copies.",
          kind: "action",
        },
        afterStep("paper"),
      ],
    };
  }

  if (filingMethod === "online_or_paper") {
    return {
      ...common,
      steps: [
        {
          id: "myuscis-signin",
          title: "Sign into your own myUSCIS account",
          body:
            "Open myaccount.uscis.gov in your own browser and sign in with your own USCIS account. " +
            "This platform never signs in for you, and it never asks for your password. " +
            "If you do not have a myUSCIS account yet, create one first — it is free, and it belongs to you.",
          myuscisLink: true,
          kind: "action",
        },
        {
          id: "open-form",
          title: "Open this form in myUSCIS",
          body:
            `In your myUSCIS account, start a new application for ${label} (${code}). ` +
            `Look for the form by its number — ${code} — so you open the right one. ` +
            "If myUSCIS does not offer this form online, file it on paper instead — print your packet and mail it to the lockbox.",
          kind: "action",
        },
        answersStep(input.answers),
        documentsStep(
          input.vaultDocuments,
          "If a document below says it needs attention, fix it with your preparer before you upload it."
        ),
        feeStep(info?.feeLine ?? null),
        reviewStep(),
        afterStep("online"),
      ],
    };
  }

  // Unverified — say so plainly, never guess.
  return {
    ...common,
    steps: [
      {
        id: "verify",
        title: "Check how this form is filed",
        body:
          "We have not verified whether this form can be filed online. Before you file, check at " +
          "uscis.gov whether this form can be filed online or must be mailed on paper. " +
          "Do not guess — the answer decides every step below.",
        kind: "warning",
      },
      answersStep(input.answers),
      documentsStep(
        input.vaultDocuments,
        "When the form asks for a document, use the file listed below."
      ),
      feeStep(info?.feeLine ?? null),
      afterStep("online"),
    ],
  };
}
