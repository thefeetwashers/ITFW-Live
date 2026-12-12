// GET /api/cron/uscis-drift-watch — the weekly USCIS Fee & Edition
// Drift Watch (Dec 12, 2026, founder approved — Expert Additions
// Bundle, Item 2).
//
// Auth: Bearer <CRON_SECRET> via checkCronAuth — the same fail-closed
// pattern as the other cron routes (no secret → 501, wrong token →
// 401). Wired to the WEEKLY Vercel cron entry in portal/vercel.json.
//
// What it does: runs lib/uscisDriftWatch over every form page code —
// stored fee note + edition date (uscisFilingGuides, via formPages)
// vs the live official USCIS form pages and the G-1055 fee schedule —
// and writes ONE summary line to audit_log (action
// uscis_drift_watch_run; counts + drifted codes only, never amounts).
// The full report is the committed docs file
// (portal/docs/uscis-drift-report-2026-12-12.md, produced by the run
// script); this route returns the same summary as JSON.
//
// THE STANDING RULE: this route REPORTS drift only. It never changes
// a fee, an edition, or a price anywhere — there is no write path
// from here to formPages / uscisFilingGuides / stripePrices. The
// founder decides what to do with a drift report.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import { writeAuditLog } from "@/lib/auditLog";
import {
  DRIFT_WATCH_AUDIT_ENTITY_ID,
  driftWatchAuditDetail,
  runDriftWatch,
  summarizeDrift,
} from "@/lib/uscisDriftWatch";

export const runtime = "nodejs";
// The watch fetches 100+ official pages plus the fee-schedule PDF.
export const maxDuration = 300;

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
      { ok: false, error: auth.error, ran: false },
      { status: auth.status }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "USCIS drift watch is not configured — Supabase is not set, so the run cannot be recorded. Nothing was checked.",
        ran: false,
      },
      { status: 501 }
    );
  }
  const ranAt = new Date().toISOString();
  const entries = await runDriftWatch();
  const summary = summarizeDrift(entries, ranAt);
  const auditWritten = await writeAuditLog(admin, {
    actorId: null,
    action: "uscis_drift_watch_run",
    entityType: "uscis_drift_watch",
    entityId: DRIFT_WATCH_AUDIT_ENTITY_ID,
    detail: driftWatchAuditDetail(summary),
  });
  return NextResponse.json({
    ok: true,
    ran: true,
    ranAt: summary.ranAt,
    formsCovered: summary.totalForms,
    checks: summary.totalChecks,
    match: summary.match,
    drift: summary.drift,
    unverified: summary.unverified,
    driftedCodes: summary.driftedCodes,
    auditWritten,
    note: "Drift is reported, never auto-applied. The founder decides. Full per-form detail lives in the committed report (portal/docs/uscis-drift-report-2026-12-12.md); this summary is what the weekly run records in audit_log.",
  });
}
