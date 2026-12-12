// GET /api/admin/shop-scorecard — the Shop Quality Scorecard
// behind the Owner view (Dec 12, 2026 — Expert Additions Round 2).
//
// The caller is resolved the /api/me way (Bearer token → account
// row, service-role read); a role in the request is never trusted.
// The gate is the owner gate in src/lib/adminVerifications.ts
// (requireOwner): role 'admin' (the admin account — the spare key)
// OR the founder's own account id. Everyone else is refused.
//
// FRAME ONLY (Two-House Law, Dec 10, 2026): the lib tallies counts
// from tally columns only — no case content, document name, message
// or amount is read or returned. Signals the data cannot support
// yet are returned as "collecting" states, never as numbers. See
// src/lib/shopScorecard.ts.
//
// Responses:
//   200 { ok, scorecard }
//   401 no / invalid token — sign in first
//   403 not the founder's own login and not the admin account
//   501 Supabase not configured — fail closed
//   502 a core tally could not be read
//
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  resolveAdminCaller,
  type AdminClient,
} from "@/lib/adminVerifications";
import { getShopScorecard } from "@/lib/shopScorecard";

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
          "Supabase is not connected, so the scorecard cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const result = await getShopScorecard(admin as unknown as AdminClient, {
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}
