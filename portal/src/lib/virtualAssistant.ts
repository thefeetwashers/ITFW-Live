// Virtual Assistant (VA) — the office assistant inside the
// platform (Dec 12, 2026, founder mandate: "use Muse as our
// virtual assistant to email client and attorney if needed and do
// other things that are needed… you decide your way").
//
// WHAT THE VA IS: a logistics layer over machinery that already
// exists — the SES sender (lib/email.ts), the template library
// (lib/draftedEmails.ts), the delivery pattern of
// lib/reviewVerdictDelivery.ts (thread + per-channel record +
// notification_logs), the deadline cron, the Pay-in-3 cron, the
// case-status sync, and the dashboard composer's draft store
// (dashboard_email_drafts, migration 0034). The VA forks NONE of
// it. It adds: one automation roster, one pause-settings store,
// one dispatch pipeline for the events that had no sender, and
// one activity surface so every VA action is visible.
//
// THE LAW OF THE VA (founder's locked rules — do not weaken):
//   * TWO MODES. AUTO-SEND only for pure logistics from approved
//     copy: upload-received acknowledgment, appointment
//     confirmation, deadline reminders, payment-due nudges, Desk
//     status notices, case status notices. DRAFT-ONLY for
//     anything with judgment (substantive replies, RFE/NOID
//     explanations): the VA prepares a draft in
//     dashboard_email_drafts and a HUMAN sends it. The dispatch
//     functions below REFUSE draft-mode automations — there is
//     no code path from a draft-mode id to a send.
//   * The composer's attorney-review gate is untouched: any
//     template with needsAttorneyReview stays behind a human's
//     confirmAttorneyReview in the composer route. No VA
//     automation uses an attorney-review template (asserted by
//     the roster check in the smoke).
//   * IDENTITY: VA messages sign as the office — "Immigration
//     with NIPTEI · Office Assistant" — and say plainly that an
//     automated helper sent them and that a person reviews the
//     documents and the case. The VA never signs a human's name.
//   * GATES on every email leg, in order: automation not paused
//     → recipient address on file → the client's notification
//     preference allows email → the opt-out suppression check
//     (lib/emailOptOut.ts, FAIL CLOSED: an unanswerable check
//     sends nothing) → SES configured. Until a gate opens, the
//     action is QUEUED with its honest state recorded — never a
//     fake send (the 4d045111 pattern).
//   * EVERYTHING LOGGED: case notices land in the case thread
//     (messages + message_sends), the email leg in
//     notification_logs (stage_key "va:<automation>"), and every
//     VA decision — sent, queued, paused, suppressed, drafted —
//     in audit_log via writeAuditLog (ids + statuses only; the
//     scrubber drops anything sensitive anyway).
//   * Desk notices are the one exception to the notification_logs
//     rule, and it is a schema fact, not a choice:
//     notification_logs.case_id is NOT NULL (migration 0010) and
//     a Desk case is not a platform case, so a Desk notice is
//     recorded in audit_log only. An account-keyed notification
//     store that could hold Desk events is a Sitting-A candidate
//     (listed in the build report) — until then audit_log is the
//     honest record and this module never fakes a log row.
//   * ISOLATION: a dispatch writes ONLY to the case / client /
//     attorney it is handed, all derived server-side by the
//     calling route AFTER its own participation gate (the upload
//     route's mayUpload, the Desk route's queue gate). There is
//     no code path here that touches another house's rows.
//
// PAUSE SETTINGS: site_content (migration 0002 — the codebase's
// key/value JSONB settings store) under the key
// "va_automation_settings". No new table, no migration. When the
// settings cannot be read, AUTOMATED dispatch treats every
// automation as paused with the reason recorded (fail closed —
// an assistant that cannot check its own off-switch does not
// send); a human-triggered send (the case-status route) makes
// its own documented choice instead.
//
// SERVER-ONLY: imports lib/email.ts (@aws-sdk/client-ses). No
// client component may import this file.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  insertCaseThreadMessage,
  recordEmailSend,
  type DeliveryStatus,
} from "./caseStatusSync";
import {
  isEmailConfigured as sesIsConfigured,
  sendEmail as sesSendEmail,
  type EmailSendResult,
  type SendEmailArgs,
} from "./email";
import {
  createSupabaseOptOutStore,
  partitionRecipientsByOptOut,
  type OptOutStore,
} from "./emailOptOut";
import {
  getDraftTemplate,
  renderDraft,
  type DraftTemplateId,
} from "./draftedEmails";
import { DESK_STATUS_LABELS, isDeskStatus } from "./filingDesk";
import { writeAuditLog } from "./auditLog";
import type { LanguageCode } from "./i18n";

// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

export const VA_OFFICE_NAME = "Immigration with NIPTEI — Office Assistant";

/** Appended to every VA-sent body (thread + email). It names the
 *  sender as the automated office helper and keeps the platform's
 *  human-check promise true: people judge, the assistant carries. */
export const VA_SIGNOFF =
  "\n\n— Immigration with NIPTEI · Office Assistant\n" +
  "This message was sent by our office assistant, an automated helper. " +
  "A person reviews your documents and your case — the assistant only " +
  "handles receipts, scheduling and reminders.";

// ---------------------------------------------------------------------------
// The automation roster — the whole VA, on one page
// ---------------------------------------------------------------------------

export type VaAutomationId =
  | "upload_received"
  | "appointment_confirmation"
  | "appointment_reminder"
  | "deadline_digest"
  | "payment_due_nudge"
  | "case_status_notice"
  | "desk_status_notice"
  | "rfe_explanation"
  | "reply_drafting";

export type VaMode = "auto" | "draft";

export interface VaAutomation {
  id: VaAutomationId;
  label: string;
  audience: "client" | "attorney" | "office";
  mode: VaMode;
  /** draftedEmails template the automation renders, when it
   *  renders one from the library. Null when the sender is an
   *  existing engine with its own approved copy (the deadline
   *  digest, the Pay-in-3 reminder, the case-status sync, the
   *  booking confirmation) or the VA's own fixed copy below. */
  templateId: DraftTemplateId | null;
  /** notification_logs stage_key (or prefix) the automation's
   *  email legs are recorded under — the Activity panel's key. */
  stageKey: string;
  /** Who actually sends, in plain words for the panel. */
  senderNote: string;
  description: string;
  defaultEnabled: boolean;
}

export const VA_AUTOMATIONS: VaAutomation[] = [
  {
    id: "upload_received",
    label: "Upload-received acknowledgment",
    audience: "client",
    mode: "auto",
    templateId: "receipt_confirmation",
    stageKey: "va:upload_received",
    senderNote: "Sent by the VA when a client upload lands (this module).",
    description:
      "When a client (or their helper) uploads a document, the client is told the same hour that it arrived — and that a person will check it. The acknowledgment never says the document was accepted; review stays human.",
    defaultEnabled: true,
  },
  {
    id: "appointment_confirmation",
    label: "Appointment confirmation",
    audience: "client",
    mode: "auto",
    templateId: null,
    stageKey: "va:appointment_confirmation",
    senderNote:
      "Sent by the bookings route when a real calendar event exists; the VA governs it (pause) and records it (audit_log).",
    description:
      "When a booking is accepted and a real calendar event is created, the requester gets the confirmation the bookings route already writes. No event, no 'booked' email — that would be a lie. The VA adds the off-switch and the record.",
    defaultEnabled: true,
  },
  {
    id: "appointment_reminder",
    label: "Appointment reminders (WhatsApp / SMS / email fallback)",
    audience: "client",
    mode: "auto",
    templateId: null,
    stageKey: "va:appointment_reminder",
    senderNote:
      "Sent by the deadline cron's WhatsApp dispatcher (consent-checked, deduped); the VA governs it (pause).",
    description:
      "Biometrics and office appointments inside 7 days — or missed — fire the case-update dispatcher on the client's consented channel. The VA's pause stops these events in the cron.",
    defaultEnabled: true,
  },
  {
    id: "deadline_digest",
    label: "Deadline reminder digest",
    audience: "client",
    mode: "auto",
    templateId: null,
    stageKey: "deadline_reminder_digest",
    senderNote:
      "Sent by the daily deadline cron (renewals, RFE deadlines, appointments — real stored dates only); the VA governs it (pause).",
    description:
      "One digest email per client per day, only for items actually due, derived from stored case dates — never an invented date. The VA's pause stops the digest and its WhatsApp deadline events.",
    defaultEnabled: true,
  },
  {
    id: "payment_due_nudge",
    label: "Payment-due polite nudges (Pay in 3)",
    audience: "client",
    mode: "auto",
    templateId: null,
    stageKey: "pay_in_3_advance:",
    senderNote:
      "Sent by the Pay-in-3 cron (one email + one in-app note per instalment due in 3 days); the VA governs it (pause).",
    description:
      "A polite heads-up 3 days before a Pay-in-3 instalment is due — the amount and date come from the client's own plan, never invented. The VA's pause stops the cron's sends.",
    defaultEnabled: true,
  },
  {
    id: "case_status_notice",
    label: "Case status-change notices",
    audience: "client",
    mode: "auto",
    templateId: null,
    stageKey: "case_status_update",
    senderNote:
      "Sent by the case-status sync when a professional posts an update; the VA governs the email leg (pause). The portal thread copy always lands — it is the record.",
    description:
      "When a professional posts a status update, the client hears it in their portal thread and by email. Pausing stops the email copy only — never the thread, never the record.",
    defaultEnabled: true,
  },
  {
    id: "desk_status_notice",
    label: "Filing Desk status notices",
    audience: "attorney",
    mode: "auto",
    templateId: null,
    stageKey: "va:desk_status_notice",
    senderNote: "Sent by the VA from the Filing Desk queue (this module) — email + audit_log record.",
    description:
      "When a Desk case moves (Received → In preparation → Ready / Returned), the attorney who sent it is emailed the new status the same hour. Recorded in the audit log — notification_logs cannot hold Desk events (its case_id must be a platform case).",
    defaultEnabled: true,
  },
  {
    id: "rfe_explanation",
    label: "RFE / NOID explanations",
    audience: "office",
    mode: "draft",
    templateId: "rfe_deadline_reminder",
    stageKey: "va:rfe_explanation",
    senderNote: "Drafted by the VA into the draft queue. A human — with the composer's attorney-review confirmation — sends it. The VA never sends these.",
    description:
      "Anything that explains a government letter is judgment, not logistics. The VA may prepare the draft; the composer's attorney-review gate decides whether it may be sent, and a human clicks send.",
    defaultEnabled: true,
  },
  {
    id: "reply_drafting",
    label: "Reply drafting for the office",
    audience: "office",
    mode: "draft",
    templateId: null,
    stageKey: "va:reply_drafting",
    senderNote: "Drafted by the VA into dashboard_email_drafts. A human edits and sends from the composer. The VA never sends these.",
    description:
      "The VA drafts replies from the approved template library, in the client's language, from the case's facts. Every draft waits in the queue for a human to edit and send.",
    defaultEnabled: true,
  },
];

export function getVaAutomation(id: string): VaAutomation | null {
  return VA_AUTOMATIONS.find((a) => a.id === id) ?? null;
}

// ---------------------------------------------------------------------------
// Pause settings — site_content (migration 0002), no new table
// ---------------------------------------------------------------------------

export const VA_SETTINGS_KEY = "va_automation_settings";

export interface VaSettings {
  version: 1;
  automations: Record<string, { enabled: boolean }>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const DEFAULT_VA_SETTINGS: VaSettings = {
  version: 1,
  automations: {},
  updatedAt: null,
  updatedBy: null,
};

/** Parse a stored site_content payload into settings. Unknown or
 *  malformed content degrades to defaults — never a crash, never
 *  an invented pause. */
export function parseVaSettings(raw: unknown): VaSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_VA_SETTINGS };
  const obj = raw as Record<string, unknown>;
  const automations: Record<string, { enabled: boolean }> = {};
  const rawAutos =
    obj.automations && typeof obj.automations === "object"
      ? (obj.automations as Record<string, unknown>)
      : {};
  for (const [id, v] of Object.entries(rawAutos)) {
    if (!getVaAutomation(id)) continue;
    const enabled =
      v && typeof v === "object" ? (v as { enabled?: unknown }).enabled : undefined;
    if (typeof enabled === "boolean") automations[id] = { enabled };
  }
  return {
    version: 1,
    automations,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : null,
    updatedBy: typeof obj.updatedBy === "string" ? obj.updatedBy : null,
  };
}

/** Pure: is this automation on, given parsed settings? A missing
 *  entry means the roster default. */
export function vaAutomationEnabled(
  settings: VaSettings,
  id: VaAutomationId,
): boolean {
  const entry = settings.automations[id];
  if (entry) return entry.enabled;
  return getVaAutomation(id)?.defaultEnabled ?? false;
}

/** The minimal table surface the settings store needs (the
 *  emailOptOut pattern) — smokes drive it in memory. */
export interface VaSettingsTable {
  read(): Promise<unknown | null>;
  write(content: VaSettings, updatedBy: string | null): Promise<void>;
}

export interface VaSettingsStore {
  /** { ok: false } when the store cannot be read — callers that
   *  dispatch automatically must treat that as paused. */
  load(): Promise<{ ok: true; settings: VaSettings } | { ok: false }>;
  setEnabled(
    id: VaAutomationId,
    enabled: boolean,
    actorId: string | null,
  ): Promise<{ ok: boolean; settings: VaSettings }>;
}

export function createVaSettingsStore(table: VaSettingsTable): VaSettingsStore {
  return {
    async load() {
      try {
        const raw = await table.read();
        return { ok: true, settings: parseVaSettings(raw) };
      } catch {
        return { ok: false };
      }
    },
    async setEnabled(id, enabled, actorId) {
      const loaded = await this.load();
      const base = loaded.ok ? loaded.settings : { ...DEFAULT_VA_SETTINGS };
      const next: VaSettings = {
        version: 1,
        automations: { ...base.automations, [id]: { enabled } },
        updatedAt: new Date().toISOString(),
        updatedBy: actorId,
      };
      try {
        await table.write(next, actorId);
        return { ok: true, settings: next };
      } catch {
        return { ok: false, settings: base };
      }
    },
  };
}

export function createSupabaseVaSettingsTable(
  client: SupabaseClient,
): VaSettingsTable {
  return {
    async read() {
      const { data, error } = await client
        .from("site_content")
        .select("content")
        .eq("key", VA_SETTINGS_KEY)
        .maybeSingle();
      if (error) throw error;
      return (data as { content?: unknown } | null)?.content ?? null;
    },
    async write(content, updatedBy) {
      const { error } = await client.from("site_content").upsert(
        {
          key: VA_SETTINGS_KEY,
          content,
          updated_by: updatedBy,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );
      if (error) throw error;
    },
  };
}

export function createSupabaseVaSettingsStore(
  client: SupabaseClient,
): VaSettingsStore {
  return createVaSettingsStore(createSupabaseVaSettingsTable(client));
}

// ---------------------------------------------------------------------------
// Dispatch — the send-or-queue pipeline
// ---------------------------------------------------------------------------

export interface VaDispatchDeps {
  sendEmail: (args: SendEmailArgs) => Promise<EmailSendResult>;
  isEmailConfigured: () => boolean;
  optOutStore: OptOutStore;
  settingsStore: VaSettingsStore;
}

function depsFor(
  admin: SupabaseClient,
  deps?: Partial<VaDispatchDeps>,
): VaDispatchDeps {
  return {
    sendEmail: deps?.sendEmail ?? sesSendEmail,
    isEmailConfigured: deps?.isEmailConfigured ?? sesIsConfigured,
    optOutStore: deps?.optOutStore ?? createSupabaseOptOutStore(admin),
    settingsStore: deps?.settingsStore ?? createSupabaseVaSettingsStore(admin),
  };
}

export type VaDispatchState =
  | "sent"
  | "queued"
  | "paused"
  | "draft_only"
  | "suppressed";

export interface VaCaseDispatchResult {
  automation: VaAutomationId;
  state: VaDispatchState;
  thread: { delivered: boolean; messageId: string | null; detail: string };
  email: { status: DeliveryStatus; detail: string };
  auditRecorded: boolean;
}

/** The pause gate shared by every dispatch. Returns the state to
 *  stop with, or null to proceed. Settings unreadable → paused
 *  (fail closed for an automated sender). */
async function vaPauseGate(
  deps: VaDispatchDeps,
  automation: VaAutomation,
): Promise<{ state: "paused"; reason: string } | null> {
  const loaded = await deps.settingsStore.load();
  if (!loaded.ok) {
    return {
      state: "paused",
      reason:
        "The VA settings could not be read, so the assistant sent nothing (fail closed).",
    };
  }
  if (!vaAutomationEnabled(loaded.settings, automation.id)) {
    return {
      state: "paused",
      reason: `The ${automation.label} automation is paused by the office.`,
    };
  }
  return null;
}

/** The email-leg gates after pause: preference → suppression →
 *  SES. Returns the leg's honest status + detail; performs the
 *  send itself when every gate opens. */
async function vaEmailLeg(
  deps: VaDispatchDeps,
  args: {
    to: string | null;
    preference: string;
    subject: string;
    body: string;
  },
): Promise<{ status: DeliveryStatus; detail: string; sesMessageId: string | null; suppressed: boolean }> {
  if (!args.to) {
    return {
      status: "not_configured",
      detail: "Not sent — no email address on file. The portal copy is how they see this message.",
      sesMessageId: null,
      suppressed: false,
    };
  }
  if (args.preference !== "all" && args.preference !== "email") {
    return {
      status: "not_configured",
      detail: `Not sent — the client chose ${args.preference} notifications, so no email was sent. The portal copy is how they see this message.`,
      sesMessageId: null,
      suppressed: false,
    };
  }
  const partition = await partitionRecipientsByOptOut(deps.optOutStore, [args.to]);
  if (partition.checkFailed) {
    return {
      status: "not_configured",
      detail:
        "Not sent — the email opt-out list could not be checked, so the assistant sent nothing (fail closed). The portal copy still landed.",
      sesMessageId: null,
      suppressed: false,
    };
  }
  if (partition.suppressed.length > 0) {
    return {
      status: "not_configured",
      detail:
        "Not sent — this address is on the email opt-out list. The portal copy still landed.",
      sesMessageId: null,
      suppressed: true,
    };
  }
  if (!deps.isEmailConfigured()) {
    return {
      status: "not_configured",
      detail:
        "Not sent — email is not switched on yet (the platform email sender is not connected). The portal copy still landed.",
      sesMessageId: null,
      suppressed: false,
    };
  }
  const result = await deps.sendEmail({
    to: args.to,
    subject: args.subject,
    text: args.body,
  });
  if (result.ok) {
    return {
      status: "sent",
      detail: "Email copy sent via AWS SES.",
      sesMessageId: result.messageId,
      suppressed: false,
    };
  }
  return {
    status: "failed",
    detail: result.error,
    sesMessageId: null,
    suppressed: false,
  };
}

/**
 * Dispatch one VA case notice (thread + email leg + logs) for an
 * AUTO automation. The CALLER renders subject/body from approved
 * copy and has ALREADY enforced participation — this function
 * delivers to exactly the case/client it is handed. Draft-mode
 * automations are refused before any write: the VA never sends
 * judgment. Never throws.
 */
export async function dispatchVaCaseNotice(
  admin: SupabaseClient,
  args: {
    automationId: VaAutomationId;
    caseId: string;
    clientId: string;
    /** The responsible professional on the case — the thread's
     *  sender of record; the body itself signs as the Office
     *  Assistant (see VA_SIGNOFF). */
    senderId: string;
    senderRole: "preparer" | "attorney" | "nonprofit" | "admin";
    subject: string;
    body: string;
    language: string;
    /** The client's accounts row facts the email gates need. */
    clientEmail: string | null;
    clientPreference: string;
  },
  deps?: Partial<VaDispatchDeps>,
): Promise<VaCaseDispatchResult> {
  const d = depsFor(admin, deps);
  const automation = getVaAutomation(args.automationId);
  const base: VaCaseDispatchResult = {
    automation: args.automationId,
    state: "queued",
    thread: { delivered: false, messageId: null, detail: "" },
    email: { status: "not_configured", detail: "" },
    auditRecorded: false,
  };
  if (!automation) {
    base.email.detail = `Unknown VA automation "${args.automationId}" — nothing was sent.`;
    return base;
  }
  if (automation.mode !== "auto") {
    // The VA's hardest rule: judgment is draft-only. No thread,
    // no email, no log row claiming a send — the draft queue is
    // the only destination for this class.
    return { ...base, state: "draft_only", email: { status: "not_configured", detail: "Draft-only automation — the assistant prepared nothing to send; a human drafts and sends this class from the composer." } };
  }
  const paused = await vaPauseGate(d, automation);
  if (paused) {
    base.state = "paused";
    base.email.detail = paused.reason;
    base.auditRecorded = await writeAuditLog(admin, {
      actorId: args.senderId,
      action: "va_notice_paused",
      entityType: "case",
      entityId: args.caseId,
      caseId: args.caseId,
      detail: { automation: automation.id, outcome: "paused" },
    });
    return base;
  }

  const body = `${args.body}${VA_SIGNOFF}`;

  // 1. THREAD — the system of record, in the client's portal.
  const inApp = await insertCaseThreadMessage(admin, {
    caseId: args.caseId,
    senderId: args.senderId,
    senderRole: args.senderRole,
    recipientId: args.clientId,
    recipientRole: "client",
    body,
    language: args.language,
  });
  base.thread = {
    delivered: inApp.ok,
    messageId: inApp.messageId,
    detail: inApp.ok
      ? "The notice is in the client's portal case thread."
      : `The portal thread copy could not be stored: ${inApp.error ?? "unknown error"}`,
  };

  // 2. EMAIL LEG — every gate, honestly recorded.
  const leg = await vaEmailLeg(d, {
    to: args.clientEmail,
    preference: args.clientPreference,
    subject: args.subject,
    body,
  });
  base.email = { status: leg.status, detail: leg.detail };
  if (inApp.messageId) {
    await recordEmailSend(admin, {
      messageId: inApp.messageId,
      status: leg.status,
      providerMessageId: leg.sesMessageId,
      errorMessage: leg.status === "sent" ? null : leg.detail,
    });
  }

  // 3. NOTIFICATION LOG — the email leg, under the VA stage key.
  try {
    await admin.from("notification_logs").insert({
      case_id: args.caseId,
      recipient_account_id: args.clientId,
      channel: "email",
      stage_key: automation.stageKey,
      language: args.language,
      status: leg.status,
      sent_at: leg.status === "sent" ? new Date().toISOString() : null,
    });
  } catch {
    // The response carries the status; a failed log write is
    // reported through the audit detail below, never hidden.
    base.email.detail += " (The notification-log write failed.)";
  }

  base.state = leg.status === "sent" ? "sent" : leg.suppressed ? "suppressed" : "queued";
  base.auditRecorded = await writeAuditLog(admin, {
    actorId: args.senderId,
    action: leg.status === "sent" ? "va_notice_sent" : "va_notice_queued",
    entityType: "case",
    entityId: args.caseId,
    caseId: args.caseId,
    detail: {
      automation: automation.id,
      outcome: base.state,
      thread: base.thread.delivered ? "sent" : "failed",
      mail: leg.status,
    },
  });
  return base;
}

// ---------------------------------------------------------------------------
// Desk notices — email leg + audit_log (see the header for why
// notification_logs cannot hold these)
// ---------------------------------------------------------------------------

export interface VaDeskDispatchResult {
  automation: "desk_status_notice";
  state: VaDispatchState;
  email: { status: DeliveryStatus; detail: string };
  auditRecorded: boolean;
}

/** Fixed Desk copy — status + forms + the attorney's own client
 *  reference, nothing else. No fee is ever stated in the notice
 *  (the fee lives on the Desk case, not in an email), no judgment,
 *  no promise. */
export function renderVaDeskStatusNotice(args: {
  firstName: string;
  forms: readonly string[];
  status: string;
  clientReference: string;
}): { subject: string; body: string } {
  const label = isDeskStatus(args.status)
    ? DESK_STATUS_LABELS[args.status]
    : args.status;
  const forms = args.forms.length > 0 ? args.forms.join(", ") : "your forms";
  const subject = `Filing Desk update — your case is now: ${label}`;
  const body =
    `Hello ${args.firstName || "there"},\n\n` +
    `The Filing Desk case you sent us (your reference: ${args.clientReference}) has moved.\n\n` +
    `New status: ${label}.\n` +
    `Forms on the case: ${forms}.\n\n` +
    `You can see the case, its documents and its fee state in your dashboard at any time. ` +
    `The Desk prepares forms clerically under your direction — review, signature and filing stay yours.` +
    VA_SIGNOFF;
  return { subject, body };
}

export async function dispatchVaDeskNotice(
  admin: SupabaseClient,
  args: {
    deskCaseId: string;
    attorneyId: string;
    attorneyEmail: string | null;
    attorneyPreference: string;
    subject: string;
    body: string;
    /** The new Desk status value (received / in_preparation /
     *  ready / returned) — recorded as a status only. */
    deskStatus: string;
    actorId: string;
  },
  deps?: Partial<VaDispatchDeps>,
): Promise<VaDeskDispatchResult> {
  const d = depsFor(admin, deps);
  const automation = getVaAutomation("desk_status_notice") as VaAutomation;
  const paused = await vaPauseGate(d, automation);
  if (paused) {
    const auditRecorded = await writeAuditLog(admin, {
      actorId: args.actorId,
      action: "va_desk_notice_paused",
      entityType: "filing_desk_case",
      entityId: args.deskCaseId,
      detail: { automation: automation.id, outcome: "paused", desk_status: args.deskStatus },
    });
    return {
      automation: "desk_status_notice",
      state: "paused",
      email: { status: "not_configured", detail: paused.reason },
      auditRecorded,
    };
  }
  const leg = await vaEmailLeg(d, {
    to: args.attorneyEmail,
    preference: args.attorneyPreference,
    subject: args.subject,
    body: args.body,
  });
  const state: VaDispatchState =
    leg.status === "sent" ? "sent" : leg.suppressed ? "suppressed" : "queued";
  const auditRecorded = await writeAuditLog(admin, {
    actorId: args.actorId,
    action: leg.status === "sent" ? "va_desk_notice_sent" : "va_desk_notice_queued",
    entityType: "filing_desk_case",
    entityId: args.deskCaseId,
    detail: { automation: automation.id, outcome: state, mail: leg.status, desk_status: args.deskStatus },
  });
  return {
    automation: "desk_status_notice",
    state,
    email: { status: leg.status, detail: leg.detail },
    auditRecorded,
  };
}

// ---------------------------------------------------------------------------
// Content builders for template-backed automations
// ---------------------------------------------------------------------------

/** The upload-received acknowledgment, rendered from the approved
 *  library template (receipt_confirmation) in the client's
 *  language. Returns null when the template cannot render — the
 *  caller then sends nothing and says so. */
export function buildVaUploadReceipt(args: {
  firstName: string;
  formLabel: string;
  language: LanguageCode;
}): { subject: string; body: string } | null {
  const { draft } = renderDraft(
    "receipt_confirmation",
    { firstName: args.firstName, form: args.formLabel },
    args.language,
  );
  return draft ? { subject: draft.subject, body: draft.body } : null;
}

/** Roster hygiene, asserted by the smoke: no AUTO automation may
 *  ride an attorney-review template — that class is draft-only
 *  by the composer's law and the VA's. */
export function vaRosterViolations(): string[] {
  const violations: string[] = [];
  for (const a of VA_AUTOMATIONS) {
    if (a.mode === "auto" && a.templateId) {
      const tpl = getDraftTemplate(a.templateId);
      if (!tpl) violations.push(`${a.id}: unknown template ${a.templateId}`);
      else if (tpl.needsAttorneyReview) {
        violations.push(`${a.id}: auto automation rides attorney-review template ${a.templateId}`);
      }
    }
    if (a.mode === "draft" && a.id !== "rfe_explanation" && a.id !== "reply_drafting") {
      violations.push(`${a.id}: unexpected draft-mode automation`);
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// AI drafting status — the SAME gate as Ask NIPTEI, never a
// second wiring. No OpenRouter client exists in this codebase:
// the route answers 501 "AI not configured" even when the env
// var is set, so VA AI drafting is honestly not_configured
// until the founder's key + model choice lands there first.
// ---------------------------------------------------------------------------

export function vaAiDraftingStatus(): {
  configured: false;
  envVar: "OPENROUTER_API_KEY";
  envKeyPresent: boolean;
  note: string;
} {
  return {
    configured: false,
    envVar: "OPENROUTER_API_KEY",
    envKeyPresent: Boolean(process.env.OPENROUTER_API_KEY),
    note:
      "AI drafting is not configured — the platform's AI (OpenRouter) is not connected yet, so the assistant drafts from the approved template library instead. No AI was called and no AI text was generated.",
  };
}
