// POST /api/auth/change-password — signed-in password change
// (founder-routing build, Dec 3, 2026).
//
//   * The caller must be signed in: Authorization: Bearer <token>.
//     The token is verified with the anon client; the account row
//     (role) is read with the service-role client. The role returned
//     is never trusted from the request — same pattern as /api/me.
//   * The CURRENT password must be supplied and is re-verified with
//     Supabase Auth (signInWithPassword, session discarded). A
//     session alone NEVER changes a password: a stolen session token
//     is not enough.
//   * New password: 12+ characters, confirmation must match
//     (src/lib/passwords.ts — same server rule as registration).
//   * On success the password is set with the service-role admin API
//     (admin.updateUserById) and every OTHER session is signed out
//     (admin.signOut(token, "others") — verified against the
//     installed @supabase/auth-js: signOut(jwt, scope), scopes
//     'global' | 'local' | 'others'). The current session stays
//     signed in. If the other-session sign-out fails, the password
//     change still stands and the response says so honestly
//     (otherSessionsSignedOut: false) — the caller can sign out
//     everywhere from their device instead.
//   * An audit_log entry is written (who/when only — never the
//     password). A failed audit insert never fails the request.
//   * Works for EVERY role, including founder/admin. No Google path
//     exists here at all: admin/founder change their password with
//     email + current password only, exactly as they log in.
//   * Google-only users (no password set in Auth) cannot pass the
//     current-password check — the 401 says so and points them at
//     Forgot password, which sets a password without needing the old
//     one. No password is ever logged or returned.
//
// SKELETON / NOT LIVE until env vars are set + migration 0041 has
// run (the change itself needs no new table, but the sibling reset
// flow shares the login_codes purpose column). No keys in code.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { validateChangePasswordInput } from "@/lib/passwords";
import { writeAuditLog } from "@/lib/auditLog";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "Password change is not configured — NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are not set. Nothing was changed.",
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

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return NextResponse.json(
      { error: "Sign in first — no access token was sent. Nothing was changed." },
      { status: 401 }
    );
  }

  // Passwords are never trimmed in the middle — only the confirm
  // field is compared exactly. (Leading/trailing spaces are part of
  // a password; trimming here would change what the user set.)
  const currentPassword =
    typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";
  const confirmPassword =
    typeof body.confirmPassword === "string" ? body.confirmPassword : "";
  const inputErrors = validateChangePasswordInput({
    currentPassword,
    newPassword,
    confirmPassword,
  });
  if (inputErrors.length > 0) {
    return NextResponse.json({ error: inputErrors.join(" ") }, { status: 400 });
  }

  const anon = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await anon.auth.getUser(token);
  const user = userData.user;
  if (userError || !user || !user.email) {
    return NextResponse.json(
      { error: "Your login could not be verified. Sign in again." },
      { status: 401 }
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id, role")
    .eq("auth_user_id", user.id)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      { error: "No Immigration account exists for this login." },
      { status: 403 }
    );
  }
  const accountId = (account as { id: string }).id;

  // Reauthenticate: the current password must check out. The session
  // returned here is discarded on purpose — only the password proof
  // matters, and no new session is created by this step.
  const { error: currentError } = await anon.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (currentError) {
    return NextResponse.json(
      {
        error:
          "Current password is incorrect. If you signed up without setting a password, use Forgot password on the login page instead — it sets a password without needing the old one.",
      },
      { status: 401 }
    );
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(
    user.id,
    { password: newPassword }
  );
  if (updateError) {
    return NextResponse.json(
      { error: `Password could not be changed: ${updateError.message}. Nothing was changed.` },
      { status: 500 }
    );
  }

  // Invalidate every OTHER session (this device stays signed in).
  // Best-effort: a failure here does not undo the password change,
  // but the response must say so.
  let otherSessionsSignedOut = false;
  try {
    const { error: signOutError } = await admin.auth.admin.signOut(
      token,
      "others"
    );
    otherSessionsSignedOut = !signOutError;
  } catch {
    otherSessionsSignedOut = false;
  }

  // Audit: who/when only. The detail carries no password, no email,
  // no PII of any kind (writeAuditLog scrubs sensitive keys too).
  await writeAuditLog(admin, {
    actorId: accountId,
    action: "password_changed",
    entityType: "account",
    entityId: accountId,
    detail: { method: "change_password", other_sessions_signed_out: otherSessionsSignedOut },
  });

  return NextResponse.json({
    ok: true,
    otherSessionsSignedOut,
    note: otherSessionsSignedOut
      ? "Password changed. Your other sessions were signed out — sign in again on those devices with your new password."
      : "Password changed. Your other sessions could not be signed out automatically — sign out on your other devices and sign in again with your new password.",
  });
}
