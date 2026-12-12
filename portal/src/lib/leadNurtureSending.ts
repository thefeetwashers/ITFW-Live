// Lead nurture — ARMED (Dec 12, 2026, Magnet Engine Part B.3).
//
// lib/leadNurture.ts built the drafts and stopped there by
// design: "this module drafts, it never sends." This module is
// the sending side it always pointed at — a real timed sequence
// behind ONE switch, and the switch is FAIL-CLOSED. Sending is
// armed only when ALL of these are true at the same time:
//
//   1. The platform email sender is connected (AWS SES env vars
//      present — the founder's Sitting C: keys + DKIM + sandbox
//      exit are hers alone).
//   2. The opt-out storage answers (email_opt_outs, migration
//      0063 — the founder's Sitting A). "Missing" or "error" both
//      keep the switch OFF: suppression that cannot be proven is
//      suppression that does not happen, so nothing sends.
//   3. Per recipient, at send time: the address is checked
//      against the opt-out list again (suppression is re-proven
//      for every single send, not assumed from an earlier pass),
//      the person actually opted in (client track) or holds an
//      account (professional track), and their record has not
//      stopped the sequence — converted, lost, subscribed, or
//      opted out all stop it. A reply that says STOP lands on the
//      opt-out list with source "reply_stop" (0063) and stops it
//      the same way.
//
// Until the founder's gates open, the switch stays OFF, the
// dispatcher sends nothing, and the Marketing panel shows the
// reasons by name. The day she runs 0063 and completes the SES
// sitting, the daily run (piggybacked on /api/cron/trial-
// reminders, plus this module's own /api/cron/nurture route)
// starts the follow-up by itself — no further build.
//
// THE TWO TRACKS:
//   * CLIENT track — preparer_leads who ticked the nurture
//     opt-in box. Steps come from lib/leadNurture.ts (checklist
//     → matching news → free call), timed at day 1 / day 4 /
//     day 8 from capture. The drafting module's language law
//     holds: a step carrying a human-translation note is HELD,
//     never machine-sent — it stays due until a human translates
//     it, and the run counts it as held, in the open.
//   * PROFESSIONAL track — professionals who registered
//     (professional_profiles) but never started a subscription.
//     Three steps (day 0 / day 4 / day 10): finish verification,
//     your listing is not live yet, start the free trial. The
//     moment a subscription or trial starts, the track stops —
//     the trial's own reminders (lib/trialReminders.ts) take
//     over from there. Copy names LOCKED prices only, read from
//     the locked map at send time.
//
// RECORDING: every send is one audit_log row (action
// "nurture_step_sent", entity = the lead / profile, detail =
// track + step + kind only). The dispatcher reads those rows
// back to dedupe — a step already recorded is never resent.
// Failed sends are NOT recorded, so the next run retries them;
// that is deliberate (a retry of a failed send is not a
// duplicate — nothing was delivered).
//
// SERVER-ONLY: imports lib/email.ts (@aws-sdk/client-ses).

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isEmailConfigured as sesIsConfigured,
  sendEmail as sesSendEmail,
  type EmailSendResult,
  type SendEmailArgs,
} from "./email";
import {
  buildSuppressedLeadNurtureSequence,
  createSupabaseOptOutStore,
  normalizeEmail,
  probeEmailOptOutStorage,
  type OptOutStorageProbe,
  type OptOutStore,
} from "./emailOptOut";
import type { NurtureEmailDraft, NurtureLead } from "./leadNurture";
import { formCodeFromSourcePage } from "./leadFirstResponse";
import { writeAuditLog } from "./auditLog";
import { getLockedPriceByKey } from "./stripePrices";
import { FILING_DESK_FEE_PER_FORM_CENTS } from "./filingDesk";
import { SITE_URL, UNSUBSCRIBE_URL } from "./seo";
import type { ServiceRequested } from "./lifecycle";

// ---------------------------------------------------------------------------
// The switch
// ---------------------------------------------------------------------------

export interface NurtureGateState {
  armed: boolean;
  sesConfigured: boolean;
  optOutStorage: OptOutStorageProbe;
  /** Plain-language reasons the switch is OFF — empty when armed.
   *  These are shown on the Marketing panel verbatim. */
  reasons: string[];
}

export interface NurtureGateDeps {
  isEmailConfigured: () => boolean;
  probeOptOutStorage: () => Promise<OptOutStorageProbe>;
}

export const NURTURE_GATE_REASON_SES =
  "Email sending is not switched on — the AWS SES keys are not set (founder Sitting C: SES keys, domain DKIM, sandbox exit).";
export const NURTURE_GATE_REASON_STORAGE_MISSING =
  "Opt-out storage is not ready — migration 0063 (email_opt_outs) has not been run (founder Sitting A), so an opt-out cannot be recorded or checked and suppression cannot be proven.";
export const NURTURE_GATE_REASON_STORAGE_ERROR =
  "The opt-out storage could not be checked, so suppression cannot be proven. No nurture email may send until the check passes.";

/** Evaluate the single sending switch. Armed ONLY when the
 *  sender is connected AND the opt-out storage answers "ready". */
export async function evaluateNurtureSendingGate(
  deps: NurtureGateDeps,
): Promise<NurtureGateState> {
  const sesConfigured = deps.isEmailConfigured();
  const optOutStorage = await deps.probeOptOutStorage();
  const reasons: string[] = [];
  if (!sesConfigured) reasons.push(NURTURE_GATE_REASON_SES);
  if (optOutStorage === "missing") reasons.push(NURTURE_GATE_REASON_STORAGE_MISSING);
  if (optOutStorage === "error") reasons.push(NURTURE_GATE_REASON_STORAGE_ERROR);
  return {
    armed: sesConfigured && optOutStorage === "ready",
    sesConfigured,
    optOutStorage,
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Schedules
// ---------------------------------------------------------------------------

/** Client track timing, by draft kind — days after capture. The
 *  day-0 instant acknowledgment is lib/leadFirstResponse.ts; the
 *  nurture sequence starts the next day so a new lead is never
 *  hit twice in one hour. */
export const CLIENT_NURTURE_DAY_OFFSETS: Record<NurtureEmailDraft["kind"], number> = {
  checklist: 1,
  news: 4,
  free_call: 8,
};

/** Professional track timing — days after registration. */
export const PRO_NURTURE_DAY_OFFSETS = [0, 4, 10] as const;

/** Client pipeline stages that stop the sequence for good. */
export const CLIENT_STOP_STAGES = ["converted", "lost"] as const;

/** Subscription statuses that stop the professional track (the
 *  professional converted — trial reminders take over). */
export const PRO_STOP_SUBSCRIPTION_STATUSES = ["active", "trialing"] as const;

// ---------------------------------------------------------------------------
// Professional track copy — locked prices only, read from the map.
// ---------------------------------------------------------------------------

const PRO_SIGN_OFF =
  "Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS. " +
  "We never guarantee approval, and we will never ask for your USCIS password.";
const PRO_STOP_LINE = `You are receiving this because you registered a professional account. To stop these follow-ups, reply STOP or use the unsubscribe link: ${UNSUBSCRIBE_URL}`;

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const PRO_ROLE_LABELS: Record<string, string> = {
  preparer: "Document Preparer",
  attorney: "Licensed Attorney",
  nonprofit: "DOJ-accredited nonprofit",
};

const PRO_SUBSCRIPTION_KEYS: Record<string, string> = {
  preparer: "subscription_preparer",
  attorney: "subscription_attorney",
  nonprofit: "subscription_doj_standard",
};

export interface ProNurtureStep {
  step: number;
  subject: string;
  body: string;
}

/** Build one professional-track step. Pure. Prices are read from
 *  the locked map here — this module sets none. */
export function buildProfessionalNurtureStep(
  role: string,
  step: number,
): ProNurtureStep | null {
  const label = PRO_ROLE_LABELS[role] ?? "Professional";
  const price = getLockedPriceByKey(PRO_SUBSCRIPTION_KEYS[role] ?? "");
  const rent = price ? `${money(price.amountCents)}/mo` : "the flat monthly rent";
  const deskLine =
    role === "attorney"
      ? ` When a case is more than your week has room for, the Filing Desk prepares it clerically at ${money(FILING_DESK_FEE_PER_FORM_CENTS)} a form, flat — you review, sign, and file it; the G-28 stays yours.`
      : "";
  if (step === 1) {
    return {
      step,
      subject: "Welcome — finish your verification to be listed",
      body:
        `Hello,\n\n` +
        `You registered as a ${label} on Immigration with NIPTEI. Your directory listing and verified badge appear only after verification — ` +
        `that is what keeps the directory trustworthy for the clients who search it. Sign in and finish your verification: ${SITE_URL}/app/login\n\n` +
        `${PRO_SIGN_OFF}\n\n${PRO_STOP_LINE}`,
    };
  }
  if (step === 2) {
    return {
      step,
      subject: "Your listing is not live yet — here is what turns it on",
      body:
        `Hello,\n\n` +
        `Your professional listing is not live yet. The directory shows a professional only when they are verified, published, and on an active subscription or the 30-day free trial. ` +
        `The rent is flat — ${rent} — never a percentage of your fees, and never a charge per lead.${deskLine}\n\n` +
        `Start here: ${SITE_URL}/app/login\n\n` +
        `${PRO_SIGN_OFF}\n\n${PRO_STOP_LINE}`,
    };
  }
  if (step === 3) {
    return {
      step,
      subject: "Your 30 days free — start when you are ready",
      body:
        `Hello,\n\n` +
        `Your 30-day free trial is still waiting: full Back Office and a live directory listing for 30 days, then ${rent} if you stay — cancel anytime during the trial and you will not be charged. ` +
        `If you cancel or let it end, your name, role, languages and service area stay visible as a free listing — nothing else.\n\n` +
        `Start here: ${SITE_URL}/app/login\n\n` +
        `${PRO_SIGN_OFF}\n\n${PRO_STOP_LINE}`,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Data surface (injectable — the smoke drives it with fakes)
// ---------------------------------------------------------------------------

export interface ClientLeadRow {
  id: string;
  fullName: string;
  email: string | null;
  preferredLanguage: string;
  serviceRequested: ServiceRequested;
  pipelineStage: string;
  notes: string;
  createdAt: string;
}

export interface ProTargetRow {
  profileId: string;
  accountId: string;
  role: string;
  email: string | null;
  subscriptionStatus: string;
  createdAt: string;
}

export interface NurtureData {
  listClientLeads(): Promise<ClientLeadRow[]>;
  listProfessionalTargets(): Promise<ProTargetRow[]>;
  /** Steps already recorded as sent, per entity id. */
  sentSteps(entityIds: string[]): Promise<Map<string, Set<number>>>;
  recordStep(input: {
    entityType: "preparer_leads" | "professional_profiles";
    entityId: string;
    actorId: string | null;
    track: "client" | "professional";
    step: number;
    kind: string;
  }): Promise<boolean>;
}

/** The opt-in lives in the lead's notes (the /api/leads route
 *  writes it there — preparer_leads has no opt-in column yet).
 *  Same parse the owner panels use. */
export function leadNurtureOptedIn(notes: string): boolean {
  return notes.includes("Nurture emails: OPTED IN");
}

/** The capture source page, parsed from the notes (same parse as
 *  /api/owner-panels). */
export function leadSourcePage(notes: string): string | null {
  const m = /Source page:\s*([^.]+)\./.exec(notes);
  return m && m[1].trim() ? m[1].trim() : null;
}

export function createSupabaseNurtureData(admin: SupabaseClient): NurtureData {
  return {
    async listClientLeads() {
      const { data } = await admin
        .from("preparer_leads")
        .select(
          "id, full_name, email, preferred_language, service_interested, pipeline_stage, notes, created_at",
        )
        .order("created_at", { ascending: true })
        .limit(500);
      return (data ?? []).map((r) => {
        const row = r as Record<string, unknown>;
        return {
          id: String(row.id),
          fullName: typeof row.full_name === "string" ? row.full_name : "",
          email: typeof row.email === "string" ? row.email : null,
          preferredLanguage:
            typeof row.preferred_language === "string" ? row.preferred_language : "en",
          serviceRequested: (typeof row.service_interested === "string"
            ? row.service_interested
            : "other") as ServiceRequested,
          pipelineStage:
            typeof row.pipeline_stage === "string" ? row.pipeline_stage : "new_lead",
          notes: typeof row.notes === "string" ? row.notes : "",
          createdAt: typeof row.created_at === "string" ? row.created_at : "",
        };
      });
    },
    async listProfessionalTargets() {
      const { data: profiles } = await admin
        .from("professional_profiles")
        .select("id, account_id, role, subscription_status, created_at")
        .order("created_at", { ascending: true })
        .limit(500);
      const rows = (profiles ?? []) as Record<string, unknown>[];
      if (rows.length === 0) return [];
      const accountIds = rows.map((r) => String(r.account_id));
      const { data: accounts } = await admin
        .from("accounts")
        .select("id, email")
        .in("id", accountIds);
      const emailById = new Map<string, string>();
      for (const a of (accounts ?? []) as Record<string, unknown>[]) {
        if (typeof a.email === "string") emailById.set(String(a.id), a.email);
      }
      return rows.map((r) => ({
        profileId: String(r.id),
        accountId: String(r.account_id),
        role: typeof r.role === "string" ? r.role : "",
        email: emailById.get(String(r.account_id)) ?? null,
        subscriptionStatus:
          typeof r.subscription_status === "string" ? r.subscription_status : "none",
        createdAt: typeof r.created_at === "string" ? r.created_at : "",
      }));
    },
    async sentSteps(entityIds) {
      const out = new Map<string, Set<number>>();
      if (entityIds.length === 0) return out;
      const { data } = await admin
        .from("audit_log")
        .select("entity_id, detail")
        .eq("action", "nurture_step_sent")
        .in("entity_id", entityIds)
        .limit(5000);
      for (const r of (data ?? []) as Record<string, unknown>[]) {
        const detail = (r.detail ?? {}) as Record<string, unknown>;
        const step = typeof detail.step === "number" ? detail.step : null;
        if (step === null) continue;
        const id = String(r.entity_id);
        const set = out.get(id) ?? new Set<number>();
        set.add(step);
        out.set(id, set);
      }
      return out;
    },
    async recordStep(input) {
      return writeAuditLog(admin, {
        actorId: input.actorId,
        action: "nurture_step_sent",
        entityType: input.entityType,
        entityId: input.entityId,
        detail: { track: input.track, step: input.step, kind: input.kind },
      });
    },
  };
}

// ---------------------------------------------------------------------------
// The dispatcher
// ---------------------------------------------------------------------------

export interface NurtureDispatchDeps {
  sendEmail: (args: SendEmailArgs) => Promise<EmailSendResult>;
  gateDeps: NurtureGateDeps;
  optOutStore: OptOutStore | null;
  data: NurtureData | null;
}

export interface NurtureDispatchResult {
  armed: boolean;
  gateReasons: string[];
  checked: number;
  sent: number;
  skippedStopped: number;
  skippedNotDue: number;
  skippedAlreadySent: number;
  suppressed: number;
  heldTranslation: number;
  errors: string[];
}

function daysBetween(fromIso: string, now: Date): number {
  const from = new Date(fromIso).getTime();
  if (Number.isNaN(from)) return -1;
  return Math.floor((now.getTime() - from) / 86_400_000);
}

/**
 * Run one nurture dispatch pass. When the switch is OFF this
 * sends NOTHING and reports why. When armed, it walks both
 * tracks, sends every step that is due, unsent, unsuppressed and
 * unstopped, records each send, and reports honest counts.
 * Never throws.
 */
export async function runNurtureDispatch(
  admin: SupabaseClient,
  deps?: Partial<NurtureDispatchDeps>,
  now: Date = new Date(),
): Promise<NurtureDispatchResult> {
  const full: NurtureDispatchDeps = {
    sendEmail: deps?.sendEmail ?? sesSendEmail,
    gateDeps: deps?.gateDeps ?? {
      isEmailConfigured: sesIsConfigured,
      probeOptOutStorage: () => probeEmailOptOutStorage(admin),
    },
    optOutStore:
      deps?.optOutStore !== undefined
        ? deps.optOutStore
        : createSupabaseOptOutStore(admin),
    data: deps?.data !== undefined ? deps.data : createSupabaseNurtureData(admin),
  };

  const result: NurtureDispatchResult = {
    armed: false,
    gateReasons: [],
    checked: 0,
    sent: 0,
    skippedStopped: 0,
    skippedNotDue: 0,
    skippedAlreadySent: 0,
    suppressed: 0,
    heldTranslation: 0,
    errors: [],
  };

  const gate = await evaluateNurtureSendingGate(full.gateDeps);
  result.armed = gate.armed;
  result.gateReasons = gate.reasons;
  if (!gate.armed) return result;
  if (full.data === null || full.optOutStore === null) {
    result.errors.push("Dispatch data or suppression store unavailable — nothing sent.");
    return result;
  }
  const data = full.data;
  const store = full.optOutStore;

  // ---- Client track -------------------------------------------------
  const leads = await data.listClientLeads();
  const alreadyClient = await data.sentSteps(leads.map((l) => l.id));
  for (const lead of leads) {
    result.checked += 1;
    if ((CLIENT_STOP_STAGES as readonly string[]).includes(lead.pipelineStage)) {
      result.skippedStopped += 1;
      continue;
    }
    if (!leadNurtureOptedIn(lead.notes)) {
      result.skippedStopped += 1;
      continue;
    }
    const email = normalizeEmail(lead.email);
    if (email === null) {
      result.skippedStopped += 1;
      continue;
    }
    const nurtureLead: NurtureLead = {
      fullName: lead.fullName,
      preferredLanguage: lead.preferredLanguage,
      serviceRequested: lead.serviceRequested,
      formCode: formCodeFromSourcePage(leadSourcePage(lead.notes)),
      nurtureOptIn: true,
      email,
    };
    // Suppression is applied by the drafting path itself: an
    // opted-out address — or a failed opt-out check — yields an
    // empty, suppressed sequence and nothing sends.
    const sequence = await buildSuppressedLeadNurtureSequence(nurtureLead, store);
    if (sequence.suppressed) {
      result.suppressed += 1;
      continue;
    }
    const sentSet = alreadyClient.get(lead.id) ?? new Set<number>();
    const ageDays = daysBetween(lead.createdAt, now);
    for (const draft of sequence.emails) {
      if (sentSet.has(draft.step)) {
        result.skippedAlreadySent += 1;
        continue;
      }
      if (ageDays < CLIENT_NURTURE_DAY_OFFSETS[draft.kind]) {
        result.skippedNotDue += 1;
        continue;
      }
      if (draft.sendNote !== null) {
        // The drafting module's language law: a step that needs a
        // human translation is HELD, never machine-sent.
        result.heldTranslation += 1;
        continue;
      }
      const sendResult = await full.sendEmail({
        to: email,
        subject: draft.subject,
        text: draft.body,
      });
      if (!sendResult.ok) {
        result.errors.push(`client step ${draft.step}: ${sendResult.code}`);
        continue;
      }
      await data.recordStep({
        entityType: "preparer_leads",
        entityId: lead.id,
        actorId: null,
        track: "client",
        step: draft.step,
        kind: draft.kind,
      });
      result.sent += 1;
    }
  }

  // ---- Professional track -------------------------------------------
  const pros = await data.listProfessionalTargets();
  const alreadyPro = await data.sentSteps(pros.map((p) => p.profileId));
  for (const pro of pros) {
    result.checked += 1;
    if (
      (PRO_STOP_SUBSCRIPTION_STATUSES as readonly string[]).includes(
        pro.subscriptionStatus,
      )
    ) {
      result.skippedStopped += 1;
      continue;
    }
    const email = normalizeEmail(pro.email);
    if (email === null) {
      result.skippedStopped += 1;
      continue;
    }
    const lookup = await store.lookup([email]);
    if (!lookup.ok) {
      result.suppressed += 1;
      continue;
    }
    if (lookup.optedOut.has(email)) {
      result.suppressed += 1;
      continue;
    }
    const sentSet = alreadyPro.get(pro.profileId) ?? new Set<number>();
    const ageDays = daysBetween(pro.createdAt, now);
    for (let i = 0; i < PRO_NURTURE_DAY_OFFSETS.length; i += 1) {
      const step = i + 1;
      if (sentSet.has(step)) {
        result.skippedAlreadySent += 1;
        continue;
      }
      if (ageDays < PRO_NURTURE_DAY_OFFSETS[i]) {
        result.skippedNotDue += 1;
        continue;
      }
      const copy = buildProfessionalNurtureStep(pro.role, step);
      if (copy === null) continue;
      const sendResult = await full.sendEmail({
        to: email,
        subject: copy.subject,
        text: copy.body,
      });
      if (!sendResult.ok) {
        result.errors.push(`professional step ${step}: ${sendResult.code}`);
        continue;
      }
      await data.recordStep({
        entityType: "professional_profiles",
        entityId: pro.profileId,
        actorId: null,
        track: "professional",
        step,
        kind: "pro_followup",
      });
      result.sent += 1;
    }
  }

  return result;
}
