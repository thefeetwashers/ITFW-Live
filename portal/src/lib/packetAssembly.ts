// VERIFIED AcroForm mappings + fill engine for packet assembly.
// ============================================================================
// Back-office #10 (Dec 12, 2026). Every mapping in this file was verified
// against the REAL current USCIS PDF for the stated edition (see
// src/lib/packetTemplates.ts for provenance: source URL, MD5, retrieval
// and verification dates, field counts). Verification method: dump every
// AcroForm field (pdf-lib) and every widget — page, rectangle, checkbox
// on-value, dropdown options (pypdf) — correlate each widget to the
// printed item text by page position, then fill a fictional EXAMPLE
// person and read the produced PDF's text back
// (scripts/smoke-packet-assembly.ts).
//
// An answer that has NO field on the form edition is listed as an
// explicit `notOnForm` entry with the reason — never silently dropped,
// never stuffed into a wrong field. A planned filing date is NEVER
// written into a signature/date-signed field: the packet is signed by
// hand when it is mailed (paper filing only — see packetTemplates.ts).
//
// The legacy guessed mappings for these forms were removed from
// src/lib/uscisFieldMappings.ts when this file landed; I-130 stays
// UNVERIFIED there and packet assembly refuses it (501) until it goes
// through this same verification process.
// ============================================================================

import {
  PDFDocument,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  StandardFonts,
  PDFName,
  PDFDict,
  type PDFForm,
  type PDFFont,
} from "pdf-lib";
import { packetTemplateFor } from "./packetTemplates";

export type PacketAnswers = Map<string, string>;

export type PacketTarget =
  | { kind: "text"; field: string }
  | { kind: "date"; field: string }
  | { kind: "nameFamily"; field: string }
  | { kind: "nameGiven"; field: string }
  | { kind: "nameMiddle"; field: string }
  | { kind: "daysText"; field: string }
  | { kind: "dropdownStatus"; field: string }
  | { kind: "derivedPlusOneText"; field: string }
  | {
      kind: "checkbox";
      field: string;
      /** Only check when THIS entry's answer equals the string. */
      whenEquals?: string;
      /** Only check when ANOTHER answer equals the string. */
      whenOtherEquals?: { key: string; equals: string };
    }
  | {
      kind: "additionalInfo";
      pageField: string;
      partField: string;
      itemField: string;
      textField: string;
      page: string;
      part: string;
      item: string;
    };

export interface PacketMappingEntry {
  /** questionnaire_responses.question_key (dynamic intake schema key). */
  questionKey: string;
  /** Human-readable label for reports and the cover sheet. */
  label: string;
  /**
   * Intake-completeness rule: true = always required; a function =
   * required when it returns true for the case's answers (mirrors the
   * intake schema's showWhen conditions); omitted = optional.
   */
  required?: boolean | ((answers: PacketAnswers) => boolean);
  /** Standard targets, applied in order. */
  targets?: PacketTarget[];
  /** Named custom handler in CUSTOM_HANDLERS (complex conditional logic). */
  custom?: string;
  /**
   * This answer intentionally has NO field on this form edition. The
   * value is a verified explanation; the engine records the answer as
   * "not on form" in every report instead of dropping it silently.
   */
  notOnForm?: string;
}

export interface PacketFormMapping {
  formCode: string;
  /** Form-level static targets (e.g. the K-1 classification checkbox). */
  staticTargets?: { label: string; target: PacketTarget }[];
  entries: PacketMappingEntry[];
  /**
   * Value validations that BLOCK assembly when they fail — assembling a
   * packet that contradicts the form's own requirement would be a false
   * packet. Returns a refusal reason, or null when the answers pass.
   */
  blockingValidation?: (answers: PacketAnswers) => string | null;
}

export interface FilledEntry {
  questionKey: string | null;
  label: string;
  fieldsWritten: string[];
}

export interface UnfilledEntry {
  questionKey: string | null;
  label: string;
  reason: string;
  /** "not_on_form" = verified: the answer has no field on this edition. */
  category: "not_on_form" | "no_answer" | "field_missing" | "write_failed" | "no_match";
}

export interface PacketFillResult {
  formCode: string;
  editionAsPrinted: string;
  templateFieldCount: number;
  filled: FilledEntry[];
  unfilled: UnfilledEntry[];
  /** Flattened, print-ready form bytes. */
  pdfBytes: Uint8Array;
  flattened: boolean;
}

// ---------------------------------------------------------------------------
// Transforms
// ---------------------------------------------------------------------------

/** "Ana Maria Example Santos" → family "Santos", given "Ana", middle "Maria Example". */
export function splitLegalName(full: string): {
  family: string;
  given: string;
  middle: string;
} {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { family: "", given: "", middle: "" };
  if (parts.length === 1) return { family: parts[0], given: "", middle: "" };
  return {
    family: parts[parts.length - 1],
    given: parts[0],
    middle: parts.slice(1, -1).join(" "),
  };
}

/** ISO yyyy-mm-dd (intake date fields) → MM/DD/YYYY as printed on USCIS forms. */
export function toUsDate(value: string): string {
  const v = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (iso) return `${iso[2]}/${iso[3]}/${iso[1]}`;
  return v;
}

/** Extract a status code token ("F-1", "B-2", "H-4") from free text. */
export function extractStatusCode(text: string): string | null {
  const m = /\b([A-Za-z]{1,2})-?(\d)([A-Za-z])?\b/.exec(text.trim());
  if (!m) return null;
  return `${m[1]}${m[2]}${m[3] ?? ""}`.toUpperCase();
}

function normalizeCode(code: string): string {
  return code.replace(/[-\s]/g, "").toUpperCase();
}

/** Pick the dropdown option whose leading code matches the answer's code. */
export function matchStatusOption(options: string[], answerText: string): string | null {
  const code = extractStatusCode(answerText);
  if (!code) return null;
  const want = normalizeCode(code);
  for (const opt of options) {
    const optCode = opt.split("-")[0]?.trim() ?? "";
    if (optCode && normalizeCode(optCode) === want) return opt;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Fill primitives — every failure is recorded, never thrown silently.
// ---------------------------------------------------------------------------

interface FillCtx {
  form: PDFForm;
  answers: PacketAnswers;
  entry: PacketMappingEntry | { questionKey: string | null; label: string };
  filledFields: string[];
  problems: UnfilledEntry[];
  /** Rich-text (XFA) fields we wrote into: name → value. Their
   *  appearances are built manually in finalizeForm (see there). */
  richWritten: Map<string, string>;
}

function problem(ctx: FillCtx, reason: string, category: UnfilledEntry["category"]): void {
  ctx.problems.push({
    questionKey: ctx.entry.questionKey,
    label: ctx.entry.label,
    reason,
    category,
  });
}

function setText(ctx: FillCtx, fieldName: string, value: string): boolean {
  let field: ReturnType<PDFForm["getField"]> | null = null;
  try {
    field = ctx.form.getField(fieldName);
  } catch {
    field = null;
  }
  if (!field) {
    problem(ctx, `AcroForm field "${fieldName}" was NOT found on the template — the template edition may have changed. The value was NOT written.`, "field_missing");
    return false;
  }
  if (!(field instanceof PDFTextField)) {
    problem(ctx, `Field "${fieldName}" exists but is not a text field (${field.constructor.name}) — the value was NOT written.`, "write_failed");
    return false;
  }
  try {
    field.setText(value);
    ctx.filledFields.push(fieldName);
    // pdf-lib cannot generate appearances for rich-text (XFA) fields —
    // remember the value so finalizeForm can draw the appearance itself.
    try {
      if (field.isRichFormatted()) ctx.richWritten.set(fieldName, value);
    } catch {
      // isRichFormatted is best-effort; a failure here changes nothing.
    }
    return true;
  } catch (e) {
    problem(ctx, `Writing into "${fieldName}" failed: ${e instanceof Error ? e.message : String(e)}`, "write_failed");
    return false;
  }
}

function checkBox(ctx: FillCtx, fieldName: string): boolean {
  let field: ReturnType<PDFForm["getField"]> | null = null;
  try {
    field = ctx.form.getField(fieldName);
  } catch {
    field = null;
  }
  if (!field) {
    problem(ctx, `Checkbox field "${fieldName}" was NOT found on the template — the template edition may have changed. It was NOT checked.`, "field_missing");
    return false;
  }
  if (!(field instanceof PDFCheckBox)) {
    problem(ctx, `Field "${fieldName}" exists but is not a checkbox (${field.constructor.name}) — it was NOT checked.`, "write_failed");
    return false;
  }
  try {
    field.check();
    ctx.filledFields.push(fieldName);
    return true;
  } catch (e) {
    problem(ctx, `Checking "${fieldName}" failed: ${e instanceof Error ? e.message : String(e)}`, "write_failed");
    return false;
  }
}

function selectStatus(ctx: FillCtx, fieldName: string, answerText: string): boolean {
  let field: ReturnType<PDFForm["getField"]> | null = null;
  try {
    field = ctx.form.getField(fieldName);
  } catch {
    field = null;
  }
  if (!field) {
    problem(ctx, `Dropdown field "${fieldName}" was NOT found on the template — the template edition may have changed. No status was selected.`, "field_missing");
    return false;
  }
  if (!(field instanceof PDFDropdown)) {
    problem(ctx, `Field "${fieldName}" exists but is not a dropdown (${field.constructor.name}) — no status was selected.`, "write_failed");
    return false;
  }
  const match = matchStatusOption(field.getOptions(), answerText);
  if (!match) {
    problem(ctx, `No status option on the form matches the intake answer "${answerText}" — a preparer must select the status by hand. Nothing was selected.`, "no_match");
    return false;
  }
  try {
    field.select(match);
    ctx.filledFields.push(fieldName);
    return true;
  } catch (e) {
    problem(ctx, `Selecting "${match}" in "${fieldName}" failed: ${e instanceof Error ? e.message : String(e)}`, "write_failed");
    return false;
  }
}

function applyTarget(ctx: FillCtx, target: PacketTarget, rawValue: string): void {
  const value = rawValue.trim();
  switch (target.kind) {
    case "text":
      setText(ctx, target.field, value);
      break;
    case "date":
      setText(ctx, target.field, toUsDate(value));
      break;
    case "nameFamily": {
      const n = splitLegalName(value);
      if (n.family) setText(ctx, target.field, n.family);
      break;
    }
    case "nameGiven": {
      const n = splitLegalName(value);
      if (n.given) setText(ctx, target.field, n.given);
      break;
    }
    case "nameMiddle": {
      const n = splitLegalName(value);
      if (n.middle) setText(ctx, target.field, n.middle);
      break;
    }
    case "daysText": {
      const n = Number(value);
      setText(ctx, target.field, Number.isFinite(n) ? `${n} days` : value);
      break;
    }
    case "derivedPlusOneText": {
      const n = Number(value);
      if (Number.isFinite(n)) setText(ctx, target.field, String(n + 1));
      else problem(ctx, `The answer "${value}" is not a number, so the total-applicants count could not be derived. Nothing was written.`, "write_failed");
      break;
    }
    case "dropdownStatus":
      selectStatus(ctx, target.field, value);
      break;
    case "checkbox": {
      if (target.whenEquals !== undefined && value !== target.whenEquals) break;
      if (target.whenOtherEquals) {
        const other = (ctx.answers.get(target.whenOtherEquals.key) ?? "").trim();
        if (other !== target.whenOtherEquals.equals) break;
      }
      if (value || target.whenOtherEquals) checkBox(ctx, target.field);
      break;
    }
    case "additionalInfo": {
      const okPage = setText(ctx, target.pageField, target.page);
      const okPart = setText(ctx, target.partField, target.part);
      const okItem = setText(ctx, target.itemField, target.item);
      const okText = setText(ctx, target.textField, value);
      if (!(okPage && okPart && okItem && okText)) {
        // setText already recorded the specific problem(s).
      }
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Custom handlers — conditional logic a target list cannot express.
// Each returns the filled/unfilled records for the keys it owns.
// ---------------------------------------------------------------------------

type CustomHandler = (
  form: PDFForm,
  answers: PacketAnswers,
  richWritten: Map<string, string>
) => { filled: FilledEntry[]; unfilled: UnfilledEntry[] };

/**
 * I-131 Part 1 document type. The 04/22/26 edition splits the old single
 * "advance parole" choice: Item 4 = TPS Travel Authorization (with the
 * I-821 receipt field P1_Line4), Item 5 = the Advance Parole umbrella
 * checkbox (on-value /5) with 5.A's pending-I-485 receipt field
 * (P1_Line5A) and lettered bases 5.B–5.M on page 2. The intake's free-text
 * current-status answer decides which receipt field the pending-case
 * receipt number belongs in; when it names neither a pending I-485 nor
 * TPS, NO basis box is checked and the entry is reported unfilled — a
 * preparer must choose the basis by hand rather than the engine guessing.
 */
const i131DocumentType: CustomHandler = (form, answers, richWritten) => {
  const filled: FilledEntry[] = [];
  const unfilled: UnfilledEntry[] = [];
  const docType = (answers.get("i131_document_type") ?? "").trim();
  const status = (answers.get("i131_current_status") ?? "").trim();
  const receipt = (answers.get("i131_pending_case") ?? "").trim();
  const label = "Travel document type (Part 1)";
  const ctx: FillCtx = {
    form,
    answers,
    entry: { questionKey: "i131_document_type", label },
    filledFields: [],
    problems: unfilled,
    richWritten,
  };
  const CB = "form1[0].P1[0].CB_AppType";
  const mentions485 = /485/i.test(status);
  const mentionsTps = /tps|821/i.test(status);

  const finish = (ok: boolean, note?: string) => {
    if (ok) {
      filled.push({ questionKey: "i131_document_type", label, fieldsWritten: [...ctx.filledFields] });
    } else if (note) {
      unfilled.push({ questionKey: "i131_document_type", label, reason: note, category: "no_match" });
    }
    if (receipt) {
      // The receipt number's fate is reported under its own key.
      const wrote = ctx.filledFields.some(
        (f) => f.includes("P1_Line5A") || f.includes("P1_Line4")
      );
      if (wrote) {
        filled.push({
          questionKey: "i131_pending_case",
          label: "Pending case receipt number",
          fieldsWritten: ctx.filledFields.filter(
            (f) => f.includes("P1_Line5A") || f.includes("P1_Line4")
          ),
        });
      } else {
        unfilled.push({
          questionKey: "i131_pending_case",
          label: "Pending case receipt number",
          reason:
            "The receipt number was not written: the selected document type / stated current status does not identify a pending I-485 or TPS case on this edition, so there is no correct receipt field for it. A preparer must place it by hand.",
          category: "no_match",
        });
      }
    }
    return { filled, unfilled };
  };

  if (docType === "Reentry Permit") {
    return finish(checkBox(ctx, `${CB}[0]`));
  }
  if (docType === "Refugee Travel Document") {
    // Item 2 (on-value /2): refugee/asylee status holder. Item 3 (an LPR
    // who obtained status as a refugee/asylee) cannot be distinguished
    // from the intake answers, so Item 2 is used and the cover sheet
    // tells the preparer to confirm.
    return finish(checkBox(ctx, `${CB}[1]`));
  }
  if (docType === "Advance Parole (pending I-485 / TPS)") {
    if (mentions485) {
      const ok = checkBox(ctx, `${CB}[4]`);
      if (receipt) setText(ctx, "form1[0].P1[0].P1_Line5A[0]", receipt);
      return finish(ok);
    }
    if (mentionsTps) {
      const ok = checkBox(ctx, `${CB}[3]`);
      if (receipt) setText(ctx, "form1[0].P1[0].P1_Line4[0]", receipt);
      return finish(ok);
    }
    return finish(
      false,
      "The intake's current-status answer names neither a pending I-485 nor TPS, so no Part 1 basis box was checked — a preparer must select the Advance Parole basis by hand."
    );
  }
  if (docType === "Emergency Advance Parole") {
    const ok = checkBox(ctx, `${CB}[4]`);
    if (receipt && mentions485) setText(ctx, "form1[0].P1[0].P1_Line5A[0]", receipt);
    return finish(ok);
  }
  return finish(false, `Unknown travel document type "${docType}" — no Part 1 box was checked.`);
};

const CUSTOM_HANDLERS: Record<string, CustomHandler> = {
  i131DocumentType,
};

// ---------------------------------------------------------------------------
// The verified mappings
// ---------------------------------------------------------------------------

const I131: PacketFormMapping = {
  formCode: "I-131",
  entries: [
    {
      questionKey: "i131_document_type",
      label: "Travel document type (Part 1)",
      required: true,
      custom: "i131DocumentType",
    },
    {
      questionKey: "i131_pending_case",
      label: "Pending case receipt number",
      // Written (or honestly reported) by the i131DocumentType handler.
      custom: "i131DocumentType",
    },
    {
      questionKey: "i131_emergency_reason",
      label: "Emergency reason (Part 12 Additional Information, ref. Part 1 Item 5)",
      required: (a) => (a.get("i131_document_type") ?? "") === "Emergency Advance Parole",
      targets: [
        {
          kind: "additionalInfo",
          pageField: "form1[0].P13[0].Part12_Line3_PageNumber[0]",
          partField: "form1[0].P13[0].Part12_Line3_PartNumber[0]",
          itemField: "form1[0].P13[0].Part12_Line3_ItemNumber[0]",
          textField: "form1[0].P13[0].Part12_Line3_AdditionalInfo[0]",
          page: "1",
          part: "1",
          item: "5",
        },
      ],
    },
    {
      questionKey: "i131_applicant_name",
      label: "Applicant full legal name (Part 2, Item 1)",
      required: true,
      targets: [
        { kind: "nameFamily", field: "form1[0].P4[0].Part2_Line1_FamilyName[0]" },
        { kind: "nameGiven", field: "form1[0].P4[0].Part2_Line1_GivenName[0]" },
        { kind: "nameMiddle", field: "form1[0].P4[0].Part2_Line1_MiddleName[0]" },
      ],
    },
    {
      questionKey: "i131_applicant_dob",
      label: "Applicant date of birth (Part 2, Item 9)",
      required: true,
      targets: [{ kind: "date", field: "form1[0].P6[0].Part2_Line9_DateOfBirth[0]" }],
    },
    {
      questionKey: "i131_departure_date",
      label: "Intended departure date (Part 7, Item 1)",
      required: true,
      targets: [{ kind: "date", field: "form1[0].P10[0].P7_Line1_DateOfDeparture[0]" }],
    },
    {
      questionKey: "i131_trip_purpose",
      label: "Purpose of the trip (Part 7, Item 2)",
      required: true,
      targets: [{ kind: "text", field: "form1[0].P10[0].P7_Line2_Purpose[0]" }],
    },
    {
      questionKey: "i131_countries",
      label: "Countries to be visited (Part 7, Item 3)",
      required: true,
      targets: [{ kind: "text", field: "form1[0].P10[0].P7_Line3_ListCountries[0]" }],
    },
    {
      questionKey: "i131_trip_length",
      label: "Expected length of trip (Part 7, Item 5)",
      required: true,
      targets: [{ kind: "daysText", field: "form1[0].P10[0].P7_Line5_ExpectedLengthTrip[0]" }],
    },
    {
      questionKey: "i131_passport_number",
      label: "Passport number",
      required: true,
      notOnForm:
        "Verified: the I-131 Edition 04/22/26 has NO passport-number field anywhere on the form (full field dump checked). The passport is evidence for the packet, not a form answer — it is not written onto the form.",
    },
    {
      questionKey: "i131_current_status",
      label: "Current immigration status",
      required: true,
      notOnForm:
        "Used as a mapping input only: it selects the correct Part 1 basis checkbox and receipt field (see i131_document_type). The status text itself has no field on this edition and is not written onto the form.",
    },
  ],
};

const I751: PacketFormMapping = {
  formCode: "I-751",
  entries: [
    {
      questionKey: "i751_conditional_resident_name",
      label: "Conditional resident full legal name (Part 1, Item 1)",
      required: true,
      targets: [
        { kind: "nameFamily", field: "form1[0].#subform[0].Pt1Line1a_FamilyName[0]" },
        { kind: "nameGiven", field: "form1[0].#subform[0].Pt1Line1b_GivenName[0]" },
        { kind: "nameMiddle", field: "form1[0].#subform[0].Pt1Line1c_MiddleName[0]" },
      ],
    },
    {
      questionKey: "i751_card_expiry",
      label: "Conditional green card expiry date (Part 1, Item 14)",
      required: true,
      targets: [{ kind: "date", field: "form1[0].#subform[0].P1_Line14_CRExpiresOn[0]" }],
    },
    {
      questionKey: "i751_filing_basis",
      label: "Filing basis (Part 3, Item 1)",
      required: true,
      targets: [
        // 1.a — joint filing with the petitioning spouse.
        { kind: "checkbox", field: "form1[0].#subform[2].Pt3Line1[0]", whenEquals: "Joint filing with petitioning spouse" },
        // 1.d — waiver, marriage ended (divorce).
        { kind: "checkbox", field: "form1[0].#subform[2].Pt3Line1d[0]", whenEquals: "Waiver — Divorce" },
        // 1.e — waiver, battery / extreme cruelty.
        { kind: "checkbox", field: "form1[0].#subform[2].Pt3Line1e[0]", whenEquals: "Waiver — Battery / Cruelty" },
        // 1.g — waiver, extreme hardship.
        { kind: "checkbox", field: "form1[0].#subform[2].Pt3Line1g[0]", whenEquals: "Waiver — Extreme Hardship" },
      ],
    },
    {
      questionKey: "i751_petitioning_spouse_name",
      label: "Petitioning spouse full legal name (Part 4, Item 2)",
      required: (a) => (a.get("i751_filing_basis") ?? "") === "Joint filing with petitioning spouse",
      targets: [
        { kind: "nameFamily", field: "form1[0].#subform[2].Pt4Line2a_FamilyName2[0]" },
        { kind: "nameGiven", field: "form1[0].#subform[2].Pt4Line2b_GivenName2[0]" },
        { kind: "nameMiddle", field: "form1[0].#subform[2].Pt4Line2c_MiddleName2[0]" },
        // Part 4 relationship: "Spouse or Former Spouse" (the [1] widget,
        // on-value A) — checked only for a joint filing.
        {
          kind: "checkbox",
          field: "form1[0].#subform[2].Part4_Relationship[1]",
          whenOtherEquals: { key: "i751_filing_basis", equals: "Joint filing with petitioning spouse" },
        },
      ],
    },
    {
      questionKey: "i751_shared_addresses",
      label: "Shared addresses timeline (Part 11 Additional Information, ref. Part 1 Item 22)",
      required: true,
      targets: [
        {
          kind: "additionalInfo",
          pageField: "form1[0].#subform[10].P8_Line3a_PageNumber[0]",
          partField: "form1[0].#subform[10].P8_Line3b_PartNumber[0]",
          itemField: "form1[0].#subform[10].P8_Line3c_ItemNumber[0]",
          textField: "form1[0].#subform[10].P8_Line3d_AdditionalInfo[0]",
          page: "1",
          part: "1",
          item: "22",
        },
      ],
    },
    {
      questionKey: "i751_waiver_detail",
      label: "Waiver details (Part 11 Additional Information, ref. Part 3 Item 1)",
      required: (a) => (a.get("i751_filing_basis") ?? "").startsWith("Waiver"),
      targets: [
        {
          kind: "additionalInfo",
          pageField: "form1[0].#subform[10].P8_Line4a_PageNumber[0]",
          partField: "form1[0].#subform[10].P8_Line4b_PartNumber[0]",
          itemField: "form1[0].#subform[10].P8_Line4c_ItemNumber[0]",
          textField: "form1[0].#subform[10].P8_Line4d_AdditionalInfo[0]",
          page: "3",
          part: "3",
          item: "1",
        },
      ],
    },
    {
      questionKey: "i751_filing_date",
      label: "Planned filing date",
      required: true,
      notOnForm:
        "A planned filing date is not a signature date. The I-751 is signed and dated by hand when the packet is mailed, so this answer is never written into a date-signed field.",
    },
  ],
};

const I539: PacketFormMapping = {
  formCode: "I-539",
  entries: [
    {
      questionKey: "i539_applicant_name",
      label: "Applicant full legal name (Part 1, Item 1)",
      required: true,
      targets: [
        { kind: "nameFamily", field: "form1[0].#subform[0].P1Line1a_FamilyName[0]" },
        { kind: "nameGiven", field: "form1[0].#subform[0].P1_Line1b_GivenName[0]" },
        { kind: "nameMiddle", field: "form1[0].#subform[0].P1_Line1c_MiddleName[0]" },
      ],
    },
    {
      questionKey: "i539_action_type",
      label: "Action requested (Part 2, Item 1)",
      required: true,
      targets: [
        // Widget order on the page (top→bottom): Reinstatement (on A),
        // Extension (on B), Change of status (on C).
        { kind: "checkbox", field: "form1[0].#subform[1].P2_checkbox[2]", whenEquals: "Reinstate my status" },
        { kind: "checkbox", field: "form1[0].#subform[1].P2_checkbox[0]", whenEquals: "Extend my current status" },
        { kind: "checkbox", field: "form1[0].#subform[1].P2_checkbox[1]", whenEquals: "Change to another status" },
      ],
    },
    {
      questionKey: "i539_change_to_status",
      label: "New status requested (Part 2, Item 2.a dropdown)",
      required: (a) => (a.get("i539_action_type") ?? "") === "Change to another status",
      targets: [{ kind: "dropdownStatus", field: "form1[0].#subform[1].Pt2Line2a_NewStatus[0]" }],
    },
    {
      questionKey: "i539_current_status_code",
      label: "Current status (Part 1, Item 12 dropdown)",
      required: true,
      targets: [{ kind: "dropdownStatus", field: "form1[0].#subform[1].Pt1Line15a_NewStatus[0]" }],
    },
    {
      questionKey: "i539_i94_expiry",
      label: "Date status expires (Part 1, Item 12)",
      required: true,
      targets: [{ kind: "date", field: "form1[0].#subform[1].SupA_Line1p_DateExpires[0]" }],
    },
    {
      questionKey: "i539_requested_until",
      label: "Requested extension/change date (Part 3, Item 1)",
      required: true,
      targets: [{ kind: "date", field: "form1[0].#subform[1].P3_Line1a_DateExtended[0]" }],
    },
    {
      questionKey: "i539_coapplicants_count",
      label: "Co-applicants (Part 2, Items 3–4)",
      required: true,
      targets: [
        // Item 3: only applicant on this form (count 0) …
        { kind: "checkbox", field: "form1[0].#subform[1].P2_checkbox4[0]", whenEquals: "0" },
        // … or family members also applying (count > 0) — handled below.
        { kind: "derivedPlusOneText", field: "form1[0].#subform[1].P2_Line5b_TotalNumber[0]" },
      ],
    },
    {
      questionKey: "i539_reinstate_reason",
      label: "Reinstatement explanation (Part 8 Additional Information, ref. Part 2 Item 1)",
      required: (a) => (a.get("i539_action_type") ?? "") === "Reinstate my status",
      targets: [
        {
          kind: "additionalInfo",
          pageField: "form1[0].#subform[6].P8_Line3_A_PageNumber[0]",
          partField: "form1[0].#subform[6].P8_Line3_B_PartNumber[0]",
          itemField: "form1[0].#subform[6].P8_Line3_C_ItemNumber[0]",
          textField: "form1[0].#subform[6].P8_Line3_D_AdditionalInfo[0]",
          page: "2",
          part: "2",
          item: "1",
        },
      ],
    },
    {
      questionKey: "i539_filing_date",
      label: "Planned filing date",
      required: true,
      notOnForm:
        "A planned filing date is not a signature date. The I-539 is signed and dated by hand when the packet is mailed, so this answer is never written into a date-signed field.",
    },
  ],
};

const I129F: PacketFormMapping = {
  formCode: "I-129F",
  staticTargets: [
    {
      label: "Classification requested: Fiancé(e) K-1 (Part 1, Item 4.a) — this intake is K-1 only",
      target: { kind: "checkbox", field: "form1[0].#subform[0].Pt1Line4a_Checkboxes[0]" },
    },
  ],
  blockingValidation: (a) => {
    const intent = (a.get("i129f_intent_to_marry") ?? "").trim();
    if (intent && !intent.startsWith("Yes")) {
      return "The intake says the couple does NOT intend to marry within 90 days of entry. A K-1 petition cannot be truthfully assembled on that answer — packet assembly is refused until the intake is corrected or the case is re-scoped.";
    }
    return null;
  },
  entries: [
    {
      questionKey: "i129f_petitioner_name",
      label: "Petitioner full legal name (Part 1, Item 6)",
      required: true,
      targets: [
        { kind: "nameFamily", field: "form1[0].#subform[0].Pt1Line6a_FamilyName[0]" },
        { kind: "nameGiven", field: "form1[0].#subform[0].Pt1Line6b_GivenName[0]" },
        { kind: "nameMiddle", field: "form1[0].#subform[0].Pt1Line6c_MiddleName[0]" },
      ],
    },
    {
      questionKey: "i129f_fiance_name",
      label: "Beneficiary (fiancé(e)) full legal name (Part 2, Item 1)",
      required: true,
      targets: [
        { kind: "nameFamily", field: "form1[0].#subform[3].Pt2Line1a_FamilyName[0]" },
        { kind: "nameGiven", field: "form1[0].#subform[3].Pt2Line1b_GivenName[0]" },
        { kind: "nameMiddle", field: "form1[0].#subform[3].Pt2Line1c_MiddleName[0]" },
      ],
    },
    {
      questionKey: "i129f_fiance_dob",
      label: "Beneficiary date of birth (Part 2, Item 4)",
      required: true,
      targets: [{ kind: "date", field: "form1[0].#subform[3].Pt2Line4_DateOfBirth[0]" }],
    },
    {
      questionKey: "i129f_last_meeting_date",
      label: "Met in person within 2 years (Part 2, Item 53 = Yes)",
      required: true,
      targets: [
        // Item 53 widgets: [0] on A = N/A spouse, [1] on N = No,
        // [2] on Y = Yes. A recorded last-meeting date means Yes.
        { kind: "checkbox", field: "form1[0].#subform[7].Pt2Line53_Checkboxes[2]" },
      ],
    },
    {
      questionKey: "i129f_how_met",
      label: "Circumstances of the in-person meeting (Part 2, Item 54)",
      required: true,
      targets: [{ kind: "text", field: "form1[0].#subform[7].Pt2Line54_Describe[0]" }],
    },
    {
      questionKey: "i129f_embassy_city",
      label: "Embassy / consulate city (Part 2, Item 62.a)",
      required: true,
      targets: [{ kind: "text", field: "form1[0].#subform[7].Pt2Line62a_CityTown[0]" }],
    },
    {
      questionKey: "i129f_petitioner_citizenship_proof",
      label: "Petitioner citizenship proof (document type)",
      required: true,
      notOnForm:
        "Citizenship proof is an evidence document, not a form field: the I-129F Edition 01/20/25 has no field naming the proof type. The document itself travels with the packet as an exhibit (checklist slot i129f-petitioner-citizenship).",
    },
    {
      questionKey: "i129f_intent_to_marry",
      label: "Intent to marry within 90 days of entry",
      required: true,
      notOnForm:
        "Verified: the I-129F Edition 01/20/25 has no intent-to-marry field or checkbox (full-text search of the official PDF). The intent is declared in the petitioner's signed statements and the intent-to-marry evidence letters (checklist slot i129f-intent-to-marry), not in a form field. A 'No' answer blocks assembly entirely (see blockingValidation).",
    },
    {
      questionKey: "i129f_filing_date",
      label: "Planned filing date",
      required: true,
      notOnForm:
        "A planned filing date is not a signature date. The I-129F is signed and dated by hand when the packet is mailed, so this answer is never written into a date-signed field.",
    },
  ],
};

export const PACKET_MAPPINGS: Record<string, PacketFormMapping> = {
  "I-131": I131,
  "I-751": I751,
  "I-539": I539,
  "I-129F": I129F,
};

export function packetMappingFor(formCode: string): PacketFormMapping | null {
  return PACKET_MAPPINGS[formCode] ?? null;
}

/**
 * Intake-completeness gate: the questionKeys whose required answers are
 * missing. Assembly refuses while this is non-empty — a half packet is
 * never assembled silently.
 */
export function missingRequiredAnswers(
  mapping: PacketFormMapping,
  answers: PacketAnswers
): { questionKey: string; label: string }[] {
  const missing: { questionKey: string; label: string }[] = [];
  for (const entry of mapping.entries) {
    const isRequired =
      entry.required === true ||
      (typeof entry.required === "function" && entry.required(answers));
    if (!isRequired) continue;
    const value = (answers.get(entry.questionKey) ?? "").trim();
    if (!value) missing.push({ questionKey: entry.questionKey, label: entry.label });
  }
  return missing;
}

/** Mapping coverage for reports: intake entries and their disposition. */
export function mappingCoverage(mapping: PacketFormMapping): {
  intakeAnswers: number;
  mappedToForm: number;
  notOnForm: number;
  formFieldsUsed: number;
} {
  let mapped = 0;
  let notOnForm = 0;
  const fields = new Set<string>();
  const countTarget = (t: PacketTarget) => {
    if (t.kind === "additionalInfo") {
      fields.add(t.pageField);
      fields.add(t.partField);
      fields.add(t.itemField);
      fields.add(t.textField);
    } else {
      fields.add(t.field);
    }
  };
  for (const entry of mapping.entries) {
    if (entry.notOnForm) {
      notOnForm += 1;
      continue;
    }
    mapped += 1;
    for (const t of entry.targets ?? []) countTarget(t);
  }
  for (const s of mapping.staticTargets ?? []) countTarget(s.target);
  return {
    intakeAnswers: mapping.entries.length,
    mappedToForm: mapped,
    notOnForm,
    formFieldsUsed: fields.size,
  };
}

// ---------------------------------------------------------------------------
// Finalize: appearances + flatten + save.
//
// pdf-lib reality on these USCIS PDFs (found by the Dec 12, 2026 proof
// run, not assumed): the I-131's Part 12 Additional Information fields
// are RICH-TEXT (XFA) fields. pdf-lib's appearance generator reads every
// text field with getText(), which THROWS on rich-text fields — so the
// whole-form updateFieldAppearances() (and a default save()) always
// fails on the I-131, even untouched. The same form's rich widgets also
// have NO normal appearance stream, which makes pdf-lib's flatten()
// throw. The finalize below therefore:
//   1. tries the standard whole-form appearance update (works for
//      I-751 / I-539 / I-129F);
//   2. on failure, updates appearances field-by-field, skipping rich
//      fields, and draws the appearance for any rich field we wrote
//      into by hand (wrapped text in the widget's own box);
//   3. guarantees every widget has a normal appearance (an empty one
//      where USCIS shipped none) so flatten cannot throw on it;
//   4. flattens with appearance updates off and saves with field
//      updates off — appearances are already final by then.
// ---------------------------------------------------------------------------

function escapePdfText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapToWidth(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const raw of text.split("\n")) {
    const words = raw.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(next, size) <= maxWidth) line = next;
      else {
        if (line) lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Draw `value` as the normal appearance of every widget of `field`. */
function drawTextAppearance(
  doc: PDFDocument,
  font: PDFFont,
  field: PDFTextField,
  value: string
): void {
  for (const widget of field.acroField.getWidgets()) {
    const rect = widget.getRectangle();
    const size = 10;
    const lineHeight = 13;
    const lines = wrapToWidth(value, font, size, rect.width - 8);
    let ops = `BT /F1 ${size} Tf 4 ${rect.height - 14} Td ${lineHeight} TL `;
    lines.forEach((ln, i) => {
      ops += `${i ? "T* " : ""}(${escapePdfText(ln)}) Tj `;
    });
    ops += "ET";
    const stream = doc.context.flateStream(ops, {
      Type: "XObject",
      Subtype: "Form",
      BBox: [0, 0, rect.width, rect.height],
      Resources: { Font: { F1: font.ref } },
    });
    const ref = doc.context.register(stream);
    const apDict = doc.context.obj({});
    apDict.set(PDFName.of("N"), ref);
    widget.dict.set(PDFName.of("AP"), apDict);
  }
}

/** Ensure every widget of every field has a normal appearance stream. */
function ensureWidgetAppearances(doc: PDFDocument): void {
  const form = doc.getForm();
  for (const field of form.getFields()) {
    for (const widget of field.acroField.getWidgets()) {
      try {
        const ap = widget.dict.lookup(PDFName.of("AP"));
        const hasN = ap instanceof PDFDict && ap.lookup(PDFName.of("N")) !== undefined;
        if (hasN) continue;
        const rect = widget.getRectangle();
        const stream = doc.context.flateStream("", {
          Type: "XObject",
          Subtype: "Form",
          BBox: [0, 0, rect.width, rect.height],
          Resources: {},
        });
        const ref = doc.context.register(stream);
        const apDict = doc.context.obj({});
        apDict.set(PDFName.of("N"), ref);
        widget.dict.set(PDFName.of("AP"), apDict);
      } catch {
        // Best-effort: flatten reports its own failure if one remains.
      }
    }
  }
}

async function finalizeForm(
  doc: PDFDocument,
  form: PDFForm,
  richWritten: Map<string, string>,
  flatten: boolean
): Promise<{ pdfBytes: Uint8Array; flattened: boolean }> {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  let wholeFormOk = true;
  try {
    form.updateFieldAppearances(font);
  } catch {
    wholeFormOk = false;
  }
  if (!wholeFormOk) {
    for (const field of form.getFields()) {
      const isRich = field instanceof PDFTextField && field.isRichFormatted();
      if (isRich) {
        const value = richWritten.get(field.getName());
        if (value) drawTextAppearance(doc, font, field as PDFTextField, value);
        continue;
      }
      try {
        field.defaultUpdateAppearances(font);
      } catch {
        // Leave the widget's shipped appearance as-is.
      }
    }
  } else {
    // Standard path worked — but a written rich field (none on the
    // forms where this path succeeds today) would still need its
    // appearance drawn by hand.
    richWritten.forEach((value, name) => {
      try {
        const f = form.getField(name);
        if (f instanceof PDFTextField) drawTextAppearance(doc, font, f, value);
      } catch {
        // Field vanished — nothing to draw.
      }
    });
  }
  ensureWidgetAppearances(doc);
  let flattened = false;
  if (flatten) {
    try {
      form.flatten({ updateFieldAppearances: false });
      flattened = true;
    } catch {
      flattened = false;
    }
  }
  const pdfBytes = await doc.save({ updateFieldAppearances: false });
  return { pdfBytes, flattened };
}

/**
 * Fill one form's normalized template from intake answers.
 * Throws only when the template itself cannot be loaded — every
 * field-level problem is reported in `unfilled`, never hidden.
 */
export async function fillPacketForm(
  formCode: string,
  templateBytes: Uint8Array,
  answers: PacketAnswers,
  opts?: { flatten?: boolean }
): Promise<PacketFillResult> {
  const mapping = packetMappingFor(formCode);
  const template = packetTemplateFor(formCode);
  if (!mapping || !template) {
    throw new Error(`No verified packet mapping exists for ${formCode}.`);
  }
  const doc = await PDFDocument.load(templateBytes, { ignoreEncryption: true });
  const form = doc.getForm();
  const templateFieldCount = form.getFields().length;

  const filled: FilledEntry[] = [];
  const unfilled: UnfilledEntry[] = [];
  const handledCustom = new Set<string>();
  const richWritten = new Map<string, string>();

  for (const s of mapping.staticTargets ?? []) {
    const ctx: FillCtx = {
      form,
      answers,
      entry: { questionKey: null, label: s.label },
      filledFields: [],
      problems: unfilled,
      richWritten,
    };
    applyTarget(ctx, s.target, "yes");
    if (ctx.filledFields.length > 0) {
      filled.push({ questionKey: null, label: s.label, fieldsWritten: ctx.filledFields });
    }
  }

  for (const entry of mapping.entries) {
    if (entry.custom) {
      if (handledCustom.has(entry.custom)) continue;
      handledCustom.add(entry.custom);
      const handler = CUSTOM_HANDLERS[entry.custom];
      if (!handler) {
        unfilled.push({
          questionKey: entry.questionKey,
          label: entry.label,
          reason: `Custom handler "${entry.custom}" is not implemented — nothing was written for this answer.`,
          category: "write_failed",
        });
        continue;
      }
      const res = handler(form, answers, richWritten);
      filled.push(...res.filled);
      unfilled.push(...res.unfilled);
      continue;
    }
    if (entry.notOnForm) {
      unfilled.push({
        questionKey: entry.questionKey,
        label: entry.label,
        reason: entry.notOnForm,
        category: "not_on_form",
      });
      continue;
    }
    const value = (answers.get(entry.questionKey) ?? "").trim();
    if (!value) {
      unfilled.push({
        questionKey: entry.questionKey,
        label: entry.label,
        reason: "No intake answer is recorded for this question — nothing was written.",
        category: "no_answer",
      });
      continue;
    }
    const ctx: FillCtx = { form, answers, entry, filledFields: [], problems: unfilled, richWritten };
    for (const target of entry.targets ?? []) applyTarget(ctx, target, value);
    // I-539 family checkbox for count > 0 lives on the co-applicants entry
    // but is not expressible as whenEquals on a single string; handle here.
    if (formCode === "I-539" && entry.questionKey === "i539_coapplicants_count") {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) {
        checkBox(ctx, "form1[0].#subform[1].P2_checkbox4[1]");
      }
    }
    if (ctx.filledFields.length > 0) {
      filled.push({
        questionKey: entry.questionKey,
        label: entry.label,
        fieldsWritten: ctx.filledFields,
      });
    }
  }

  const { pdfBytes, flattened } = await finalizeForm(
    doc,
    form,
    richWritten,
    opts?.flatten !== false
  );
  return {
    formCode,
    editionAsPrinted: template.editionAsPrinted,
    templateFieldCount,
    filled,
    unfilled,
    pdfBytes,
    flattened,
  };
}
