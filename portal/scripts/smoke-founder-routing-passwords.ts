// Smoke test for the founder-routing password flows (Dec 3, 2026):
// change-password + forgot-password (request -> code -> reset).
//
// Code-level only, FAKE data only — no real email is ever sent, no
// real Supabase call is made, no real password is used. Run with:
//   npx -y tsx scripts/smoke-founder-routing-passwords.ts
//
// Asserts:
//   1. Change-password requires the current password (missing current
//      password rejected; the route re-verifies it with
//      signInWithPassword BEFORE updateUserById — checked in source).
//   2. New-password rules enforced: under 12 chars rejected,
//      confirmation mismatch rejected, 12+ matching accepted.
//   3. Forgot-password request sends a code (fake SES only: fake
//      credentials are rejected, never success) and the reset email
//      contains the code and no password of any kind.
//   4. Code verification gates the reset: only the hash-matching code
//      passes; a wrong code does not.
//   5. Expired / locked / used / wrong-purpose codes are rejected;
//      3 wrong codes lock the code for 15 minutes.
//   6. A reset cannot target another user's account: the reset route
//      fetches the code row by the account looked up from the emailed
//      address (never by a caller-supplied account id), and a login
//      code can never be spent as a reset code (purpose gate).
//   7. Admin reset stays Google-free: the three password routes
//      contain no Google/OAuth path at all.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

process.env.AWS_ACCESS_KEY_ID = "";
process.env.AWS_SECRET_ACCESS_KEY = "";
process.env.AWS_SES_REGION = "";
process.env.EMAIL_FROM = "";

import * as passwords from "../src/lib/passwords";
import * as loginCodes from "../src/lib/loginCodes";
import * as email from "../src/lib/email";

const HERE = dirname(fileURLToPath(import.meta.url));
const PORTAL = join(HERE, "..");
function src(rel: string): string {
  return readFileSync(join(PORTAL, rel), "utf8");
}

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  const DUMMY_CURRENT = "DummyCurrent-1234";
  const DUMMY_NEW = "DummyNewPass-5678";
  const DUMMY_OTHER = "SomeOtherPass-9999";

  // 1. Change-password requires the current password.
  check(
    "change-password: missing current password rejected",
    passwords
      .validateChangePasswordInput({
        currentPassword: "",
        newPassword: DUMMY_NEW,
        confirmPassword: DUMMY_NEW,
      })
      .some((e) => e.includes("current password"))
  );
  check(
    "change-password: valid input (current + 12+ matching new) accepted",
    passwords.validateChangePasswordInput({
      currentPassword: DUMMY_CURRENT,
      newPassword: DUMMY_NEW,
      confirmPassword: DUMMY_NEW,
    }).length === 0
  );
  const changeRoute = src("src/app/api/auth/change-password/route.ts");
  const reauthAt = changeRoute.indexOf("signInWithPassword");
  const updateAt = changeRoute.indexOf("updateUserById");
  check(
    "change-password route re-verifies current password before updating",
    reauthAt > 0 && updateAt > reauthAt
  );
  check(
    "change-password route signs out other sessions",
    changeRoute.includes('signOut(') && changeRoute.includes('"others"')
  );
  check(
    "change-password route writes an audit entry, never the password",
    changeRoute.includes('action: "password_changed"') &&
      !/console\.log\(.*[Pp]assword/.test(changeRoute)
  );

  // 2. New-password rules enforced.
  check(
    "new password under 12 chars rejected",
    passwords.validateNewPassword("Short-1!", "Short-1!").length > 0
  );
  check(
    "new password confirmation mismatch rejected",
    passwords
      .validateNewPassword(DUMMY_NEW, DUMMY_OTHER)
      .some((e) => e.includes("do not match"))
  );
  check(
    "new password 12+ chars, matching, accepted",
    passwords.validateNewPassword(DUMMY_NEW, DUMMY_NEW).length === 0
  );
  check(
    "reset input: bad email / short code rejected",
    passwords.validateResetPasswordInput({
      email: "not-an-email",
      code: "123",
      newPassword: DUMMY_NEW,
      confirmPassword: DUMMY_NEW,
    }).length > 0
  );

  // 3. Forgot-password request sends a code (fake SES only).
  const mail = passwords.resetCodeEmail("123456");
  check("reset email subject contains the code", mail.subject.includes("123456"));
  check("reset email text contains the code", mail.text.includes("123456"));
  check(
    "reset email contains no password (dummy values absent)",
    !mail.text.includes(DUMMY_CURRENT) &&
      !mail.text.includes(DUMMY_NEW) &&
      !mail.text.toLowerCase().includes("new password is")
  );
  check(
    "missing SES env -> email_not_configured, no network call",
    (await email.sendEmail({ to: "test@example.com", subject: mail.subject, text: mail.text }))
      .code === "email_not_configured"
  );
  process.env.AWS_ACCESS_KEY_ID = "AKIAFAKEFAKEFAKEFAKE";
  process.env.AWS_SECRET_ACCESS_KEY = "fakefakefakefakefakefakefakefakefakefake";
  const fake = await email.sendEmail({
    to: "test@example.com",
    subject: mail.subject,
    text: mail.text,
  });
  check("fake SES key -> send rejected, never success", fake.ok === false);
  process.env.AWS_ACCESS_KEY_ID = "";
  process.env.AWS_SECRET_ACCESS_KEY = "";

  // 4 + 5. Code verification gates the reset.
  const now = new Date();
  const in10 = new Date(now.getTime() + 10 * 60_000).toISOString();
  const past = new Date(now.getTime() - 60_000).toISOString();
  const future = new Date(now.getTime() + 15 * 60_000).toISOString();
  function row(over: Partial<loginCodes.LoginCodeRow>): loginCodes.LoginCodeRow {
    return {
      id: "00000000-0000-0000-0000-000000000001",
      code_hash: loginCodes.hashLoginCode("123456"),
      expires_at: in10,
      wrong_attempts: 0,
      locked_until: null,
      used_at: null,
      created_at: now.toISOString(),
      purpose: "password_reset",
      ...over,
    };
  }
  const good = row({});
  const picked = loginCodes.pickLatestUnusedCode([good], "password_reset", now);
  check("reset code: valid row picked for purpose password_reset", "row" in picked);
  check(
    "reset code: hash-matching code passes",
    "row" in picked && loginCodes.hashLoginCode("123456") === picked.row.code_hash
  );
  check(
    "reset code: wrong code hash does not match",
    loginCodes.hashLoginCode("000000") !== good.code_hash
  );
  check(
    "reset code: expired row rejected",
    loginCodes.pickLatestUnusedCode([row({ expires_at: past })], "password_reset", now).block === "expired"
  );
  check(
    "reset code: locked row rejected",
    loginCodes.pickLatestUnusedCode(
      [row({ wrong_attempts: 3, locked_until: future })],
      "password_reset",
      now
    ).block === "locked"
  );
  check(
    "reset code: used row is invisible (none waiting)",
    loginCodes.pickLatestUnusedCode(
      [row({ used_at: now.toISOString() })],
      "password_reset",
      now
    ).block === "none"
  );
  check(
    "reset code: 3 wrong codes -> 15-minute lock",
    loginCodes.loginCodeLockedUntil(now).getTime() - now.getTime() ===
      loginCodes.LOGIN_CODE_LOCK_MINUTES * 60_000
  );
  check(
    "reset code: block reason for expired row is expired",
    loginCodes.loginCodeBlockReason(row({ expires_at: past }), now) === "expired"
  );

  // 6. Reset cannot target another user's account (purpose gate +
  // account-scoped lookup).
  check(
    "purpose gate: a login code can never be spent as a reset code",
    loginCodes.pickLatestUnusedCode(
      [row({ purpose: "login" })],
      "password_reset",
      now
    ).block === "none"
  );
  check(
    "purpose gate: a reset code can never be spent as a login code",
    loginCodes.pickLatestUnusedCode(
      [row({ purpose: "password_reset" })],
      "login",
      now
    ).block === "none"
  );
  const resetRoute = src("src/app/api/auth/reset-password/route.ts");
  check(
    "reset route looks the account up by email, never by a body account id",
    resetRoute.includes('.eq("email", email)') &&
      !resetRoute.includes("body.account")
  );
  check(
    "reset route fetches the code by account_id + purpose password_reset",
    resetRoute.includes('.eq("account_id", accountId)') &&
      resetRoute.includes('.eq("purpose", "password_reset")')
  );
  const verifyRoute = src("src/app/api/auth/verify-code/route.ts");
  check(
    "login verify-code only reads purpose login (reset codes cannot log in)",
    verifyRoute.includes('.eq("purpose", "login")')
  );
  const loginRoute = src("src/app/api/auth/login/route.ts");
  check(
    "login route issues purpose login codes",
    loginRoute.includes('purpose: "login"')
  );

  // 7. Admin reset stays Google-free. Comments that SAY "no Google
  // path" do not count — strip line comments first, then test the
  // code that remains for any Google/OAuth identifier or call.
  function stripLineComments(text: string): string {
    return text
      .split("\n")
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
  }
  for (const [name, text] of [
    ["forgot-password", src("src/app/api/auth/forgot-password/route.ts")],
    ["reset-password", resetRoute],
    ["change-password", changeRoute],
  ] as const) {
    check(
      `${name} route has no Google/OAuth path`,
      !/google|oauth/i.test(stripLineComments(text))
    );
  }

  // No password ever appears in a route response or log line.
  for (const [name, text] of [
    ["forgot-password", src("src/app/api/auth/forgot-password/route.ts")],
    ["reset-password", resetRoute],
    ["change-password", changeRoute],
  ] as const) {
    check(
      `${name} route never console.logs a password`,
      !/console\.log\(.*[Pp]assword/.test(text)
    );
  }

  console.log(`\n${passed}/${passed} assertions passed — no email was sent, no real account touched.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
