// GET /api/admin/clients — read-only admin list of accounts
// (admin only). Names + contact + role + verification only: DOB,
// addresses and any ID numbers are never selected.
//
// Responses:
//   200 { ok, rows: AdminClientRow[] }
//   401 no / invalid token — sign in first
//   403 not an admin
//   501 Supabase not configured — fail closed
//   502 the list could not be read
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  listAdminClients,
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
        error: "Supabase is not connected, so the client list cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const result = await listAdminClients(admin as unknown as AdminClient, {
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}
