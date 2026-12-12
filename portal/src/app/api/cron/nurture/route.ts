// GET /api/cron/nurture — one pass of the armed nurture
// dispatcher (Magnet Engine, Dec 12, 2026).
//
// Auth: Bearer <CRON_SECRET> via checkCronAuth — the same
// fail-closed pattern as the other cron routes (no secret → 501,
// wrong token → 401, nothing runs).
//
// THE SWITCH: the dispatcher (lib/leadNurtureSending.ts) is
// fail-closed. Unless the SES sender is connected AND the
// opt-out storage (migration 0063) answers "ready", this route
// sends NOTHING and reports the gate reasons by name. When both
// founder gates open, the same route starts the timed follow-up
// with no further build.
//
// SCHEDULING: portal/vercel.json carries the two daily crons the
// Vercel Hobby limit allows (trial-reminders, pay-in-3-
// reminders). This route is ALSO invoked, best-effort, at the end
// of the daily trial-reminders run — so the sequence runs daily
// without a third cron entry. This route remains for an external
// scheduler or a plan upgrade. Counts only in the response —
// never a recipient address.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import { runNurtureDispatch } from "@/lib/leadNurtureSending";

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
      { status: auth.status },
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Nurture dispatch is not configured — Supabase is not set, so nothing was sent.",
        sent: 0,
      },
      { status: 501 },
    );
  }
  const result = await runNurtureDispatch(admin);
  return NextResponse.json({
    ok: true,
    armed: result.armed,
    gateReasons: result.gateReasons,
    checked: result.checked,
    sent: result.sent,
    skippedStopped: result.skippedStopped,
    skippedNotDue: result.skippedNotDue,
    skippedAlreadySent: result.skippedAlreadySent,
    suppressed: result.suppressed,
    heldTranslation: result.heldTranslation,
    errors: result.errors,
    note: result.armed
      ? "One dispatch pass over both nurture tracks (client leads who opted in; registered professionals who never subscribed). Every send was re-checked against the opt-out list at send time and recorded in the audit log; a step already recorded is never resent."
      : "The sending switch is OFF — nothing was sent. The gate reasons name exactly which founder step opens it.",
  });
}
