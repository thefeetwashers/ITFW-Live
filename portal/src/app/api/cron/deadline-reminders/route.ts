// GET /api/cron/deadline-reminders — Daily due-soon digest email
// (Stream B, Dec 3, 2026).
//
// Vercel Cron calls this once a day (see portal/vercel.json — one
// daily job, within the Vercel Hobby limit of 2 cron jobs). It is
// FAIL-CLOSED (src/lib/cronAuth.ts):
//   * CRON_SECRET not set → 501, nothing runs, nothing is sent.
//   * No / wrong Bearer token → 401, nothing runs.
//   * Right token → it runs.
//
// WhatsApp case updates (Stream 1, Dec 3, 2026): the same due
// items ALSO fire a WhatsApp update per case, best-effort, AFTER
// the digest loop, so WhatsApp can never block or break the
// digest. RFE deadlines within 7 days or overdue ->
// deadline_soon / deadline_overdue; renewal-ladder rungs within
// 7 days or overdue -> the same two events; biometrics appointments
// within 7 days or missed -> appointment_reminder; generic
// appointments (0001, phone / video / in-person) within 7 days or
// missed -> appointment_reminder as well.
// The dispatcher (src/lib/whatsappCaseUpdates.ts) checks explicit
// per-case WhatsApp consent + text preference itself, dedupes per
// (case, event, channel, day), and falls back to SMS, then SES
// email, honestly labelled — a client who never opted in gets
// nothing extra here. Counts are reported in the response
// (whatsappSent / whatsappFallback / whatsappSkipped /
// whatsappFailed); a dispatcher throw counts as failed, never
// as a 500 for the whole cron.
//
// What it sends — ONE digest email per client, only for items that
// are actually due, derived the same way as /today (renewal ladder
// rungs from src/lib/renewalReminders.ts, open RFE deadlines within
// 7 days or overdue, biometrics appointments within 7 days or
// missed). A client with nothing due gets nothing. A client already
// sent a digest today (notification_logs, stage_key
// "deadline_reminder_digest", created today) is skipped — the digest
// goes out at most once a day per client, never in a loop.
//
// "Sent" is claimed only when SES returns ok. When SES is not
// configured the route still runs, counts what WOULD have gone out,
// answers 200 with sent: 0 and notConfigured: N, and sends NOTHING
// — the same honesty rule as /api/reminders (501) and the renewal
// reminders. No DOB / A-Number / SSN / passport number in any
// subject, body, or log. No live USCIS data is involved.
//
// UNPROVEN ON VERCEL (Dec 3, 2026): the route + the vercel.json
// entry are built and type-checked locally, but no deploy ran in
// this run, so the cron has never fired on Vercel. See the report
// (portal/docs/stay-return-reminders-watch-2026-12-03.md) for the
// exact deploy-verification steps before relying on it.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { renewalRemindersDue, type RenewalReminderDue } from "@/lib/renewalReminders";
import {
  dispatchWhatsAppCaseUpdate,
  type WhatsAppUpdateEvent,
  type WhatsAppUpdateVars,
} from "@/lib/whatsappCaseUpdates";
import { firstNameOf, type DeliveryStatus } from "@/lib/caseStatusSync";
import type { RenewalInput } from "@/lib/renewals";
import {
  createSupabaseVaSettingsStore,
  vaAutomationEnabled,
} from "@/lib/virtualAssistant";

export const runtime = "nodejs";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type Row = Record<string, unknown>;
const asRows = (data: unknown): Row[] =>
  Array.isArray(data) ? (data as Row[]) : [];
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function daysUntil(dateIso: string, now: Date): number {
  const due = new Date(`${dateIso}T12:00:00Z`);
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12)
  );
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

export async function GET(req: Request) {
  const auth = checkCronAuth({
    configuredSecret: process.env.CRON_SECRET,
    authHeader: req.headers.get("authorization"),
  });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error, sent: 0 },
      { status: auth.status }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error: "Scheduled reminders are not connected yet (Supabase is not configured). Nothing was sent.",
        sent: 0,
      },
      { status: 501 }
    );
  }
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const sesConfigured = isEmailConfigured();

  // VA pause gates (Office Assistant): this cron is an automated
  // sender, so it honours the founder's switches — "deadline_digest"
  // holds the digest email, "appointment_reminder" holds the
  // WhatsApp appointment events (deadline events still fire). A
  // settings store that cannot be read pauses both (fail closed
  // for an automated sender). The states are reported in the
  // response (vaPaused) — a held send is never silent.
  const vaLoaded = await createSupabaseVaSettingsStore(admin).load();
  const digestPaused =
    !vaLoaded.ok || !vaAutomationEnabled(vaLoaded.settings, "deadline_digest");
  const appointmentPaused =
    !vaLoaded.ok || !vaAutomationEnabled(vaLoaded.settings, "appointment_reminder");

  // ---- All cases + their clients (one digest per client). ----
  const { data: caseData, error: caseError } = await admin
    .from("cases")
    .select("id, client_id")
    .order("created_at", { ascending: false });
  if (caseError) {
    return NextResponse.json(
      { ok: false, error: `Cases could not be loaded: ${caseError.message}`, sent: 0 },
      { status: 500 }
    );
  }
  const cases = asRows(caseData);
  const caseIds = cases.map((c) => str(c.id)).filter(Boolean);
  const clientIds = Array.from(new Set(cases.map((c) => str(c.client_id)).filter(Boolean)));
  if (caseIds.length === 0) {
    return NextResponse.json({ ok: true, checkedCases: 0, dueClients: 0, sent: 0, failed: 0, notConfigured: 0, skippedAlreadySentToday: 0 });
  }
  const { data: accountData } = await admin
    .from("accounts")
    .select("id, full_name, email, preferred_language, notification_preference")
    .in("id", clientIds);
  const accounts = new Map<string, Row>(asRows(accountData).map((a) => [str(a.id), a]));
  const caseToClient = new Map<string, string>(
    cases.map((c) => [str(c.id), str(c.client_id)])
  );

  // ---- Due items, grouped by client (keeping one case id per
  // ---- client: notification_logs.case_id is NOT NULL, 0010). ----
  const dueByClient = new Map<string, { caseId: string; lines: string[] }>();
  const add = (clientId: string, caseId: string, line: string) => {
    const entry = dueByClient.get(clientId) ?? { caseId, lines: [] };
    entry.lines.push(line);
    dueByClient.set(clientId, entry);
  };
  // WhatsApp updates collected while the due items are derived —
  // fired after the digest loop (below), never inside it.
  const waEvents: {
    caseId: string;
    event: WhatsAppUpdateEvent;
    vars: WhatsAppUpdateVars;
  }[] = [];
  const { data: renewalData } = await admin
    .from("case_renewals")
    .select("id, case_id, renewal_type, eligibility_or_expiry_date, status")
    .in("case_id", caseIds);
  const renewals: RenewalInput[] = asRows(renewalData).map((r) => ({
    id: str(r.id),
    caseId: str(r.case_id),
    type: str(r.renewal_type) as RenewalInput["type"],
    eligibilityOrExpiryDate: str(r.eligibility_or_expiry_date),
    status: (str(r.status) || "upcoming") as RenewalInput["status"],
  }));
  for (const due of renewalRemindersDue(renewals, now) as RenewalReminderDue[]) {
    const clientId = caseToClient.get(due.caseId);
    if (!clientId) continue;
    add(
      clientId,
      due.caseId,
      `${due.typeLabel} — ${due.rungDays}-day reminder (date on file: ${due.expiryDate}). Form to file: ${due.formToFile}.`
    );
    // WhatsApp: only rungs within 7 days or overdue — a 90/30-day
    // rung is not a "deadline within 7 days" event.
    if (due.daysUntilDue <= 7) {
      waEvents.push({
        caseId: due.caseId,
        event: due.daysUntilDue < 0 ? "deadline_overdue" : "deadline_soon",
        vars: {
          dueDate: due.expiryDate,
          deadlineDetail: `${due.typeLabel} — ${due.formToFile}`,
        },
      });
    }
  }
  const { data: rfeData } = await admin
    .from("rfe_uploads")
    .select("id, case_id, deadline, status")
    .in("case_id", caseIds)
    .not("deadline", "is", null);
  for (const r of asRows(rfeData)) {
    if (["submitted", "closed", "done"].includes(str(r.status))) continue;
    const deadline = str(r.deadline).slice(0, 10);
    const days = daysUntil(deadline, now);
    if (days > 7) continue;
    const clientId = caseToClient.get(str(r.case_id));
    if (!clientId) continue;
    add(
      clientId,
      str(r.case_id),
      `RFE response deadline ${deadline} (${days < 0 ? `overdue by ${-days} day(s)` : days === 0 ? "due today" : `due in ${days} day(s)`}) — send only what your provider lists.`
    );
    waEvents.push({
      caseId: str(r.case_id),
      event: days < 0 ? "deadline_overdue" : "deadline_soon",
      vars: {
        dueDate: deadline,
        deadlineDetail: "RFE response — send only what your provider lists.",
      },
    });
  }
  try {
    const { data: bioData } = await admin
      .from("biometrics_appointments")
      .select("id, case_id, appointment_date, asc_location, status")
      .in("case_id", caseIds)
      .not("appointment_date", "is", null);
    for (const b of asRows(bioData)) {
      if (str(b.status) === "attended") continue;
      const date = str(b.appointment_date).slice(0, 10);
      const days = daysUntil(date, now);
      const missed = str(b.status) === "missed" || days < 0;
      if (!missed && days > 7) continue;
      const clientId = caseToClient.get(str(b.case_id));
      if (!clientId) continue;
      add(
        clientId,
        str(b.case_id),
        missed
          ? `Biometrics appointment on ${date} was missed — tell your preparer right away so a new appointment can be requested.`
          : `Biometrics appointment ${date} (in ${days} day(s))${str(b.asc_location) ? ` at ${str(b.asc_location)}` : ""} — bring the I-797C notice and a photo ID.`
      );
      waEvents.push({
        caseId: str(b.case_id),
        event: "appointment_reminder",
        vars: {
          appointmentDate: date,
          appointmentDetail: missed
            ? "Biometrics appointment was missed — tell your preparer right away so a new appointment can be requested."
            : `Biometrics appointment${str(b.asc_location) ? ` at ${str(b.asc_location)}` : ""} — bring the I-797C notice and a photo ID.`,
        },
      });
    }
  } catch {
    // Biometrics table may not exist yet (0035) — no biometrics lines.
  }
  try {
    // Generic appointments (0001: phone / video / in-person,
    // booked via the business-tools calendar) within 7 days or
    // missed -> appointment_reminder. Same best-effort rule as
    // biometrics above: cancelled / completed rows never fire,
    // no_show or a past start counts as missed.
    const { data: apptData } = await admin
      .from("appointments")
      .select("id, case_id, type, status, starts_at, location_or_link")
      .in("case_id", caseIds)
      .not("starts_at", "is", null);
    for (const a of asRows(apptData)) {
      const status = str(a.status);
      if (status === "cancelled" || status === "completed") continue;
      const date = str(a.starts_at).slice(0, 10);
      const days = daysUntil(date, now);
      const missed = status === "no_show" || days < 0;
      if (!missed && days > 7) continue;
      const clientId = caseToClient.get(str(a.case_id));
      if (!clientId) continue;
      const typeLabel =
        str(a.type) === "video"
          ? "Video appointment"
          : str(a.type) === "in_person"
            ? "In-person appointment"
            : "Phone appointment";
      const where = str(a.location_or_link)
        ? ` at ${str(a.location_or_link)}`
        : "";
      add(
        clientId,
        str(a.case_id),
        missed
          ? `${typeLabel} on ${date} was missed — tell your preparer right away so a new appointment can be arranged.`
          : `${typeLabel} ${date} (in ${days} day(s))${where}.`
      );
      waEvents.push({
        caseId: str(a.case_id),
        event: "appointment_reminder",
        vars: {
          appointmentDate: date,
          appointmentDetail: missed
            ? `${typeLabel} was missed — tell your preparer right away so a new appointment can be arranged.`
            : `${typeLabel}${where}.`,
        },
      });
    }
  } catch {
    // Appointments table may not exist yet — no appointment lines.
  }

  // ---- Dedupe: clients already sent a digest today are skipped. ----
  const { data: sentTodayData } = await admin
    .from("notification_logs")
    .select("recipient_account_id")
    .eq("stage_key", "deadline_reminder_digest")
    .eq("channel", "email")
    .eq("status", "sent")
    .gte("created_at", `${todayIso}T00:00:00Z`);
  const sentToday = new Set(asRows(sentTodayData).map((r) => str(r.recipient_account_id)));

  let sent = 0;
  let failed = 0;
  let notConfigured = 0;
  let skipped = 0;
  const digestEntries = digestPaused ? [] : Array.from(dueByClient.entries());
  for (const [clientId, entry] of digestEntries) {
    const lines = entry.lines;
    if (sentToday.has(clientId)) {
      skipped += 1;
      continue;
    }
    const account = accounts.get(clientId);
    const email = account ? str(account.email) : "";
    const firstName = account?.full_name ? firstNameOf(account.full_name as string) : "";
    const preference = account ? str(account.notification_preference) || "all" : "all";
    const language = account ? str(account.preferred_language) || "en" : "en";
    const emailAllowed = preference === "email" || preference === "all";
    let status: DeliveryStatus = "not_configured";
    let detail = "";
    if (!email) {
      status = "failed";
      detail = "No email address on file for the client. Nothing was sent.";
      failed += 1;
    } else if (!emailAllowed) {
      // Client chose in-app only: the digest stays in the portal
      // (/today shows it). Count it as skipped, not as a failure.
      skipped += 1;
      continue;
    } else if (!sesConfigured) {
      notConfigured += 1;
    } else {
      const result = await sendEmail({
        to: email,
        subject: "Your immigration reminders — Immigration with NIPTEI",
        text:
          `Hello ${firstName || "there"} from Immigration with NIPTEI.\n\n` +
          `These reminders are due for your case(s):\n\n` +
          lines.map((l) => `• ${l}`).join("\n") +
          `\n\nOpen your dashboard to check each item. If a date on file is wrong, tell your preparer so it can be corrected — no date is ever guessed.\n\n` +
          `Immigration with NIPTEI is a document-preparation service, not a law firm and not affiliated with USCIS. ` +
          `Only a licensed attorney or DOJ-accredited representative gives legal advice (8 CFR 292.1).\n`,
      });
      if (result.ok) {
        status = "sent";
        sent += 1;
      } else {
        status = "failed";
        detail = result.error;
        failed += 1;
      }
    }
    await admin.from("notification_logs").insert({
      case_id: entry.caseId,
      recipient_account_id: clientId,
      channel: "email",
      stage_key: "deadline_reminder_digest",
      language,
      status,
      sent_at: status === "sent" ? new Date().toISOString() : null,
    });
    void detail;
  }

  // ---- WhatsApp case updates (Stream 1) — best-effort, after the
  // ---- digest. The dispatcher dedupes per (case, event, channel,
  // ---- day), so a re-run of the cron never double-sends. ----
  let whatsappSent = 0;
  let whatsappFallback = 0;
  let whatsappSkipped = 0;
  let whatsappFailed = 0;
  const waToFire = appointmentPaused
    ? waEvents.filter((e) => e.event !== "appointment_reminder")
    : waEvents;
  const appointmentRemindersHeld = waEvents.length - waToFire.length;
  for (const wa of waToFire) {
    try {
      const result = await dispatchWhatsAppCaseUpdate(admin, {
        caseId: wa.caseId,
        event: wa.event,
        vars: wa.vars,
      });
      if (result.ok) {
        if (result.channel === "whatsapp") whatsappSent += 1;
        else whatsappFallback += 1;
      } else if (result.status === "skipped") {
        whatsappSkipped += 1;
      } else {
        whatsappFailed += 1;
      }
    } catch {
      whatsappFailed += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    checkedCases: caseIds.length,
    dueClients: dueByClient.size,
    sent,
    failed,
    notConfigured,
    skippedAlreadySentToday: skipped,
    whatsappSent,
    whatsappFallback,
    whatsappSkipped,
    whatsappFailed,
    vaPaused: {
      deadlineDigest: digestPaused,
      appointmentReminders: appointmentPaused,
      appointmentRemindersHeld,
    },
    emailConfigured: sesConfigured,
    note: sesConfigured
      ? "Digest sent only where SES returned ok; every other client is counted honestly above."
      : "Email is not configured (AWS SES), so nothing was sent — the counts above are what WOULD have gone out.",
  });
}
