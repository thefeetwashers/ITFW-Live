// GET /api/admin/verifications — the real pending verification
// queue (owner gate: role 'admin' OR the founder's own account —
// requireOwner in src/lib/adminVerifications.ts, Dec 12, 2026).
// POST /api/admin/verifications — decide one
// pending account (approve / reject / request_more_info).
//
// The caller is resolved the /api/me way (Bearer token → account
// row, service-role read); a role in the request is never trusted.
// Both handlers delegate to src/lib/adminVerifications.ts, which
// holds the gate, the queue read and the five-field verification
// write. Verification writes go through the service-role client —
// the only path the triggers allow (migrations 0001 + 0019).
//
// Responses:
//   GET  200 { ok, rows: VerificationQueueRow[] }
//   POST 200 { ok, action, account }
//   401 no / invalid token — sign in first
//   403 not the founder's own login and not the admin account, or
//       self-verification (own account)
//   404 no account with that id (POST)
//   400 bad action / missing accountId / missing reason or note
//   501 Supabase not configured — fail closed
//   502 the queue / decision could not be read or saved
//
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  decideVerification,
  listVerificationQueue,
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
        error: "Supabase is not connected, so the verification queue cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const result = await listVerificationQueue(
    admin as unknown as AdminClient,
    { accountId: caller.accountId, role: caller.role }
  );
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(req: Request) {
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
        error: "Supabase is not connected, so the verification cannot be saved. Nothing was changed.",
      },
      { status: 501 }
    );
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }
  const result = await decideVerification(
    admin as unknown as AdminClient,
    { accountId: caller.accountId, role: caller.role },
    {
      accountId: body.accountId,
      action: body.action,
      notes: body.notes ?? body.reason,
    }
  );
  return NextResponse.json(result.body, { status: result.status });
}
