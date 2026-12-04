# Dashboard Honesty Fixes — 2026-12-03

Go-live audit §7, client-facing honesty fixes. Build + verify only — NO push,
nothing live from this build. Base = the working tree in ~/workspace/itfw-live
(local git HEAD 0bac70d + untracked portal/).

Fix 1 was completed by the first coordinator (Dec 3 ~5:08 PM) and is recapped
in §1; Fixes 2–6 were completed by the continuation (this run). The smoke
script covers all six fixes plus the platform guards.

## 1. Fix 1 — Preparer dashboard demo mounts + server-side role gate (COMPLETE, first coordinator)

`portal/src/app/api/preparer-dashboard/route.ts` was rewritten against the
real code: the phantom imports (`@/lib/supabaseServer`, `@/lib/diyAuth`,
`@/lib/vault`, `isReferralLeadRow`) — modules that never existed anywhere in
the tree — were replaced with the real helpers, verified by reading the
sibling routes first: `resolveDiyCaller` from `@/lib/diy`, a local
`serviceClient()` (env vars → null → 501, copied from `/api/my-cases`),
`VaultDocumentInput`/`VaultDocumentKind` from `@/lib/vaultExpiry`,
`RenewalInput`/`RenewalType` from `@/lib/renewals`. Three further real type
errors in the same file were fixed the same way (`[...new Set(...)]` →
`Array.from(new Set(...))`; renewals columns → `renewal_type` /
`nudge_language`; vault fields → `kind`/`label`/`expiresOn` with the real
`VaultDocumentKind` union). `PreparerDashboard.tsx`: one line,
`@/lib/vault` → `@/lib/vaultExpiry`. Bearer auth required; role gate is
server-side (professional roles only). Root cause of the bad imports: the
coordinator's pre-compaction context recorded modules that never existed.
Lesson recorded in this build: verify every import against the LIVE tree
before using it.

NOT touched by the continuation. The smoke asserts no phantom imports
remain (the route header's own explanatory comment names the old modules —
the check is for live imports, not mentions).

## 2. Fix 2 — Packet Audit wired to REAL data (COMPLETE)

**Was:** `portal/src/app/portal/packet-audit/page.tsx` rendered the hardcoded
example audit items for a made-up Form I-130 case, behind a banner that said
"Example data — not live", and was linked from the client nav
(`PortalShell.tsx` nav-audit, `/portal/page.tsx` priority actions +
"Open Packet Audit →").

**Now:** the page is a client component that reads the signed-in caller's
REAL cases from GET `/api/my-cases` — the exact pattern `/portal/page.tsx`
uses (session token from `getSupabase().auth.getSession()`, `Authorization:
Bearer <token>`, never an account id from the URL) — and renders the
`packet_audit_items` rows the route already returns per case (`auditItems` +
`readiness`, canonical scorer `computePacketReadiness` over the stored rows).
Case picker when the caller has more than one case. The nav links stay:
they now point at a real page.

**States (all honest, none falls back to example data):**
- loading — "Loading your packet audit…"
- signed-out — "Sign in to see your packet audit" + sign-in link.
- unavailable (fetch/403/501/502) — "Your packet audit could not be
  loaded… no audit is guessed and no example is substituted."
- signed-in, no cases — "No case on file yet" + intake link.
- signed-in, case, not audited — "No audit yet": no score, because a
  score of 0% would claim a failed audit that never happened.
- signed-in, case, audited — real score meter, real blocking items, real
  item list (label + rule + status + blocking; weight/detail are not
  returned by `/api/my-cases`, so they are not shown — nothing invented).

**Generate-packet section:** explains the gate the route enforces (100% +
all blocking items cleared + balance paid/current; 409 until ready, 402
while a balance is due; generated packet is always a DRAFT). The button
stays disabled and explanatory — generation itself happens from the case
via POST `/api/generate-packet`, which re-checks the audit at run time.
(The route's caller authentication was the security/auth fix build's
B5 — completed separately Dec 3 ~5:05 PM; this build does not touch it.)
The old "Fix the address gap in the Questionnaire" link (tied to the
example's address gap) is replaced with a plain "Open the Questionnaire →"
link.

## 3. Fix 3 — Register-page dev box removed (COMPLETE)

`portal/src/app/register/page.tsx` lines 114–118 deleted: the amber box that
said "Registration posts to /api/register-role (Supabase Auth +
public.accounts / professional_profiles / student_profiles)…" — internal
route and table names on a public page. No replacement copy; the page's
remaining disclosure ("not a law firm…") is untouched.

## 4. Fix 4 — D1-1 profile-insert cleanup (COMPLETE)

**Was:** `POST /api/register-role` created the Auth user + `accounts` row,
sent the confirmation email, THEN inserted the profile row. A profile
failure returned 500 with "Your account exists (id …) — ask the admin to
finish the profile; do not re-register" — a half-built account that could
neither re-register (email taken) nor finish onboarding (no profile).

**Now:** two changes in `portal/src/app/api/register-role/route.ts`:
1. **Order:** profile inserts run BEFORE the confirmation email, so a
   failed profile insert can roll back without a confirmation email
   already in flight for an account that no longer exists.
2. **Rollback:** new `rollbackRegistration(admin, accountId, authUserId)`
   — deletes the `accounts` row first (it references the Auth user),
   then the Auth user. All three profile inserts (professional,
   student, teacher) call it on failure. Success → "Registration failed
   and was rolled back — no account was kept. Please try registering
   again." Rollback itself failed → honest 500 naming the account id:
   "could not be fully removed… Contact nipteiapp@gmail.com… do not
   re-register with the same email until then."
   The accounts-insert failure path (delete Auth user) is unchanged.
   The profile insert is a single row, so a failure leaves no partial
   profile; no other rows can reference the fresh account yet.

**Not live-proven** (no live Supabase access from this machine — see §7):
the rollback path needs a live test that forces a profile failure
(e.g. a duplicate-slug registration for a preparer) and confirms no
Auth user / accounts row remains and re-registration with the same
email then succeeds.

## 5. Fix 5 — D2-2 honest unconfirmed error (COMPLETE)

**Was:** `POST /api/auth/login` returned generic "Email or password is
incorrect." (401) for every password failure — an unconfirmed email got
the same message as a wrong password, so the user could retry the right
password forever and never learn the email was the problem.

**Now:** the password branch detects GoTrue's unconfirmed-email error —
code `email_not_confirmed` (verified: a real code in the installed
`@supabase/auth-js` `ErrorCode` union), message "Email not confirmed"
as fallback — and returns 403 with: "Your email is not confirmed yet.
Click the confirmation link in the email we sent when you registered,
then sign in. If you did not get that email, contact
nipteiapp@gmail.com and an admin will confirm your email." The login
page renders `body.error` verbatim, so no page change was needed. The
message never offers a resend — **no resend endpoint exists** (founder
decision pending); it points only at what exists today. The generic
wrong-password error is unchanged.

## 6. Fix 6 — D4-2 session-revocation test (DOCUMENTED LIMITATION, NOT live-proven)

**What was checked:** whether a password reset revokes other sessions.
- The installed `@supabase/auth-js` has NO by-user-id sign-out:
  `admin.signOut(jwt, scope)` requires "a valid, logged-in JWT"
  (verified in `GoTrueAdminApi.d.ts` and the Supabase admin-signOut
  docs), and the reset flow has no caller JWT — the user is signed out
  by definition here. Passing the user id as the jwt is NOT a
  supported call (a UUID is not a JWT); a third-party guide's
  `signOut(userId, 'global')` example was checked and NOT followed.
- Supabase's own "User sessions" doc states a session terminates when
  "the user changes their password", so the password change itself is
  EXPECTED to end other sessions — but that is the doc's claim, not a
  test against THIS project, and this route does not assert it.
- **No fake revocation is performed and none is claimed.** The success
  note says only what is proven plus what to do: "Password changed.
  Sign in with your new password — a 6-digit email code is still
  required on every login. If another device was signed in, sign out
  there and sign in again with the new password." The limitation and
  the exact live-test steps are written into the route header comment.

**Live test (still open — run after push, dummy account only):**
1. Dummy signs in on device A (keep the access token) and on device B.
2. From device B (or signed out) run the forgot-password + reset flow.
3. Call a Bearer-protected route (e.g. GET `/api/me`) with device A's
   OLD token and try `refreshSession()` with device A's OLD refresh
   token — both must fail.
4. Sign in on device A with the new password + email code — must
   succeed.
Until that test passes, revocation is UNPROVEN, not claimed. (For
contrast: the signed-in change-password route DOES revoke other
sessions — `admin.signOut(token, "others")` with the caller's own
valid JWT — and reports `otherSessionsSignedOut` honestly.)

## 7. Verification

- **Smoke** `portal/scripts/smoke-dashboard-honesty.ts`:
  `npx -y tsx scripts/smoke-dashboard-honesty.ts` → **47/47 PASS, exit 0**
  (Fix 2: 17 checks incl. scorer exercised directly — no rows →
  audited:false/score null; unknown rules skipped; partial → 50%/1
  blocking/not ready; 100% → ready; Fix 3: 3; Fix 4: 6; Fix 5: 6;
  Fix 6: 6; guards: 9). Two smoke failures during the run were the
  smoke's own bugs (a literal constant name in the page's header
  comment; JSX line-wrapping vs substring match) — fixed in the smoke,
  not by weakening the page.
- **`npx tsc --noEmit` → exit 0, zero errors** (live tree; no `next
  build` was running at the time).
- **Regressions:** `smoke-founder-routing-passwords` 34/34 exit 0;
  `smoke-real-cases` 88/88 exit 0.
- **Prices still 132** (`LOCKED_STRIPE_PRICE_COUNT === 132`, asserted in
  the smoke).
- **Founder exemption intact** (asserted in the smoke: her email
  thefeetwashers@gmail.com + account id 925d6855-fcbd-4fff-b188-9df79e5c101f
  exempt, anyone else not, preparer price key `subscription_preparer`).
- **No full `npm run build`** (per task — other coordinators' builds in
  flight; the push coordinator runs the full build on a quiet machine).
- **No migration.** None of the six fixes needs one.
- **No real accounts created, nothing charged, nothing deleted, no
  founder data changed.** No live Supabase access exists on this
  machine (no `.env.local`, no Supabase env vars), so every live
  claim above is explicitly marked live-test-open instead of asserted.

## 8. Honestly not fixed / left alone

- **D4-2 live proof** — open, steps in §6 above.
- **D1-1 live proof** — open, steps in §4 above.
- **D2-2 live proof** — open: register a dummy, do not confirm, sign in
  with the right password → expect the 403 unconfirmed message (not the
  generic 401); click the confirmation link, sign in again → code flow.
- **Packet Audit live proof** — open: signed-in dummy client with a real
  case + audit rows → page shows the real score/items; dummy with a case
  and no rows → "No audit yet"; signed-out → sign-in state; a
  `?caseId=` for a case the session cannot see → "No case on file yet".
- **`portal/src/app/back-office/page.tsx`** — checked, deliberately
  LEFT: it renders example data throughout (`example-case-1`,
  `EXAMPLE_AUDIT_ITEMS`) but it is the labelled demo tour ("All names
  below are generic examples", "stay labelled as examples") — the
  audit's honest-labelled-demo category, not the dashboard that shows
  demo by default. Removing the tour is a separate founder decision,
  not part of Fixes 2–6. Flagged here so the parent can route it.
- **Fix 1's files were not re-edited** (per task) — only guard-checked.

## 9. Files changed (this build — Fix 1 + Fixes 2–6)

- `portal/src/app/api/preparer-dashboard/route.ts` (Fix 1)
- `portal/src/components/preparer/PreparerDashboard.tsx` (Fix 1, 1 line)
- `portal/src/app/portal/packet-audit/page.tsx` (Fix 2, rewritten)
- `portal/src/app/register/page.tsx` (Fix 3, dev box removed)
- `portal/src/app/api/register-role/route.ts` (Fix 4)
- `portal/src/app/api/auth/login/route.ts` (Fix 5)
- `portal/src/app/api/auth/reset-password/route.ts` (Fix 6)
- `portal/scripts/smoke-dashboard-honesty.ts` (new)
- `portal/docs/dashboard-honesty-fixes-2026-12-03.md` (new, this report)

Manifest: `~/workspace/itfw-dashboard-honesty-push-manifest.txt` (9 paths,
no migration).

## 10. Live-verification steps (after push)

1. Push the manifest's 9 paths; verify both Vercel projects' latest
   Production deployments on the new HEAD are Ready.
2. `/portal/packet-audit` signed-out → sign-in state; dummy client with a
   real audited case → real score + items (compare against the case's
   `packet_audit_items` rows in Supabase); dummy client with a case and
   no audit rows → "No audit yet" (no score shown); dummy with no cases
   → "No case on file yet". Confirm no example content anywhere on the
   page. Confirm the PortalShell "Packet Audit [!]" link lands here.
3. `/register` → no dev box, no route/table names visible.
4. D1-1: force a profile failure (duplicate-slug preparer registration)
   → 500 "rolled back — no account was kept"; confirm no Auth user and
   no `accounts` row remain; re-register with the same email → succeeds.
5. D2-2: dummy registers, does not confirm, signs in with the right
   password → 403 unconfirmed message; after clicking the confirmation
   link → normal code flow.
6. D4-2: the 4-step dummy two-device test in §6.
7. Re-run `smoke-dashboard-honesty` (47/47) + `smoke-founder-routing-passwords`
   + `smoke-real-cases` against the deployed tree; re-run `tsc --noEmit`.
