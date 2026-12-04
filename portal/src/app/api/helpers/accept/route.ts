// POST /api/helpers/accept — a signed-in helper accepts their
// invite by token + 6-digit code, linking their own accounts row
// to the case_family_members row (account_id + accepted_at).
//
// The helper must already be signed in with their own account
// (their own email, the normal /login flow + 6-digit email code).
// The invite link is only how they were invited; the 6-digit code
// (shared verbally by the client) is the second factor.
//
// Wrong-code guard (the login-code pattern, migration 0020): 3
// wrong codes lock the invite — the route sets expires_at to now
// and the client must re-invite. A locked-out helper is told the
// invite is no longer valid, not how many tries are left.
//
// Responses: 200 accepted; 400 bad code / bad input; 401 not signed
// in; 404 unknown invite; 409 already used / already accepted by
// another account; 410 expired or locked; 501 Supabase not
// configured; 502 a write failed. Accepting twice with the same
// account is idempotent (200, same case).
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { writeAuditLog } from "@/lib/auditLog";
import { isValidInviteCode } from "@/lib/helperAccess";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number => (typeof v === "number" ? v : 0);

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
      { ok: false, error: "Supabase is not configured, so this invite cannot be accepted right now." },
      { status: 501 }
    );
  }
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invite details are missing." },
      { status: 400 }
    );
  }
  const r = (typeof body === "object" && body !== null ? body : {}) as Row;
  const token = str(r.token).trim();
  const code = str(r.code).trim();
  if (!token || !isValidInviteCode(code)) {
    return NextResponse.json(
      { ok: false, error: "Enter the 6-digit code your client shared with you." },
      { status: 400 }
    );
  }

  const { data: inviteRow, error: inviteError } = await admin
    .from("family_invites")
    .select("id, case_id, role, invite_code, expires_at, used_at, code_attempts")
    .eq("invite_token", token)
    .eq("role", "helper")
    .maybeSingle();
  if (inviteError || !inviteRow) {
    return NextResponse.json(
      { ok: false, error: "This invite link is not valid." },
      { status: 404 }
    );
  }
  const invite = inviteRow as Row;
  if (invite.used_at !== null && invite.used_at !== undefined) {
    return NextResponse.json(
      { ok: false, error: "This invite was already used." },
      { status: 409 }
    );
  }
  const expiresAt = str(invite.expires_at);
  if (!expiresAt || new Date(expiresAt).getTime() <= Date.now()) {
    return NextResponse.json(
      { ok: false, error: "This invite has expired. Ask the client to invite you again." },
      { status: 410 }
    );
  }

  // Wrong code: count the attempt; the third wrong code locks the
  // invite (expires it now). The count lives on the invite row so
  // it survives restarts — no in-memory state is trusted.
  if (str(invite.invite_code) !== code) {
    const attempts = num(invite.code_attempts) + 1;
    if (attempts >= 3) {
      await admin
        .from("family_invites")
        .update({ code_attempts: attempts, expires_at: new Date().toISOString() })
        .eq("id", str(invite.id));
      return NextResponse.json(
        { ok: false, error: "This invite is no longer valid. Ask the client to invite you again." },
        { status: 410 }
      );
    }
    await admin
      .from("family_invites")
      .update({ code_attempts: attempts })
      .eq("id", str(invite.id));
    return NextResponse.json(
      { ok: false, error: "That code does not match this invite. Check the code and try again." },
      { status: 400 }
    );
  }

  const { data: memberRow, error: memberError } = await admin
    .from("case_family_members")
    .select("id, case_id, account_id, accepted_at, revoked_at")
    .eq("invite_id", str(invite.id))
    .eq("relationship", "Helper")
    .maybeSingle();
  if (memberError || !memberRow) {
    return NextResponse.json(
      { ok: false, error: "This invite link is not valid." },
      { status: 404 }
    );
  }
  const member = memberRow as Row;
  if (member.revoked_at !== null && member.revoked_at !== undefined) {
    return NextResponse.json(
      { ok: false, error: "This invite was removed by the client. Ask the client to invite you again." },
      { status: 410 }
    );
  }
  const existingAccountId = str(member.account_id);
  if (member.accepted_at !== null && member.accepted_at !== undefined) {
    // Already accepted: only the same account may re-accept
    // (idempotent). Another account gets a 409, never the case.
    if (existingAccountId !== caller.accountId) {
      return NextResponse.json(
        { ok: false, error: "This invite was already accepted by another account." },
        { status: 409 }
      );
    }
    return NextResponse.json({ ok: true, caseId: str(member.case_id) });
  }

  const { error: linkError } = await admin
    .from("case_family_members")
    .update({ account_id: caller.accountId, accepted_at: new Date().toISOString() })
    .eq("id", str(member.id));
  if (linkError) {
    return NextResponse.json(
      { ok: false, error: "This invite could not be accepted right now." },
      { status: 502 }
    );
  }
  await admin
    .from("family_invites")
    .update({ used_at: new Date().toISOString() })
    .eq("id", str(invite.id));

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "helper_accepted",
    entityType: "case_family_members",
    entityId: str(member.id),
    caseId: str(member.case_id),
    detail: { viaHelper: true },
  });

  return NextResponse.json({ ok: true, caseId: str(member.case_id) });
}
