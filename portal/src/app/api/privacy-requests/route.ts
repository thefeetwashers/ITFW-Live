// /api/privacy-requests — the client's own privacy door
// (Dec 12, 2026 — Expert Additions Round 2, item 5).
//
//   GET  — the signed-in client's OWN requests (newest first).
//   POST — submit a request: { requestType: "copy" | "deletion",
//          note?: string }.
//
// The caller is resolved with resolveDiyCaller (the /api/me
// pattern — Bearer token → account row); a role or account id in
// the request body is never trusted: the lib submits and lists
// ONLY the verified caller's own rows, and only for role "client".
// Requests land in the founder's Owner-view queue
// (GET /api/admin/privacy-requests) and are decided by a human —
// nothing is deleted by this route or anywhere in the build.
//
// Storage: public.privacy_requests (migration 0064, founder-run in
// Sitting A). Until it runs, both verbs answer an honest 503 — the
// request could NOT be recorded — never a fake success.
//
// Responses:
//   200 { ok, request } / { ok, requests }
//   400 the request type is missing or unknown
//   401 no / invalid token
//   403 the caller is not a client
//   501 Supabase not configured — fail closed
//   502 the record could not be written/read
//   503 storage not switched on yet (migration 0064)
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import {
  listMyPrivacyRequests,
  submitPrivacyRequest,
  type ClientCaller,
} from "@/lib/privacyRequests";

export const runtime = "nodejs";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function callerAndClient(req: Request): Promise<
  | { ok: true; caller: ClientCaller; admin: SupabaseClient }
  | { ok: false; response: NextResponse }
> {
  const resolved = await resolveDiyCaller(req);
  if (!resolved.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: resolved.error },
        { status: resolved.status }
      ),
    };
  }
  const admin = serviceClient();
  if (!admin) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error:
            "Supabase is not connected, so your request cannot be recorded. Nothing was saved.",
        },
        { status: 501 }
      ),
    };
  }
  // The role comes from the caller's own account row — read it the
  // /api/me way, never from the request.
  const { data: account, error } = await admin
    .from("accounts")
    .select("id, role")
    .eq("id", resolved.accountId)
    .maybeSingle();
  if (error || !account) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "No Immigration account exists for this login." },
        { status: 403 }
      ),
    };
  }
  const row = account as { id: string; role: string };
  return {
    ok: true,
    caller: { accountId: row.id, role: row.role },
    admin,
  };
}

export async function GET(req: Request) {
  const resolved = await callerAndClient(req);
  if (!resolved.ok) return resolved.response;
  const result = await listMyPrivacyRequests(resolved.admin, resolved.caller);
  return NextResponse.json(result.body, { status: result.status });
}

export async function POST(req: Request) {
  const resolved = await callerAndClient(req);
  if (!resolved.ok) return resolved.response;
  const body = (await req.json().catch(() => ({}))) as {
    requestType?: unknown;
    note?: unknown;
  };
  const result = await submitPrivacyRequest(resolved.admin, resolved.caller, {
    requestType: body.requestType,
    note: body.note,
  });
  return NextResponse.json(result.body, { status: result.status });
}
