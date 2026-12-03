// POST /api/auth/forgot-password — Step 1 of the forgot-password
// flow: issue a 6-digit reset code by email (founder-routing build,
// Dec 3, 2026).
//
//   * { email } only. The code is a login_codes row with purpose
//     'password_reset' (migration 0041) — the PROVEN login-code
//     mechanism (SHA-256 hash only, 10-minute expiry, one use,
//     3 wrong codes lock 15 minutes), sent by the platform SES sender
//     (src/lib/email.ts). No Supabase recovery link is used: the
//     Dec 3 dashboard recovery link expired instantly (otp_expired)
//     and no cause for that could be established from code — see
//     portal/docs/founder-routing-passwords-2026-12-03.md.
//   * No account enumeration: an unknown email gets the SAME generic
//     success message as a known one, and no code is issued for it.
//   * Rate-limited like login-code requests (5/minute per IP +
//     email, honest 429).
//   * Email not configured → honest 501, no code delivered, nothing
//     claimed. The code is NEVER returned in a response.
//   * Works for EVERY role, including founder/admin. No Google path
//     exists here at all — admin reset is email + code only, exactly
//     as admin login is.
//   * No password is involved in this step at all — nothing to log
//     or leak.
//
// SKELETON / NOT LIVE until env vars are set + migration 0041 has
// run + AWS SES is connected. No keys in code.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  LOGIN_CODE_TTL_MINUTES,
  generateLoginCode,
  hashLoginCode,
  loginCodeExpiresAt,
} from "@/lib/loginCodes";
import { resetCodeEmail } from "@/lib/passwords";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  checkRateLimit,
  LOGIN_CODE_REQUEST_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

export const runtime = "nodejs";

/** The same answer for known and unknown emails — never confirm
 *  whether an account exists for an address. */
const GENERIC_OK =
  "If an account exists for this email, a 6-digit reset code was sent. It expires in 10 minutes and can be used once.";

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "Password reset is not configured — NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are not set. No code was issued.",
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
  const limited = checkRateLimit(
    rateLimitKey("auth-forgot-password", req, email || undefined),
    LOGIN_CODE_REQUEST_LIMIT.limit,
    LOGIN_CODE_REQUEST_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "reset-code requests");
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  }

  // Email must be sendable before anything is issued: otherwise the
  // user would wait for a code that can never arrive.
  if (!isEmailConfigured()) {
    return NextResponse.json(
      {
        error:
          "Email sending is not connected (AWS SES not configured), so no reset code could be delivered. No code was issued.",
        emailNotConfigured: true,
      },
      { status: 501 }
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (accountError || !account) {
    // Unknown email: same generic answer, no code, no email.
    return NextResponse.json({ ok: true, message: GENERIC_OK });
  }

  const code = generateLoginCode();
  const { error: codeError } = await admin.from("login_codes").insert({
    account_id: (account as { id: string }).id,
    email,
    code_hash: hashLoginCode(code),
    expires_at: loginCodeExpiresAt().toISOString(),
    purpose: "password_reset",
  });
  if (codeError) {
    return NextResponse.json(
      {
        error: `Reset code could not be issued: ${codeError.message}. Migration 0041 (login_codes purpose) must have run.`,
      },
      { status: 500 }
    );
  }

  const mail = resetCodeEmail(code);
  const emailResult = await sendEmail({
    to: email,
    subject: mail.subject,
    text: mail.text,
  });
  if (!emailResult.ok) {
    return NextResponse.json(
      {
        error:
          "Reset code could not be delivered. " +
          emailResult.error +
          " No code was delivered (the unused code expires in 10 minutes — request a new one once email is fixed).",
        stage: "code",
        emailNotConfigured: !isEmailConfigured(),
      },
      { status: 501 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: GENERIC_OK,
    expiresInSeconds: LOGIN_CODE_TTL_MINUTES * 60,
  });
}
