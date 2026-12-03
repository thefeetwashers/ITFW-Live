// POST /api/auth/login — Step 1 of login: prove who you are, then get
// a 6-digit email code (migration 0020). No session is created here.
//
// Two credential types, one code path:
//   * { email, password } — Email + password via Supabase Auth.
//     The password is verified with signInWithPassword on a
//     non-persisted client; the session it returns is DISCARDED.
//     Nothing is stored in a cookie until the code is verified.
//   * { email, oauthAccessToken } — Google login. The token is verified
//     with auth.getUser(token): it must belong to this email. Used by
//     /auth/callback after Supabase exchanges the Google code. The
//     OAuth session itself is not trusted for dashboards until the
//     email code is verified too — code every login, no exceptions.
//
// Then a login_codes row is written (SHA-256 hash only, never the
// plaintext code) and the code is emailed via AWS SES (platform
// sender — see src/lib/email.ts). If SES is not connected
// (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY not set) this route
// returns 501 email_not_configured: the password/OAuth check may
// have passed, but no code could be delivered and NO session was
// created. The code is NEVER returned in a response.
//
// SKELETON / NOT LIVE until env vars are set + migration 0020 has run
// + AWS SES is connected. No keys in code; values come from Vercel /
// .env.local.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  LOGIN_CODE_LOCK_MINUTES,
  LOGIN_CODE_TTL_MINUTES,
  generateLoginCode,
  hashLoginCode,
  loginCodeBlockReason,
  loginCodeExpiresAt,
  loginCodeLockSecondsLeft,
  type LoginCodeRow,
} from "@/lib/loginCodes";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import {
  checkRateLimit,
  LOGIN_CODE_REQUEST_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";

export const runtime = "nodejs";

const CODE_TTL_SECONDS = LOGIN_CODE_TTL_MINUTES * 60;

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

async function sendCodeEmail(args: {
  to: string;
  code: string;
}): Promise<{ sent: boolean; detail: string }> {
  const result = await sendEmail({
    to: args.to,
    subject: `Your Immigration with NIPTEI login code: ${args.code}`,
    text:
      `Your login code is ${args.code}.\n\n` +
      `It expires in ${LOGIN_CODE_TTL_MINUTES} minutes and can be used once. ` +
      `If you did not try to log in, ignore this email — no one can log in without the code.\n\n` +
      `Immigration with NIPTEI — https://immigration.niptei.com`,
  });
  if (!result.ok) {
    return { sent: false, detail: `${result.error} No code was delivered.` };
  }
  return { sent: true, detail: "Code emailed." };
}

export async function POST(req: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "Login is not configured — NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are not set. No code was issued and no session was created.",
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

  // Login-code requests are the credential-stuffing target: 5/minute
  // per IP + email, honest 429. This sits in front of the password /
  // OAuth check so a bot cannot burn SES sends or probe accounts.
  // The email is lower-cased for the bucket key only; it is never
  // logged or stored by the limiter.
  const loginEmail =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const loginLimited = checkRateLimit(
    rateLimitKey("auth-login", req, loginEmail || undefined),
    LOGIN_CODE_REQUEST_LIMIT.limit,
    LOGIN_CODE_REQUEST_LIMIT.windowMs
  );
  if (!loginLimited.allowed) {
    return rateLimitResponse(loginLimited.retryAfterSeconds, "login-code requests");
  }

  const email = asString(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const oauthAccessToken = asString(body.oauthAccessToken);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  }
  if (!password && !oauthAccessToken) {
    return NextResponse.json(
      { error: "A password or a Google login is required." },
      { status: 400 }
    );
  }

  const anon = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (password) {
    // Verify the password. The session returned here is discarded on
    // purpose — the email code is the second factor, and no session
    // exists until it is verified.
    //
    // D2-2 (Dec 3, 2026, dashboard-honesty fix): an unconfirmed
    // email used to get the same generic "Email or password is
    // incorrect." as a wrong password — the user could retry the
    // right password forever and never learn the email was the
    // problem. GoTrue reports an unconfirmed email with error code
    // "email_not_confirmed" (message "Email not confirmed"), so it
    // is detected here and answered plainly: the email is not
    // confirmed, click the link from registration, and contact
    // nipteiapp@gmail.com if the email never arrived. There is NO
    // resend endpoint on this platform (founder decision pending),
    // so the message never offers to resend — it points only at
    // what exists today.
    const { error } = await anon.auth.signInWithPassword({ email, password });
    if (error) {
      const code =
        typeof (error as { code?: unknown }).code === "string"
          ? (error as { code: string }).code
          : "";
      const message = typeof error.message === "string" ? error.message : "";
      if (
        code === "email_not_confirmed" ||
        message.toLowerCase().includes("email not confirmed")
      ) {
        return NextResponse.json(
          {
            error:
              "Your email is not confirmed yet. Click the confirmation link in the email we sent when you registered, then sign in. If you did not get that email, contact nipteiapp@gmail.com and an admin will confirm your email.",
            emailNotConfirmed: true,
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: "Email or password is incorrect." },
        { status: 401 }
      );
    }
  } else {
    // Verify the Google OAuth token belongs to this email.
    const { data, error } = await anon.auth.getUser(oauthAccessToken);
    if (error || !data.user || data.user.email?.toLowerCase() !== email.toLowerCase()) {
      return NextResponse.json(
        { error: "Google login could not be verified for this email." },
        { status: 401 }
      );
    }
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // The Immigration account for this email (public.accounts). Auth
  // alone is not enough: login needs the account + role.
  const { data: account, error: accountError } = await admin
    .from("accounts")
    .select("id, role")
    .eq("email", email)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      {
        error:
          "No Immigration account exists for this email. Register first — a Supabase Auth user alone is not an Immigration account.",
      },
      { status: 400 }
    );
  }

  // Founder/Admin login is email + code ONLY — never Google. The login
  // page hides the Google button for founders, and this route enforces
  // it server-side: a Google token for a founder/admin account is refused.
  if (oauthAccessToken) {
    const accountRole = (account as { role: string }).role;
    if (accountRole === "founder" || accountRole === "admin") {
      return NextResponse.json(
        {
          error:
            "Founder/Admin login is email + code only — Google sign-in is not available for Founder/Admin accounts. Use your email and password, then the email code.",
        },
        { status: 403 }
      );
    }
  }

  // D3-1 lock (Dec 3, 2026 — security/auth fix): the 15-minute lock
  // lives on the latest unused login code row, and /api/auth/verify-code
  // enforces it — but this route used to issue a fresh code without
  // ever checking it, so a locked user tapping "Resend code" got a
  // new row that became the latest and the lock was gone. Check the
  // latest unused purpose="login" row BEFORE inserting: while it is
  // locked, no new code is issued (429 + seconds left). An expired
  // row does not block — verify-code already tells the user to
  // request a new code then. This one check covers login + resend:
  // the login page resends by calling this route again.
  const { data: latestCodeRow, error: latestCodeError } = await admin
    .from("login_codes")
    .select("id, code_hash, expires_at, wrong_attempts, locked_until, used_at, created_at")
    .eq("account_id", (account as { id: string }).id)
    .eq("purpose", "login")
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestCodeError) {
    return NextResponse.json(
      {
        error: `Login code lock could not be checked: ${latestCodeError.message}. Migration 0041 (login_codes.purpose) must have run.`,
      },
      { status: 500 }
    );
  }
  if (latestCodeRow) {
    const now = new Date();
    if (loginCodeBlockReason(latestCodeRow as LoginCodeRow, now) === "locked") {
      const retryAfterSeconds = loginCodeLockSecondsLeft(
        latestCodeRow as LoginCodeRow,
        now
      );
      return NextResponse.json(
        {
          error: `Too many wrong codes — locked for ${LOGIN_CODE_LOCK_MINUTES} minutes. Try again in ${retryAfterSeconds} seconds. No new code was issued while locked.`,
          retryAfterSeconds,
        },
        { status: 429 }
      );
    }
  }

  // Purpose 'login' (migration 0041): a forgot-password code can
  // never be spent here, and this login code can never reset a
  // password — both paths filter by purpose.
  const code = generateLoginCode();
  const { error: codeError } = await admin.from("login_codes").insert({
    account_id: (account as { id: string }).id,
    email,
    code_hash: hashLoginCode(code),
    expires_at: loginCodeExpiresAt().toISOString(),
    purpose: "login",
  });
  if (codeError) {
    return NextResponse.json(
      {
        error: `Login code could not be issued: ${codeError.message}. Migration 0020 (login_codes) must have run.`,
      },
      { status: 500 }
    );
  }

  const emailResult = await sendCodeEmail({ to: email, code });
  if (!emailResult.sent) {
    return NextResponse.json(
      {
        error:
          "Email code could not be delivered. " +
          emailResult.detail +
          " No session was created.",
        stage: "code",
        emailNotConfigured: !isEmailConfigured(),
      },
      { status: 501 }
    );
  }

  return NextResponse.json({
    ok: true,
    stage: "code",
    email,
    role: (account as { role: string }).role,
    expiresInSeconds: CODE_TTL_SECONDS,
    note: `A 6-digit code was emailed to ${email}. It expires in ${LOGIN_CODE_TTL_MINUTES} minutes and can be used once. Founder/Admin get a code every login — no exceptions, no remember-this-device.`,
  });
}
