// GET /api/cron/abandoned-checkout — hourly sweep that sends
// the ONE abandoned-checkout follow-up (Dec 12, 2026 — Expert
// Additions Bundle, Item 3). See lib/abandonedCheckout.ts for the
// full design: Stripe's own Checkout Session state is the record
// of a started checkout (the platform keeps no started-checkout
// table), dedupe + suppression are fail-closed, and exactly one
// follow-up is ever recorded per session.
//
// Auth: Bearer <CRON_SECRET> via checkCronAuth — the same
// fail-closed pattern as the other cron routes (no secret → 501,
// wrong token → 401). Fail-closed configuration, in order:
// Stripe unconfigured → 501 (sessions cannot even be listed);
// Supabase unconfigured → 501 (no dedupe store, no send log —
// sending without them could mean sending twice). SES
// unconfigured does NOT block the sweep: the email leg records
// "not_configured" honestly, exactly like the verdict delivery.
// Returns counts only — checked / sent / skipped / errors —
// never recipient addresses.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import {
  productionDeps,
  runAbandonedCheckoutSweep,
} from "@/lib/abandonedCheckout";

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
  const deps = productionDeps();
  if (!deps) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Abandoned-checkout recovery is not configured — Stripe is not set, so checkout sessions cannot be listed. Nothing was sent.",
        sent: 0,
      },
      { status: 501 }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Abandoned-checkout recovery is not configured — Supabase is not set, so follow-ups cannot be deduped or recorded. Nothing was sent.",
        sent: 0,
      },
      { status: 501 }
    );
  }
  const result = await runAbandonedCheckoutSweep(admin, deps);
  return NextResponse.json({
    ok: result.errors.length === 0,
    checked: result.checked,
    sent: result.sent,
    skipped: result.skipped,
    errors: result.errors,
    note: "At most one follow-up per abandoned Stripe Checkout Session, ever — deduped against admin_audit_log + notification_logs, suppressed fail-closed by the unsubscribe list, recorded with its true delivery status.",
  });
}
