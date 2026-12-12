// GET /api/admin/launch-readiness — the Launch Readiness board
// behind the Owner view (Dec 12, 2026 — Expert Additions Round 2).
//
// The caller is resolved the /api/me way (Bearer token → account
// row, service-role read); a role in the request is never trusted.
// The gate is the owner gate in src/lib/adminVerifications.ts
// (requireOwner): role 'admin' (the admin account — the spare key)
// OR the founder's own account id. Everyone else is refused.
//
// The board PROBES, never asserts: migration tables are read for
// real in this request, configuration lines report env PRESENCE
// only (booleans — no value is read out or returned), and the two
// things no code can know (the webhook endpoint's registration in
// the Stripe Dashboard, which payment methods are switched on
// there) are returned as "unprobeable" with the reason. See
// src/lib/launchReadiness.ts for the full evidence rules.
//
// Responses:
//   200 { ok, readiness: { checkedAt, lines[], verdicts[] } }
//   401 no / invalid token — sign in first
//   403 not the founder's own login and not the admin account
//   501 Supabase not configured — fail closed
//
// No DOB / A-Number / SSN / passport number, no secret value, and
// no case content is read, logged, or returned anywhere in this
// route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  resolveAdminCaller,
  type AdminClient,
} from "@/lib/adminVerifications";
import { getLaunchReadiness } from "@/lib/launchReadiness";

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
        error:
          "Supabase is not connected, so the readiness board cannot probe anything. Nothing is shown and nothing is assumed.",
      },
      { status: 501 }
    );
  }
  const result = await getLaunchReadiness(admin as unknown as AdminClient, {
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}
