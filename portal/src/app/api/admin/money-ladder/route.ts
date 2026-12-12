// GET /api/admin/money-ladder — the "what 100 DIY clients can
// become" Money Ladder example (owner only).
//
// The example ($17,812) was removed from the public static site on
// Dec 3, 2026 — the founder is the only person who may see it. It
// lives in src/lib/adminVerifications.ts (server-only) and is served
// here ONLY after the owner gate: the caller is resolved the /api/me
// way (Bearer <redacted> → account row, service-role read) and a role
// in the request is never trusted; role 'admin' (the admin account,
// nipteiapp@gmail.com — now the spare key) OR the founder's own
// account id passes (requireOwner, Dec 12, 2026 — one login, two
// views; before that date only the admin login passed).
//
// Responses:
//   200 { ok, example } — owner only; example is fixed arithmetic,
//       labelled EXAMPLE, not real records and not a promise
//   401 no / invalid token — sign in first
//   403 not the founder's own login and not the admin account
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
