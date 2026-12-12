// Autopilot control + runner (back-office #6, Dec 12, 2026).
//
// The Missing-Document Autopilot graduates from dry-run to a real
// switch. decideAutopilotSend() (lib/missingDocAutopilot.ts) still
// makes every decision — this module only:
//   1. reads/writes the per-house switch (autopilot_settings,
//      migration 0067 — no row = OFF; missing table = OFF +
//      pending, never an error that looks like ON);
//   2. runs the decisions for houses whose switch is ON, sending
//      ONLY what the decision composed (the template logistics
//      class — a missing-document reminder in the client's
//      language), ONLY through the real senders (platform SES for
//      email; the house's own BYO provider for sms/whatsapp),
//      ONLY after the fail-closed suppression check for email,
//      and logs EVERY attempt in notification_logs.
//
// Hard gates that survive the graduation (do not weaken):
//  * Switch OFF (or unreadable) → the house is skipped entirely.
//  * Suppression storage unavailable (migration 0063 not run or
//    the lookup fails) → the email channel is treated as opted
//    out for that client. Fail-closed, per channel: sms/whatsapp
//    are governed by the client's stored preference + the
//    decision's own gates.
//  * SES not configured → the attempt is logged 'not_configured'
//    and nothing is claimed sent. Same for a house with no BYO
//    provider connected.
//  * A 'call-task' decision sends NOTHING — it is counted and
//    reported so a human sees it; the autopilot never escalates
//    itself into a call.
//
// Cadence note: notification_logs is per-case (it has no
// inbox-item column), so lastReminderSentAt / remindersSent are
// computed per CASE from the autopilot's own log rows. That is
// conservative — a case's second document can only be reminded
// LESS often than the per-slot ideal, never more.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchemaError } from "@/lib/apiErrors";
import { isFounderAccountId } from "@/lib/founder";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  createSupabaseOptOutStore,
  normalizeEmail,
  probeEmailOptOutStorage,
  type OptOutStorageProbe,
} from "@/lib/emailOptOut";
import {
  resolveSenderMessagingProvider,
  sendByoMessage,
} from "@/lib/byoMessaging";
import {
  autopilotLanguage,
  decideAutopilotSend,
  type AutopilotChannel,
  type AutopilotSendState,
} from "@/lib/missingDocAutopilot";
import type { NotificationPreference } from "@/lib/nudges";

type Row = Record<string, unknown>;
const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? (v as string) : null;

// ---------------------------------------------------------------------------
// The switch
// ---------------------------------------------------------------------------

export interface AutopilotSwitchState {
  enabled: boolean;
  /** Migration 0067 has not run — the switch cannot be stored yet. */
  pending: boolean;
}

export async function readAutopilotSwitch(
  admin: SupabaseClient,
  accountId: string
): Promise<AutopilotSwitchState> {
  const { data, error } = await admin
    .from("autopilot_settings")
    .select("enabled")
    .eq("account_id", accountId)
    .maybeSingle();
  if (error) {
    if (isMissingSchemaError(error)) return { enabled: false, pending: true };
    return { enabled: false, pending: false };
  }
  return { enabled: (data as Row | null)?.enabled === true, pending: false };
}

export async function setAutopilotSwitch(
  admin: SupabaseClient,
  accountId: string,
  enabled: boolean,
  updatedBy: string
): Promise<{ ok: boolean; pending: boolean; error?: string }> {
  const { error } = await admin.from("autopilot_settings").upsert(
    { account_id: accountId, enabled, updated_by: updatedBy, updated_at: new Date().toISOString() },
    { onConflict: "account_id" }
  );
  if (error) {
    if (isMissingSchemaError(error)) return { ok: false, pending: true };
    return { ok: false, pending: false, error: error.message };
  }
  return { ok: true, pending: false };
}

/** The gate states the switch surface must show next to the
 *  switch itself (the brief: the switch's state AND the 0063 gate
 *  are shown where the switch lives). */
export async function autopilotGateStates(
  admin: SupabaseClient,
  accountId: string
): Promise<{
  switch: AutopilotSwitchState;
  suppression: OptOutStorageProbe;
  emailConfigured: boolean;
}> {
  const [switchState, suppression] = await Promise.all([
    readAutopilotSwitch(admin, accountId),
    probeEmailOptOutStorage(admin),
  ]);
  return { switch: switchState, suppression, emailConfigured: isEmailConfigured() };
}

// ---------------------------------------------------------------------------
// The runner
// ---------------------------------------------------------------------------

export interface AutopilotRunResult {
  ran: boolean;
  pending: boolean;
  considered: number;
  sent: number;
  loggedNotConfigured: number;
  stopped: number;
  callTasksDue: number;
  housesOn: number;
  detail: string;
}

const SLOT_CAP = 300;

export async function runAutopilotReminders(
  admin: SupabaseClient,
  now: Date = new Date()
): Promise<AutopilotRunResult> {
  const result: AutopilotRunResult = {
    ran: false,
    pending: false,
    considered: 0,
    sent: 0,
    loggedNotConfigured: 0,
    stopped: 0,
    callTasksDue: 0,
    housesOn: 0,
    detail: "",
  };

  // Which houses are ON?
  const { data: settingsRows, error: settingsError } = await admin
    .from("autopilot_settings")
    .select("account_id, enabled")
    .eq("enabled", true);
  if (settingsError) {
    if (isMissingSchemaError(settingsError)) {
      result.pending = true;
      result.detail =
        "Migration 0067 (autopilot_settings) has not been run — every house reads OFF and nothing was sent.";
      return result;
    }
    result.detail = "The autopilot switches could not be read — nothing was sent.";
    return result;
  }
  const housesOn = new Set(
    ((settingsRows ?? []) as Row[]).map((r) => String(r.account_id))
  );
  result.housesOn = housesOn.size;
  if (housesOn.size === 0) {
    result.ran = true;
    result.detail = "No house has the autopilot switched on — nothing was sent.";
    return result;
  }

  // Open missing-document slots with a due date.
  const { data: itemRows } = await admin
    .from("inbox_items")
    .select("id, case_id, client_id, provider_id, title, due_at, status, requested_at")
    .eq("type", "missing_document")
    .eq("status", "missing")
    .not("due_at", "is", null)
    .order("requested_at", { ascending: true })
    .limit(SLOT_CAP);
  const items = (itemRows ?? []) as Row[];
  if (items.length === 0) {
    result.ran = true;
    result.detail = "No open missing-document requests with due dates — nothing was sent.";
    return result;
  }

  // Cases + clients for those slots.
  const caseIds = Array.from(new Set(items.map((i) => String(i.case_id))));
  const { data: caseRows } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id, forms, status")
    .in("id", caseIds);
  const caseById = new Map(((caseRows ?? []) as Row[]).map((c) => [String(c.id), c]));
  const clientIds = Array.from(new Set(items.map((i) => String(i.client_id))));
  const { data: clientRows } = await admin
    .from("accounts")
    .select("id, full_name, email, phone, preferred_language, notification_preference")
    .in("id", clientIds);
  const clientById = new Map(((clientRows ?? []) as Row[]).map((c) => [String(c.id), c]));

  // The autopilot's own send history (per case — see header).
  const { data: logRows } = await admin
    .from("notification_logs")
    .select("case_id, stage_key, status, created_at")
    .in("case_id", caseIds)
    .in("stage_key", ["autopilot_gentle", "autopilot_firmer"])
    .order("created_at", { ascending: false })
    .limit(2000);
  const historyByCase = new Map<string, { last: string | null; count: number }>();
  for (const raw of (logRows ?? []) as Row[]) {
    const cid = String(raw.case_id);
    const entry = historyByCase.get(cid) ?? { last: null, count: 0 };
    if ((raw as Row).status === "sent") {
      entry.count += 1;
      if (!entry.last) entry.last = str(raw.created_at);
    }
    historyByCase.set(cid, entry);
  }

  // Suppression: one lookup for every client email in scope.
  // Fail-closed per channel (see header).
  const optOutStore = createSupabaseOptOutStore(admin);
  const emails = Array.from(
    new Set(
      Array.from(clientById.values()).map((c) => str(c.email)).filter((e): e is string => Boolean(e))
    )
  );
  const lookup = await optOutStore.lookup(emails);
  const suppressionKnown = lookup.ok;
  const optedOutEmails = lookup.ok ? lookup.optedOut : new Set<string>();

  result.ran = true;
  for (const item of items) {
    const caseRow = caseById.get(String(item.case_id));
    if (!caseRow) continue;
    const houseId = str(caseRow.assigned_provider_id) ?? str(item.provider_id);
    if (!houseId || !housesOn.has(houseId)) continue;
    const client = clientById.get(String(item.client_id));
    if (!client) continue;
    result.considered += 1;

    const clientEmail = str(client.email);
    const normalizedClientEmail = clientEmail ? normalizeEmail(clientEmail) : null;
    const emailBlocked =
      !suppressionKnown ||
      (normalizedClientEmail ? optedOutEmails.has(normalizedClientEmail) : false);
    const preference = (str(client.notification_preference) ?? "all") as NotificationPreference;
    const history = historyByCase.get(String(item.case_id)) ?? { last: null, count: 0 };
    const forms = Array.isArray(caseRow.forms) ? (caseRow.forms as unknown[]) : [];

    const state: AutopilotSendState = {
      slot: {
        inboxItemId: String(item.id),
        caseId: String(item.case_id),
        plainName: str(item.title) ?? "Document",
        formCode: typeof forms[0] === "string" ? (forms[0] as string) : undefined,
        dueDate: str(item.due_at) ?? "",
        status: "missing",
        lastReminderSentAt: history.last,
        remindersSent: history.count,
      },
      client: {
        name: str(client.full_name) ?? "there",
        language: autopilotLanguage(str(client.preferred_language)),
        contact: {
          preferredChannel:
            preference === "sms" ? "sms" : preference === "in_app" ? "in_app" : "email",
          stoppedAll: false,
          optedOutChannels: emailBlocked ? ["email"] : [],
          email: clientEmail ?? undefined,
          phone: str(client.phone) ?? undefined,
          notificationPreference: preference,
        },
      },
      assignedProviderId: houseId,
      founderCase: isFounderAccountId(houseId),
      uploadToken: null,
    };

    const decision = decideAutopilotSend(state, now);
    if (decision.action === "stop") {
      result.stopped += 1;
      continue;
    }
    if (decision.action === "call-task") {
      result.callTasksDue += 1;
      continue;
    }

    // decision.action === "send" — the template logistics class
    // only, through the real sender for the decided channel.
    const channel: AutopilotChannel = decision.channel;
    const stageKey = `autopilot_${decision.stage}`;
    let status: "sent" | "failed" | "not_configured" = "not_configured";
    if (channel === "email") {
      if (!isEmailConfigured()) {
        status = "not_configured";
      } else if (!clientEmail) {
        status = "not_configured";
      } else {
        const sent = await sendEmail({
          to: clientEmail,
          subject: decision.message.subject,
          text: decision.message.body,
        });
        status = sent.ok ? "sent" : "failed";
      }
    } else {
      const resolved = await resolveSenderMessagingProvider(
        admin,
        houseId,
        channel === "whatsapp" ? "whatsapp" : "sms"
      );
      if (!resolved.ok) {
        status = "not_configured";
      } else {
        const sent = await sendByoMessage(
          resolved.provider,
          str(client.phone) ?? "",
          decision.message.body,
          resolved.creds
        );
        status = sent.ok ? "sent" : "failed";
      }
    }

    const { error: logError } = await admin.from("notification_logs").insert({
      case_id: String(item.case_id),
      recipient_account_id: String(item.client_id),
      channel,
      stage_key: stageKey,
      language: decision.message.language,
      status,
      sent_at: status === "sent" ? now.toISOString() : null,
    });
    if (status === "sent") result.sent += 1;
    else result.loggedNotConfigured += status === "not_configured" ? 1 : 0;
    if (logError) {
      // The send state is real either way; a failed LOG write is
      // counted in the detail, never hidden.
      result.detail += ` Log write failed for one ${stageKey} attempt (${logError.message}).`;
    }
  }

  if (!result.detail) {
    result.detail = `Considered ${result.considered} open request(s) across ${result.housesOn} house(s) with the switch on: ${result.sent} sent, ${result.stopped} stopped by the decision gates, ${result.callTasksDue} due a human call instead.`;
  }
  return result;
}
