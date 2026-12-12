// /api/staff-seat — the shop staff seat (Dec 12, 2026, migration
// 0064, src/lib/staffSeat.ts).
//
//   GET    — the caller's seat state. A shop owner (preparer /
//            attorney / nonprofit) gets their own seat: the plan
//            entitlement, the invite decision, and the live seat
//            row if one exists. A staff caller gets THEIR shop
//            (the owner they work for). Anyone else: 403.
//   POST   — invite a staff member { name, email }. OWNER ONLY
//            (a staff caller gets 403 — staff never manage staff).
//            Gated by decideSeatInvite() on evidence read from the
//            database: plan entitlement, subscription semantics
//            (the paywall mirror), the one-seat limit. Creates the
//            shop_staff row (status 'invited'), emails the accept
//            link through the platform SES sender, and returns the
//            6-digit code to the OWNER once, to share verbally —
//            the code is never emailed (the 0049 helper pattern).
//            The invite is still created when SES is unconfigured;
//            emailSent: false says so honestly.
//   DELETE — revoke the seat. OWNER ONLY. The row is marked
//            'revoked' (never deleted — the history stays), and an
//            accepted staff member's accounts.role flips back to
//            'client' immediately: revocation cuts access at once.
//
// Until migration 0064 runs, every method answers an honest
// not-ready (503 naming the founder's one-time database step) —
// no seat can be invited, viewed, or revoked against a table
// that does not exist.
// No DOB / A-Number / SSN / passport number is read, logged, or
// returned anywhere in this route.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { sendEmail } from "@/lib/email";
import { writeAuditLog } from "@/lib/auditLog";
import { generateInviteCode } from "@/lib/invites";
import { isFounderExempt } from "@/lib/founderExemption";
import {
  STAFF_INVITE_TTL_DAYS,
  STAFF_SEAT_LIMIT_LINE,
  STAFF_SEAT_NOT_READY_MESSAGE,
  decideSeatInvite,
  isStaffSeatTableMissing,
  loadShopSeat,
  resolveStaffShop,
  staffAcceptLink,
  staffInviteEmailSubject,
  staffInviteEmailText,
  staffSeatEntitlementForPlan,
  validateStaffInvite,
  type ShopStaffSeat,
} from "@/lib/staffSeat";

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

function fail(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

function firstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

interface Caller {
  accountId: string;
  role: string;
  email: string | null;
  fullName: string;
}

async function gate(
  req: Request
): Promise<{ ok: true; caller: Caller; admin: SupabaseClient } | { ok: false; response: NextResponse }> {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return { ok: false, response: fail(caller.error, caller.status) };
  }
  const admin = serviceClient();
  if (!admin) {
    return {
      ok: false,
      response: fail(
        "Supabase is not configured, so staff seats cannot be read. Nothing is shown.",
        501
      ),
    };
  }
  const { data: account, error } = await admin
    .from("accounts")
    .select("id, role, email, full_name")
    .eq("id", caller.accountId)
    .maybeSingle();
  if (error || !account) {
    return { ok: false, response: fail("No Immigration account exists for this login.", 403) };
  }
  const row = account as Row;
  return {
    ok: true,
    admin,
    caller: {
      accountId: caller.accountId,
      role: str(row.role),
      email: (row.email as string | null) ?? null,
      fullName: str(row.full_name),
    },
  };
}

function seatJson(seat: ShopStaffSeat | null) {
  if (!seat) return null;
  return {
    id: seat.id,
    status: seat.status,
    invitedName: seat.invitedName,
    invitedEmail: seat.invitedEmail,
    staffAccountId: seat.staffAccountId,
    expiresAt: seat.expiresAt,
    acceptedAt: seat.acceptedAt,
    revokedAt: seat.revokedAt,
    createdAt: seat.createdAt,
  };
}

export async function GET(req: Request) {
  const g = await gate(req);
  if (!g.ok) return g.response;
  const { caller, admin } = g;

  // A staff caller sees THEIR shop — the one accepted seat that
  // links them, and nothing else.
  if (caller.role === "staff") {
    const resolved = await resolveStaffShop(admin, caller.accountId);
    if (!resolved.ok) {
      if (resolved.migrationPending) {
        return fail(STAFF_SEAT_NOT_READY_MESSAGE, 503);
      }
      return fail("Your staff seat is not active. Ask your shop to invite you again.", 403);
    }
    return NextResponse.json({
      ok: true,
      mode: "staff",
      shop: {
        ownerAccountId: resolved.shop.ownerAccountId,
        ownerName: resolved.shop.ownerName,
        ownerRole: resolved.shop.ownerRole,
        plan: resolved.shop.plan,
      },
    });
  }

  if (
    caller.role !== "preparer" &&
    caller.role !== "attorney" &&
    caller.role !== "nonprofit"
  ) {
    return fail("Staff seats belong to a professional's shop.", 403);
  }

  const state = await loadShopSeat(admin, caller.accountId);
  if (state.migrationPending) {
    return fail(STAFF_SEAT_NOT_READY_MESSAGE, 503);
  }
  const entitlement = staffSeatEntitlementForPlan(state.profile?.plan ?? null);
  const decision = decideSeatInvite({
    role: caller.role,
    plan: state.profile?.plan ?? null,
    subscriptionStatus: state.profile?.subscriptionStatus ?? null,
    currentPeriodEnd: state.profile?.currentPeriodEnd ?? null,
    isFounderExempt: isFounderExempt(caller.accountId, caller.email),
    seatOccupied: state.seatOccupied,
    migrationPending: false,
  });
  return NextResponse.json({
    ok: true,
    mode: "owner",
    plan: state.profile?.plan ?? null,
    entitled: entitlement.included,
    seatLine: entitlement.line,
    decision,
    seat: seatJson(state.seat),
    seatOccupied: state.seatOccupied,
  });
}

export async function POST(req: Request) {
  const g = await gate(req);
  if (!g.ok) return g.response;
  const { caller, admin } = g;

  // Staff never manage staff — the invite is the owner's alone.
  if (caller.role === "staff") {
    return fail("Only the shop owner can invite staff.", 403);
  }
  if (
    caller.role !== "preparer" &&
    caller.role !== "attorney" &&
    caller.role !== "nonprofit"
  ) {
    return fail("Only a document preparer or an attorney with a shop can invite a staff member.", 403);
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return fail("Invite details are missing.", 400);
  }
  const validated = validateStaffInvite(body);
  if (!validated.ok) return fail(validated.error, 400);
  const input = validated.value;

  // The owner cannot seat themself (the database CHECK is the
  // backstop; this is the honest message in front of it).
  if (caller.email && input.staffEmail === caller.email.toLowerCase()) {
    return fail("You cannot invite yourself as your own staff member.", 400);
  }

  const state = await loadShopSeat(admin, caller.accountId);
  if (state.migrationPending) {
    return fail(STAFF_SEAT_NOT_READY_MESSAGE, 503);
  }
  if (!state.profile) {
    return fail("Your shop profile could not be found, so no staff member can be invited.", 404);
  }
  const decision = decideSeatInvite({
    role: caller.role,
    plan: state.profile.plan,
    subscriptionStatus: state.profile.subscriptionStatus,
    currentPeriodEnd: state.profile.currentPeriodEnd,
    isFounderExempt: isFounderExempt(caller.accountId, caller.email),
    seatOccupied: state.seatOccupied,
    migrationPending: false,
  });
  if (!decision.allowed) {
    return fail(decision.reason, 403);
  }

  const token = crypto.randomUUID();
  const code = generateInviteCode();
  const expiresAt = new Date(
    Date.now() + STAFF_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: seatRow, error: insertError } = await admin
    .from("shop_staff")
    .insert({
      profile_id: state.profile.id,
      owner_account_id: caller.accountId,
      invited_name: input.staffName,
      invited_email: input.staffEmail,
      invite_token: token,
      invite_code: code,
      status: "invited",
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (insertError || !seatRow) {
    // The unique partial index is the seat limit's backstop: a
    // race that slips past the decision lands here, and the
    // answer is still the locked limit line, never a twin seat.
    if (
      insertError &&
      (insertError.code === "23505" ||
        String(insertError.message ?? "").includes("shop_staff_one_live_seat_per_shop"))
    ) {
      return fail(STAFF_SEAT_LIMIT_LINE, 409);
    }
    if (isStaffSeatTableMissing(insertError)) {
      return fail(STAFF_SEAT_NOT_READY_MESSAGE, 503);
    }
    return fail("The staff invite could not be created.", 502);
  }
  const seatId = str((seatRow as Row).id);

  const acceptLink = staffAcceptLink(token);
  const emailResult = await sendEmail({
    to: input.staffEmail,
    subject: staffInviteEmailSubject(),
    text: staffInviteEmailText({
      staffFirstName: firstName(input.staffName),
      ownerFirstName: firstName(caller.fullName) || "Your shop owner",
      shopKind: caller.role === "attorney" ? "attorney" : "preparer",
      acceptLink,
      expiresAt,
    }),
  });

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "staff_seat_invited",
    entityType: "shop_staff",
    entityId: seatId,
    detail: { viaStaffSeat: true },
  });

  return NextResponse.json(
    {
      ok: true,
      seatId,
      // Shown to the OWNER once, to share verbally with the staff
      // member. It is never emailed (the stored copy is the
      // invite_code column on the seat row).
      code,
      acceptLink,
      expiresAt,
      emailSent: emailResult.ok,
      emailNote: emailResult.ok
        ? null
        : "Email is not connected right now, so no invite email was sent — share the link and the 6-digit code with your staff member yourself.",
    },
    { status: 201 }
  );
}

export async function DELETE(req: Request) {
  const g = await gate(req);
  if (!g.ok) return g.response;
  const { caller, admin } = g;

  if (caller.role === "staff") {
    return fail("Only the shop owner can remove staff.", 403);
  }
  if (
    caller.role !== "preparer" &&
    caller.role !== "attorney" &&
    caller.role !== "nonprofit"
  ) {
    return fail("Staff seats belong to a professional's shop.", 403);
  }

  const state = await loadShopSeat(admin, caller.accountId);
  if (state.migrationPending) {
    return fail(STAFF_SEAT_NOT_READY_MESSAGE, 503);
  }
  const seat = state.seat;
  if (!seat || (seat.status !== "invited" && seat.status !== "accepted")) {
    return fail("There is no live staff seat to remove.", 404);
  }

  const { error: revokeError } = await admin
    .from("shop_staff")
    .update({
      status: "revoked",
      revoked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", seat.id)
    .eq("owner_account_id", caller.accountId);
  if (revokeError) {
    if (isStaffSeatTableMissing(revokeError)) {
      return fail(STAFF_SEAT_NOT_READY_MESSAGE, 503);
    }
    return fail("The staff seat could not be removed right now.", 502);
  }

  // An accepted staff member loses the role at once — their
  // account goes back to a plain client account (their own login
  // and history stay theirs; the shop access ends here).
  if (seat.status === "accepted" && seat.staffAccountId) {
    await admin
      .from("accounts")
      .update({ role: "client" })
      .eq("id", seat.staffAccountId)
      .eq("role", "staff");
  }

  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "staff_seat_revoked",
    entityType: "shop_staff",
    entityId: seat.id,
    detail: { viaStaffSeat: true },
  });

  return NextResponse.json({ ok: true, revokedSeatId: seat.id });
}
