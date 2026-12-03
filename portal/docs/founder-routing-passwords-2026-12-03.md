# Founder-routing password flows — Dec 3, 2026

Scope addition to the founder-routing build: the admin password is
temporary ("for now") and must be changeable later, and ANY user must
be able to update and change their own password. Built locally, NOT
pushed, NOT deployed, nothing written to Supabase, no account or Auth
user created. No `npm run build` was run (coordinator owns the final
build); verification is `npx tsc --noEmit` + the smoke script only.

## 1. otp_expired investigation — finding

**The cause of the Dec 3 instant `otp_expired` could NOT be
established from code, and the Supabase recovery-link path was
therefore NOT used. The forgot-password flow was built on the
portal's proven `login_codes` mechanism instead.**

What the code search found:

- The portal has NO forgot-password / recovery handling at all.
  Grep across `portal/src` for `recovery`, `reset`,
  `type=recovery`, `otp_expired` returns nothing in auth code
  (the only `reset` hits are unrelated: case-tool and DIY text).
  There is no `resetPasswordForEmail` call anywhere, and no page
  consumes a recovery token.
- `/auth/callback` only handles Google OAuth: it exchanges a PKCE
  `?code=` via `exchangeCodeForSession` or reads an implicit-flow
  session, then routes to `/login?step=code` or `/onboarding`. It
  never checks `type=recovery`. A Supabase recovery link pointing
  at the Site URL would land on a page that has no recovery
  handling at all.
- Supabase Auth URL configuration (Site URL / Redirect URLs /
  email templates) lives in the Supabase dashboard, NOT in this
  repo — there is no `config.toml` in the repo and no Supabase
  config file to inspect. The Site URL / allow-list therefore
  cannot be verified from code, and no config cause (redirect
  mismatch, wrong environment/project, template link shape) can
  be confirmed or ruled out from here.
- Candidate causes that remain UNPROVEN (none could be checked
  from code): an older recovery token invalidated by a newer link
  being issued for the same user; the link generated against a
  different project/environment than the one clicked; the one-use
  token consumed by an earlier click or by an email client's link
  prefetch (a known real-world cause of instant `otp_expired` —
  the scanner clicks first, the human click then finds a dead
  token); a redirect-URL mismatch rejecting the token on return.
  None of these is claimed as the cause.

Consequence: the recovery-link path is NOT fixed (there was no
concrete config/code cause to fix), and it is NOT relied on. The
forgot-password flow uses 6-digit codes through the already-proven
`login_codes` + SES path, which has worked live repeatedly for
login. The dashboard recovery-link question is still open for the
parent to check in the Supabase dashboard (Site URL, Redirect
URLs, whether more than one recovery email was issued, and whether
the mailbox prefetches links) — it does not block this build.

## 2. What was built

### Change password (signed in) — `/account/settings`

- New page `portal/src/app/account/settings/page.tsx`. Signed-in
  gate via the Supabase session; not signed in → prompt + link to
  `/login`. Linked from the PortalShell user menu ("Account
  settings") and from the login page footer path.
- New API `POST /api/auth/change-password`
  (`portal/src/app/api/auth/change-password/route.ts`):
  - Bearer-token auth (verified with the anon client; account
    looked up server-side by `auth_user_id`, same pattern as
    `/api/me`). Every role works, including founder/admin.
  - Current password REQUIRED and re-verified with
    `signInWithPassword` (session discarded). A session alone
    never changes a password.
  - New password 12+ chars + confirmation match
    (`src/lib/passwords.ts` — same server rule as registration).
    The live strength meter from registration (`passwordChecks`
    in `RoleForms.tsx`) is shown; it is guidance only, the server
    enforces length + match.
  - Password set via service-role `admin.updateUserById`.
  - Other sessions signed out via `admin.signOut(token, "others")`
    (verified against installed `@supabase/auth-js`:
    `signOut(jwt, scope)`, scopes `global | local | others`).
    Best-effort: if it fails, the change still stands and the
    response says so honestly (`otherSessionsSignedOut: false`).
  - `audit_log` entry `password_changed` (who/when only — never
    the password; best-effort, never fails the request).
  - No Google path anywhere in the page or the route.
  - Google-only users (no password in Auth) fail the current-
    password check with an honest 401 pointing them at Forgot
    password, which sets a password without needing the old one.

### Forgot password (request → code → new password) — `/forgot-password`

- New page `portal/src/app/forgot-password/page.tsx` (step 1
  email → step 2 code + new password with the strength meter →
  success + link to `/login`). Linked from the login page
  ("Forgot your password?").
- New API `POST /api/auth/forgot-password`: issues a `login_codes`
  row with `purpose: 'password_reset'` (migration 0041) and emails
  the 6-digit code via SES (`resetCodeEmail` in
  `src/lib/passwords.ts`). No account enumeration — unknown emails
  get the same generic success message and no code. Email not
  configured → honest 501, nothing claimed. Rate-limited like
  login-code requests (5/minute per IP + email, honest 429).
  The code is NEVER returned in a response.
- New API `POST /api/auth/reset-password`: verifies the code
  against the LATEST unused `purpose='password_reset'` row for the
  account looked up by the emailed address — the code is tied to
  the email that requested it, so a code for one account can never
  reset another's password (the account id is never read from the
  request body). Same rules as login codes: 10-minute expiry, one
  use, 3 wrong codes lock 15 minutes; clear "code expired —
  request a new one" / locked states; rate-limited like code
  verifications. On success the code is burned, then
  `admin.updateUserById` sets the password, and an `audit_log`
  entry `password_reset_completed` is written. NO session is
  created — the user signs in normally afterwards (password +
  email code). No Google path anywhere.
- A reset code can never log anyone in and a login code can never
  reset a password: see §3.

### Shared helpers — `portal/src/lib/passwords.ts` (new)

Pure functions only (no Supabase, no email): `MIN_PASSWORD_LENGTH
= 12`, `validateNewPassword`, `validateChangePasswordInput`,
`validateResetPasswordInput`, `resetCodeEmail`. No password is
ever logged or returned by anything in this file.

### Migration 0041 (file only — NOT applied)

`supabase/migrations/0041_itfw_password_reset_purpose.sql` adds
`login_codes.purpose text NOT NULL DEFAULT 'login' CHECK
(purpose IN ('login', 'password_reset'))` + a
`(account_id, purpose, created_at desc)` index. Existing rows
default to `'login'`, so the login flow is unchanged. **This
migration must run before the forgot-password flow works live**
(the routes answer an honest 500 naming migration 0041 until it
has run). It was NOT applied here — no Supabase writes in this
build.

## 3. Login-flow hooks (the only changes to the login flow)

Two one-line changes, both required so the shared table cannot
cross-spend codes:

- `src/app/api/auth/login/route.ts`: the login-code insert now
  sets `purpose: "login"`.
- `src/app/api/auth/verify-code/route.ts`: the code lookup now
  filters `.eq("purpose", "login")` — a reset code sitting in the
  table cannot be spent as a login code.

`src/lib/loginCodes.ts` gained the purpose constants
(`LOGIN_CODE_PURPOSES`, `LoginCodePurpose`, `isLoginCodePurpose`),
a `purpose` field on `LoginCodeRow`, and a pure
`pickLatestUnusedCode(rows, purpose, now)` mirror of the route
query so the smoke test can prove the purpose gate with fake rows.

No other login behaviour changed: password + 6-digit code, same
expiry/lock rules, founder/admin still email + code only.

## 4. Files changed

New:

- `portal/src/lib/passwords.ts`
- `portal/src/app/api/auth/change-password/route.ts`
- `portal/src/app/api/auth/forgot-password/route.ts`
- `portal/src/app/api/auth/reset-password/route.ts`
- `portal/src/app/account/settings/page.tsx`
- `portal/src/app/forgot-password/page.tsx`
- `portal/scripts/smoke-founder-routing-passwords.ts`
- `supabase/migrations/0041_itfw_password_reset_purpose.sql`
- `portal/docs/founder-routing-passwords-2026-12-03.md` (this report)

Edited:

- `portal/src/lib/loginCodes.ts` — purpose constants + `purpose`
  on `LoginCodeRow` + `pickLatestUnusedCode`.
- `portal/src/lib/auditLog.ts` — two new `AuditAction` values
  only (`password_changed`, `password_reset_completed`).
  (`audit.ts` itself was NOT touched.)
- `portal/src/app/api/auth/login/route.ts` — insert sets
  `purpose: "login"`.
- `portal/src/app/api/auth/verify-code/route.ts` — lookup
  filters `purpose: "login"`.
- `portal/src/app/login/page.tsx` — "Forgot your password?"
  link under the email/password form.
- `portal/src/components/portal/PortalShell.tsx` — "Account
  settings" link in the user menu.

NOT touched: `stripePrices.ts` (`LOCKED_STRIPE_PRICE_COUNT` still
132 — derived from the locked price list, file untouched);
founder.ts, leads/freeTools/intakeCalculator/
SmartIntakeCalculator/bookings/quote-requests, my-cases/
caseReadiness, admin/verifications, webhookRecords.ts,
paywall.ts, invoices, BillingPipeline, stripeConnect, audit.ts,
index.html, scanner.

## 5. Verification

- `npx tsc --noEmit` — exit 0. (Note: one intermediate run
  showed an error in `src/lib/scanner.ts:251`, a file this build
  never touched; a later run with no further edits to that file
  passed — it appears to have been a concurrent edit by another
  stream. Final state: exit 0.)
- `npx -y tsx scripts/smoke-founder-routing-passwords.ts` —
  **34/34 assertions passed**. Fake data only, fake SES
  credentials only, no real email sent, no real account touched.
  Covers: change-password requires current password (and the
  route re-verifies it before `updateUserById`); new-password
  rules (12+, match); forgot-password sends a code (fake SES
  rejected, never success) and the reset email contains the code
  and no password; code verification gates the reset (hash match
  only); expired/locked/used/wrong-purpose codes rejected;
  3-wrong → 15-minute lock; reset cannot target another account
  (account looked up by email, code fetched by that account's id
  + purpose, never by a body-supplied id); purpose gate both
  directions; all three password routes Google/OAuth-free
  (comments stripped before the check); no route console.logs a
  password.
- NOT run, per the task: `npm run build` (coordinator owns the
  final build), no push, no deploy, no Supabase writes.

## 6. What still needs live testing (parent)

1. **Run migration 0041** in Supabase (dashboard / migration
   run) — the forgot-password flow 500s honestly until it has run.
   Change-password itself needs no new table.
2. **SES live**: request a reset code for a real account and
   confirm the email arrives (sender `updates@niptei.com` must be
   verified; sandbox recipients must be verified identities).
3. **End-to-end forgot-password**: request → code → new password
   → sign in with the new password + a fresh login code. Confirm
   the old password no longer works, the code cannot be reused,
   and an expired code (wait 10 minutes) is refused with the
   "expired — request a new one" message.
4. **End-to-end change-password** (including the admin account
   once created): current password wrong → 401, nothing changed;
   correct → success, and other sessions are signed out (sign in
   on a second device first, change on the first, confirm the
   second session is dead). Confirm the audit_log rows land
   (`password_changed`, `password_reset_completed`, no password
   in the detail).
5. **Cross-use check live**: request a reset code, then try it as
   a login code (must fail), and request a login code, then try it
   as a reset code (must fail).
6. **Session revocation after a RESET** (not a change): the reset
   route has no caller JWT, so it cannot call
   `admin.signOut(jwt, "others")` — whether GoTrue revokes
   existing sessions on `updateUserById` password change is NOT
   verified here. Live-test: sign in on a second device, reset
   the password from a first device, and check whether the second
   session still works. If it does, that is a follow-up (explicit
   sign-out of all sessions after a reset needs a server-side
   session-revocation path).
7. **Dashboard recovery-link question** (open, does not block
   this build): check Site URL / Redirect URLs in the Supabase
   dashboard and whether more than one recovery email was issued
   or the mailbox prefetches links, to close the Dec 3
   `otp_expired`. No Supabase recovery link is used by this build
   either way.
8. **Google-only users**: a user who signed up with Google and
   never set a password cannot use change-password (by design —
   no current password to verify) and must use Forgot password;
   live-test that path once for such a user.
