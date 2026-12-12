// GET /api/cron/pay-in-3-reminders — 3-day advance reminder
// before Pay-in-3 instalments 2 and 3 (Dec 4, 2026).
//
// Standalone route for the same sweep that also rides the
// /api/reminders GET daily sweep. It exists so the reminder
// works even while migration 0055 (invoices.
// last_overdue_reminder_at) has not run live: /api/reminders
// GET returns 501 before its advance section when 0055 is
// missing; this route never touches 0055 (dedup is
// notification_logs, migration 0010, LIVE).
//
// Auth: Bearer <CRON_SECRET> via checkCronAuth — the same
// fail-closed pattern as /api/cron/deadline-reminders (no secret
// → 501, wrong token → 401). NOT yet wired to a Vercel cron
// entry: portal/vercel.json does not exist in the repo and the
// Vercel Hobby plan allows 2 cron jobs — the entry is owed in
// the Vercel dashboard (or fold it into the existing daily
// reminders job). Until then it can be called manually with the
// cron token. Returns counts — checked / sent / skipped /
// errors — never recipient addresses. No Twilio, no platform
// SMS: SES email + an in-app case thread message, per reminder.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import { sendPayIn3AdvanceReminders } from "@/lib/payIn3Reminders";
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
        error:
          "Pay-in-3 advance reminders are not configured — Supabase is not set, so nothing was sent.",
        sent: 0,
      },
      { status: 501 }
    );
  }
  // VA pause gate (Office Assistant, automation
  // "payment_due_nudge"): this cron is an automated sender, so a
  // paused automation — or a settings store that cannot be read
  // (fail closed) — stops the whole sweep and says so. No new
  // cron was added for the VA; the gate rides this existing one.
  const vaLoaded = await createSupabaseVaSettingsStore(admin).load();
  if (!vaLoaded.ok || !vaAutomationEnabled(vaLoaded.settings, "payment_due_nudge")) {
    return NextResponse.json({
      ok: true,
      vaPaused: "payment_due_nudge",
      checked: 0,
      sent: 0,
      skipped: 0,
      errors: 0,
      note: vaLoaded.ok
        ? "The payment-due nudge automation is paused by the office (Office Assistant settings) — nothing was sent."
        : "The Office Assistant settings could not be read, so the automated sweep sent nothing (fail closed).",
    });
  }
  const result = await sendPayIn3AdvanceReminders(admin);
  return NextResponse.json({
    ok: true,
    checked: result.checked,
    sent: result.sent,
    skipped: result.skipped,
    errors: result.errors,
    note: "One SES email + one in-app case note per Pay-in-3 instalment due in exactly 3 days; already-sent instalments are skipped via notification_logs.",
  });
}
