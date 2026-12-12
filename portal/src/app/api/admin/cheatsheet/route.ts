// GET /api/admin/cheatsheet — the founder's USCIS Filing Bundles
// Cheatsheet (owner / admin only).
//
// The cheatsheet content lives in src/lib/ownerCheatsheet.ts
// (server-only) and is served here ONLY after the existing admin
// gate — the same gate as /api/admin/money-ladder: the caller is
// resolved the /api/me way (Bearer <redacted> -> account row,
// service-role read) via resolveAdminCaller, and a role in the
// request is never trusted. getOwnerCheatsheet then applies
// requireAdmin (role 'admin' — the admin login,
// nipteiapp@gmail.com) PLUS a cheatsheet-only widening (founder
// decision Dec 10, 2026): the founder's own preparer account
// (thefeetwashers@gmail.com) also passes, matched by her exact
// account id via isFounderAccountId — never by role 'preparer'
// in general. (Dec 12, 2026: the founder's one-login decision
// widened the OTHER admin routes — verifications, clients,
// payments, money-ladder, shops — to the same founder-account
// composition via requireOwner in adminVerifications.ts; this
// route's own gate is unchanged.)
//
// Responses:
//   200 { ok, cheatsheet } — admin, or the founder's own account
//   401 no / invalid token — sign in first
//   403 not an admin — error body only, never any content
//   501 Supabase not configured — fail closed
//
// No database read is made here (the cheatsheet is fixed desk
// reference content, not records), and no DOB / A-Number / SSN /
// passport number is read, logged, or returned anywhere in this
// route.
import { NextResponse } from "next/server";
import { resolveAdminCaller } from "@/lib/adminVerifications";
import { getOwnerCheatsheet } from "@/lib/ownerCheatsheet";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const caller = await resolveAdminCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const result = getOwnerCheatsheet({
    accountId: caller.accountId,
    role: caller.role,
  });
  return NextResponse.json(result.body, { status: result.status });
}
