// /api/staff-seat/accept — a staff member accepts their seat
// (Dec 12, 2026, migration 0064, src/lib/staffSeat.ts).
//
// Mirrors /api/helpers/accept (the 0049 pattern):
//   GET  ?token= — a minimal public summary of the invite (shop
//        owner's first name, the invited name, expiry, status) so
//        the accept page can show who invited them. No email, no
//        code, no case data — and never the 6-digit code itself.
//   POST { token, code } — signed-in caller + invite token + the
//        6-digit code the OWNER shared verbally. The code is the
//        second factor; it is never emailed. Three wrong codes
//        expire the invite (code_attempts, migration 0064).
//
// Who may accept: a plain account (role 'client' — staff register
// free as a client first). A professional, admin, or student
// caller is refused: one account, one house — a preparer cannot
// also be someone else's staff. The signed-in account's email
// must match the invited email. On accept the seat links to the
// account and accounts.role becomes 'staff'; revoking the seat
// (DELETE /api/staff-seat) flips it back to 'client'.
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { writeAuditLog } from "@/lib/auditLog";
import {
  STAFF_SEAT_NOT_READY_MESSAGE,
  isStaffSeatTableMissing,
  isValidStaffInviteCode,
  shopStaffSeatFromRow,
  type ShopStaffSeat,
} from "@/lib/staffSeat";

export const runtime = "nodejs";

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");

const SEAT_SELECT =
  "id, profile_id, owner_account_id, staff_account_id, invited_name, invited_email, invite_code, code_attempts, status, expires_at, accepted_at, revoked_at, created_at";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

function firstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

async function seatByToken(
  admin: SupabaseClient,
  token: string
): Promise<
  | { ok: true; seat: ShopStaffSeat & { inviteCode: string; codeAttempts: number } }
  | { ok: false; response: NextResponse }
> {
  const { data, error } = await admin
    .from("shop_staff")
    .select(SEAT_SELECT)
    .eq("invite_token", token)
    .maybeSingle();
  if (error) {
    if (isStaffSeatTableMissing(error)) {
      return { ok: false, response: fail(STAFF_SEAT_NOT_READY_MESSAGE, 503) };
    }
    return { ok: false, response: fail("The staff invite could not be read.", 502) };
  }
  if (!data) {
    return { ok: false, response: fail("This staff invite link is not valid.", 404) };
  }
  const row = data as Row;
  return {
    ok: true,
    seat: {
      ...shopStaffSeatFromRow(row),
      inviteCode: str(row.invite_code),
      codeAttempts: typeof row.code_attempts === "number" ? row.code_attempts : 0,
    },
  };
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!token) {
    return fail("This staff invite link is missing its token.", 400);
  }
  const admin = serviceClient();
  if (!admin) {
    return fail("The staff invite could not be read right now.", 501);
  }
  const found = await seatByToken(admin, token);
  if (!found.ok) return found.response;
  const seat = found.seat;
  const { data: owner } = await admin
    .from("accounts")
    .select("full_name, role")
    .eq("id", seat.ownerAccountId)
    .maybeSingle();
  const expired =
    seat.status !== "accepted" && Date.parse(seat.expiresAt) < Date.now();
  return NextResponse.json({
    ok: true,
    invite: {
      invitedName: seat.invitedName,
      invitedEmail: seat.invitedEmail,
      ownerFirstName: firstName(str((owner as Row | null)?.full_name)),
      ownerRole: str((owner as Row | null)?.role),
      status: seat.status,
      expired,
      expiresAt: seat.expiresAt,
    },
  });
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return fail(caller.error, caller.status);
  }
  const admin = serviceClient();
  if (!admin) {
    return fail("The staff invite could not be accepted right now. Nothing was linked.", 501);
  }
  let body: { token?: unknown; code?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return fail("Invite details are missing.", 400);
  }
  const token = typeof body.token === "string" ? body.token : "";
  if (!token) {
    return fail("This staff invite link is missing its token.", 400);
  }
  if (!isValidStaffInviteCode(body.code)) {
    return fail("Enter the 6-digit code your shop owner shared with you.", 400);
  }
  const code = (body.code as string).trim();

  const found = await seatByToken(admin, token);
  if (!found.ok) return found.response;
  const seat = found.seat;

  const { data: accountRow, error: accountError } = await admin
    .from("accounts")
    .select("id, role, email")
    .eq("id", caller.accountId)
    .maybeSingle();
  if (accountError || !accountRow) {
    return fail("No Immigration account exists for this login.", 403);
  }
  const account = accountRow as Row;
  const callerRole = str(account.role);
  const callerEmail = str(account.email).toLowerCase();

  // Already accepted by THIS caller — idempotent success.
  if (seat.status === "accepted" && seat.staffAccountId === caller.accountId) {
    return NextResponse.json({
      ok: true,
      alreadyAccepted: true,
      seatId: seat.id,
      dashboard: "/staff-dashboard",
    });
  }
  if (seat.status === "revoked") {
    return fail("This staff invite was removed by the shop. Ask them to invite you again.", 410);
  }
  if (seat.status === "accepted") {
    return fail("This staff seat was already accepted by someone else.", 409);
  }
  if (Date.parse(seat.expiresAt) < Date.now()) {
    return fail("This staff invite expired. Ask your shop to send a new one.", 410);
  }

  // One account, one house: a professional, admin, or student
  // account cannot become someone else's staff member.
  if (callerRole === "staff") {
    return fail("You already work as staff in another shop. One staff seat per person.", 409);
  }
  if (callerRole !== "client") {
    return fail(
      "This account cannot accept a staff seat — staff sign in with their own free client account. Register free as a client with the invited email address, then open this link again.",
      403
    );
  }
  if (callerEmail !== seat.invitedEmail.toLowerCase()) {
    return fail(
      "Sign in with the email address this invite was sent to, then open this link again.",
      403
    );
  }

  // The 6-digit code — the second factor. Wrong codes are counted
  // on the seat row; the third wrong code expires the invite, so
  // a 6-digit code cannot be brute-forced.
  if (code !== seat.inviteCode) {
    const attempts = seat.codeAttempts + 1;
    const patch: Record<string, unknown> = {
      code_attempts: attempts,
      updated_at: new Date().toISOString(),
    };
    if (attempts >= 3) {
      patch.expires_at = new Date().toISOString();
    }
    await admin.from("shop_staff").update(patch).eq("id", seat.id);
    return fail(
      attempts >= 3
        ? "That code was wrong three times, so this invite is now expired. Ask your shop to send a new invite."
        : "That code does not match. Check the 6-digit code your shop owner shared with you and try again.",
      attempts >= 3 ? 410 : 400
    );
  }

  const now = new Date().toISOString();
  const { error: linkError } = await admin
    .from("shop_staff")
    .update({
      staff_account_id: caller.accountId,
      status: "accepted",
      accepted_at: now,
      updated_at: now,
    })
    .eq("id", seat.id)
    .eq("status", "invited");
  if (linkError) {
    // The one-seat-per-person partial index is the backstop.
    if (linkError.code === "23505") {
      return fail("You already work as staff in another shop. One staff seat per person.", 409);
    }
    return fail("The staff seat could not be linked right now.", 502);
  }
  const { error: roleError } = await admin
    .from("accounts")
    .update({ role: "staff" })
    .eq("id", caller.accountId)
    .eq("role", "client");
  if (roleError) {
    return fail("The staff seat was linked, but your account role could not be updated. Please try again.", 502);
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "staff_seat_accepted",
    entityType: "shop_staff",
    entityId: seat.id,
    detail: { viaStaffSeat: true },
  });

  return NextResponse.json({
    ok: true,
    seatId: seat.id,
    dashboard: "/staff-dashboard",
  });
}
