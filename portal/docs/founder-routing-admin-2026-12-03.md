# Founder-Routing Admin Surface — Build Report

**Date:** Dec 3, 2026
**Scope:** Step 0 code support + Step 6 (founder-routing plan
`portal/docs/founder-routing-plan-2026-12-03.md` §2, §4 Steps 0 and 6),
plus the approved §7a policy switch (admin sees ALL cases).
**Repo:** thefeetwashers/ITFW-Live, portal at `~/workspace/itfw-live/portal`.
**Status:** Built locally. NOT pushed, NOT deployed, NO Supabase writes,
NO account or Auth user created, NO `npm run build` (coordinator runs
the one final build). `npx tsc --noEmit` exits 0. Smoke:
`portal/scripts/smoke-founder-routing-admin.ts` — 59/59 checks pass
(fake data only).

> Note on HEAD: the task brief cited main HEAD `49e3b004`, but
> `git log` in `~/workspace/itfw-live` shows HEAD `0bac70d`
> ("ITFW Live: static Live Public webapp + Supabase migrations") and
> `portal/` is untracked in git, so no commit hash covers the portal
> work in this run. Nothing was pushed, so this is a local-only state
> to reconcile at push time.

## 1. Step 0 — verified from code, nothing was broken, nothing fixed

Checked, not invented (all three hold as the plan described them):

- **(a) Admin login is email + password + 6-digit code only, Google
  refused server-side** — `portal/src/app/api/auth/login/route.ts:168-180`:
  when an `oauthAccessToken` is presented for an account whose role is
  `founder` or `admin`, the route returns 403 ("Founder/Admin login is
  email + code only — Google sign-in is not available for Founder/Admin
  accounts."). The password path verifies with `signInWithPassword` on a
  non-persisted client and discards the session; the code is issued
  afterwards (migration 0020 `login_codes`, 6-digit, 10-minute, one-use,
  SHA-256 hash only). No change needed.
- **(b) `/api/me` returns role `'admin'` for an admin accounts row** —
  `portal/src/app/api/me/route.ts`: Bearer token verified with the anon
  client, `accounts` row read with the service-role client by
  `auth_user_id`, returns `{ ok, accountId, role, verificationStatus }`
  with `role` taken straight from the stored row. No change needed.
- **(c) `redirectAfterLogin` sends admin/founder to
  `/admin/verifications`** — `portal/src/lib/loginCodes.ts`:
  `case "founder": case "admin": return "/admin/verifications"`. No
  change needed.
- **Paywall bypass confirmed, not edited** — `portal/src/lib/paywall.ts`
  `decidePaidAccess()`: role `admin` or `founder` → allowed, reason
  "Platform admin / founder access (support)", decided server-side from
  `accounts.role` only. `paywall.ts` was NOT touched (another stream
  owns the founder exemption there).

## 2. §7a switch — admin sees ALL cases (approved decision)

`portal/src/lib/caseReadiness.ts` — `myCasesScope()`:
role `admin` or `founder` now returns `{ kind: "admin" }` (new scope
kind) instead of the old honest 403. Client / law_student still scope
to `client_id`; preparer / attorney / nonprofit still scope to
`assigned_provider_id`; unknown roles are still denied. No migration —
RLS in migration 0003 §7a already permits founder/admin full reads on
case-scoped tables; this is the policy switch.

`portal/src/app/api/my-cases/route.ts` — the `admin` scope runs the
`cases` query with **no column filter** (every case, newest first);
the per-case `client` AND `provider` sides are both populated for
admin (professionals still get only the client side, clients only the
provider side). Header comment updated; the old "admin gets an honest
403" comment is gone. No DOB / A-Number / SSN / passport number is
read anywhere in this route (unchanged — the select lists safe columns
only).

`portal/src/lib/isolation.ts` — `canViewCase()` now returns `true`
for `founder_admin` (was `false`). The header's "KNOWN CONFLICT" note
is replaced with the decision record: the §7a decision retired the
stricter UI rule, so the UI now matches the database. Client /
family / law_student / teacher / professional rules are unchanged
(`familyCase.ts` only ever passes family viewers, so it is unaffected).

Consistency updates (same decision, no behaviour invented):
- `portal/docs/permissions-matrix.md` §4 rewritten ("§7a DECIDED Dec 3,
  2026") and the §1 founder/admin line updated.
- `portal/src/lib/permissions.ts`: `view_assigned_cases`,
  `view_documents`, `view_invoices` now allow `founder_admin`
  (read-only, §7a condition noted). Messaging stays locked for admin
  (no admin messaging was built; the admin does not send as a provider).
- `portal/src/app/back-office/page.tsx`: the demo page's stale "§7a …
  still needs a founder decision" copy now points at the real admin
  surface under `/admin`. The demo page itself is otherwise untouched.
- `portal/scripts/smoke-real-cases.ts`: its §7a assertions updated to
  the decided rule (admin → full scope); it passes again, 76/76 (see §6).

## 3. Step 6 — real verification queue

New shared logic: `portal/src/lib/adminVerifications.ts`
- `resolveAdminCaller()` — the `/api/me` pattern (Bearer token → anon
  `getUser` → service-role `accounts` lookup by `auth_user_id`). Fails
  closed: 501 unconfigured, 401 no/invalid token, 403 no account.
- `requireAdmin()` — only role `'admin'` passes. The founder serves
  clients as a preparer (role `'preparer'`, slug `'ernaj'`) and gets no
  admin powers from that account; no stored `'founder'` role is granted
  here either — admin work is done from the admin login.
- `listVerificationQueue()` — service-role read of `accounts` where
  `role IN ('preparer','attorney','nonprofit') AND verification_status =
  'pending'`, oldest first, with `professional_profiles` evidence
  joined (bar number / bar states / EOIR number / accreditation level
  / expiry). An empty queue is an empty list — no example rows.
- `decideVerification()` + `buildVerificationUpdate()` — approve /
  reject / request_more_info. Approve writes all five fields:
  `verification_status='verified'`, `is_verified=true`,
  `verified_at=<now>`, `verified_by=<admin account id>`,
  `verification_notes`. Reject writes all five fields:
  `verification_status='rejected'`, `is_verified=false`,
  `verified_at=NULL`, `verified_by=<admin id>`,
  `verification_notes=<required reason>`. Request-more-info updates
  only `verification_notes` and leaves the status `pending`. All
  writes go through the service-role client — the only path the
  triggers allow (0001 `block_self_verification` + 0019
  `block_role_escalation`; a JWT caller can never change verification
  fields or roles).
- **Self-verification block:** enforced explicitly in this lib
  (target id === caller id → 403, "You cannot approve your own
  account — self-verification is blocked"). This matters because the
  database trigger does NOT enforce it by itself — it only checks that
  the *caller's* role is admin/founder, not whether the target is the
  caller. The API surfaces the error honestly; the admin's own account
  also never appears in the queue (role `'admin'` is not a
  verifiable role).

New route: `portal/src/app/api/admin/verifications/route.ts`
(GET + POST, thin wrappers over the lib; 401 / 403 / 404 / 400 / 501 /
502 as documented in the file header).

Rewired page: `portal/src/components/admin/VerificationQueue.tsx`
— rewritten to fetch the real API with the signed-in session token
(same `getSession()` pattern as `AssignedCasesSection`). Keeps the
existing design: filters (All / Pending / Verified / Rejected /
Expired) with counts, EOIR roster links, the self-verification notice,
Approve / Reject (reason required) / Request more info (note required),
and the Audit Log section — now honestly labelled "actions taken in
this visit only — this list is not saved to the database" (the decision
itself is saved on the account: verified by / verified at / notes).
The 4 example rows and the example "Admin (you)" self row are gone.
`portal/src/app/admin/verifications/page.tsx` — example-data banner
replaced with a plain "Supabase is not connected" notice; admin
navigation added (Verification Queue / Clients / Payments &
Subscriptions / All Cases).

## 4. Step 6 — admin read views (read-only)

New lib functions in `portal/src/lib/adminVerifications.ts` +
thin routes (all gated on role `'admin'`, all fail closed 501 when
Supabase is not configured):
- `GET /api/admin/clients` (`listAdminClients`) — accounts, newest
  first, 100 max. Names + contact + role + verification only: DOB,
  addresses and ID numbers are never selected.
  Page: `portal/src/app/admin/clients/page.tsx` (read-only table).
- `GET /api/admin/payments` (`listAdminPayments`) — `public.subscriptions`
  (migration 0037; rows written by the Stripe webhook from a verified
  Stripe event only) with the account's name/email joined, counts by
  status, plus recent paid invoices from `public.invoices` (status
  `'paid'`, 50 max; draft invoices excluded). No Stripe API call is
  made. Amounts shown are the stored invoice cents formatted as
  dollars — no price is invented.
  Page: `portal/src/app/admin/payments/page.tsx` (read-only tables).
- `GET /api/admin/cases` is not a separate route: the §7a case view is
  `GET /api/my-cases` itself (admin scope = all cases).
  Page: `portal/src/app/admin/cases/page.tsx` — reuses the shared
  `AssignedCasesSection` (title "All cases"), read-only.

**No admin write actions exist beyond verification.** No other admin
writes were added anywhere.

## 5. Files changed

New:
- `portal/src/lib/adminVerifications.ts` — admin caller resolution,
  gate, verification queue/decisions, clients + payments read views.
- `portal/src/app/api/admin/verifications/route.ts` — GET + POST.
- `portal/src/app/api/admin/clients/route.ts` — GET.
- `portal/src/app/api/admin/payments/route.ts` — GET.
- `portal/src/app/admin/cases/page.tsx` — all-cases read view.
- `portal/src/app/admin/clients/page.tsx` — clients read view.
- `portal/src/app/admin/payments/page.tsx` — payments read view.
- `portal/scripts/smoke-founder-routing-admin.ts` — 59 checks (see §6).
- `portal/docs/founder-routing-admin-2026-12-03.md` — this report.

Edited:
- `portal/src/lib/caseReadiness.ts` — `myCasesScope`: admin/founder →
  full scope.
- `portal/src/lib/isolation.ts` — `canViewCase`: founder_admin → true;
  header decision note.
- `portal/src/app/api/my-cases/route.ts` — admin branch: no column
  filter; both sides populated for admin.
- `portal/src/components/admin/VerificationQueue.tsx` — real API queue
  (was example-only local state).
- `portal/src/app/admin/verifications/page.tsx` — example banner
  removed; admin nav added.
- `portal/src/lib/permissions.ts` — founder_admin allowed on
  view_assigned_cases / view_documents / view_invoices (§7a).
- `portal/docs/permissions-matrix.md` — §4 + §1 updated to the decided §7a.
- `portal/src/app/back-office/page.tsx` — stale §7a "still needs a
  founder decision" copy only (demo page otherwise untouched).
- `portal/scripts/smoke-real-cases.ts` — §7a assertions updated to the
  decided rule (was asserting the old admin 403).

NOT touched (per constraints): `paywall.ts` (bypass confirmed only),
`stripePrices.ts` (`LOCKED_STRIPE_PRICE_COUNT` still 132),
`webhookRecords.ts`, `audit.ts`, invoices, `BillingPipeline`,
`stripeConnect`, `index.html`, the scanner, leads / freeTools /
intakeCalculator / `SmartIntakeCalculator` / bookings / quote-requests.
The portal move to `immigration.niptei.com/app` is NOT in scope and
was not started.

## 6. Verification

- `npx tsc --noEmit` → **exit 0** (no errors). Note: an earlier run in
  this session showed 2 errors in `src/app/api/auth/change-password/route.ts`
  and `src/lib/scanner.ts` — files owned by other streams, never edited
  here; a later re-run came back clean, so those were fixed by the
  owning streams in the meantime. No `npm run build` was run (per the
  brief — the coordinator runs the one final build).
- `npx -y tsx scripts/smoke-founder-routing-admin.ts` → **59/59 checks
  pass** (fake data only; no live Supabase/Stripe/USCIS call, no live
  write). Covers: Step 0 code checks (Google refusal in the login
  route, `/api/me` role return, `redirectAfterLogin`, paywall bypass);
  §7a scoping (admin/founder full, client/professional scoping
  unchanged, unknown role denied) + `canViewCase`; queue gating
  (non-admin 403, no caller 401) and listing (exactly the 3 pending
  rows, profile evidence joined, verified/client/admin excluded);
  self-approval blocked (403, row unchanged); approve/reject writing
  all five fields on the stored fake row; request-more-info notes-only;
  400/404 cases; clients + payments gating and content; route-level
  fail-closed (501 unconfigured, 401 no/garbage token); locked price
  count 132.
- `npx -y tsx scripts/smoke-real-cases.ts` → **76/76 checks pass**
  after the §7a assertion update in §2 (it previously asserted the
  old admin 403).

## 7. Founder steps still needed — create the nipteiapp@gmail.com admin account

**NOT done in this run** (credential step; the account does not exist
yet — no `auth.users` row and no `accounts` row for
`nipteiapp@gmail.com` — and this stream was told not to create it).
Per plan §2c / Step 0, two parts, both done by the founder (or by an
agent under her direction once she names the step):

1. **Auth user** — Supabase Dashboard → Authentication → Add user:
   email `nipteiapp@gmail.com`, password she sets herself,
   auto-confirm email. (Or `admin.auth.admin.createUser()` /
   `inviteUserByEmail()` via the service-role key.) The password is
   hers alone; never in chat, never in a file.
2. **`accounts` row** (service-role SQL, exact statement from plan §2c):
   `INSERT INTO public.accounts (auth_user_id, role, full_name, email, is_verified, verification_status, onboarding_status) VALUES (<auth user id from step 1>, 'admin', 'Erna Julien', 'nipteiapp@gmail.com', false, 'not_required', 'active')`.
   Use `verification_status = 'not_required'` (admins are not verified
   as professionals; the `is_verified`/`verification_status` CHECK pair
   is enforced — `is_verified = true` requires
   `verification_status = 'verified'`, so do NOT set `is_verified = true`
   for an admin). The service-role insert bypasses the role-escalation
   trigger (auth.uid() is NULL for service-role calls); a JWT caller
   could never do this.
3. **Verify:** `SELECT id, email, role, verification_status FROM accounts WHERE email = 'nipteiapp@gmail.com'` → one row, role `admin`;
   `GET /api/me` with her token returns `role: 'admin'`.
4. **First login:** email + password at `/login`, then the 6-digit
   code (10-minute, one-use). Google sign-in must fail for this account
   (by design — see §1).
5. **Do NOT** create the admin account by re-using the founder's
   preparer account (`thefeetwashers@gmail.com`, id
   `925d6855-fcbd-4fff-b188-9df79e5c101f`, slug `ernaj`) or by changing
   that account's role — that would destroy her preparer identity.

Note: a separate memory update during this run records that the founder
supplied the admin password herself (value NOT recorded anywhere,
transient use only) and that admin creation was started by a browser
task ~11:52 AM EST. That work is outside this stream; if it completes,
steps 1–2 above are done and only the verification in step 3 and the
first login in step 4 remain.

## 8. Deliberately left out

- **Admin account creation** (see §7) — credential step, not executed.
- **Live verification against Supabase** — no live reads/writes were
  made; the queue, decisions and read views are proven only against
  the in-memory fake in the smoke test. Live proof needs the admin
  account from §7 plus a real pending professional: sign in as
  nipteiapp@gmail.com → queue lists real pending rows → approving one
  flips the row (and the directory, after the cache fix, lists them);
  a non-admin calling the routes gets 403.
- **Admin case write actions** — none. The admin sees all cases
  read-only; no case editing, messaging-as-admin, or document review
  from the admin side was built.
- **Audit-log persistence** — the queue page's Audit Log is session-only
  by design (labelled as such). A durable admin audit trail (reading
  `audit_log`) was not built; the decision itself is durable on the
  account row (`verified_by` / `verified_at` / `verification_notes`).
- **Verification "expired" handling** — the queue lists `pending` only.
  An `expired` account can be approved (approve is allowed from any
  non-verified status) but does not appear in the queue until its
  status returns to `pending`; no re-queue flow was built.
- **Payments write actions** — refunds, disputes and subscription
  changes stay in the Stripe Dashboard; the payments view is read-only.
- **Password-change / forgot-password** — out of this stream's scope
  (separate stream per the memory update in §7).
- **The portal move to `immigration.niptei.com/app`** — not in scope,
  not started.
