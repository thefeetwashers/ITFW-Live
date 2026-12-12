// GET /api/cron/reconcile-stripe — the daily Stripe
// reconciliation sweep (Expert Additions Bundle, Item 1;
// founder approved Dec 12, 2026).
//
// The webhook is the platform's money record; this sweep is its
// safety net. It compares Stripe Checkout Sessions (last 14
// days, plus platform invoices still 'open' past the ~5-business-
// day async settlement window) against the platform's invoice /
// DIY-unlock / Instalment-1 state, repairs paid-but-incomplete
// records by re-running the webhook's OWN record function
// (recordCheckoutCompleted via lib/stripeReconcile — never a
// parallel repair path), and records EVERY mismatch as a
// stripe_reconcile_warning in audit_log, surfaced to the owner
// through GET /api/owner-panels. Nothing is silent and nothing
// is repaired by inventing rows the webhook would not write.
//
// Auth: Bearer <CRON_SECRET> via checkCronAuth — the same
// fail-closed pattern as the other cron routes (no secret →
// 501, wrong token → 401). Fail-closed on configuration too:
// no Stripe secret or no Supabase service role → 501 and the
// sweep does not run. Wired to the daily Vercel cron entry in
// portal/vercel.json. Returns counts only — checked / repairs /
// warnings — never session details or client data.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { checkCronAuth } from "@/lib/cronAuth";
import { getStripe } from "@/lib/stripeClient";
import {
  createReconcileDeps,
  runStripeReconcile,
} from "@/lib/stripeReconcile";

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
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Stripe reconciliation is not configured — STRIPE_SECRET_KEY is not set, so no session could be checked. Nothing was repaired.",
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
          "Stripe reconciliation is not configured — Supabase is not set, so no record could be checked. Nothing was repaired.",
      },
      { status: 501 }
    );
  }
  const result = await runStripeReconcile(createReconcileDeps({ admin, stripe }));
  return NextResponse.json({
    ok: true,
    sessionsChecked: result.sessionsChecked,
    openInvoicesChecked: result.openInvoicesChecked,
    repairsAttempted: result.repairsAttempted,
    repairsResolved: result.repairsResolved,
    warningsRecorded: result.warnings.length - result.warningsUnrecorded,
    warningsUnrecorded: result.warningsUnrecorded,
    alreadyRecorded: result.alreadyRecorded,
    note: "Every mismatch is recorded as a stripe_reconcile_warning in audit_log and shown to the owner in the Command Center (Marketing surface). Repairs re-run the webhook's own record function — a second sweep over the same data repairs nothing and records no new warnings.",
  });
}
