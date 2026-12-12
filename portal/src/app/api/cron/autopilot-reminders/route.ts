import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import { runAutopilotReminders } from "@/lib/autopilotControl";

// GET /api/cron/autopilot-reminders — the Missing-Document
// Autopilot's daily runner (back-office #6, Dec 12, 2026).
//
// FAIL-CLOSED, exactly like the other cron routes
// (src/lib/cronAuth.ts): CRON_SECRET unset → 501 and nothing
// runs; wrong bearer → 401. When it runs, it sends ONLY for
// houses whose switch is ON (autopilot_settings, migration
// 0067), ONLY the decisions decideAutopilotSend() approves,
// ONLY through SES (suppression-checked, fail-closed) or the
// house's own BYO provider, and logs every attempt in
// notification_logs. Houses with the switch off are never
// touched — most days, for most houses, this sends nothing.
//
// SCHEDULING, stated honestly: this route is NOT in
// portal/vercel.json. The Vercel plan's two cron slots are taken
// (trial-reminders, pay-in-3-reminders), so until the founder
// adds a slot or points any external scheduler at this URL with
// the CRON_SECRET, the runner runs when called — the switch
// surface says the same. Nothing here pretends a schedule exists
// that does not.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so the autopilot runner cannot read any case. Nothing was sent." },
      { status: 501 }
    );
  }
  const result = await runAutopilotReminders(admin, new Date());
  return NextResponse.json({ ok: true, ...result });
}
