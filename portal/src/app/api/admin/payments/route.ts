// GET /api/admin/payments — read-only owner view of payments
// (owner gate: role 'admin' OR the founder's own account —
// requireOwner in src/lib/adminVerifications.ts, Dec 12, 2026):
// public.subscriptions rows (migration 0037, written
// by the Stripe webhook from a verified Stripe event only) with the
// account's name/email joined, plus recent paid invoices from
// public.invoices. No Stripe API call is made here, and no admin
// write action exists on this view.
//
// Responses:
//   200 { ok, subscriptions, subscriptionCounts, paidInvoices }
//   401 no / invalid token — sign in first
//   403 not the founder's own login and not the admin account
//   501 Supabase not configured — fail closed
//   502 the records could not be read
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  listAdminPayments,
  resolveAdminCaller,
  type AdminClient,
} from "@/lib/adminVerifications";

export const runtime = "nodejs";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function GET(req: Request) {
  const caller = await resolveAdminCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error: "Supabase is not connected, so payments cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const result = await listAdminPayments(admin as unknown as AdminClient, {
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}
