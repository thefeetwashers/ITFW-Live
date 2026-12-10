// Proactive Missing Detection (Dec 10, 2026 — Addendum 2 item E).
//
// A CONTINUOUS DETECTION layer over a case's existing state. It is
// pure functions only: given a case's checklist / document / payment
// state it DERIVES flags. It stores nothing, schedules nothing and
// SENDS NOTHING.
//
// Relationship to the existing machinery (reused, not rebuilt):
//   * Checklist state is the packet-audit shape from lib/audit.ts
//     (AuditItem) — the same items lib/caseReadiness.ts derives
//     readiness and next steps from (auditItemsFromRows /
//     caseReadinessFromItems / deriveNextStep). This layer adds the
//     time- and money-based kinds those functions do not cover
//     (expiring documents, open balances) and turns every kind into
//     a client-ready, trilingual flag.
//   * Missing-item flags bridge straight into the Missing-Document
//     Autopilot (lib/missingDocAutopilot.ts): the request message,
//     the upload-slot link and the consequence line are produced by
//     THAT lib's builders (buildMissingDocRequest /
//     buildSlotUploadLink / consequenceLine / escalationStageFor /
//     buildHumanCallTask), imported here — never re-implemented.
//   * GENERATION ONLY. Whether anything is actually sent stays with
//     the autopilot's own decideAutopilotSend() and the existing
//     reminder machinery (lib/nudges.ts cadence, /api/reminders).
//     A payload produced here is a draft for that decision step,
//     not a send and not a promise that a send will happen.
//   * Languages: client headlines are EN / ES / HT — the autopilot /
//     reminder languages (autopilotLanguage() maps any other
//     preferred language to English, exactly like the autopilot).
//     ES / HT copy is agent-drafted, same status as the rest of the
//     portal's ES / HT copy (native-speaker review still open).
//   * Audit rules that are readiness concerns but not one of the
//     five detection kinds below (untranslated_foreign_document,
//     incomplete_form_section, n648_clock) are intentionally NOT
//     flagged here — caseReadiness already surfaces them.
//   * No DOB / A-Number / SSN / passport number is read or emitted.
//     An unpaid-balance flag carries the amount the CALLER passed
//     in (openInvoiceCents from the case's own invoice state) —
//     this lib invents no amount, price or deadline.

import type { AuditItem } from "./audit";
import {
  autopilotLanguage,
  buildHumanCallTask,
  buildMissingDocRequest,
  buildSlotUploadLink,
  consequenceLine,
  countdownDays,
  escalationStageFor,
  type AutopilotChannel,
  type AutopilotLanguage,
  type HumanCallTask,
  type MissingDocRequestMessage,
  type MissingDocSlot,
} from "./missingDocAutopilot";
import type { LanguageCode } from "./i18n";

// ---------------------------------------------------------------------------
// Inputs — the profile shape mirrors ClientProfile in
// src/components/client/ClientProfileTab.tsx (part B of this
// addendum): the preferred contact method and preferred language
// used for payload routing come from THAT record.
// ---------------------------------------------------------------------------

export type PreferredContactMethod = "email" | "whatsapp" | "sms" | "phone";

export interface DetectionClientProfile {
  fullName: string;
  email?: string;
  phone?: string;
  preferredContactMethod: PreferredContactMethod;
  /** accounts.preferred_language — any of the 7 platform codes
   *  (lib/i18n.ts). Detection copy is en/es/ht; other codes fall
   *  back to English via autopilotLanguage(). */
  preferredLanguage: LanguageCode | string;
}

export type DetectionDocumentStatus =
  | "missing"
  | "retake_requested"
  | "uploaded"
  | "under_review"
  | "accepted"
  | "approved";

export interface DetectionDocument {
  id: string;
  /** Plain human name, e.g. "Birth certificate" — never a file
   *  name or a code. */
  plainName: string;
  formCode?: string;
  status: DetectionDocumentStatus;
  /** Document expiry (ISO date or datetime) when the document has
   *  one (passport, ID, medical exam). Null/absent = no expiry is
   *  tracked, so no expiry flag can fire for it. */
  expiresAt?: string | null;
  /** The autopilot checklist slot for this document, when the
   *  caller has it (an inbox_items 'missing_document' row). A
   *  missing-item flag can only bridge to an autopilot request
   *  when its slot is supplied — without one, the payload falls
   *  back to a plain client alert and says why. */
  slot?: MissingDocSlot;
}

export interface DetectionForm {
  id: string;
  label: string;
  formCode?: string;
  signed: boolean;
}

export interface DetectionBalance {
  /** Open balance in cents, from the case's own invoice state
   *  (MyCaseSummary.openInvoiceCents shape). 0 / absent = paid. */
  openInvoiceCents: number;
  openInvoices?: number;
  dueAt?: string | null;
}

export interface DetectionCaseInput {
  caseId: string;
  caseLabel?: string;
  client: DetectionClientProfile;
  auditItems?: AuditItem[];
  documents?: DetectionDocument[];
  forms?: DetectionForm[];
  balance?: DetectionBalance;
  /** accounts.id of the assigned preparer — only used to address a
   *  human call task if a missing item reaches that stage. */
  assignedProviderId?: string;
  /** Server-minted no-login upload token, when the caller has one.
   *  Passed through to the autopilot's link builder; never
   *  invented here (null token -> the autopilot message points at
   *  the signed-in portal instead). */
  uploadToken?: string | null;
}

export interface DetectionOptions {
  now?: Date;
  /** Days ahead that count as "expiring soon". Default 30. A
   *  document expiring exactly this many days out DOES flag;
   *  one day further out does not. */
  expiringSoonWindowDays?: number;
}

export const DEFAULT_EXPIRING_SOON_WINDOW_DAYS = 30;

// ---------------------------------------------------------------------------
// Flags
// ---------------------------------------------------------------------------

export type DetectionFlagKind =
  | "missing-item"
  | "expired-document"
  | "expiring-soon"
  | "unsigned-form"
  | "unpaid-balance";

export type DetectionSeverity = "high" | "medium" | "low";

/** The same text in the three reminder languages. */
export type TrilingualText = Record<AutopilotLanguage, string>;

export interface DetectionFlag {
  id: string;
  caseId: string;
  kind: DetectionFlagKind;
  severity: DetectionSeverity;
  /** What the flag is about: a document id, a form id, an audit
   *  item id, or "balance" for the unpaid-balance flag. */
  itemRef: string;
  itemLabel: string;
  /** Preparer-facing label for the pipeline board. */
  preparerLabel: string;
  /** Plain-language client headline, in all three languages —
   *  render the one matching the client's preferred language. */
  clientHeadline: TrilingualText;
  clientDetail: TrilingualText;
  /** Expiry flags only: whole days until expiry (negative = past). */
  daysUntilExpiry?: number;
  expiresAt?: string;
  /** Unpaid-balance flag only: the caller-supplied open amount. */
  amountCents?: number;
}

const DAY_MS = 86_400_000;

function daysUntil(iso: string, now: Date): number {
  return Math.ceil((new Date(iso).getTime() - now.getTime()) / DAY_MS);
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function tri(en: string, es: string, ht: string): TrilingualText {
  return { en, es, ht };
}

function missingFlag(
  caseId: string,
  itemRef: string,
  label: string,
  retake: boolean
): DetectionFlag {
  return {
    id: `${caseId}:missing-item:${itemRef}`,
    caseId,
    kind: "missing-item",
    severity: "high",
    itemRef,
    itemLabel: label,
    preparerLabel: retake
      ? `Retake still missing: ${label}`
      : `Missing document: ${label}`,
    clientHeadline: tri(
      `We still need: ${label}`,
      `Todavía necesitamos: ${label}`,
      `Nou toujou bezwen: ${label}`
    ),
    // The detail IS the autopilot's consequence line — one source
    // of truth for that wording, in all three languages.
    clientDetail: tri(
      consequenceLine("en"),
      consequenceLine("es"),
      consequenceLine("ht")
    ),
  };
}

function expiredFlag(
  caseId: string,
  itemRef: string,
  label: string,
  expiresAt?: string,
  days?: number
): DetectionFlag {
  return {
    id: `${caseId}:expired-document:${itemRef}`,
    caseId,
    kind: "expired-document",
    severity: "high",
    itemRef,
    itemLabel: label,
    preparerLabel: `Expired document: ${label}`,
    clientHeadline: tri(
      `This document has expired: ${label}`,
      `Este documento venció: ${label}`,
      `Dokiman sa a ekspire: ${label}`
    ),
    clientDetail: tri(
      "Please send a current, unexpired copy so your case can keep moving.",
      "Por favor envíe una copia actual y vigente para que su caso pueda seguir avanzando.",
      "Tanpri voye yon kopi ki ajou epi ki pa ekspire pou dosye w la ka kontinye avanse."
    ),
    ...(expiresAt ? { expiresAt } : {}),
    ...(typeof days === "number" ? { daysUntilExpiry: days } : {}),
  };
}

function unsignedFlag(
  caseId: string,
  itemRef: string,
  label: string,
  blocking: boolean
): DetectionFlag {
  return {
    id: `${caseId}:unsigned-form:${itemRef}`,
    caseId,
    kind: "unsigned-form",
    severity: blocking ? "high" : "medium",
    itemRef,
    itemLabel: label,
    preparerLabel: `Unsigned form: ${label}`,
    clientHeadline: tri(
      `A form still needs your signature: ${label}`,
      `Un formulario todavía necesita su firma: ${label}`,
      `Yon fòm toujou bezwen siyati w: ${label}`
    ),
    clientDetail: tri(
      "Please review and sign this form — your packet cannot be sent to USCIS unsigned.",
      "Por favor revise y firme este formulario — su paquete no puede enviarse a USCIS sin firmar.",
      "Tanpri revize epi siyen fòm sa a — nou pa ka voye pake w la bay USCIS san siyati."
    ),
  };
}

/** Detect every flag on ONE case. Pure: same input, same flags. */
export function detectCaseFlags(
  input: DetectionCaseInput,
  opts: DetectionOptions = {}
): DetectionFlag[] {
  const now = opts.now ?? new Date();
  const windowDays = Math.max(
    0,
    opts.expiringSoonWindowDays ?? DEFAULT_EXPIRING_SOON_WINDOW_DAYS
  );
  const flags: DetectionFlag[] = [];
  const seen = new Set<string>();
  const push = (flag: DetectionFlag) => {
    const key = `${flag.kind}:${flag.itemLabel.trim().toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    flags.push(flag);
  };

  // Documents: missing / retake, expired, expiring soon.
  for (const doc of input.documents ?? []) {
    if (doc.status === "missing" || doc.status === "retake_requested") {
      push(
        missingFlag(
          input.caseId,
          doc.id,
          doc.plainName,
          doc.status === "retake_requested"
        )
      );
    }
    if (doc.expiresAt) {
      const expMs = new Date(doc.expiresAt).getTime();
      if (!Number.isNaN(expMs)) {
        const days = daysUntil(doc.expiresAt, now);
        if (expMs <= now.getTime()) {
          push(expiredFlag(input.caseId, doc.id, doc.plainName, doc.expiresAt, days));
        } else if (days <= windowDays) {
          flags.push({
            id: `${input.caseId}:expiring-soon:${doc.id}`,
            caseId: input.caseId,
            kind: "expiring-soon",
            severity: days <= 7 ? "high" : "medium",
            itemRef: doc.id,
            itemLabel: doc.plainName,
            preparerLabel: `Document expiring in ${days} day${days === 1 ? "" : "s"}: ${doc.plainName}`,
            clientHeadline: tri(
              `This document expires soon: ${doc.plainName}`,
              `Este documento vence pronto: ${doc.plainName}`,
              `Dokiman sa a prèt pou l ekspire: ${doc.plainName}`
            ),
            clientDetail: tri(
              `It expires on ${doc.expiresAt.slice(0, 10)} — please send a renewed copy before then so your case is not delayed.`,
              `Vence el ${doc.expiresAt.slice(0, 10)} — por favor envíe una copia renovada antes de esa fecha para que su caso no se retrase.`,
              `Li ekspire ${doc.expiresAt.slice(0, 10)} — tanpri voye yon kopi renouvle anvan dat sa a pou dosye w la pa pran reta.`
            ),
            daysUntilExpiry: days,
            expiresAt: doc.expiresAt,
          });
          seen.add(`expiring-soon:${doc.plainName.trim().toLowerCase()}`);
        }
      }
    }
  }

  // Packet-audit items (lib/audit.ts shape, via caseReadiness).
  for (const item of input.auditItems ?? []) {
    if (item.status === "pass") continue;
    if (item.rule === "missing_document") {
      push(missingFlag(input.caseId, item.id, item.label, false));
    } else if (item.rule === "expired_passport") {
      push(expiredFlag(input.caseId, item.id, item.label));
    } else if (item.rule === "missing_signature") {
      push(unsignedFlag(input.caseId, item.id, item.label, item.blocking));
    }
    // Other rules are readiness concerns, not detection kinds —
    // see the header.
  }

  // Forms: unsigned.
  for (const form of input.forms ?? []) {
    if (!form.signed) {
      push(unsignedFlag(input.caseId, form.id, form.label, true));
    }
  }

  // Balance: unpaid.
  const balance = input.balance;
  if (balance && balance.openInvoiceCents > 0) {
    const overdue = balance.dueAt
      ? new Date(balance.dueAt).getTime() <= now.getTime()
      : false;
    flags.push({
      id: `${input.caseId}:unpaid-balance:balance`,
      caseId: input.caseId,
      kind: "unpaid-balance",
      severity: overdue ? "high" : "medium",
      itemRef: "balance",
      itemLabel: "Open balance",
      preparerLabel: `Unpaid balance: ${money(balance.openInvoiceCents)} open`,
      clientHeadline: tri(
        "Your case has an open balance",
        "Su caso tiene un saldo pendiente",
        "Dosye w la gen yon balans ki poko peye"
      ),
      clientDetail: tri(
        `The open balance on your case is ${money(balance.openInvoiceCents)}. Paying it keeps your case moving — if you need a payment plan, contact your preparer.`,
        `El saldo pendiente de su caso es ${money(balance.openInvoiceCents)}. Pagarlo mantiene su caso avanzando — si necesita un plan de pago, contacte a su preparador.`,
        `Balans ki rete sou dosye w la se ${money(balance.openInvoiceCents)}. Si w peye l, dosye w la ap kontinye avanse — si w bezwen yon plan peman, kontakte preparatè w la.`
      ),
      amountCents: balance.openInvoiceCents,
    });
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Payload bridge — GENERATION ONLY (see header). Nothing here sends;
// the send decision stays with decideAutopilotSend() / the existing
// reminder machinery.
// ---------------------------------------------------------------------------

/** Where a generated payload WOULD be addressed: the client's
 *  preferred contact method from their profile record. "phone"
 *  means a human call — the autopilot has no phone channel, so a
 *  phone-preferring client's missing-item payload carries the
 *  generated message for the caller to read / hand to the call
 *  task, and says so in its note. */
export type DetectionChannel = AutopilotChannel | "phone";

export function channelForProfile(
  profile: DetectionClientProfile
): DetectionChannel {
  return profile.preferredContactMethod;
}

export interface AutopilotBridgePayload {
  type: "autopilot_missing_doc_request";
  flagId: string;
  caseId: string;
  channel: DetectionChannel;
  language: AutopilotLanguage;
  /** The autopilot's generated request message. Null when the
   *  slot is inside the call-task window — reminders stop there
   *  and `callTask` is set instead (the autopilot's own rule). */
  request: MissingDocRequestMessage | null;
  callTask: HumanCallTask | null;
  /** Upload-slot link, from the autopilot's buildSlotUploadLink —
   *  null when no token was supplied (never invented). */
  uploadLink: string | null;
  /** The autopilot's consequence line, in the payload language. */
  consequenceLine: string;
  note: string;
}

export interface ClientAlertPayload {
  type: "client_alert";
  flagId: string;
  caseId: string;
  kind: DetectionFlagKind;
  channel: DetectionChannel;
  /** The language the headline/detail are rendered in (the
   *  client's preferred language when it is en/es/ht, otherwise
   *  the English fallback autopilotLanguage() applies). */
  language: AutopilotLanguage;
  requestedLanguage: string;
  headline: string;
  detail: string;
  headlineByLanguage: TrilingualText;
  detailByLanguage: TrilingualText;
  note: string;
}

export type DetectionPayload = AutopilotBridgePayload | ClientAlertPayload;

const GENERATION_ONLY_NOTE =
  "Generated only — nothing has been sent. Whether this is sent, and on which channel, is decided by decideAutopilotSend() / the existing reminder machinery, not by this detection layer.";

/** Build the payload for ONE flag on a case. Missing-item flags
 *  bridge to the autopilot builders when the flag's document
 *  carries its checklist slot; every other kind (and a missing
 *  item with no slot supplied) produces a client alert payload. */
export function payloadForFlag(
  flag: DetectionFlag,
  input: DetectionCaseInput,
  opts: DetectionOptions = {}
): DetectionPayload {
  const now = opts.now ?? new Date();
  const channel = channelForProfile(input.client);
  const lang = autopilotLanguage(input.client.preferredLanguage);

  if (flag.kind === "missing-item") {
    const doc = (input.documents ?? []).find((d) => d.id === flag.itemRef);
    const slot: MissingDocSlot | undefined = doc?.slot;
    if (slot) {
      const days = countdownDays(slot.dueDate, now);
      const stage = escalationStageFor(days);
      const uploadLink = buildSlotUploadLink(input.uploadToken, slot.inboxItemId);
      if (stage === "call_task") {
        return {
          type: "autopilot_missing_doc_request",
          flagId: flag.id,
          caseId: input.caseId,
          channel,
          language: lang,
          request: null,
          callTask: buildHumanCallTask({
            slot,
            clientName: input.client.fullName,
            assignedProviderId: input.assignedProviderId ?? "",
          }),
          uploadLink,
          consequenceLine: consequenceLine(lang),
          note: `The slot is inside the autopilot call-task window (${days} day(s) left), so no reminder message was generated — a human call task replaces it. ${GENERATION_ONLY_NOTE}`,
        };
      }
      const request = buildMissingDocRequest({
        slot,
        clientName: input.client.fullName,
        lang,
        stage,
        uploadToken: input.uploadToken,
        now,
      });
      return {
        type: "autopilot_missing_doc_request",
        flagId: flag.id,
        caseId: input.caseId,
        channel,
        language: lang,
        request,
        callTask: null,
        uploadLink: request.uploadLink,
        consequenceLine: request.consequenceLine,
        note:
          channel === "phone"
            ? `The client prefers phone contact, which the autopilot does not send on — the generated message is for the preparer to use on the call. ${GENERATION_ONLY_NOTE}`
            : GENERATION_ONLY_NOTE,
      };
    }
    // No slot supplied: the autopilot builders need one, so this
    // falls back to a client alert and says why — no slot, link or
    // token is invented to force the bridge.
    return {
      type: "client_alert",
      flagId: flag.id,
      caseId: input.caseId,
      kind: flag.kind,
      channel,
      language: lang,
      requestedLanguage: String(input.client.preferredLanguage),
      headline: flag.clientHeadline[lang],
      detail: flag.clientDetail[lang],
      headlineByLanguage: flag.clientHeadline,
      detailByLanguage: flag.clientDetail,
      note: `No autopilot checklist slot was supplied for this item, so no autopilot request was built — this alert carries the same headline instead. ${GENERATION_ONLY_NOTE}`,
    };
  }

  return {
    type: "client_alert",
    flagId: flag.id,
    caseId: input.caseId,
    kind: flag.kind,
    channel,
    language: lang,
    requestedLanguage: String(input.client.preferredLanguage),
    headline: flag.clientHeadline[lang],
    detail: flag.clientDetail[lang],
    headlineByLanguage: flag.clientHeadline,
    detailByLanguage: flag.clientDetail,
    note: GENERATION_ONLY_NOTE,
  };
}

/** Flags + payloads for one case, in one call. */
export function payloadsForCase(
  input: DetectionCaseInput,
  opts: DetectionOptions = {}
): { flags: DetectionFlag[]; payloads: DetectionPayload[] } {
  const flags = detectCaseFlags(input, opts);
  return {
    flags,
    payloads: flags.map((f) => payloadForFlag(f, input, opts)),
  };
}

// ---------------------------------------------------------------------------
// Pipeline aggregation — for the preparer pipeline board.
// ---------------------------------------------------------------------------

export interface CaseFlagSummary {
  caseId: string;
  total: number;
  byKind: Record<DetectionFlagKind, number>;
  bySeverity: Record<DetectionSeverity, number>;
  flags: DetectionFlag[];
}

export interface PipelineFlagSummary {
  caseCount: number;
  total: number;
  byKind: Record<DetectionFlagKind, number>;
  bySeverity: Record<DetectionSeverity, number>;
  cases: CaseFlagSummary[];
}

function emptyKindCounts(): Record<DetectionFlagKind, number> {
  return {
    "missing-item": 0,
    "expired-document": 0,
    "expiring-soon": 0,
    "unsigned-form": 0,
    "unpaid-balance": 0,
  };
}

function emptySeverityCounts(): Record<DetectionSeverity, number> {
  return { high: 0, medium: 0, low: 0 };
}

export function pipelineFlagsForCases(
  inputs: DetectionCaseInput[],
  opts: DetectionOptions = {}
): PipelineFlagSummary {
  const byKind = emptyKindCounts();
  const bySeverity = emptySeverityCounts();
  let total = 0;
  const cases: CaseFlagSummary[] = inputs.map((input) => {
    const flags = detectCaseFlags(input, opts);
    const caseByKind = emptyKindCounts();
    const caseBySeverity = emptySeverityCounts();
    for (const flag of flags) {
      caseByKind[flag.kind] += 1;
      caseBySeverity[flag.severity] += 1;
      byKind[flag.kind] += 1;
      bySeverity[flag.severity] += 1;
    }
    total += flags.length;
    return {
      caseId: input.caseId,
      total: flags.length,
      byKind: caseByKind,
      bySeverity: caseBySeverity,
      flags,
    };
  });
  return { caseCount: inputs.length, total, byKind, bySeverity, cases };
}
