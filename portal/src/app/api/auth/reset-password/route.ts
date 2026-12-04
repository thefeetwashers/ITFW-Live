// POST /api/auth/reset-password — Step 2 of the forgot-password
// flow: verify the 6-digit reset code, then set the new password
// (founder-routing build, Dec 3, 2026).
//
//   * { email, code, newPassword, confirmPassword }. The code must
//     be the LATEST unused login_codes row with purpose
//     'password_reset' for THE account looked up by this email —
//     the code is tied to the email that requested it, so a code
//     issued for one account can never reset another account's
//     password. (The row is fetched by account_id, never by a
//     caller-supplied account id.)
//   * Code rules (migration 0020 + 0041, constants in
//     src/lib/loginCodes.ts): 6 digits, 10-minute expiry, ONE use,
//     3 wrong codes lock the code for 15 minutes. Wrong-code and
//     expired/locked states get clear messages ("code expired —
//     request a new one"), never a fake success.
//   * The password is set with the service-role admin API
//     (admin.updateUserById). NO session is created here: after a
//     reset the user signs in normally (password + email code).
//     A reset code is NOT a login code — /api/auth/verify-code only
//     reads purpose 'login', so a reset code can never log anyone in.
//   * Rate-limited like code verifications (5/minute per IP + email,
//     honest 429) in addition to the per-code lock.
//   * An audit_log entry is written (who/when only — never the
//     password). A failed audit insert never fails the request.
//   * D4-2 (Dec 3, 2026, dashboard-honesty fix — session-revocation
//     test): NOT live-proven. What was checked instead:
//     - The installed @supabase/auth-js has NO by-user-id sign-out:
//       admin.signOut(jwt, scope) requires "a valid, logged-in JWT"
//       (GoTrueAdminApi.d.ts + the Supabase admin-signOut docs) and
//       the reset flow has no caller JWT — the user is signed out by
//       definition here. Passing the user id as the jwt is NOT a
//       supported call (the docs say JWT, and a UUID is not one).
//     - Supabase's own "User sessions" doc states a session
//       terminates when "the user changes their password", so the
//       password change itself is EXPECTED to end other sessions —
//       but that is the doc's claim, not a test against THIS
//       project, and this route does not assert revocation in its
//       response. No fake revocation is performed and none is
//       claimed: the response says only what is proven (the
//       password changed) and what to do on other devices.
//     - LIVE TEST (still open — run after push, dummy account
//       only): 1. Dummy signs in on device A (keep the access
//       token) and on device B. 2. From device B (or signed out)
//       run the forgot-password + reset flow. 3. Call a
//       Bearer-protected route (e.g. GET /api/me) with device A's
//       OLD token and try refreshSession() with device A's OLD
//       refresh token — both must fail. 4. Sign in on device A
//       with the new password + email code — must succeed. Until
//       that test passes, revocation is UNPROVEN, not claimed.
//   * Works for EVERY role, including founder/admin. No Google path
//     exists here at all: admin reset is email + code only.
//   * No password is ever logged or returned.
//
// SKELETON / NOT LIVE until env vars are set + migration 0041 has
// run + AWS SES is connected. No keys in code.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  LOGIN_CODE_LOCK_MINUTES,
  LOGIN_CODE_MAX_WRONG,
  hashLoginCode,
  loginCodeBlockReason,
  loginCodeLockSecondsLeft,
  loginCodeLockedUntil,
  type LoginCodeRow,
} from "@/lib/loginCodes";
import { validateResetPasswordInput } from "@/lib/passwords";
import { writeAuditLog } from "@/lib/auditLog";
import {
  checkRateLimit,
  LOGIN_CODE_VERIFY_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "Password reset is not configured — NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are not set. Nothing was changed.",
      },
      { status: 501 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }

  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";
  const confirmPassword =
    typeof body.confirmPassword === "string" ? body.confirmPassword : "";

  const verifyLimited = checkRateLimit(
    rateLimitKey("auth-reset-password", req, email || undefined),
    LOGIN_CODE_VERIFY_LIMIT.limit,
    LOGIN_CODE_VERIFY_LIMIT.windowMs
  );
  if (!verifyLimited.allowed) {
    return rateLimitResponse(verifyLimited.retryAfterSeconds, "code verifications");
  }

  const inputErrors = validateResetPasswordInput({
    email,
    code,
    newPassword,
    confirmPassword,
  });
  if (inputErrors.length > 0) {
    return NextResponse.json({ error: inputErrors.join(" ") }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // The account is looked up by EMAIL (the address the code was
  // sent to). The code row is then fetched by that account's id —
  // a code issued for another account is invisible here.
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id, auth_user_id")
    .eq("email", email)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      {
        error:
          "No reset code is waiting for this email. Request a new code from the forgot-password page.",
      },
      { status: 400 }
    );
  }
  const accountId = (account as { id: string }).id;
  const authUserId = (account as { auth_user_id: string | null }).auth_user_id;
  if (!authUserId) {
    return NextResponse.json(
      { error: "This account has no sign-in user attached. Contact support." },
      { status: 500 }
    );
  }

  // Latest unused RESET code only — requesting a new code kills the
  // old one, and a login code can never be spent here.
  const { data: row, error: rowError } = await admin
    .from("login_codes")
    .select("id, code_hash, expires_at, wrong_attempts, locked_until, used_at, created_at, purpose")
    .eq("account_id", accountId)
    .eq("purpose", "password_reset")
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (rowError || !row) {
    return NextResponse.json(
      {
        error:
          "No reset code is waiting for this email. Request a new code from the forgot-password page.",
      },
      { status: 400 }
    );
  }
  const codeRow = row as LoginCodeRow;
  const now = new Date();
  const block = loginCodeBlockReason(codeRow, now);
  if (block === "expired") {
    return NextResponse.json(
      { error: "That code has expired (10 minutes). Request a new one." },
      { status: 400 }
    );
  }
  if (block === "locked") {
    return NextResponse.json(
      {
        error: `Too many wrong codes — locked for ${LOGIN_CODE_LOCK_MINUTES} minutes. Try again in ${loginCodeLockSecondsLeft(codeRow, now)} seconds, or request a new code after the lock lifts.`,
        retryAfterSeconds: loginCodeLockSecondsLeft(codeRow, now),
      },
      { status: 429 }
    );
  }
  if (block === "used") {
    return NextResponse.json(
      { error: "That code was already used. Request a new code." },
      { status: 400 }
    );
  }

  if (hashLoginCode(code) !== codeRow.code_hash) {
    const wrongAttempts = codeRow.wrong_attempts + 1;
    const patch: Record<string, unknown> = { wrong_attempts: wrongAttempts };
    if (wrongAttempts >= LOGIN_CODE_MAX_WRONG) {
      patch.locked_until = loginCodeLockedUntil(now).toISOString();
    }
    await admin.from("login_codes").update(patch).eq("id", codeRow.id);
    if (wrongAttempts >= LOGIN_CODE_MAX_WRONG) {
      return NextResponse.json(
        {
          error: `Incorrect code — 3 wrong codes. Locked for ${LOGIN_CODE_LOCK_MINUTES} minutes.`,
          retryAfterSeconds: LOGIN_CODE_LOCK_MINUTES * 60,
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      {
        error: `Incorrect code. ${LOGIN_CODE_MAX_WRONG - wrongAttempts} attempt${LOGIN_CODE_MAX_WRONG - wrongAttempts === 1 ? "" : "s"} left before a ${LOGIN_CODE_LOCK_MINUTES}-minute lock.`,
      },
      { status: 401 }
    );
  }

  // Correct code — burn it (one use), then set the password.
  // The burn happens BEFORE the password update so a failure after
  // this point cannot leave a live code behind; if the password
  // update itself fails, the user requests a new code.
  await admin.from("login_codes").update({ used_at: now.toISOString() }).eq("id", codeRow.id);

  const { error: updateError } = await admin.auth.admin.updateUserById(
    authUserId,
    { password: newPassword }
  );
  if (updateError) {
    return NextResponse.json(
      {
        error: `Code verified, but the password could not be changed: ${updateError.message}. Request a new code and try again.`,
      },
      { status: 500 }
    );
  }

  await writeAuditLog(admin, {
    actorId: accountId,
    action: "password_reset_completed",
    entityType: "account",
    entityId: accountId,
    detail: { method: "password_reset_code" },
  });

  return NextResponse.json({
    ok: true,
    note: "Password changed. Sign in with your new password — a 6-digit email code is still required on every login. If another device was signed in, sign out there and sign in again with the new password.",
  });
}
