// POST /api/helpers/revoke — the case CLIENT (or an admin/founder)
// removes a helper. Revocation sets revoked_at on the
// case_family_members row: the history stays, but the helper passes
// NO RLS gate afterwards (migration 0049 — is_case_participant()
// requires revoked_at IS NULL) and every API route re-checks the
// row, so a removed helper gets 403 on the next call. The invite
// itself is left alone; a revoked member row can never be
// re-accepted (the accept route refuses revoked rows).
//
// Responses: 200 revoked (or already revoked — idempotent); 400
// bad input; 401 not signed in; 403 not the case client; 404 no
// such helper; 501 Supabase not configured; 502 the write failed.
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { writeAuditLog } from "@/lib/auditLog";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { ok: false, error: caller.error },
      { status: caller.status }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: "Supabase is not configured, so no helper can be removed right now." },
      { status: 501 }
    );
  }
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Choose a helper to remove." },
      { status: 400 }
    );
  }
  const r = (typeof body === "object" && body !== null ? body : {}) as Row;
  const memberId = str(r.memberId).trim();
  if (!memberId) {
    return NextResponse.json(
      { ok: false, error: "Choose a helper to remove." },
      { status: 400 }
    );
  }
  const { data: memberRow, error: memberError } = await admin
    .from("case_family_members")
    .select("id, case_id, revoked_at")
    .eq("id", memberId)
    .eq("relationship", "Helper")
    .maybeSingle();
  if (memberError || !memberRow) {
    return NextResponse.json(
      { ok: false, error: "That helper could not be found." },
      { status: 404 }
    );
  }
  const member = memberRow as Row;
  const caseId = str(member.case_id);

  // Only the client on the case — or an admin/founder — may remove
  // a helper. The assigned preparer may not: the helper is the
  // client's own trusted person, not the preparer's.
  const { data: caseRow } = await admin
    .from("cases")
    .select("client_id")
    .eq("id", caseId)
    .maybeSingle();
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const isAdmin =
    accountRow !== null &&
    ["admin", "founder"].includes(str((accountRow as Row).role));
  const isClient =
    caseRow !== null && str((caseRow as Row).client_id) === caller.accountId;
  if (!isClient && !isAdmin) {
    return NextResponse.json(
      { ok: false, error: "Only the client on the case can remove a helper." },
      { status: 403 }
    );
  }

  if (member.revoked_at !== null && member.revoked_at !== undefined) {
    return NextResponse.json({ ok: true, alreadyRevoked: true });
  }
  const { error: revokeError } = await admin
    .from("case_family_members")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", memberId);
  if (revokeError) {
    return NextResponse.json(
      { ok: false, error: "That helper could not be removed right now." },
      { status: 502 }
    );
  }
  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "helper_revoked",
    entityType: "case_family_members",
    entityId: memberId,
    caseId,
    detail: { viaHelper: true },
  });
  return NextResponse.json({ ok: true });
}
