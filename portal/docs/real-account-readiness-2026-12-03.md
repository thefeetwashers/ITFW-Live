# Real-Account Readiness — Consolidated Report

Date: 2026-12-03. Consolidated by the parent agent from the three audit streams
(the audit coordinator died in a daemon restart after all three streams
completed; their findings survived in /tmp and are consolidated here).

## Method and base caveat

- Three read-only code-audit streams against the working tree in
  `~/workspace/itfw-live` (portal in `portal/`):
  - Stream A — auth (`/tmp/readiness-auth.md`, 399 lines).
  - Stream B — client journey + payment (`/tmp/readiness-client.md`, 144 lines).
  - Stream C — professional / admin + prices (`/tmp/readiness-pro-admin.md`,
    169 lines).
- **Base caveat:** the brief named GitHub main HEAD
  `2cfe22d385f0dba0eb1425e7c0e7316507b0c822`. The local checkout's git HEAD
  is `0bac70d` and `portal/` is untracked there, so no diff against the
  named base was possible. All findings are against **the working-tree
  files as found**. Nothing was pushed, charged, or deleted in the audit
  runs; no credentials were used; no live browser tests were run by the
  streams. `npx tsc` was run by the consolidator after the fixes below.
- Verdict scale: **READY** (proven live or verified in code) · **NOT READY**
  (exact defect + file:line) · **NEEDS FOUNDER** (only she can do it).
- Live record taken as given (not re-verified by the streams): real-case
  wiring live Dec 1; provider-less lead/case to the founder live Dec 3
  (lead `161506c0`, case `d3d281c9`); Stripe session creation live Nov 30
  ($25 DIY, real LIVE session, no completed payment ever); scanner email
  live Dec 3 via SES from `updates@niptei.com`; case-status SAVE fix live
  Dec 3 (`case_watch` row, `uscis_status_source='uscis_sandbox'`, client
  `/today` shows it, SES email arrived); founder verified + published
  Dec 3 (`/p/ernaj` live, directory shows 1 verified professional).

## Verdicts at a glance

| Step | Verdict |
|---|---|
| Registration | READY (minor defect D1-1) |
| Email confirmation | NOT READY — no resend endpoint (blocking gap D2-1); banner fixed |
| Sign-in + login codes | NOT READY — 15-min lock bypassable (D3-1) |
| Forgot-password (code flow) | NOT READY — migration 0041 live status unconfirmed (D4-1); sessions survive reset (D4-2); never live-tested |
| Change-password | READY (code-verified); founder's own change outstanding |
| Client dashboard | READY, except Packet Audit page is example-only (NOT READY) |
| /portal case view | READY — status-text gap ALREADY FIXED in this tree; do not re-do |
| /today | READY |
| Guided intake | READY in code, two caveats (payment wording — fixed here; intake does not sign in — popup build handles) |
| Payment / Stripe checkout | READY in code (consistent with "no completed payment ever") |
| Case creation + founder assignment | READY |
| Notifications | READY email + in-app; NOT READY SMS/WhatsApp; defect: POST /api/notify-stage unauthenticated |
| Preparer dashboard (founder) | NOT READY — partially wired (demo mounts + unwired sections) |
| Case status manual entry + sandbox | READY in code (live save not yet proven for the founder's own case) |
| Admin verification queue | READY in code (self-block in lib only, not DB trigger) |
| Directory + storefront | READY (one defect found and fixed in the audit) |
| Founder exemption | READY in code (4 enforcement points) |
| Prices | READY — 132 distinct locked Stripe Price IDs counted in code |
| Registration Stripe note | READY (GET /api/checkout reports live truth) |
| Admin money-ladder gate | VERIFIED in code (admin only; example never ships in a browser bundle) |

## Stream A — auth

### (1) Registration — READY

- `POST /api/register-role` creates the Auth user with `admin.createUser`,
  never sets `email_confirm: true`; writes `public.accounts` (role,
  `is_verified: false`, correct onboarding/verification status per role)
  and the role profile row; `is_published` stays false. Password 12+
  enforced server-side and by the live strength meter. Confirmation email
  via `admin.generateLink({ type: "signup" })` + SES, redirect
  `…/login?email_confirmed=1`; the response reports honestly whether the
  email went out, never claims a send that failed. Founder/Admin is not a
  register role. Paid roles route to Stripe Checkout; nothing is charged
  by this route; founder exemption handled. Google registration goes
  through `/onboarding` + `/api/google-profile`, role still required,
  nothing pre-selected. Live record: dummy registrations + confirmations
  succeeded Dec 1–3, 2026.
- **Defect D1-1 (minor):** if the profile insert fails after the Auth user
  and `accounts` row are written, the route returns 500 but does NOT clean
  up (unlike the `accounts`-insert failure path, which deletes the Auth
  user). The account is left half-built with an honest message ("Your
  account exists … ask the admin to finish the profile; do not
  re-register") and no self-service recovery.

### (2) Email confirmation — NOT READY

- **Defect D2-1 (blocking gap):** there is NO confirmation-resend endpoint
  or page anywhere in `portal/src`. If the link expires (~1 hour, a
  Supabase dashboard setting, not in code) or the email never arrives, the
  user cannot re-register (`createUser` rejects the existing email) and
  cannot resend — the only recovery is an admin confirming the email
  manually. A real user whose link expires is stuck until the founder
  intervenes. Needs a founder decision: authorise a resend-confirmation
  endpoint, or accept admin-confirm-only as the recovery path.
- **Defect D2-2:** `POST /api/auth/login` maps every `signInWithPassword`
  failure to the same generic 401 "Email or password is incorrect."
  An unconfirmed user who types the right password gets told their
  credentials are wrong, with no hint that confirmation is the problem
  and no path to fix it.
- **Defect D2-3 — FIXED IN THIS AUDIT** (stream A, `portal/src/app/login/page.tsx`):
  the page showed "Your email is confirmed — sign in below." from the bare
  `?email_confirmed=1` query param. The old check missed `error_code`
  alone, errors delivered in the URL hash, and the fundamental hole (the
  param is self-asserted — anyone can type it). Fixed: error params
  (query + hash, incl. `error_code`) now win, and the banner no longer
  claims confirmation at all ("You arrived from a confirmation link —
  sign in below. If sign-in fails, contact nipteiapp@gmail.com and an
  admin will confirm your email.").

### (3) Sign-in + login codes — NOT READY

- Verified correct: 6 digits, 10-minute TTL, 3 wrong codes → 15-minute
  lock; only the SHA-256 hash stored; `POST /api/auth/login` verifies the
  password and discards the session, or verifies a Google OAuth token;
  refuses Google tokens for founder/admin server-side with 403; inserts
  the code with `purpose: "login"`; returns 501 honestly when SES is not
  configured and never returns the code. `POST /api/auth/verify-code`
  checks only the latest unused `purpose = "login"` row, so a reset code
  can never log anyone in; burns the code on a correct code; rate limit
  5/min per IP+email (in-memory, per-instance).
- **Defect D3-1 (lock bypass):** the 15-minute lock is enforced only on
  one `login_codes` row. `POST /api/auth/login` never checks
  `locked_until` before issuing a new code — a locked user taps "Resend
  code", a new row becomes the latest, and the lock is gone. Fix (owning
  build): in `/api/auth/login`, before inserting, look up the latest
  unused `purpose="login"` row for the account and refuse with 429 while
  `locked_until` is in the future.
- Minor: D3-2 race on the burn (plain update, no conditional); D3-3
  password changed between step 1 and 2 (honest error, acceptable);
  D3-4 stale header comment on the login page (comments only).

### (4) Forgot-password — NOT READY

- The portal flow is sound in code and deliberately avoids Supabase
  recovery links: page step 1 email → step 2 code + new password (12+,
  strength meter) → success + link to `/login`. No session is created.
  `POST /api/auth/forgot-password` gives a generic success for unknown
  emails (no enumeration), 501 honestly when SES is not configured,
  inserts a `login_codes` row with `purpose: "password_reset"`.
  `POST /api/auth/reset-password` looks the account up by the emailed
  address, fetches the code by that account's id + `purpose =
  "password_reset"` only, same 10-min / one-use / 3-wrong → 15-min-lock
  rules, burns the code before `admin.updateUserById`, writes an
  `audit_log` entry, no session created.
- **Defect D4-1:** migration 0041 (`login_codes.purpose`) must have run
  live or both routes answer 500 naming it. The migration file exists in
  the repo, but the Dec 3 build doc states it was NOT applied at build
  time, and this audit used no credentials and made no Supabase call, so
  whether 0041 has since run live is UNCONFIRMED. The flow has also never
  been live-tested end-to-end.
- **Defect D4-2:** `reset-password` does NOT revoke existing sessions.
  Whether GoTrue revokes sessions on `updateUserById` password change is
  unverified. Live test required: sign in on device B, reset from device
  A, check whether B's session still works.

### (5) Change-password — READY (code-verified)

- `POST /api/auth/change-password`: Bearer token required; account read
  server-side; current password must be supplied and is re-verified;
  new password 12+ + confirmation match; set with
  `admin.updateUserById`; other sessions signed out via
  `admin.signOut(token, "others")`, best-effort with an honest
  `otherSessionsSignedOut: false` if it fails; `audit_log` entry
  `password_changed`. UI exists at `/account/settings`. No end-to-end
  live test has been run, and the founder's own (temporary) admin
  password still needs changing by her — see NEEDS FOUNDER.

### (B) Password-recovery link expiring instantly — NO CAUSE FOUND IN CODE

- The portal contains NO recovery-link code at all (no
  `resetPasswordForEmail`, no `type: "recovery"`, no page that consumes a
  recovery token). The Dec 3 `gmailfinal9` link was generated from the
  Supabase dashboard, not from portal code — the portal's own
  forgot-password flow deliberately does not use recovery links for
  exactly this reason.
- Candidate causes, all UNPROVEN: an older token invalidated by a newer
  link for the same user; link generated against a different
  project/environment; single-use token consumed by an email-client /
  antivirus link prefetch before the human click; redirect-URL mismatch;
  a short Mailer OTP Expiry set in the dashboard.
- Precise next check (live, Supabase dashboard — founder or an agent with
  dashboard access; not doable from this repo): Auth → Logs for the
  `otp_expired` attempt for `gmailfinal9` ~Dec 3 10:14 AM EST (timestamp
  vs. sent time; any earlier verify attempt = prefetch); Auth → Users →
  `gmailfinal9` (`email_confirmed_at`, last sign-in, more than one
  recovery email issued); Auth → Configuration → URL Configuration (Site
  URL + Redirect URLs must include the portal login URL actually
  clicked); Mailer OTP Expiry (confirm the default 3600, not something
  tiny); confirm which project the clicked link pointed at
  (`jdxjskqdvwqarfhcqjlg.supabase.co` = Immigration).
- **Standing rule (recommended): never use dashboard recovery links for
  this project — use `/forgot-password` (code flow) instead.** This does
  NOT block the portal.

### (C) Example / demo content on the auth pages

- Register page carries an unconditional amber box with dev-facing copy
  ("Registration posts to `/api/register-role` (Supabase Auth +
  `public.accounts` / `professional_profiles` …)") — a real registrant
  sees internal API/table names. Remove or replace with user-facing copy
  before go-live. (Not edited in the audit — outside its editable set.)
- Login + Register pages show a conditional "Example data" banner only
  when `getSupabase()` returns null — should not appear on the live
  build; verify it is absent live.
- Role/price blurbs on the register page ($49/mo preparer, $99/mo
  attorney, $24.50/$49.50 nonprofit, $35/mo student, client $0, teacher
  free) match the locked price list and are real platform prices.

## Stream B — client journey + payment

### (1) Client dashboard — READY, with one NOT READY item

- Real own cases load from `GET /api/my-cases`, scoped server-side,
  rendered via `AssignedCasesSection` → `RealCasesSection`; honest empty
  states; membership checked server-side via `/api/access`.
- **NOT READY — Packet Audit page is example-only:**
  `/portal/packet-audit/page.tsx` computes readiness from
  `EXAMPLE_AUDIT_ITEMS` only, banner "Example data — not live". It never
  reads `packet_audit_items` rows for the client's case. The real per-case
  audit score DOES exist elsewhere (`RealCasesSection` shows the computed
  score from stored rows; `/api/generate-packet` gates on 100%). Fix:
  point `/portal/packet-audit` at the real case's audit rows, or remove
  the dashboard link until it does.

### (2) /portal case view — READY (status-text gap ALREADY FIXED; do not re-do)

- `GET /api/my-cases` reads the latest `case_watch` row per case and
  returns it as `agencyStatus`; `RealCasesSection` renders it in a blue
  box ("Latest status recorded in your file (date): {status} — {source
  note}"), with `uscis_sandbox` labelled "Sandbox — mock data from the
  USCIS test system, not a live lookup." A signed-in client sees the stage
  label ("Filed with USCIS") AND the recorded status text underneath it.
- Residual UX caveat (by design, not a defect): the status box is only
  reachable after sign-in. Intake does not sign the visitor in, so a guest
  landing on `/portal?caseId=<real id>` sees the honest "No case is loaded
  for this link" state and must sign in first. This is the connection
  point the popup build must handle.
- Guest / signed-out / failed-check states are separated; a `?caseId=`
  that matches no visible case renders no example content anywhere.
  Signed-out visitors with no `?caseId=` still see the example dashboard
  by default — by design.

### (3) /today — READY

- `GET /api/today` reads only the caller's own cases and stored rows;
  the recorded agency status is surfaced in the per-case glance and as a
  "what changed today" feed event with the full recorded text.

### (4) Guided intake — READY in code (two caveats)

- Six steps, free/paid boundary from `INTAKE_STEPS`; `?provider=` /
  `?slug=` passed through and never overridden; empty slug defaults to
  the founder; saved qualifier result (`?qr=`) read from the server under
  the visitor's own session, never from URL figures. Case creation assigns
  the provider (`assigned_provider_id`, `status: 'intake'`).
- Caveat 1 — wording contradiction: `/api/confirm-intake-order` said
  "Stripe checkout is NOT connected." That is true for the intake-order
  path itself (it creates draft invoices and takes no payment) but sits
  next to the live `/api/checkout` path that does create real Stripe
  sessions. **FIXED in this consolidation** (see Fixes applied).
- Caveat 2 — intake does not sign the visitor in, so the post-intake
  landing on `/portal?caseId=…` is a guest view until the client signs
  in. The popup build must handle this.

### (5) Payment / Stripe checkout — READY in code

- Locked price map enforced: every Price ID must be in the 132-price map
  or the call is rejected 400; DIY $25 confirmed
  (`price_1UfS5APfd9SRUcvh47Ks9Lw0`). Nothing is charged by the route
  itself — it only creates a Stripe Checkout Session; payment happens on
  Stripe's page, the webhook records the result. Pay in 3 charges
  Instalment 1 only; instalments 2–3 are recorded, not auto-charged.
  Founder exemption: her account is never charged the $49/mo preparer
  subscription (guard only denies, never grants). DIY already-paid check
  refuses a second charge with 409. Monthly 6/12 stop is applied by the
  webhook via a Subscription Schedule; until the webhook runs, the
  subscription would run forever by default — documented in code, the
  webhook is the enforcement point.

### (6) Case creation + assignment to the founder — READY

- Provider-less leads resolve to the founder
  (`FOUNDER_ACCOUNT_ID 925d6855-fcbd-4fff-b188-9df79e5c101f`, slug
  `ernaj`, `thefeetwashers@gmail.com`) and fail closed with 400 if her
  profile cannot be found. Intake orders default the slug to the founder;
  unknown slugs 404; case created with `assigned_provider_id` and
  `status: 'intake'`.

### (7) Notifications — READY email + in-app; NOT READY SMS/WhatsApp; one auth defect

- Email (SES, sender `updates@niptei.com`): case-status save emails the
  client only when the writes actually persisted, honouring the client's
  notification preference, recording the attempt in `message_sends`.
  Scanner email-result route sends via SES. `/api/notify-stage` email
  channel really sends via SES when configured.
- In-app: `GET /api/notifications` lists `notification_logs` + `messages`
  for the signed-in caller only, bodies never returned.
- SMS/WhatsApp: Twilio SDK is not installed; the channels return
  `not_implemented` and send nothing. No client on these pages is
  promised SMS/WhatsApp delivery.
- **Defect — `POST /api/notify-stage` has no authentication**
  (`portal/src/app/api/notify-stage/route.ts:193`): the handler takes
  `caseId`, `stage`, and caller-supplied `recipients` (name/email/phone)
  straight from the JSON body and can send real SES email to any supplied
  address. Anyone who knows (or guesses) a case UUID can trigger platform
  emails to arbitrary addresses from `updates@niptei.com`. Fix before
  relying on it for client notifications: require a signed-in caller,
  verify the caller may notify for that case (assigned provider / admin /
  founder), and rate-limit it. Minor: `notification_logs` persistence
  notes migration 0010 is an untracked file not yet applied live, so log
  writes fall through to `audit_log` / in-memory.

### (c) Where the popup onboarding flow connects

- API: `POST /api/popup-onboarding` exists and shares the exact same libs
  this journey uses: `createIntakeOrder` for case creation + founder
  routing, and `createCheckoutSession` for payment, with popup-only
  options (`appUrl` / `successUrl` / `cancelUrl`, `metadataExtra`
  (`source:"popup_onboarding"`), server-computed tier + speed,
  `skipPaymentPlanInsert`). Success must land on the real portal
  (`/portal?caseId=…`).
- No UI entry point for the popup was found in `/intake`, `/portal`,
  `/register`, or the public home in this tree — the popup UI itself is
  the separate in-flight build. The gap it must close: intake today does
  not sign the visitor in, so a client who completes intake lands on
  `/portal` as a guest; the popup's account-creation step is what makes
  the `/portal?caseId=` landing resolve to the real case immediately.

## Stream C — professional / admin + prices

### (1) Preparer dashboard (founder) — NOT READY (partially wired)

- Verified READY parts: server page mounts real assigned cases
  (`AssignedCasesSection`), the founder exemption banner
  (`FounderExemptionBanner`), Stripe Connect settings
  (`StripeConnectSettings`, "Document Preparer — your own Stripe account
  (BYO)"), and `PreparerDashboard`. `GET /api/my-cases` with the session
  token; first assigned case becomes the open case. "CONNECTED" means
  Stripe reports `charges_enabled` AND `details_submitted`.
- **Defects (NOT READY):**
  - `PreparerDashboard.tsx:219-224` — `UnifiedThread` still mounted with
    the demo case: `caseId="example-case-1"`, label "Example Client A —
    I-130 (EXAMPLE)". A real signed-in preparer sees this demo thread on
    the default Command Center tab.
  - `PreparerDashboard.tsx:172` — `OneClickActions caseLabel="Example
    Client A — I-130 (EXAMPLE — no real case id yet)"` (no real case id
    passed; the component honestly refuses to post, but the label is demo
    content on the live dashboard).
  - `PreparerDashboard.tsx:324-325` — `AskNipteiChat caseId="example-case-1"`.
  - Several sections are passed hardcoded empty data and never load real
    rows: `RenewalRadarSection renewals={[]}`, `VaultExpirySection
    documents={[]}`, `ReferralCard leads={[]} referrerAccountId={null}
    referralCode={null} storefrontSlug={null}`, `ClientInviteCard
    invitedBy="" referralCode={null}`, `GoogleConnectionsPanel
    accountId="" profileId=""`. Honest empty states, but unwired, not
    merely empty.
  - Header comment still says "All data on this page is example data
    until Supabase is connected" — stale, Supabase is connected live
    (cosmetic).
  - **No server-side role gate** on `preparer-dashboard/page.tsx`: any
    signed-in user can load the page shell. Real data shown is scoped by
    `GET /api/my-cases` to the caller's own/assigned cases, so no
    cross-account leak was found in code, but the "preparer role only"
    claim is enforced nowhere on this page.
- **NEEDS FOUNDER:** complete Stripe Connect onboarding for her preparer
  profile (ID + bank) on Stripe's own pages via the dashboard's Connect
  settings. Until Stripe reports `charges_enabled`, payouts are not live.

### (2) Case status manual entry + sandbox — READY in code

- `CaseStatusSync` "Save & Sync" POSTs `/api/case-status` with the
  session Bearer token; a `changedBy` in the body is never sent (route
  ignores it). Any non-ok response or `ok:false` body is treated as an
  error and the "Saved" box is never rendered (save-fix, Dec 3). Manual
  entry is labelled "not a live USCIS lookup". Sandbox check calls
  `GET /api/uscis/case-status`, result labelled "Sandbox — mock data…
  Not a live lookup", saved only on explicit "Save this sandbox status".
  Draft-email picker requires attorney-review confirmation before sending
  legal-content templates.
- `POST /api/case-status`: Bearer-verified FIRST; caller must be admin
  scope or the assigned provider, otherwise 404 "Case not found" (no
  existence leak). Writes: `cases` row update, `case_lifecycle` flip +
  new row, `case_watch` / `case_agency_numbers` receipt upsert with
  source label. Response carries `stored: { caseUpdated, lifecycleRow,
  receiptRecorded, inAppMessage, emailLog }` and returns 500 when a core
  write failed; email failure is NOT core. A-Number/SSN patterns in status
  text or receipt are rejected.
- Mount: `CaseStatusSync` mounts with the real open case id from
  `GET /api/my-cases` when one exists; with no assigned case it is not
  rendered and an honest "No open case yet" note shows instead.
- Not proven live for the founder's own case (no real assigned case
  exists for her in the known live record). The Dec 3 sandbox re-test
  proved the save end-to-end with the dummy preparer/client.

### (3) Admin verification queue — READY in code

- Approve writes all five fields (`verification_status: "verified"`,
  `is_verified: true`, `verified_at: now`, `verified_by: adminAccountId`,
  `verification_notes`). Reject writes all five (reason required, 400
  without it). `request_more_info` writes notes only (status stays
  `pending`) — by design. Self-approval blocked 403 (applies to approve,
  reject, and request_more_info). Target must be preparer/attorney/
  nonprofit; already-verified cannot be re-approved. Decision writes go
  through the service-role client. Gate is role exactly `'admin'` — the
  founder's preparer account does NOT pass; admin work must be done from
  the admin login (`nipteiapp@gmail.com`).
- Caveat (code-level, not a live defect): the DB trigger does NOT enforce
  the self-block itself — it only checks the caller's role is
  admin/founder, not whether the target is the caller. The block lives
  only in `decideVerification`. Any future write path that updates
  verification fields without going through it would bypass the
  self-approval block.

### (4) Professional directory + storefront — READY in code

- `/professionals` reads the `public_profiles` view (migration 0013
  listing gate: published + active subscription + preparer-or-verified),
  safe columns only, `revalidate = 0`. Filters: languages (multi-select),
  form, max price, role. Shows "{n} verified professional(s)", excludes
  unverified, never invents a price.
- `/p/[slug]` reads `public_profiles` by slug; a view row means LISTED.
  Unverified → "No verified professional at this address" / owner-only
  "Pending verification — booking disabled", no order/quote/booking form.
  Orders insert one `preparer_leads` row; a case is created only when the
  professional converts the lead. Step 5 renders a live `CheckoutButton`
  (locked prep fee, Pay in Full or Pay in 3) when a locked Price exists.
- **Defect found and FIXED in the audit** (stream C, 6 text-only edits in
  `portal/src/app/p/[slug]/page.tsx`): the storefront told every real
  visitor "Stripe checkout is NOT connected" in five user-visible places,
  contradicting the live record (Stripe keys set Nov 28, 2026; real $25
  live checkout proved Dec 1). The confirm-order action genuinely takes
  no payment — but the reason is the flow (payment happens at step 5 via
  the live Stripe button), not an unconnected Stripe. After the fix,
  `grep "Stripe checkout is NOT connected"` returns nothing in the file.
- Latent example text (flagged, not shown live): display-name fallbacks
  "Example Professional" / "Example Organization" (only if a listed
  profile has no name at all); labelled "EXAMPLE ONLY" attorney block
  (only when Supabase is not connected).

### (5) Founder exemption — READY in code

- Single source of truth `portal/src/lib/founder.ts`:
  `FOUNDER_ACCOUNT_ID = "925d6855-fcbd-4fff-b188-9df79e5c101f"`,
  `FOUNDER_EMAIL = "thefeetwashers@gmail.com"`, `FOUNDER_SLUG = "ernaj"`,
  founder is a preparer, admin is the separate `nipteiapp@gmail.com`
  account. Enforcement at all four named points: `checkoutSession.ts`
  (subscription + founder → 400, nothing charged); `paywall.ts`
  (bypasses the $49/mo gate); `register-role` (founder preparer
  registration starts at `subscription_status: 'active'`, `is_published`
  still false until verification approved); `webhookRecords.ts` (a
  subscription event for her account never rewrites her profile by
  payment status).

### (6) Prices — READY: 132 distinct locked Stripe Price IDs

- Counted in `portal/src/lib/stripePrices.ts`: 132 entries in
  `LOCKED_STRIPE_PRICES`, 132 distinct `price_1…` IDs, no duplicate keys
  or IDs (the 133rd occurrence is a doc-comment example, not an entry).
  Breakdown: 11 bundles/subs + 92 single-form + 5 DIY/Review + 16
  add-ons + 2 speed + 6 bundle monthly = 132. Lookups are allow-list
  only; `/api/checkout` rejects an unknown Price ID with 400. The $49/mo
  preparer subscription is `subscription_preparer` →
  `price_1UfRQoPfd9SRUcvhJCKYrmoX`.

### (a) Registration Stripe note — READY

- `register/page.tsx` contains no hardcoded "returns 501" string.
  `GET /api/checkout` returns live truth only
  (`{ stripeConfigured: getStripe() !== null }`). `CheckoutSummary`
  fetches it on mount and chooses its message from the live read. What a
  real visitor sees today: Stripe is configured per the known live
  record, so the visitor sees the connected copy.

### (c) Admin money-ladder role gate — VERIFIED in code

- `GET /api/admin/money-ladder` resolves the caller via
  `resolveAdminCaller` (Bearer → verified user → account row via service
  role; a role in the request is never trusted), then
  `getMoneyLadderExample` → `requireAdmin`: only role exactly `'admin'`
  passes. Non-admins get 401/403 and the example is never included in an
  error body. The example lives in the server-only lib; the page imports
  it as `import type` only, so the example text never ships in a browser
  bundle. The page itself is a client component with no page-level server
  gate — anyone can load the shell, but the data only arrives after the
  API gate (same pattern as the other admin pages). **The
  /admin/money-ladder card itself is still NOT verified live** (blocked on
  the founder typing the admin password — browser task b3df2632 paused).

### Other findings in scope

- No `/api/admin/cases` route exists. The admin "All Cases" page reuses
  `GET /api/my-cases`; its `myCasesScope` returns kind `"admin"` (no
  column filter) for admin accounts and only own/assigned cases for
  clients/professionals.
- Admin clients/payments pages fetch their admin-gated GET routes with
  the session token and show the route's error on 401/403; payments reads
  `subscriptions` + paid `invoices`, makes no Stripe API call, has no
  admin write action.
- Invoices: `GET/POST /api/invoices` (provider-scoped, 501 when
  unconfigured) and `POST /api/invoices/[id]/checkout` (one-time Stripe
  Checkout session; 401/403/501 fail-closed) exist and follow the same
  pattern.
- Webhook verifies the Stripe signature before acting; on
  `checkout.session.completed` with a monthly plan it applies the 6/12
  payment stop via a Subscription Schedule and warns explicitly if the
  stop could not be applied.
- Live-record items the streams could NOT re-verify (no live access, no
  credentials): admin account `nipteiapp@gmail.com` existing and having
  signed in Dec 3, 2026; `/professionals` showing "1 verified
  professional"; `/p/ernaj` live; founder verified/published Dec 3, 2026.

## Fixes applied in this consolidation

1. **Login banner** (stream A, `portal/src/app/login/page.tsx`): error
   params (query + hash, incl. `error_code`) now win; the banner no longer
   claims confirmation.
2. **Storefront "Stripe NOT connected" wording** (stream C,
   `portal/src/app/p/[slug]/page.tsx`, 6 text-only edits): all five
   user-visible claims reworded to say confirming takes no payment and
   payment happens at step 5 via live Stripe checkout (or a payment link).
3. **Intake-order payment wording** (consolidator,
   `portal/src/app/api/confirm-intake-order/route.ts`): header comment +
   `paymentNote` reworded — "No payment was taken by this order —
   invoices are drafts; pay the first invoice through secure Stripe
   checkout or the professional sends a payment link. Government fees are
   paid separately, directly to USCIS / the Department of State."
4. **case_watch ordering** (consolidator,
   `portal/src/app/api/my-cases/route.ts:207` and
   `portal/src/app/api/today/route.ts:143`): `.order("uscis_status_at",
   { ascending: false, nullsFirst: false })` — a legacy `case_watch` row
   with a NULL `uscis_status_at` can no longer outrank the newest dated
   status. Only bites legacy rows; the Dec 3 save path always sets
   `uscis_status_at`.
- Verification: `npx tsc --noEmit` run by the consolidator (result in the
  push manifest notes); full `npm run build` + smoke suite to be re-run
  by the push agent before any push. No migration. Prices still 132.
  Founder exemption intact.

## Fixes still needed (separate builds — NOT done here)

1. **`POST /api/notify-stage` authentication (security)** — require a
   signed-in caller, verify the caller may notify for that case, and
   rate-limit it, before relying on the route for client notifications.
2. **Packet Audit page** — wire `/portal/packet-audit` to the real case's
   `packet_audit_items` rows (scorer + real score already exist) or remove
   the dashboard link until it does.
3. **Confirmation resend** — needs a founder decision (build a
   resend-confirmation endpoint, or accept admin-confirm-only).
4. **Login-code lock bypass (D3-1)** — check `locked_until` in
   `/api/auth/login` before issuing a new code (one check covers login +
   resend, same route).
5. **Half-built registration cleanup (D1-1)** — clean up the Auth user +
   `accounts` row when the profile insert fails, or give the admin a
   finish-profile path.
6. **Preparer dashboard demo mounts + unwired sections** — wire
   `UnifiedThread`, `OneClickActions`, `AskNipteiChat` to the open real
   case; wire RenewalRadar / VaultExpiry / ReferralCard / ClientInviteCard
   / GoogleConnectionsPanel to real rows; remove the stale header comment;
   add a server-side role gate. This is the biggest remaining
   client-facing gap for the founder's own daily use.
7. **Register-page dev box** — remove the internal API/table-names box
   from `register/page.tsx` before go-live.
8. **Reset-session revocation (D4-2)** — live test first (device B session
   after a reset from device A); if it survives, a server-side revocation
   path is needed.
9. **Migration 0041 live status** — confirm it has run live (or authorise
   running it); the forgot-password flow 500s until it has.
10. **Unconfirmed sign-in error (D2-2)** — distinguish "email not
    confirmed" from "wrong password" with a path to fix it (pairs with
    the resend endpoint).

## Dummy inventory (NO deletions in this run)

Per the live record Dec 1–3, 2026 (not re-verified by the streams — the
streams used no credentials and made no live calls). DO NOT DELETE any of
these until the founder says so; proposed cleanup order at the end.

| Item | ID(s) | Purpose | Status |
|---|---|---|---|
| sbxtest1 — dummy preparer "Sandbox Test Prep" | accounts `dad2829d-6401-40f9-8ad5-919844d289a9`, auth `ab642d9e-16ff-4602-92f0-4fee25fd285f`, slug `sandbox-test-prep`, nipteiapp+sbxtest1@gmail.com | USCIS sandbox live test | KEEP — DO NOT DELETE (case 8459dcf1's assigned preparer) |
| sbxtest2 — dummy client "Sandbox Test Client" | accounts `accdae91-a752-40d1-a9ce-38dc015a9753`, auth `edcd7db4-3898-4f2f-8c63-69e7cc64e1f0`, nipteiapp+sbxtest2@gmail.com | USCIS sandbox live test | KEEP — DO NOT DELETE |
| Case 8459dcf1 | `8459dcf1-a1a4-462f-9d2e-1005d703a2a7`, I-130, status filed, sandbox status recorded | Sandbox save proof | KEEP — DO NOT DELETE |
| slugtest1 — dummy preparer "Slug Test One" | accounts `091115f0`, slug `slugtest1`, nipteiapp+slugtest1@gmail.com | Founder-routing checklist item 9 (slugged lead → dummy, not founder) | Pending verification; cleanup candidate after item 4 of the 9-item checklist is run |
| gmailfinal7 / gmailfinal8 / gmailfinal10 | nipteiapp+gmailfinal7/8/10@gmail.com | Gmail send re-tests (#4 proven live Dec 3 ~8:15 AM) | gmailfinal9 DELETED Dec 3 ~10:15 AM (browser, under an earlier abandon instruction); the rest are cleanup candidates — confirm in Supabase before deleting |
| Scanner test lead + case | lead `161506c0` ("Lead Test One", N-400), case `d3d281c9` (assigned to founder) | Founder-routing checklist items 1–2 (provider-less routing proof) | KEEP until the founder says otherwise — they are the live proof of provider-less routing |
| BYO Test Four / BYO Test Seven / Google Test One | (dummies from Nov 30–Dec 1) | Four-fixes re-test, Connect proof, Google connect/disconnect proof | CLEANED — all counts verified 0 at the time |
| Dummy invoice (routing checklist item 5) | — | Payment end-to-end (needs founder at checkout) | NOT created — still open |

Proposed cleanup order (after the founder approves, and after the live
re-tests that still need these dummies are done): gmailfinal dummies
first (confirm each in Supabase), then slugtest1, then sbxtest1/sbxtest2
+ case 8459dcf1 LAST (they are the sandbox save proof). Never delete the
founder's own accounts (thefeetwashers@gmail.com preparer
`925d6855-fcbd-4fff-b188-9df79e5c101f`; nipteiapp@gmail.com admin
`ed28ddb1-73f4-4ac3-a938-21ad39dc02b7`).

## NEEDS FOUNDER (only she can do these)

1. Change her own (temporary) admin password in `/account/settings`.
2. Confirm migration 0041 has run live (or authorise running it).
3. Complete Stripe Connect onboarding for her preparer profile (ID +
   bank) — until Stripe reports `charges_enabled`, payouts are not live.
4. Live-test, with her present (codes expire in 10 minutes):
   forgot-password end-to-end; change-password end-to-end incl. other
   sessions signed out; the reset-session-revocation check (D4-2); a fresh
   confirmation link clicked within the hour; and confirming the "Example
   data" banner and the register-page dev box are absent live.
5. Decide the resend-confirmation gap (D2-1): build the endpoint, or
   accept admin-confirm-only as the recovery path.
6. Supabase dashboard checks for the instant-`otp_expired` (see §B
   items 1–6) — and the decision to stop using dashboard recovery links
   in favour of the code flow.
7. First real $25 payment through the real flow, with her at checkout.
8. Decide the combined bundle prices for the nine new bundles (the
   tier-bundle build presents them form-by-form until she sets a combined
   price) — see the tier-bundle report.
9. Her own service languages for the storefront/directory (never invented).
10. N-648 Doctor Prep Packet price (still unset — no price shown until she
    sets it).
