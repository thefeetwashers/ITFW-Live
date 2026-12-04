// GET /api/cron/trial-reminders — day 21 (9 days left) + day 28
// (2 days left) reminders for 30-day professional trials
// (Dec 4, 2026, founder approved).
//
// Auth: Bearer <CRON_SECRET> via checkCronAuth — the same
// fail-closed pattern as /api/cron/pay-in-3-reminders (no secret →
// 501, wrong token → 401). Wired to the daily Vercel cron entry in
// portal/vercel.json. Until migration 0059 runs live, the sweep
// HOLDS every reminder (no dedup columns yet) and this route
// reports the hold in its errors — nothing is sent twice and
// nothing is sent without dedup. Returns counts — checked / sent /
// skipped / errors — never recipient addresses. SES email only; the
// in-app side is the dashboard trial banner, which shows the same
// words when 9 or 2 days remain.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import { sendTrialReminders } from "@/lib/trialReminders";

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
          "Trial reminders are not configured — Supabase is not set, so nothing was sent.",
        sent: 0,
      },
      { status: 501 }
    );
  }
  const result = await sendTrialReminders(admin);
  return NextResponse.json({
    ok: true,
    checked: result.checked,
    sent: result.sent,
    skipped: result.skipped,
    errors: result.errors,
    note: "One SES email per trialing professional whose trial ends in exactly 9 days (day 21) or 2 days (day 28); already-sent trials are skipped via the migration-0059 dedup columns. The dashboard trial banner shows the same words in-app.",
  });
}
