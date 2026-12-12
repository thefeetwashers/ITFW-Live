// /api/admin/privacy-requests — the founder's privacy queue
// (Dec 12, 2026 — Expert Additions Round 2, item 5).
//
//   GET   — every client's privacy request, waiting first.
//   PATCH — record the founder's decision:
//           { requestId, responseNote } — the note is REQUIRED;
//           for a deletion it must say what was deleted, what was
//           kept, and why. The lib refuses an empty answer.
//
// The caller is resolved the /api/me way (resolveAdminCaller) and
// the gate is the owner gate (requireOwner, inside the lib): role
// 'admin' OR the founder's own account id. Everyone else refused.
//
// NOTHING IS DELETED HERE. Deciding records the human decision
// (status + the answer + who + when, audit-logged). Any deletion
// itself is a manual, verified process the founder performs
// outside this route — the recorded answer is what the client
// reads back on their own door.
//
// Responses:
//   200 { ok, queue } / { ok, request }
//   400 no request named / no answer written
//   401 no / invalid token · 403 not the owner · 404 no such request
//   409 already answered (the recorded answer stands)
//   501 Supabase not configured — fail closed
//   503 storage not switched on yet (migration 0064)
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  resolveAdminCaller,
  type AdminCaller,
} from "@/lib/adminVerifications";
import {
  decidePrivacyRequest,
  listPrivacyQueue,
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

async function handle(
  req: Request,
  run: (
    admin: SupabaseClient,
    caller: AdminCaller
  ) => Promise<{ status: number; body: Record<string, unknown> }>
) {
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
          "Supabase is not connected, so the privacy queue cannot be read. Nothing is shown.",
      },
      { status: 501 }
    );
  }
  const result = await run(admin, {
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}

export async function GET(req: Request) {
  return handle(req, (admin, caller) => listPrivacyQueue(admin, caller));
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    requestId?: unknown;
    responseNote?: unknown;
  };
  return handle(req, (admin, caller) =>
    decidePrivacyRequest(admin, caller, {
      requestId: body.requestId,
      responseNote: body.responseNote,
    })
  );
}
