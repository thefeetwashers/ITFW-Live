// 48-hour overdue invoice reminders (Dec 3, 2026 — professional
// dashboards). Replaces the 501 stub: SES is connected and the
// platform sender is live, so "no email is sent" is no longer true.
//
// POST { invoiceId } — manual, provider-triggered. Bearer FIRST
// (resolveDiyCaller); the invoice's assigned provider or an admin
// may trigger it; a missing invoice and a non-participant get the
// same 404. Checks: the invoice must be overdue (status open /
// pending / past_due AND due_at in the past); a reminder is sent at
// most once every 48h per invoice (invoices.last_overdue_reminder_at,
// migration 0055 — until 0055 runs live this route returns 501
// naming it); the client's notification preference is respected
// (email or all → send; in_app or sms-only → skip with the reason
// stated). The email goes by platform AWS SES (updates@niptei.com)
// in the client's preferred language (EN / ES / HT, EN fallback)
// and states the founder-locked missed-payment rule verbatim:
// "If you miss a payment, 50% is added to the total amount." The
// rule is stated, not applied — there is no Stripe setting for it.
// SMS / WhatsApp is NOT sent here — messaging stays on the BYO
// model (the provider's own TextBee / WhatsApp connection); the
// response says so honestly.
//
// GET — cron sweep (Authorization: Bearer <CRON_SECRET>, same
// checkCronAuth as /api/cron/deadline-reminders): every overdue
// invoice whose last reminder is older than 48h (or never sent)
// gets one email. Returns counts — checked / sent / skipped /
// errors — never the recipient addresses.
//
// Invoices have no human invoice-number column (migration 0001),
// so the reminder refers to the invoice as INV-<first 8 of the id>
// plus the invoice description. No DOB / A-Number / SSN / passport
// number is ever read or sent.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { canNotifyForCase } from "@/lib/caseAuth";
import { checkCronAuth } from "@/lib/cronAuth";
import { sendEmail } from "@/lib/email";
import { sendPayIn3AdvanceReminders } from "@/lib/payIn3Reminders";
import {
  buildOverdueReminder,
  isInvoiceOverdue,
  isOverdueReminderDue,
  reminderLanguage,
} from "@/lib/overdueReminders";
import {
  checkRateLimit,
  OVERDUE_REMINDER_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

type InvoiceRow = {
  id: string;
  case_id: string;
  client_id: string;
  provider_id: string | null;
  description: string;
  service_fee_cents: number;
  uscis_fee_cents: number;
  status: string;
  due_at: string | null;
  last_overdue_reminder_at: string | null;
};

function invoiceReference(inv: InvoiceRow): string {
  return `INV-${inv.id.slice(0, 8).toUpperCase()}`;
}

function isMissingReminderColumn(error: unknown): boolean {
  const message =
    error instanceof Error ? error.message : String(error ?? "");
  return message.includes("last_overdue_reminder_at");
}

async function sendOneOverdueReminder(
  admin: SupabaseClient,
  inv: InvoiceRow
): Promise<{ sent: true } | { sent: false; reason: string }> {
  const { data: clientRow } = await admin
    .from("accounts")
    .select(
      "id, full_name, email, preferred_language, notification_preference"
    )
    .eq("id", inv.client_id)
    .maybeSingle();
  if (!clientRow || !str((clientRow as { email: unknown }).email)) {
    return {
      sent: false,
      reason: "no client email on file — no reminder was sent",
    };
  }
  const preference = str(
    (clientRow as { notification_preference: unknown }).notification_preference
  );
  if (preference && preference !== "email" && preference !== "all") {
    return {
      sent: false,
      reason: `client notification preference is "${preference}" — email reminders are off for this client`,
    };
  }
  const { data: providerRow } = inv.provider_id
    ? await admin
        .from("accounts")
        .select("full_name, phone")
        .eq("id", inv.provider_id)
        .maybeSingle()
    : { data: null };
  const lang = reminderLanguage(
    str((clientRow as { preferred_language: unknown }).preferred_language)
  );
  const copy = buildOverdueReminder(lang, {
    clientName:
      str((clientRow as { full_name: unknown }).full_name) || "Client",
    invoiceNumber: invoiceReference(inv),
    amountCents: (inv.service_fee_cents ?? 0) + (inv.uscis_fee_cents ?? 0),
    dueDate: inv.due_at
      ? new Date(inv.due_at).toLocaleDateString("en-US")
      : "—",
    providerName: providerRow
      ? str((providerRow as { full_name: unknown }).full_name) || null
      : null,
    providerPhone: providerRow
      ? str((providerRow as { phone: unknown }).phone) || null
      : null,
  });
  const text = [
    copy.body,
    ``,
    `Invoice: ${inv.description}`,
    `Service fee: $${((inv.service_fee_cents ?? 0) / 100).toFixed(2)} — USCIS government fee: $${((inv.uscis_fee_cents ?? 0) / 100).toFixed(2)} (paid separately via Form G-1450 card or Form G-1650 ACH).`,
    `This reminder is email only — SMS / WhatsApp reminders use your provider's own TextBee / WhatsApp connection.`,
  ].join("\n");
  const sent = await sendEmail({
    to: str((clientRow as { email: unknown }).email),
    subject: copy.subject,
    text,
  });
  if (!sent.ok) {
    return { sent: false, reason: `email failed: ${sent.error}` };
  }
  const { error: stampError } = await admin
    .from("invoices")
    .update({ last_overdue_reminder_at: new Date().toISOString() })
    .eq("id", inv.id);
  if (stampError) {
    // The email went out but the 48h stamp could not be saved — say
    // so honestly instead of claiming the dedup is in place.
    return {
      sent: false,
      reason:
        "the reminder email was sent, but the 48-hour stamp could not be saved — a second reminder may be sent within 48 hours",
    };
  }
  return { sent: true };
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { error: caller.error },
      { status: caller.status }
    );
  }
  const limited = checkRateLimit(
    rateLimitKey("overdue-reminder", req, caller.accountId),
    OVERDUE_REMINDER_LIMIT.limit,
    OVERDUE_REMINDER_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "overdue reminders");
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const invoiceId = typeof body.invoiceId === "string" ? body.invoiceId : "";
  if (!invoiceId) {
    return NextResponse.json({ error: "invoiceId is required." }, { status: 400 });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Overdue reminders are not configured — SUPABASE_SERVICE_ROLE_KEY is not set, so the invoice cannot be verified. Nothing was sent.",
      },
      { status: 501 }
    );
  }
  const { data: invRow, error: invError } = await admin
    .from("invoices")
    .select(
      "id, case_id, client_id, provider_id, description, service_fee_cents, uscis_fee_cents, status, due_at, last_overdue_reminder_at"
    )
    .eq("id", invoiceId)
    .maybeSingle();
  if (invError) {
    if (isMissingReminderColumn(invError)) {
      return NextResponse.json(
        {
          error:
            "Overdue reminders need migration 0055 (invoices.last_overdue_reminder_at) — it has not run live yet, so no reminder was sent.",
        },
        { status: 501 }
      );
    }
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  if (!invRow) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  const inv = invRow as unknown as InvoiceRow;
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = str((accountRow as { role?: unknown } | null)?.role);
  const scope = myCasesScope(role);
  const { data: caseRow } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", inv.case_id)
    .maybeSingle();
  if (!caseRow) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  const isAssignedProvider =
    str((caseRow as { assigned_provider_id: unknown }).assigned_provider_id) ===
    caller.accountId;
  // canNotifyForCase is (scope, isAssignedProvider) — the client
  // cannot trigger a reminder for their own invoice; only the
  // assigned provider or an admin may.
  if (!canNotifyForCase(scope, isAssignedProvider)) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }
  if (!isInvoiceOverdue({ status: inv.status, dueAt: inv.due_at })) {
    return NextResponse.json(
      {
        ok: true,
        sent: false,
        reason: "this invoice is not overdue — no reminder was sent",
      },
      { status: 200 }
    );
  }
  if (!isOverdueReminderDue(inv.last_overdue_reminder_at)) {
    return NextResponse.json(
      {
        ok: true,
        sent: false,
        reason:
          "a reminder was already sent for this invoice in the last 48 hours — no second reminder was sent",
      },
      { status: 200 }
    );
  }
  const result = await sendOneOverdueReminder(admin, inv);
  return NextResponse.json({
    ok: true,
    sent: result.sent,
    reason: result.sent ? undefined : result.reason,
    invoice: invoiceReference(inv),
  });
}

export async function GET(req: Request) {
  const cron = checkCronAuth({
    configuredSecret: process.env.CRON_SECRET,
    authHeader: req.headers.get("authorization"),
  });
  if (!cron.ok) {
    return NextResponse.json({ error: cron.error }, { status: cron.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Overdue reminders are not configured — SUPABASE_SERVICE_ROLE_KEY is not set, so no invoices were checked. Nothing was sent.",
      },
      { status: 501 }
    );
  }
  const cutoff = new Date(Date.now() - 48 * 3600_000).toISOString();
  const { data: rows, error: listError } = await admin
    .from("invoices")
    .select(
      "id, case_id, client_id, provider_id, description, service_fee_cents, uscis_fee_cents, status, due_at, last_overdue_reminder_at"
    )
    .in("status", ["open", "pending", "past_due"])
    .lt("due_at", new Date().toISOString())
    .or(
      `last_overdue_reminder_at.is.null,last_overdue_reminder_at.lt.${cutoff}`
    )
    .limit(100);
  if (listError) {
    if (isMissingReminderColumn(listError)) {
      return NextResponse.json(
        {
          error:
            "Overdue reminders need migration 0055 (invoices.last_overdue_reminder_at) — it has not run live yet, so no reminders were sent.",
        },
        { status: 501 }
      );
    }
    return NextResponse.json(
      { error: "The overdue-invoice list could not be read. Nothing was sent." },
      { status: 500 }
    );
  }
  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const row of (rows ?? []) as unknown as InvoiceRow[]) {
    const result = await sendOneOverdueReminder(admin, row);
    if (result.sent) sent += 1;
    else {
      skipped += 1;
      errors.push(`${invoiceReference(row)}: ${result.reason}`);
    }
  }
  // Pay in 3 — 3-day advance reminder (Dec 4, 2026): rides this
  // same daily sweep. It does NOT depend on migration 0055 (its
  // dedup is notification_logs, live since 0010), so it runs even
  // when the overdue part above had nothing to send — but if the
  // overdue list query above failed with the 0055 501, this
  // section is never reached; the dedicated
  // /api/cron/pay-in-3-reminders route covers that state.
  let payIn3Advance = {
    checked: 0,
    sent: 0,
    skipped: 0,
    errors: [] as string[],
  };
  try {
    payIn3Advance = await sendPayIn3AdvanceReminders(admin);
  } catch (err) {
    payIn3Advance.errors.push(
      `Pay-in-3 advance reminders could not run: ${err instanceof Error ? err.message : "unknown error"}`
    );
  }
  errors.push(...payIn3Advance.errors);
  return NextResponse.json({
    ok: true,
    checked: (rows ?? []).length,
    sent,
    skipped,
    errors,
    payIn3Advance,
  });
}
