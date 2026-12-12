import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  createSupabaseVaSettingsStore,
  vaAutomationEnabled,
} from "@/lib/virtualAssistant";
import {
  PORTAL_URL,
  stageKeyForNumber,
  type NotificationStageKey,
} from "@/lib/notificationTemplates";
import {
  CASE_STATUSES,
  buildStatusEmailBody,
  buildStatusSubject,
  containsSensitiveIdentifier,
  firstNameOf,
  insertCaseThreadMessage,
  lifecycleStageForCaseStatus,
  recordEmailSend,
  resolveStatusPair,
  resolveStatusSource,
  statusNotificationGate,
  statusSourceColumn,
  type Agency,
  type CaseStatusEnum,
  type CaseStatusSyncResponse,
  type ChannelDelivery,
  type DeliveryStatus,
  type StatusSource,
} from "@/lib/caseStatusSync";
import {
  CASE_STATUS_LABELS,
  dispatchWhatsAppCaseUpdate,
  maskReceiptNumber,
} from "@/lib/whatsappCaseUpdates";
import type { Stage5SubStage } from "@/lib/lifecycle";

// POST /api/case-status — Case-status sync (founder brief, Nov 28 2026).
// The professional enters a case status ONCE; this route writes it to
// the case + case_lifecycle + notification_logs tables, links it to the
// client account (cases.client_id) so it appears in the client portal,
// and sends it to the client automatically (SES email + in-app thread).
//
// HARDENED Dec 3, 2026 (USCIS sandbox build) — the old route took
// `changedBy` (the professional's account id) from the REQUEST BODY
// with no Bearer verification, the same class of flaw as the
// BYO-messaging auth defect fixed Dec 3, 2026. Now:
//   * The caller is Bearer-verified FIRST (resolveDiyCaller). No
//     token → 401. A `changedBy` in the body is IGNORED — the verified
//     caller id is the sender, always.
//   * Participation is enforced in code (myCasesScope): the caller
//     must be the case's assigned provider, or an admin/founder. A
//     client or a stranger gets the same "Case not found" as a missing
//     case. The in-app copy is always stored now (a verified sender
//     always exists).
//   * The saved status carries a source label (statusSource):
//     manual_entry (default), uscis_sandbox (saved from a Sandbox
//     check), uscis_production (only with USCIS_ENV=production).
//     The label is validated against USCIS_ENV and stored on
//     case_watch (migration 0043); until 0043 runs, the receipt
//     upsert retries without the new columns and warns honestly.
//
// WRITES (existing columns only — migrations 0001–0020, no 0021 needed):
//   * cases.status (0001 case_status enum)
//   * case_lifecycle (0010): old current row flipped to false, new row
//   * case_watch (0001) + case_agency_numbers (0009) when a receipt
//     number is given — the receipt + status carry a SOURCE label
//     (statusSource): manual entry by default, uscis_sandbox when the
//     professional saved a Sandbox check, uscis_production only once
//     production access exists. Manual and sandbox data are NEVER
//     presented as a live USCIS lookup.
//   * messages + message_sends (0001/0014): in-app copy, portal_chat
//   * notification_logs (0010): EMAIL channel only — its CHECK allows
//     only sms/whatsapp/email and status sent/failed/not_configured, so
//     the in-app copy is recorded in message_sends, never here
//   * audit_log (0001): fallback record of the sync
//
// DELIVERY (per channel, honest — never claimed when not sent):
//   * SES not configured → email "not_configured", in-app copy still
//     lands. Supabase not configured → 501, nothing stored, nothing sent.
//   * No DOB / A-Number / SSN / passport number in subjects or logs:
//     the subject is built from the form label only, and payloads
//     containing an A-Number / SSN pattern (or an explicit aNumber /
//     ssn / dateOfBirth / passportNumber field) are rejected with 400.
//   * The professional's free-text status is never used to infer a
//     case status — no AI decides relief / eligibility / evidence
//     strength / safe-to-leave. Explicit caseStatus wins; otherwise the
//     lifecycle-stage mapping applies.
const SENSITIVE_FIELDS = ["aNumber", "a_number", "alienRegistrationNumber", "ssn", "dateOfBirth", "dob", "passportNumber", "passport_number"];

function bad(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

// Service-role DB client (server-only). EVERY database access in
// this route — reads AND writes — runs through it.
//
// WHY (Dec 3, 2026, case-status SAVE fix — the USCIS sandbox build
// claimed "reads/writes moved to the service-role client", but only
// the case + role reads had moved; the writes stayed on the anon
// client, and the comment below used to say so): getSupabase() is
// an ANON client with NO session in a server route, so auth.uid()
// is NULL and public.current_account_id() is NULL, and every RLS
// policy keyed on it fails. INSERTs fail hard with "new row
// violates row-level security policy" (case_watch, messages,
// case_lifecycle, case_agency_numbers, notification_logs — all five
// failed live Dec 3, 2026). UPDATEs are worse: an UPDATE that
// matches zero rows under RLS returns SUCCESS with no error, so
// the route reported "case yes" while the cases row was untouched.
// The client accounts read failed the same way (accounts_select_own
// needs id = current_account_id()), so the route reported "No email
// address on file" for a client whose email IS in accounts.email.
// The fix is the real /api/dashboard-email pattern (service client
// for everything) with participation enforced in CODE first
// (resolveDiyCaller + myCasesScope, below) — the service key
// bypasses RLS, so the code gate is what stops a stranger writing
// to a case they do not participate in.
function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(req: Request) {
  // Bearer verification FIRST — a changedBy in the body is never
  // trusted (see header). No token → 401; no account → 403.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  // The verified caller id is the sender, always. A changedBy in the
  // body is ignored (kept out of the code entirely, not just validated).
  const changedBy = caller.accountId;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad("Invalid JSON body.");
  }

  // Sensitive identifiers are never accepted, sent, or logged.
  for (const f of SENSITIVE_FIELDS) {
    if (body[f] !== undefined) {
      return bad(
        `Field "${f}" must never be sent to this endpoint. Remove it and retry — DOB, A-Numbers, SSNs and passport numbers are never put in subjects or logs.`
      );
    }
  }
  const caseId = typeof body.caseId === "string" ? body.caseId : "";
  const statusText = typeof body.statusText === "string" ? body.statusText : "";
  if (!caseId) return bad("caseId is required.");
  if (!statusText.trim()) return bad("statusText is required — write the update in plain English.");
  if (statusText.length > 2000) return bad("statusText is too long — keep it under 2000 characters.");
  if (containsSensitiveIdentifier(statusText)) {
    return bad(
      "statusText contains an A-Number or SSN pattern. Remove it and retry — those identifiers are never sent in messages or stored in logs."
    );
  }
  const lifecycleStage =
    typeof body.lifecycleStage === "number" ? body.lifecycleStage : undefined;
  if (lifecycleStage !== undefined && (lifecycleStage < 1 || lifecycleStage > 6)) {
    return bad("lifecycleStage must be 1–6.");
  }
  const stage5SubStage =
    body.stage5SubStage === "5A" || body.stage5SubStage === "5B"
      ? (body.stage5SubStage as Stage5SubStage)
      : null;
  if (stage5SubStage && lifecycleStage !== 5) {
    return bad("stage5SubStage 5A/5B is only meaningful at lifecycle stage 5.");
  }
  const caseStatus =
    typeof body.caseStatus === "string" &&
    (CASE_STATUSES as readonly string[]).includes(body.caseStatus)
      ? (body.caseStatus as CaseStatusEnum)
      : undefined;
  if (typeof body.caseStatus === "string" && !caseStatus) {
    return bad(`Unknown caseStatus "${body.caseStatus}" — must be one of: ${CASE_STATUSES.join(", ")}.`);
  }
  const receiptNumber =
    typeof body.receiptNumber === "string" && body.receiptNumber.trim()
      ? body.receiptNumber.trim()
      : undefined;
  if (receiptNumber && receiptNumber.length > 32) {
    return bad("receiptNumber is too long — 32 characters max.");
  }
  if (receiptNumber && containsSensitiveIdentifier(receiptNumber)) {
    return bad("receiptNumber looks like an A-Number or SSN, not a receipt number. Remove it and retry.");
  }
  const agency =
    typeof body.agency === "string" &&
    ["USCIS", "NVC", "EOIR", "DOL"].includes(body.agency)
      ? (body.agency as Agency)
      : ("USCIS" as Agency);
  const formCode = typeof body.formCode === "string" ? body.formCode : undefined;
  // Source label for the saved status — validated against USCIS_ENV
  // (a sandbox label needs sandbox env, a production label needs
  // production env). Default: manual entry.
  const sourceResult = resolveStatusSource(
    body.statusSource,
    process.env.USCIS_ENV
  );
  if (!sourceResult.ok) return bad(sourceResult.error);
  const statusSource: StatusSource = sourceResult.source;

  const { caseStatus: resolvedStatus, lifecycleStage: resolvedStage } =
    resolveStatusPair({ lifecycleStage, caseStatus });
  const warnings: string[] = [];
  if (!resolvedStatus && !resolvedStage) {
    warnings.push(
      "No stage or case status was given, so the case status was left unchanged — only the message was sent."
    );
  }

  // Service-role client for EVERYTHING below (see header): the
  // anon client with no session sees zero rows under RLS and cannot
  // write at all. resolveDiyCaller already requires the service
  // key, so this is defensive only — a missing key is a 501, never
  // a silent no-op write.
  const admin = serviceClient();
  if (!admin) {
    const deliveries: ChannelDelivery[] = [
      { channel: "portal_chat", status: "not_configured", detail: "Portal Chat not configured — the server database key is not set, so the update cannot be stored or shown in the client portal. Nothing was sent." },
      { channel: "email", status: "not_configured", detail: "Email not configured — the server database key is not set, so the client could not be loaded. Nothing was sent." },
    ];
    return NextResponse.json(
      {
        ok: false,
        caseId,
        clientId: null,
        caseStatus: resolvedStatus,
        lifecycleStage: resolvedStage,
        stage5SubStage,
        statusSource,
        deliveries,
        stored: { caseUpdated: false, lifecycleRow: false, receiptRecorded: false, inAppMessage: false, emailLog: false },
        warnings,
        error: "Case-status sync not configured — the server database key (SUPABASE_SERVICE_ROLE_KEY) is not set. Nothing was stored and nothing was sent.",
      } satisfies CaseStatusSyncResponse,
      { status: 501 }
    );
  }

  // Load the case — this is what links the update to the client
  // account, and what the participation decision reads. A missing
  // case, a client, or a stranger all get the same "Case not found"
  // (never a leak that the case exists).
  const caseReader = admin;
  const { data: caseRow, error: caseError } = await caseReader
    .from("cases")
    .select("id, client_id, forms, status, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json(
      { ok: false, error: "Case not found." },
      { status: 404 }
    );
  }
  const assignedProviderId = (caseRow as { assigned_provider_id?: string | null })
    .assigned_provider_id ?? null;
  const { data: accountRow } = await caseReader
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const callerRole = ((accountRow as { role?: string } | null)?.role ?? "") as string;
  const scope = myCasesScope(callerRole);
  const isAssigned =
    assignedProviderId !== null && assignedProviderId === caller.accountId;
  const allowedToPost =
    scope.kind === "admin" || (scope.kind === "provider" && isAssigned);
  if (!allowedToPost) {
    return NextResponse.json(
      { ok: false, error: "Case not found." },
      { status: 404 }
    );
  }
  const clientId = caseRow.client_id as string;
  const forms = (caseRow.forms as string[] | null) ?? [];
  const formLabel = formCode ?? forms[0] ?? "Immigration with NIPTEI";

  // Load the client account for the email + greeting (first name only).
  // Service client: the anon read matched zero rows under RLS
  // (accounts_select_own needs id = current_account_id()), which is
  // why the route used to report "No email address on file" for a
  // client whose email IS in accounts.email.
  const { data: client } = await admin
    .from("accounts")
    .select("full_name, email, preferred_language, notification_preference")
    .eq("id", clientId)
    .single();
  const clientFirstName = client?.full_name ? firstNameOf(client.full_name as string) : "";
  const clientEmail = (client?.email as string | undefined) ?? undefined;
  const clientPreference = (client?.notification_preference as string | undefined) ?? "all";
  const emailAllowed = clientPreference === "email" || clientPreference === "all";
  const language = (client?.preferred_language as string | undefined) ?? "en";

  const stored = {
    caseUpdated: false,
    lifecycleRow: false,
    receiptRecorded: false,
    inAppMessage: false,
    emailLog: false,
  };
  // Core-write failures: any entry here means the save did NOT
  // fully persist, so the route answers ok:false + 500 (never a
  // "Saved" claim). Email send failures are NOT core — a stored
  // update with a failed email is still saved, and the delivery
  // list says so honestly.
  const coreErrors: string[] = [];
  const deliveries: ChannelDelivery[] = [];

  // (i) cases.status — explicit status wins, else the stage mapping.
  // VERIFIED, not assumed: an UPDATE that matches zero rows under
  // RLS returns success with no error, so "no error" used to mean
  // "updated" while the row was untouched. The update selects the
  // row back and the flag is set only when the returned status is
  // the new one.
  const nextStatus = resolvedStatus ?? (caseRow.status as CaseStatusEnum);
  if (resolvedStatus) {
    const { data: updatedRows, error } = await admin
      .from("cases")
      .update({ status: resolvedStatus })
      .eq("id", caseId)
      .select("id,status");
    const updatedRow = (updatedRows as { id: string; status: string }[] | null)?.[0];
    if (error) {
      const msg = `Case status could not be updated: ${error.message}`;
      warnings.push(msg);
      coreErrors.push(msg);
    } else if (!updatedRow || updatedRow.status !== resolvedStatus) {
      const msg = "Case status could not be updated — the case row was not changed.";
      warnings.push(msg);
      coreErrors.push(msg);
    } else stored.caseUpdated = true;
  }

  // (i) case_lifecycle — flip the old current row, insert the new one.
  const stageForLifecycle =
    resolvedStage ?? lifecycleStageForCaseStatus(nextStatus);
  const { error: flipError } = await admin
    .from("case_lifecycle")
    .update({ is_current: false })
    .eq("case_id", caseId)
    .eq("is_current", true);
  if (flipError) warnings.push(`Previous lifecycle row could not be closed: ${flipError.message}`);
  const { data: lifecycleRow, error: lifecycleError } = await admin
    .from("case_lifecycle")
    .insert({
      case_id: caseId,
      stage: stageForLifecycle,
      sub_stage: stageForLifecycle === 5 ? stage5SubStage : null,
      stage_changed_by: changedBy ?? null,
    })
    .select("id")
    .single();
  if (lifecycleError || !lifecycleRow?.id) {
    const msg = `Lifecycle history could not be written: ${lifecycleError?.message ?? "insert returned no row"}`;
    warnings.push(msg);
    coreErrors.push(msg);
  } else stored.lifecycleRow = true;

  // (i) Receipt number — the SOURCE label travels with it: manual
  // entry, or a sandbox / production check the professional chose to
  // save (case_watch.uscis_status_source + uscis_checked_at,
  // migration 0043). Until 0043 runs, the upsert retries without the
  // new columns instead of 500ing the whole sync — and says so in a
  // warning, so a sandbox-checked status is never silently stored
  // without its label.
  if (receiptNumber) {
    const watchBase = {
      case_id: caseId,
      client_id: clientId,
      receipt_number: receiptNumber,
      form_code: formLabel,
      uscis_status: statusText.slice(0, 500),
      uscis_status_at: new Date().toISOString(),
    };
    const watchWithSource = {
      ...watchBase,
      uscis_status_source: statusSourceColumn(statusSource),
      uscis_checked_at:
        statusSource === "manual_entry" ? null : new Date().toISOString(),
    };
    // The upsert is VERIFIED by the row it returns: an upsert that
    // violates RLS errors, but a silent no-op would not — the flag
    // is set only when a row comes back.
    const firstTry = await admin
      .from("case_watch")
      .upsert(watchWithSource, { onConflict: "case_id,receipt_number" })
      .select("id");
    let watchRows: { id: string }[] | null =
      (firstTry.data as { id: string }[] | null) ?? null;
    let watchError = firstTry.error;
    if (
      watchError &&
      (watchError.message.includes("uscis_status_source") ||
        watchError.message.includes("uscis_checked_at"))
    ) {
      warnings.push(
        "Status source could not be saved — migration 0043 has not run yet. The status itself was saved; run 0043 so sandbox-checked statuses keep their label."
      );
      const retry = await admin
        .from("case_watch")
        .upsert(watchBase, { onConflict: "case_id,receipt_number" })
        .select("id");
      watchError = retry.error;
      watchRows = (retry.data as { id: string }[] | null) ?? null;
    }
    if (watchError) {
      const msg = `Receipt could not be saved to case_watch: ${watchError.message}`;
      warnings.push(msg);
      coreErrors.push(msg);
    } else if (!watchRows || watchRows.length === 0) {
      const msg = "Receipt could not be saved to case_watch — no row was written.";
      warnings.push(msg);
      coreErrors.push(msg);
    } else stored.receiptRecorded = true;
    const { data: existing } = await admin
      .from("case_agency_numbers")
      .select("id")
      .eq("case_id", caseId)
      .eq("agency", agency)
      .eq("case_number", receiptNumber)
      .limit(1);
    if (existing && existing.length > 0) {
      const { data: agencyUpdated, error: agencyUpdateError } = await admin
        .from("case_agency_numbers")
        .update({ agency_status: statusText.slice(0, 500) })
        .eq("id", (existing[0] as { id: string }).id)
        .select("id");
      if (agencyUpdateError || !agencyUpdated || agencyUpdated.length === 0) {
        warnings.push(
          `Receipt could not be saved to case_agency_numbers: ${agencyUpdateError?.message ?? "no row was changed"}`
        );
      }
    } else {
      const { data: agencyRow, error: agencyError } = await admin
        .from("case_agency_numbers")
        .insert({
          case_id: caseId,
          agency,
          form_or_stage: formLabel,
          case_number: receiptNumber,
          agency_status: statusText.slice(0, 500),
        })
        .select("id")
        .single();
      if (agencyError || !agencyRow?.id) {
        warnings.push(
          `Receipt could not be saved to case_agency_numbers: ${agencyError?.message ?? "insert returned no row"}`
        );
      }
    }
  }

  // (iii) In-app copy — always attempted: the sender is the VERIFIED
  // caller id, so the messages table always has a real sender now
  // (the old "no changedBy given" branch is gone with the hardening).
  const actorRole =
    callerRole === "attorney"
      ? ("attorney" as const)
      : callerRole === "nonprofit"
        ? ("nonprofit" as const)
        : scope.kind === "admin"
          ? ("admin" as const)
          : ("preparer" as const);
  const emailBody = buildStatusEmailBody({
    firstName: clientFirstName,
    formLabel,
    statusText,
    receiptNumber,
    statusSource,
  });
  const emailSubject = buildStatusSubject(formLabel);
  let messageId: string | null = null;
  const inApp = await insertCaseThreadMessage(admin, {
    caseId,
    senderId: changedBy,
    senderRole: actorRole,
    recipientId: clientId,
    recipientRole: "client",
    body: emailBody,
    language,
  });
  messageId = inApp.messageId;
  if (inApp.ok) {
    stored.inAppMessage = true;
    deliveries.push({ channel: "portal_chat", status: "sent", detail: "Update is in the client's portal thread." });
  } else {
    const msg = `In-app message could not be stored: ${inApp.error ?? "unknown error"}`;
    deliveries.push({ channel: "portal_chat", status: "failed", detail: msg });
    warnings.push(msg);
    coreErrors.push(msg);
  }
  if (inApp.error && inApp.ok) warnings.push(inApp.error);

  // (iii) Email via SES — honours the client's notification preference.
  // STREAM B GATE (Dec 3, 2026): no notification is ever sent for a
  // change that did not persist. If any core write above failed
  // (case status, lifecycle row, receipt, in-app message), the email
  // is skipped here — even though the route will still answer
  // ok:false + 500 below — and the delivery list says why.
  const gate = statusNotificationGate(coreErrors);
  // VA pause gate (Office Assistant, automation
  // "case_status_notice"): the founder can pause the EMAIL leg of
  // status notices. The in-app thread copy above always lands —
  // only the email is held, and the delivery list says so. This
  // send is human-triggered (a person just moved the case), so an
  // unreadable settings store does not block it; only an explicit
  // pause does.
  const vaLoaded = await createSupabaseVaSettingsStore(admin).load();
  const vaStatusPaused =
    vaLoaded.ok && !vaAutomationEnabled(vaLoaded.settings, "case_status_notice");
  let emailStatus: DeliveryStatus = "not_configured";
  let emailDetail = "";
  let sesMessageId: string | null = null;
  // The notification_logs row records the attempt (email channel only).
  const notificationStage: NotificationStageKey | null =
    resolvedStage !== null && resolvedStage !== undefined
      ? stageKeyForNumber(resolvedStage)
      : null;
  if (!gate.send) {
    emailStatus = "failed";
    emailDetail = gate.detail;
    warnings.push(emailDetail);
  } else if (!clientEmail) {
    emailDetail = "No email address on file for the client. Nothing was sent.";
    warnings.push(emailDetail);
  } else if (!emailAllowed) {
    emailDetail = `Client chose ${clientPreference} notifications, so no email was sent. The in-app copy above is how they see this update.`;
  } else if (vaStatusPaused) {
    emailDetail = "The case status notice automation is paused by the office (Office Assistant settings), so no email was sent. The in-app copy above still landed.";
  } else if (!isEmailConfigured()) {
    emailDetail = "Email not configured — AWS SES is not connected. Nothing was sent by email; the in-app copy above still landed.";
  } else {
    const result = await sendEmail({ to: clientEmail, subject: emailSubject, text: emailBody });
    if (result.ok) {
      emailStatus = "sent";
      sesMessageId = result.messageId;
      emailDetail = "Email sent via AWS SES.";
    } else {
      emailStatus = "failed";
      emailDetail = result.error;
    }
  }
  deliveries.push({ channel: "email", status: emailStatus, detail: emailDetail });
  if (messageId) {
    // Per-channel delivery row for the email (message_sends, 0014).
    await recordEmailSend(admin, {
      messageId,
      status: emailStatus,
      providerMessageId: sesMessageId,
      errorMessage: emailStatus === "sent" ? null : emailDetail,
    });
  }
  // notification_logs (0010): email only, status sent/failed/not_configured.
  // VERIFIED by the returned row — this insert is part of the save:
  // the client portal's notification inbox reads these rows.
  const { data: logRow, error: logError } = await admin
    .from("notification_logs")
    .insert({
      case_id: caseId,
      recipient_account_id: clientId,
      channel: "email",
      stage_key: notificationStage ?? "case_status_update",
      language,
      status: emailStatus,
      sent_at: emailStatus === "sent" ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (!logError && logRow?.id) stored.emailLog = true;
  else {
    const msg = `Email delivery could not be logged to notification_logs: ${logError?.message ?? "insert returned no row"}`;
    warnings.push(msg);
    coreErrors.push(msg);
  }

  // (iv) WhatsApp case update — best-effort, NEVER fails the save.
  // Fires only when the case actually MOVED to a new status AND
  // the core writes above persisted (gate.send). The dispatcher
  // checks consent + preference + the provider's WhatsApp
  // connection itself, falls back to SMS/email honestly, and logs
  // to notification_logs; a dispatcher failure is a warning here,
  // never a core error, and the delivery list says which channel
  // actually carried the update (or why nothing went out).
  if (gate.send && nextStatus !== (caseRow.status as CaseStatusEnum)) {
    try {
      const wa = await dispatchWhatsAppCaseUpdate(admin, {
        caseId,
        event: "stage_moved",
        vars: {
          service: formLabel,
          stageLabel: CASE_STATUS_LABELS[nextStatus] ?? nextStatus,
          ...(receiptNumber
            ? { receiptLast4: maskReceiptNumber(receiptNumber) ?? undefined }
            : {}),
        },
      });
      const waChannel = wa.channel ?? "whatsapp";
      const waStatus: DeliveryStatus =
        wa.status === "sent" || wa.status === "queued"
          ? wa.status
          : wa.status === "delivered"
            ? "sent"
            : wa.status === "skipped"
              ? "not_configured"
              : "failed";
      deliveries.push({
        channel: waChannel,
        status: waStatus,
        detail:
          wa.channel && wa.channel !== "whatsapp"
            ? `WhatsApp update went by ${wa.channel} instead: ${wa.reason}`
            : wa.reason,
      });
      if (wa.status === "failed") {
        warnings.push(`WhatsApp update failed: ${wa.reason}`);
      }
    } catch (err) {
      const msg = `WhatsApp update could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`;
      warnings.push(msg);
      deliveries.push({
        channel: "whatsapp",
        status: "failed",
        detail: msg,
      });
    }
  }

  // (v) WhatsApp document-missing update — best-effort, NEVER fails
  // the save. Fires only when the case actually MOVED into
  // documents_pending AND the core writes persisted (gate.send) AND
  // at least one missing_document inbox item is on file for the
  // case (the count is the same inbox_items query /api/my-cases
  // counts — never invented). No missing item on file -> nothing
  // fires: a bare status move with no named missing document is
  // not a document-missing event. A case that is ALREADY
  // documents_pending and gets a new missing-document item does
  // NOT fire here — there is no "request a document" action in the
  // platform to hook; the preparer can fire it from the manual
  // dispatch route (/api/whatsapp-case-updates/dispatch).
  if (
    gate.send &&
    nextStatus === "documents_pending" &&
    nextStatus !== (caseRow.status as CaseStatusEnum)
  ) {
    try {
      const { count: missingCount } = await admin
        .from("inbox_items")
        .select("id", { count: "exact", head: true })
        .eq("case_id", caseId)
        .eq("type", "missing_document")
        .eq("status", "missing");
      if (typeof missingCount === "number" && missingCount > 0) {
        const waDoc = await dispatchWhatsAppCaseUpdate(admin, {
          caseId,
          event: "document_missing",
          vars: { service: formLabel, missingCount },
        });
        const waDocChannel = waDoc.channel ?? "whatsapp";
        const waDocStatus: DeliveryStatus =
          waDoc.status === "sent" || waDoc.status === "queued"
            ? waDoc.status
            : waDoc.status === "delivered"
              ? "sent"
              : waDoc.status === "skipped"
                ? "not_configured"
                : "failed";
        deliveries.push({
          channel: waDocChannel,
          status: waDocStatus,
          detail:
            waDoc.channel && waDoc.channel !== "whatsapp"
              ? `WhatsApp document update went by ${waDoc.channel} instead: ${waDoc.reason}`
              : waDoc.reason,
        });
        if (waDoc.status === "failed") {
          warnings.push(`WhatsApp document update failed: ${waDoc.reason}`);
        }
      }
    } catch (err) {
      const msg = `WhatsApp document update could not be attempted: ${err instanceof Error ? err.message : "unknown error"}`;
      warnings.push(msg);
      deliveries.push({
        channel: "whatsapp",
        status: "failed",
        detail: msg,
      });
    }
  }

  // Audit trail (best-effort; never contains identifiers — the payload
  // was already rejected above if it held an A-Number / SSN).
  try {
    await admin.from("audit_log").insert({
      actor_id: changedBy ?? null,
      actor_role: actorRole,
      action: "case_status_synced",
      entity_type: "case",
      entity_id: caseId,
      case_id: caseId,
      detail: {
        case_status: nextStatus,
        lifecycle_stage: stageForLifecycle,
        stage_5_sub_stage: stageForLifecycle === 5 ? stage5SubStage : null,
        form: formLabel,
        receipt_number_given: Boolean(receiptNumber),
        receipt_source: receiptNumber ? statusSource : null,
        email: emailStatus,
        portal_chat: deliveries.find((d) => d.channel === "portal_chat")?.status ?? "not_configured",
        portal_url: PORTAL_URL,
      },
    });
  } catch {
    // Audit logging is best-effort.
  }

  // HONEST RESPONSE (Dec 3, 2026, case-status SAVE fix): the returned
  // caseStatus / lifecycleStage are RE-READ from the database — the
  // persisted truth, never the intended values. And ok is false
  // with a 500 whenever a core write failed, so the panel can never
  // render "Saved" for a save that did not persist. Email send
  // failures are NOT core (a stored update with a failed email is
  // still saved); the delivery list says so honestly.
  const { data: persistedCase } = await admin
    .from("cases")
    .select("status")
    .eq("id", caseId)
    .maybeSingle();
  const persistedStatus =
    (persistedCase?.status as CaseStatusEnum | undefined) ?? null;
  const { data: persistedLifecycle } = await admin
    .from("case_lifecycle")
    .select("stage, sub_stage")
    .eq("case_id", caseId)
    .eq("is_current", true)
    .order("stage_changed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const persistedStage =
    persistedLifecycle && typeof persistedLifecycle.stage === "number"
      ? Number(persistedLifecycle.stage)
      : null;
  const persistedSubStage =
    persistedStage === 5
      ? ((persistedLifecycle?.sub_stage as Stage5SubStage | null) ?? null)
      : null;

  const coreFailed = coreErrors.length > 0;
  const sent = deliveries.some((d) => d.status === "sent");
  return NextResponse.json(
    {
      ok: !coreFailed,
      caseId,
      clientId,
      caseStatus: persistedStatus,
      lifecycleStage: persistedStage,
      stage5SubStage: persistedSubStage,
      statusSource,
      deliveries,
      stored,
      warnings,
      ...(coreFailed
        ? { error: coreErrors[0] }
        : sent
          ? {}
          : { error: "Nothing was delivered — see deliveries for the per-channel reason." }),
    } satisfies CaseStatusSyncResponse,
    { status: coreFailed ? 500 : 200 }
  );
}
