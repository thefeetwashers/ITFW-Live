// GET /api/admin/money-ladder — the "what 100 DIY clients can
// become" Money Ladder example (admin only).
//
// The example ($17,812) was removed from the public static site on
// Dec 3, 2026 — the founder is the only person who may see it. It
// lives in src/lib/adminVerifications.ts (server-only) and is served
// here ONLY after the admin gate: the caller is resolved the /api/me
// way (Bearer <redacted> → account row, service-role read) and a role
// in the request is never trusted; only role 'admin' passes
// (requireAdmin — the founder's preparer account, role 'preparer',
// does NOT pass; admin work is done from the admin login,
// nipteiapp@gmail.com).
//
// Responses:
//   200 { ok, example } — admin only; example is fixed arithmetic,
//       labelled EXAMPLE, not real records and not a promise
//   401 no / invalid token — sign in first
//   403 not an admin
//   501 Supabase not configured — fail closed
//
// No database read is made here (the example is fixed arithmetic,
// not records), and no DOB / A-Number / SSN / passport number is
// read, logged, or returned anywhere in this route.
import { NextResponse } from "next/server";
import {
  getMoneyLadderExample,
  resolveAdminCaller,
} from "@/lib/adminVerifications";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const caller = await resolveAdminCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const result = getMoneyLadderExample({
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}
