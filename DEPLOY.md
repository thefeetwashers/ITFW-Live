# ITFW Live — Immigration with NIPTEI — Deploy & Consolidation Record

## Status: BUILT, NOT LIVE

> **UPDATE Nov 24, 2026 — portal deployment route CHANGED (see §10).**
> The portal will deploy as its OWN Vercel project (`itfw-portal`),
> NOT into `itfw-live`. The v33 static site on `immigration.niptei.com`
> stays exactly as it is (Production deployment `FgLzyTGab`, Nov 24,
> 2026) and is NOT replaced. The checklist in this section that says
> "portal deployed to `itfw-live`" is superseded by §10.

The portal is **built** (code-complete in this repo) and **NOT live**. It goes
live only when ALL of these are true:

1. Vercel env vars are set in project `itfw-live` (names in §2 — values are
   never in this repo, never in chat).
2. The portal is deployed to `itfw-live` (GitHub → Vercel auto-deploy, §6).
3. Stripe is connected (account CONFIRMED Nov 24, 2026 — IMMIGRATION WITH
   THE FEET WASHERS, acct_1UVh7DPfd9SRUcvh; 132 LIVE Prices; portal wired
   Nov 24, 2026 — see §3A). Env vars are still NOT set in Vercel and the
   webhook endpoint is still NOT registered in Stripe, so checkout returns
   501 until those two steps are done.
4. The founder signs in (nipteiapp@gmail.com) and verifies the live site.

Until then, every page that needs the backend says so honestly on the page
("Example data — not live", "Supabase is not connected in this build", or a
501 from the API route). **Do not claim anything is live that is not.**

---

## 1. Supabase — project "Immigration"

- Project: **"Immigration"** — https://jdxjskqdvwqarfhcqjlg.supabase.co
- Org: **THE FEET WASHERS** (Pro). Do NOT create a second project. Do NOT
  reuse the NIPTEI shop project
  (https://cjatliwegffjsbyanbjk.supabase.co) for ITFW.
- Storage: **private bucket `vault`** (client documents only). No public
  bucket, no permanent URLs — signed URLs only, short expiry.
- Auth: **Email + Google enabled** (verified Nov 19, 2026 — Google Client ID
  + Client Secret already filled in Supabase). Do NOT create a second Google
  Cloud OAuth client and do NOT change the Supabase Google provider
  settings. Callback URL Supabase shows:
  `https://jdxjskqdvwqarfhcqjlg.supabase.co/auth/v1/callback`
- Isolation test passed Nov 19, 2026 (migrations 0001–0008): client 1 case,
  assigned professional 1 case, unassigned professional 0 client rows on
  every case-scoped table.
- **Separation rule:** EVERY app is separate — its own Vercel project
  connected to its own Supabase project/account, never touching each other,
  never sharing keys/data. Immigration with NIPTEI is Vercel `itfw-live` →
  Supabase "Immigration" ONLY.

## 2. Vercel env vars needed (names only — NO values)

Set in Vercel project `itfw-live` (nipteiapp account). Supabase keys are
**NOT yet in Vercel**.

- `NEXT_PUBLIC_SUPABASE_URL` (= https://jdxjskqdvwqarfhcqjlg.supabase.co)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only, never `NEXT_PUBLIC_`)
- `NEXT_PUBLIC_APP_URL` (= https://immigration.niptei.com/app)
- Stripe (account CONFIRMED Nov 24, 2026 — IMMIGRATION WITH THE FEET
  WASHERS, acct_1UVh7DPfd9SRUcvh, LIVE mode, USD; 132 Prices created
  Nov 24, 2026; 63 old Oct 29 Prices archived, nothing deleted).
  Set in Vercel `itfw-live` (Production + Preview):
  `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, plus the subscription Price IDs
  (public — see `portal/.env.example` and §3A):
  `STRIPE_PRICE_PREPARER_49`, `STRIPE_PRICE_ATTORNEY_99`,
  `STRIPE_PRICE_NONPROFIT_STD_2450`, `STRIPE_PRICE_NONPROFIT_FULL_4950`,
  `STRIPE_PRICE_STUDENT_35`, `STRIPE_PRICE_EMPLOYER_49`,
  `STRIPE_PRICE_MEMBER_MONTHLY_980`, `STRIPE_PRICE_MEMBER_YEARLY_9800`.
  Webhook endpoint (real route):
  `https://immigration.niptei.com/app/api/stripe/webhook`
  (NOT `/api/webhooks/stripe` — that route does not exist).
  Register it in Stripe (Dashboard → Developers → Webhooks) with events
  `checkout.session.completed` + `invoice.paid` — NOT registered yet.
- AWS SES — platform email sender (replaces Resend, Nov 28, 2026):
  `AWS_SES_REGION` (default us-east-1 in code), `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`, `EMAIL_FROM` (default updates@niptei.com).
  Login codes + notifications send through SES (see §3B). Resend is
  NO LONGER the platform sender — do not re-add `RESEND_API_KEY` /
  `RESEND_FROM_EMAIL`. Sender `updates@niptei.com` is UNVERIFIED until
  the niptei.com domain identity is verified in SES (see §3B).
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`,
  `TWILIO_WHATSAPP_NUMBER` (each professional's OWN Twilio — platform
  never sends from a personal number).
- `GOOGLE_TRANSLATE_API_KEY` (translation — NOT connected).
- USCIS Sandbox first: `USCIS_CLIENT_ID`, `USCIS_CLIENT_SECRET`,
  `USCIS_API_BASE_URL`. The USCIS Team App is approved for Sandbox; the
  founder still needs to click "Add key" in the USCIS Developer Portal.
  USCIS Production keys do NOT exist yet.

## 3. Migrations — run order 0001 → 0020 (strict filename order)

**0001–0020 are ALL LIVE** (run in Supabase Nov 19 + Nov 24, 2026).
0009–0020 ran Nov 24, 2026 in order in the SQL Editor; 0013 failed first
run (ERROR 42P16 — cannot change name of view column) and was fixed on
disk (drop view + recreate) before a clean re-run. **Migration 0019 has
run** (role-escalation blocker). **Do NOT wire Supabase Auth live until
the founder decides 0003 §7a** (founder/admin DB read of client
documents — §3, Known DB gaps). Isolation re-test with real rows is still
open: the DB holds no user data yet, so the per-role outcome (client 1 /
assigned 1 / unassigned 0) could only be verified structurally.

| # | File | Contents | Status |
|---|------|----------|--------|
| 0001 | `0001_itfw_core.sql` | accounts, professional_profiles, cases, inbox, documents (vault), messages, invoices, signatures, appointments, case watch, audit log, RLS | LIVE |
| 0002 | `0002_itfw_extended.sql` | fee schedules, payment plans, family invites, employers/jobs/talent board, custom quotes, NVC trackers, RFE uploads, admin audit log, site content | LIVE |
| 0003 | `0003_itfw_power_backend.sql` | Enum fix (law_student/teacher/founder; law_student_35, employer_49), indexes, installment-sum enforcement, RLS for every table, audit + updated_at triggers, `cases_due_next_7_days` view | LIVE |
| 0004 | `0004_itfw_onboarding_student_teacher.sql` | onboarding_status, student_profiles, teacher_profiles, case_student_assignments | LIVE |
| 0005 | `0005_itfw_timelines_questionnaire_audit_nudges.sql` | timelines, questionnaire_responses, audit items, reminder nudges | LIVE |
| 0006 | `0006_itfw_orders_shipments_notices.sql` | orders, shipments, notices, order_invoices | LIVE |
| 0007 | `0007_itfw_rls_role_gapfill.sql` | RLS role gap-fill | LIVE |
| 0008 | `0008_itfw_rls_recursion_fix.sql` | RLS recursion fix | LIVE |
| 0009 | `0009_itfw_agency_family_arrangements.sql` | agency/family arrangements, payment_arrangements | LIVE (Nov 24, 2026) |
| 0010 | `0010_itfw_leads_nvc_lifecycle_notifications.sql` | leads, NVC lifecycle, notification_logs | LIVE (Nov 24, 2026) |
| 0011 | `0011_itfw_rls_deploy_gapfill.sql` | RLS deploy gap-fill | LIVE (Nov 24, 2026) |
| 0012 | `0012_itfw_preparer_gaps.sql` | preparer_profiles, preparer_case_todos, preparer_case_notes (provider-only), preparer_rfe_items, preparer_attorney_referrals | LIVE (Nov 24, 2026) |
| 0013 | `0013_itfw_public_profiles_view.sql` | public_profiles view (storefront listing gate) | LIVE (Nov 24, 2026) |
| 0014 | `0014_itfw_unified_comms_byo_service_sync.sql` | provider_settings, message_sends, message_translation_flags, case_contact_preferences, case_renewals, case_referrals, appointment_reminders | LIVE (Nov 24, 2026) |
| 0015 | `0015_itfw_storefront_sections_addons.sql` | storefront sections / add-ons | LIVE (Nov 24, 2026) |
| 0016 | `0016_itfw_next_step_stage_payment_comms.sql` | case_post_submission, case_route_changes, case_next_steps | LIVE (Nov 24, 2026) |
| 0017 | `0017_itfw_reviews_referrals_renewals_booking.sql` | reviews, referrals, renewal widening, consultation_requests, preparer_appointments | LIVE (Nov 24, 2026) |
| 0018 | `0018_itfw_visa_bulletin_uscis_templates.sql` | Visa Bulletin manual entries, USCIS templates | LIVE (Nov 24, 2026) |
| 0019 | `0019_itfw_block_role_escalation.sql` | BEFORE UPDATE trigger blocking role changes by non-admin/founder; recreates `block_self_verification` exempting founder as well as admin | LIVE (Nov 24, 2026) — **must run before Auth goes live** |
| 0020 | `0020_itfw_login_codes.sql` | Server-only login_codes table (SHA-256 code hash, 10-min expiry, 3-wrong 15-min lock, one use) | LIVE (Nov 24, 2026) |

### Renumbering record (Nov 19–20, 2026 consolidation)

The repo originally had **three duplicate numbers** (two 0012s, two 0013s,
two 0016s). None of 0009+ had run live, so the duplicates were renumbered
to the next free numbers, dependency-preserving (not literal "next free"
— 0016-renewals ALTERs `case_renewals` created in the comms file, so
comms must run first):

- 0012 `preparer_gaps` — KEPT; 0013 `public_profiles_view` — KEPT.
- 0013 `unified_comms_byo` → **0014**; 0014 `storefront` → **0015**;
  0015 `next_step` → **0016**.
- Both 0016 files **merged into 0017**
  (`0017_itfw_reviews_referrals_renewals_booking.sql`): the two files both
  created `public.reviews` with different columns — running both would have
  failed. Canonical reviews schema = the renewals_booking file, because
  portal code (`src/lib/reviews.ts`, `ReviewsSection.tsx`) matches it
  exactly. The merged file also carries the stricter moderation trigger
  (founder/admin may NOT edit content either; service-role bypass via
  `auth.uid() IS NULL`; professional reply-only; un-hide logged as
  `review_unhidden`), the renewal CHECK union set, both referral_code
  columns, `consultation_requests`, `preparer_appointments` decision
  columns, and `medical_exam_date` + `panel_physician`.
- 0012 `visa_bulletin` → **0018**.
- New **0019** (role-escalation trigger) and **0020** (login codes) written
  in this pass.

All 20 files parse (pglast, 657 statements, 0 failures). Cross-check: 68
tables/views created, none created twice; all FK/ALTER targets resolve; no
`users` / `provider_profiles` / `case_documents` / `case_messages` /
`case_audit_logs` tables; no NUMERIC dollars (integer cents only); no
`split_50_50`; vault bucket only (0003 CHECK `storage_bucket='vault'`).

Note on 0003: its `ALTER TYPE ... ADD VALUE` statements cannot run inside
a transaction block; if the SQL Editor reports that error, run those
statements on their own first, then run the rest of 0003.

### Known DB gaps (founder decision needed)

- **0003 §7a founder/admin SELECT on every case-scoped table.** The UI
  enforces the stricter rule (verification queue + audit log only —
  `src/lib/isolation.ts` `canViewCase()` returns false for
  `founder_admin` on case content), but in the database today a founder
  CAN read a client's documents. Closing it means dropping/replacing the
  0003 `select_founder_admin_*` policies in a follow-up migration, after
  the founder decides. **Do NOT wire Supabase Auth live until this is
  decided.**
- **Role-escalation flaw FIXED by 0019** — 0001's `accounts_update_own`
  let a client change their own `role` to `admin`. 0019 adds the BEFORE
  UPDATE trigger and **HAS RUN live (Nov 24, 2026)**. Supabase Auth must
  still NOT go live until the founder decides 0003 §7a above.
- `preparer_case_notes` / `preparer_case_todos` (0012) are preparer-only
  by design. Widening them to attorneys/DOJ reps needs a founder
  decision (see 0014 header).
- `consultation_requests` (0017) has no API route yet; booking requests
  go through `preparer_appointments`.

## 3A. Stripe wiring — portal (Nov 24, 2026)

**Account:** IMMIGRATION WITH THE FEET WASHERS, `acct_1UVh7DPfd9SRUcvh`,
LIVE mode, USD. Login is thefeetwashers@gmail.com (saved in the Secure
Vault). **132 Prices created Nov 24, 2026, all LIVE** — bundles,
subscriptions, 92 single-form tiers, DIY/Review, 16 add-ons, speed,
bundle-monthly. 63 old Oct 29 Prices archived (never deleted). Full
Price-ID table: `AUDIT-2026-11-24.md` (Stripe section). **GovWin OS
(`acct_1UYhRHPZebjmuzoH`) is a DIFFERENT Stripe account — never use it
for Immigration work.**

**Portal code (this repo):**
- `src/lib/stripePrices.ts` — locked Price-ID map (132 Prices) + lookup
  helpers. The checkout endpoint validates against THIS map in code —
  it never accepts an arbitrary Price ID from the client.
- `src/lib/stripeClient.ts` — server-only Stripe client (`stripe`
  17.5.0, pinned). `getStripe()` returns null when
  `STRIPE_SECRET_KEY` is missing (→ 501). `applyMonthlyStop()` converts
  a monthly subscription into a Subscription Schedule with a fixed
  number of iterations (6 or 12) and `end_behavior: cancel`.
- `src/app/api/checkout/route.ts` — POST /api/checkout. Body:
  `{ priceId }` (or `{ items: [{ priceId, quantity }] }`),
  optional `plan` (`full` / `installments_3` / `monthly_6` /
  `monthly_12`), `email`, `accountId`, `caseId`. Mode: `payment` for
  one-time, `subscription` for recurring. Unknown Price ID → 400.
  Missing key → 501. **Pay in 3:** Stripe Checkout has no native
  Pay-in-3 — the endpoint charges **Instalment 1 only** (one-time Price,
  amount = total / 3, labelled in the Checkout description) and records
  the 3-instalment plan in `payment_plans` (migration 0002) when a
  `caseId` + `accountId` are supplied; instalments 2–3 are due before
  filing and are NOT auto-charged. **Monthly Bundle:** recurring Price
  + Subscription Schedule with iterations 6 or 12 (applied by the
  webhook; see below), so it STOPS after 6/12 payments. Standard
  monthly totals are $1,798.98 (6×$299.83) / $1,799.04 (12×$149.92)
  vs $1,799 — the founder's exact monthly amounts are used unchanged
  and the 2¢/4¢ difference is shown in the Checkout description.
- `src/app/api/stripe/webhook/route.ts` — POST /api/stripe/webhook
  (real handler, replaces the old 501 skeleton). Verifies the Stripe
  signature with `STRIPE_WEBHOOK_SECRET` first — an unverified payload
  is rejected with 400 and changes nothing. Missing secret → 501.
  `checkout.session.completed`: applies the monthly 6/12 stop (via
  `applyMonthlyStop`); records the paid invoice in `invoices`
  (migration 0001) when session metadata has `case_id` + `account_id`;
  for a professional subscription sets
  `professional_profiles.subscription_status = 'active'` and flips
  `is_published = true` **only when** `accounts.verification_status`
  is already `'verified'` — payment alone never publishes a listing.
  `invoice.paid`: marks the matching `invoices` row `paid` (by
  `stripe_invoice_id`); if no row matches, no row is invented.
- `src/components/CheckoutButton.tsx` — shared client button calling
  /api/checkout, redirecting to the Stripe Checkout URL, showing the
  honest 501 message ("Stripe checkout not connected yet") while the
  key is not set. Wired into: registration summary
  (`CheckoutSummary.tsx` — paid roles) and the storefront 5-step
  checkout (`/p/[slug]`, step 5 — locked form prep fee only, Pay in
  Full or Pay in 3; professional add-ons have no locked Price ID, so
  they are billed separately by the professional).
- `src/app/api/register-role/route.ts` now returns the locked
  `priceId` (not a price env var) for paid roles.
- Google button text fixed Nov 24, 2026
  (`GoogleSignInButton.tsx`): Google login DOES require the 6-digit
  email code after Google — the button now says so.

**Still to do (founder / browser task):**
1. Set `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
   `STRIPE_WEBHOOK_SECRET` in Vercel project `itfw-live`
   (Production + Preview).
2. Register the webhook endpoint in Stripe:
   `https://immigration.niptei.com/app/api/stripe/webhook`, events
   `checkout.session.completed` + `invoice.paid`.
3. **Monthly stop is NOT set on the Prices** — Stripe's Add-price
   dialog has no cycles field. The stop is applied by the webhook
   (Subscription Schedule, 6/12 iterations, `end_behavior: cancel`)
   when a bundle-monthly subscription is created. If the webhook has
   not run yet, the stop must be applied manually in the Dashboard
   (Subscriptions → Duration → 6 or 12 cycles).
4. **The 50% missed-payment rule has NO Stripe setting** — Settings →
   Billing → Subscriptions offers only retries, then cancel / pause /
   mark unpaid / leave past-due. The rule is shown to the client and
   handled manually. Do NOT create a penalty price.
5. Account gaps (Nov 24, 2026): phone verification still required to
   process payments from the Dashboard; no payout bank on file; no
   webhook endpoint (step 2 above); Stripe Connect not enabled.
6. **BYO Stripe** (professional back offices): each professional
   connects their own Stripe to charge their own clients — platform
   never holds money or splits legal fees. Not yet wired live.

## 3B. AWS SES — platform email sender (replaces Resend, Nov 28, 2026)

**Founder decision:** the platform sender is AWS SES, not Resend —
SES costs $0.10 per 1,000 emails with no monthly fee. Resend is NO
LONGER the platform sender; do not re-add `RESEND_API_KEY` /
`RESEND_FROM_EMAIL`. (A professional may still connect their OWN
Resend account as a BYO provider — that is separate, see
`portal/src/lib/byo.ts`.)

**Portal code (this repo):**
- `portal/src/lib/email.ts` — single shared sender module
  (`@aws-sdk/client-ses` 3.1179.0, pinned). Reads `AWS_SES_REGION`
  (default us-east-1), `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
  `EMAIL_FROM` (default updates@niptei.com). `sendEmail()` returns
  `email_not_configured` (no network call) when the keys are missing,
  and `sender_not_verified` / `recipient_not_verified` /
  `ses_rejected` / `ses_unreachable` on SES failures — it never claims
  success when SES refused. Keys are never logged or returned.
- Wired through it: login codes (`src/app/api/auth/login/route.ts`
  — 6-digit, 10-min, one-use per migration 0020; generation/verify
  logic unchanged, only the send step), stage notifications
  (`src/app/api/notify-stage/route.ts` — email channel actually sends
  via SES when configured, 200 with sentCount; SMS/WhatsApp still
  logic-only), supervisor confirmation emails
  (`src/app/api/register-role/route.ts`), unified-thread email
  (`src/app/api/messages/send/route.ts`), BYO test-send for provider
  `aws_ses` only (`src/app/api/byo/test-send/route.ts` — to the
  professional's OWN email, never a client). `/api/reminders` still
  returns 501 — it takes no recipient payload yet.
- Smoke test: `portal/scripts/smoke-ses.ts` (FAKE credentials only,
  no email sent) — 10/10 passed Nov 28, 2026.
- Verification Nov 28, 2026: `npx tsc --noEmit` exit 0; clean
  sequential `npm run build` exit 0 (40 routes: 21 API + 19 pages).

**AWS-side steps still needing the founder (NOT done in code):**
1. In AWS SES, verify the niptei.com domain identity (SES → Verified
   identities → Create identity → Domain).
2. Add the DKIM DNS records SES shows into IONOS DNS for niptei.com
   (SES gives 3 CNAME records; wait for SES to show "Verified").
3. Request production access out of the SES sandbox (SES → Account
   dashboard → Request production access) — in sandbox SES only sends
   to verified addresses, so no client would receive a login code.
4. Create an IAM user/key with `ses:SendEmail` only (least privilege),
   for the portal.
5. Set the four env vars in Vercel project `immigration-niptei`
   (Production + Preview): `AWS_SES_REGION`, `AWS_ACCESS_KEY_ID`,
   `AWS_SECRET_ACCESS_KEY`, `EMAIL_FROM` — then redeploy.
6. Send one real test login code to the founder's own email and confirm
   it arrives before telling clients login works.

## 4. Portal — what is built (all in `portal/`)

Next.js 14.2.5 app (`immigration-niptei-portal@0.1.0`). Build + type-check
status: **PASSING as of Nov 20, 2026** — `npm run build` exit 0 (compiled
successfully, 37/37 static pages; routes include `/login`, `/register`,
`/auth/callback`, `/teacher-dashboard`, `/api/auth/login`,
`/api/register-role`) and `npx tsc --noEmit` exit 0. Note: the first
final-build attempt failed at the last step with a Next.js `ENOENT`
renaming `.next/export/500.html` (no custom 500 page exists; the file was
already present in `.next/server/pages/`); a clean retry passed — treat
as a build-tool race, not a code error. If it recurs, re-run the build
before investigating code.

### Account set-up (registration + login, all 7 roles)

- **Roles:** Client, Preparer, Attorney, DOJ Nonprofit, Law Student,
  Teacher, Founder/Admin. Role-first, nothing pre-selected; 6 role cards
  on `/register` (Founder/Admin is login-only, never self-registered).
- **Register:** `src/app/register/page.tsx` + `src/app/api/register-role/route.ts`
  + `src/components/onboarding/RoleForms.tsx`. Locked rules verified:
  `accounts` NOT `users`; `professional_profiles` NOT `provider_profiles`;
  `student_profiles` / `teacher_profiles` (0004); Supabase Auth user +
  password (12+ chars, server-enforced, live strength meter with 5
  checks); never `email_confirm: true`; preparers sign UPL, never
  "verified"; `is_listed` TRUE only via the Stripe webhook once the
  subscription is active AND verification is approved; 501 until Stripe
  is live.
- **Login — password + 6-digit email code, EVERY login, no exceptions:**
  - Step 1: email + password checked by `POST /api/auth/login`
    (`portal/src/app/api/auth/login/route.ts`). The password is verified
    against Supabase Auth and the session is DISCARDED — no login exists
    until step 2.
  - Step 2: 6-digit code checked by `POST /api/auth/verify-code`
    (`portal/src/app/api/auth/verify-code/route.ts`). Code rules
    (migration 0020, `src/lib/loginCodes.ts`): 10-minute expiry, one use,
    3 wrong codes lock the email 15 minutes, only the latest unused code
    counts. The code is stored only as a SHA-256 hash and never returned.
    Only then is a session created (password logins get tokens back;
    Google logins keep the OAuth session they already hold).
  - Google: Supabase Auth (Google provider, already enabled). Google
    verifies the email — and the user STILL gets a code after Google:
    `/auth/callback` POSTs `/api/auth/login { email, oauthAccessToken }`
    and sends the user to `/login?step=code&email=…&oauth=1`. The user is
    NEVER redirected straight to their role destination.
  - **Founder/Admin: email + password + code ONLY.** No Google button for
    Founder/Admin anywhere; no remember-device option anywhere.
  - If Resend is not connected the login API answers 501
    `email_not_configured` and the page says so honestly — no code is
    pretended sent.
  - Destinations (`src/lib/loginCodes.ts redirectAfterLogin`, kept in
    sync with `src/lib/googleAuth.ts roleDestination`): client →
    `/portal`; preparer → `/preparer-dashboard`; attorney, nonprofit AND
    law_student → `/legal-back-office`; teacher → `/teacher-dashboard`;
    founder/admin → `/admin/verifications`.
- **Teacher Dashboard (built Nov 19–20, 2026):**
  `src/app/teacher-dashboard/page.tsx` + `src/app/api/teacher/students/route.ts`.
  Lists the students who named the teacher (by `teacher_email`, 0004).
  Confirm/Reject sets ONLY `student_profiles.confirmation_status` (+
  `confirmed_at`/`confirmed_by`). A teacher who is not approved yet
  (`verification_status != 'verified'`) can SEE students but the buttons
  are disabled until a founder approves them in `/admin/verifications`.
  The student's `accounts.onboarding_status` is NOT touched — it flips
  only on admin verification. Caller is identified by Supabase Auth
  access token (`Authorization: Bearer`), never by an account id in the
  body. 501 until env vars are set.
- **Verification queue:** `/admin/verifications` (+
  `src/components/admin/VerificationQueue.tsx`) — EXAMPLE local state
  only for now (attorney/nonprofit rows; needs teacher row type added
  when wired; no student confirmation; no Supabase wiring yet).
- **Demo-login residue removed in this pass:** the legal back office's
  "Simulate Verified Credential" checkbox is gone — `verified` is now
  always false until real verification lands (the "Preview As Role"
  switch stays, labelled DEMO, because the page cannot know the role
  without a session). The Supabase-OTP login flow (`signInWithOtp` /
  `verifyOtp`, no password) was replaced by password + custom code.

### Dashboards & portal features (verified Nov 19–20, 2026)

- **Client Portal** (`/portal`), **Preparer Command Center**
  (`/preparer-dashboard`), **Attorney/DOJ/Law Student Legal Back Office**
  (`/legal-back-office`, Roles 3/4/5 only), **Teacher Dashboard**
  (`/teacher-dashboard`), **Founder/Admin Verification Dashboard**
  (`/admin/verifications`), **Company Back Office**
  (`/company-back-office`), **Family Portal** (`/family-portal/[token]`,
  needs Supabase + 0009), storefront **`/p/[slug]`** (listing gate =
  0013 `public_profiles` view), **Lead Sheet + 6-Stage Lifecycle**,
  **NVC/CEAC tracker** (`src/lib/nvc.ts`, CEAC login URL, manual post
  lookup — no live USCIS lookup).
- **Smart Intake Calculator** (`src/components/portal/SmartIntakeCalculator.tsx`,
  `src/lib/intakeCalculator.ts`) and **Dynamic Intake Engine**
  (`src/components/DynamicFormIntakeEngine.tsx`) — all forms incl.
  I-131 / I-751 / I-539 / I-129F + I-589 (`src/lib/dynamicIntakeSchemas.ts`).
  The attorney option bar is on EVERY form page in BOTH modes (DIY and
  preparer): "A licensed attorney can protect you. Only an attorney gives
  legal advice." DIY $25 / Review $99 / Human Review $199.
- **Ask NIPTEI AI Copilot + BYO AI** — rule-based FAQ; 501 for AI until a
  provider is connected; no fake AI. BYO keys stored only as an encrypted
  key reference (0014 `provider_settings.encrypted_key_reference`), last
  4 chars shown only.
- **Unified Communication + Translation** — one thread per case, original
  + English, numbers/dates/prices never altered. Google Translate NOT
  connected (501). SMS/WhatsApp/Email go through the professional's OWN
  Twilio/Resend — never the founder's personal number, never claimed
  sent.
- **Colour-coded documents; Next Step + Stage + Payment + Communication
  engine** — inside-US vs outside-US flows, never mixed; route switches
  logged to `audit_log` + `case_route_changes` (0016).
- **Payment centre** — locked plans only: Pay in Full / Pay in 3 /
  Monthly 6 / Monthly 12. Missed-payment 50% rule with exact math:
  `missedPaymentTotal = Math.round(totalCents * 1.5)`, displayed in the
  Payment Centre (`missedPaymentMath`) and the back-office roadmap.
  Invoice sending is a Stripe skeleton — 501, never claimed live.
- **Visa Bulletin Matcher** — manual entry only (travel.state.gov URL).
- **Reporting + Money Ladder** — real tables only, honest empty states.
- **Reviews** (real only, 0017 — consented, stage-6 closed cases only),
  **Refer-a-Family** (0017, real counts from `preparer_leads`, reward
  amount NOT set — founder decision), **Renewal Reminders** (0017,
  derived from real case dates only, never invented), **Booking +
  Embassy/Medical scheduling** (0017 `preparer_appointments`; calendar
  NOT connected — booking collects requests, the professional confirms
  by message).
- **Service-Level Permissions Matrix** — `portal/docs/permissions-matrix.md`
  + visible `PermissionsPanel` per dashboard.
- **PDF Auto-Fill + Packet Merger** — DRAFT only, blocked until audit
  100%; templates from uscis.gov; unverified mappings marked.
- **Template Upload + Verification Workflow** — `TemplateVerification`
  component in the back office.
- **G-28:** hidden/blocked for preparers (`ComplianceGuardrails`,
  `UplBadge`); legal-back-office G-28 section attorney/nonprofit only;
  EOIR-28 locked for partial DOJ (Full + verified only).
- **Students:** assigned-only (`case_student_assignments`, 0004);
  E-Sign / G-28 / Billing locked; `StudentSupervisionGuardrail`
  (preparer dashboard) states the rule — a preparer CANNOT supervise,
  assign, or approve a student draft for legal content; clerical help
  only when a verified attorney/DOJ supervisor is recorded. (There is NO
  `preparer_student_help_requests` table — the guardrail's help requests
  are local-only example state; do not invent the table.)
- **DIY:** the Preparer section stays blank in the intake engine
  (`DynamicFormIntakeEngine`).
- **Locked prices (do not change without the founder):** bundles
  $999 / $1,799 / $2,799; I-485 $1,440; DIY $25 / Review $99 / Human
  Review $199; preparer $49/mo, attorney $99/mo, DOJ nonprofit
  $24.50/$49.50/mo, law student $35/mo, client $9.80/mo or $98/yr.
  **To be confirmed before quoting:** I-765, I-90, I-864 in `bundles.ts`
  are marked TO BE CONFIRMED; no I-130+NVC or I-821+I-765 combined price;
  Premium extras TO BE CONFIRMED; Member tier details TO BE CONFIRMED.

### APIs (all 501 until env vars are set — nothing sends/charges live)

`src/app/api/` — register-role, google-profile, auth/login,
auth/verify-code, teacher/students, reviews, referrals, renewals,
bookings, messages/send, reminders, notify-stage, stripe/webhook (REAL
handler — signature-verified, §3A), checkout (real Stripe Checkout
Session endpoint, §3A), pdf/autofill, generate-packet. Twilio / Resend /
Google Translate / USCIS Production / carrier / E-Sign are all labelled
NOT connected / 501. No keys or secrets in code (only an `AKIA…`
placeholder string in `src/lib/byo.ts`); `.env.example` holds only
public Stripe Price IDs (no secrets).

## 5. Corrections made in this consolidation pass (Nov 19–20, 2026)

1. **Migrations renumbered/merged** — three duplicate numbers resolved
   (0012/0013/0016), 0017 merged, 0019 + 0020 written (§3).
2. **Login rebuilt to password + custom code** — Supabase OTP removed;
   login page, auth callback, and `googleAuth.ts` role destinations
   reconciled to the task mapping (§4).
3. **Teacher Dashboard built** — page + API route (§4).
4. **RoleForms fixed** — real email-confirmation check instead of
   self-attestation; fake "Simulate teacher confirmation" button removed;
   teacher form posts for real in both modes (password in email mode);
   admin card replaced with a `/login` link.
5. **Legal back office demo-verification removed** — "Simulate Verified
   Credential" checkbox deleted; verified tools stay locked until real
   verification.
6. **Migration-number sweep** — stale 0013/0016 references fixed in
   `lib/byo.ts`, `lib/caseTools.ts`, `lib/booking.ts`,
   `api/messages/send/route.ts`, `components/comms/UnifiedThread.tsx`,
   `components/comms/ByoSettings.tsx`, `components/comms/CaseTools.tsx`,
   `components/nextstep/PaymentCentre.tsx` (payment_arrangements is 0009,
   not 0016), `docs/permissions-matrix.md`. Also fixed: `caseTools.ts`
   claimed `case_notes`/`case_tasks` tables that do not exist — the real
   tables are `preparer_case_notes` / `preparer_case_todos` (0012); the
   permissions matrix wrongly said the role-escalation gap was still open
   — it is fixed by 0019.
7. **README + `.env.example` updated** — README Backend section now lists
   all 20 migrations with LIVE vs WRITTEN ONLY; `.env.example` gains
   `RESEND_FROM_EMAIL` (login codes need it).
8. **Teacher role added to register** — `register-role` route +
   register page (6th role card) + `google-profile` route.

## 6. Deploy steps (founder / browser task — NOT done by this pass)

> **Superseded for the portal by §10 (Nov 24, 2026):** the portal now
> deploys as its OWN Vercel project (`itfw-portal`), NOT into
> `itfw-live`. Steps 1 (GitHub repo) and 3 (Vercel) below are replaced
> by §10. Step 2 (Supabase) is already done — migrations 0001–0020
> are LIVE. Step 4 (domain) is unchanged: `immigration.niptei.com`
> stays on `itfw-live`.

1. **GitHub repo** — `thefeetwashers/ITFW-Live`. The `gh` CLI in this VM
   is NOT logged in. A GitHub login IS saved in the Secure Vault for
   github.com (username + password), but its value cannot be read out to
   run `gh` — the browser / parent agent must use it. Do NOT touch the
   `thefeetwashers/NIPTEI-Shop` repo. Do NOT use the `info@ncgod.org`
   account. Commands once authenticated as `thefeetwashers`:
   ```bash
   cd ~/workspace/itfw-live
   git init
   git config user.name "thefeetwashers"
   git config user.email "thefeetwashers@gmail.com"
   git add static-site/index.html static-site/vercel.json README.md .env.example .gitignore supabase DEPLOY.md
   git commit -m "ITFW Live: static Live Public webapp + Supabase migrations"
   gh repo create thefeetwashers/ITFW-Live --public --source=. --remote=origin --push
   # Expected: https://github.com/thefeetwashers/ITFW-Live
   ```
   Note: the repo currently has 1 commit (`0bac70d`); `portal/` +
   migrations 0003–0020 are untracked and DEPLOY.md/README.md/static-site/index.html
   are modified uncommitted. Do NOT commit/push without the founder
   saying so.
2. **Supabase** — run 0009–0020 in the SQL Editor in order (§3). The
   vault bucket already exists (private). Isolation test again after
   0009+ run (client 1 / assigned 1 / unassigned 0).
3. **Vercel** — project `itfw-live` (nipteiapp account) → Settings → Git
   → connect `thefeetwashers/ITFW-Live`, production branch `main`. Set
   the env vars in §2. Redeploy (or push — auto-deploy does it).
4. **Domain** — `immigration.niptei.com` is ALREADY added to project
   `itfw-live` (Valid Configuration, Nov 14, 2026) and already pointed
   in IONOS: `CNAME | immigration | e6285fa37c4c09c6.vercel-dns-017.com`.
   Do NOT re-add it and do NOT change it. Do not copy DNS records from
   another project. Do not touch MX/email records or the apex
   `thefeetwashers.com` records. (A separate domain,
   `immigration.thefeetwashers.com`, is NOT pointed at this project.)
5. **Verify before claiming live** — open the `*.vercel.app` URL in a
   fresh browser and check: I-485 Paper $1,440, Bundle $999 / $1,799 /
   $2,799 with savings $528 / $649 / $451, VAWA page, U visa page, live
   chat button, top language bar (7 languages), no old prices ($1,199 /
   $1,999 / $2,999). Then verify `immigration.niptei.com` the same way.
   (Note: the v33 redeploy is handled by a separate browser task —
   this pass does not touch it.)
6. **Static export note** — `static-site/index.html` in this repo is the exported
   Live Public webapp (md5 `b69f4c883971a060061fed26ce1a1f39`, exported
   Nov 19, 2026, 22:31 UTC). The portal in `portal/` is the Next.js app
   that replaces it once deployed.

### Static site — Git connect (Dec 3, 2026)

- Vercel project `itfw-live` → GitHub repo `thefeetwashers/ITFW-Live`,
  Production Branch `main`, Root Directory `static-site/`, Framework
  Preset Other (static, no build command). The static site moved from the
  repo root into `static-site/` (Dec 3, 2026) so the Git-connected project
  publishes ONLY the static site — never the portal source.
- The Drop prebuilt deployment `FgLzyTGab` (Nov 24, 2026) is superseded;
  pushes to `main` now auto-deploy the static site. (A Drop/prebuilt
  deployment cannot be redeployed from the dashboard — a new deployment
  via Git connect is the fix.)
- **Connect completed Dec 3, 2026 ~1:47 PM EST** — project shows
  "thefeetwashers/ITFW-Live — Connected just now", Production Branch
  `main`; Root Directory `static-site/` saved and confirmed after reload.
  **First auto-deployment `DNuqEyXZ91QgiyTaVwXHvH39Mjid` (Ready, created
  1:47:32 PM EST) is EMPTY** — its build started at 1:47:28 PM, before the
  Root Directory change took effect, so it built from the repo root (where
  `index.html` no longer exists) and its log says "Skipping cache upload
  because no files were prepared". `immigration.niptei.com` returned 404
  NOT_FOUND as of 1:49 PM EST. A dashboard Redeploy of it needs a Vercel
  authenticator code; the fix used instead is the next push to `main`,
  which triggers a fresh automatic Production deployment with the saved
  `static-site/` setting.

- Dec 3, 2026 push (this commit): the 'Example — what 100 DIY clients can become' money-ladder block ($17,812) was removed from the public static site in all 4 spots; it now lives only in the portal at `/admin/money-ladder` behind the server-gated admin login — see `portal/docs/money-ladder-privacy-2026-12-03.md`.

## 7. Open gaps (with reason)

- **Portal not deployed; env vars not in Vercel; Stripe keys + webhook
  not set** (founder action — Vercel sign-in as nipteiapp@gmail.com;
  set the §2 vars; register the webhook in Stripe, §3A). Twilio /
  Resend / Google Translate / USCIS Production / carrier / E-Sign NOT
  connected (live provider + keys).
- **Migrations 0009–0020 ARE LIVE (Nov 24, 2026)** — isolation re-test
  with real rows still open (DB holds no user data yet).
- **Founder/admin DB conflict (0003 §7a)** — needs a founder decision +
  follow-up migration to drop/replace `select_founder_admin_*` policies
  (§3). Do NOT wire Auth live until decided.
- **Role-escalation fix (0019) HAS RUN (Nov 24, 2026)** — Auth still
  must NOT go live until §7a is decided.
- **VerificationQueue is example local state only** (needs Supabase
  wiring + teacher row type; no student confirmation yet).
- **Dashboard-level session gating (middleware / `getUser` checks per
  dashboard) still open** — the login flow is code-complete; dashboards
  currently use EXAMPLE data until wired.
- **`consultation_requests` (0017) has no API route yet.**
- **Referral reward amount NOT set** (founder decision).
- **Prices TO BE CONFIRMED before quoting** — I-765, I-90, I-864;
  I-130+NVC / I-821+I-765 combined prices; Premium extras; Member tier
  details (§4).
- **USCIS templates upload + attorney review** — installment contract,
  refund policy, UPL, retainer/trust (attorney review; templates from
  uscis.gov).
- **Calendar NOT connected** — booking collects requests; the
  professional confirms by message.
- **Google for Nonprofits / Ad Grants** — separate track; Ad Grants
  Customer ID 138-080-4600 (approved). Two ads in the NC GOD INC
  Workforce campaign were disapproved for 'Destination not working'
  (404) — the exact final URLs must be pulled from Policy Manager,
  which only the founder can do.

## 8. Founder Decision Checklist

- [x] Stripe account — CONFIRMED Nov 24, 2026 (acct_1UVh7DPfd9SRUcvh);
  132 Prices created, 63 old ones archived (§3A). Still open: set the
  Stripe keys in Vercel + register the webhook endpoint in Stripe.
- [ ] Vercel sign-in as nipteiapp@gmail.com — set the env vars in §2,
  connect GitHub repo, deploy.
- [ ] USCIS templates upload — templates from uscis.gov into the
  Template Upload + Verification Workflow.
- [ ] Attorney review — installment contract + refund policy + UPL +
  retainer/trust.
- [ ] Checklist 5-of-6 call — the 5-of-6 launch checklist decision
  (which item, if any, is deferred).
- [ ] Referral reward amount — set the Refer-a-Family reward (or
  confirm $0 / no reward).
- [ ] Founder/admin DB conflict (0003 §7a) — decide: drop/replace the
  `select_founder_admin_*` policies, or keep UI-only enforcement.
- [x] Migrations 0009–0020 — RAN LIVE Nov 24, 2026. Still open:
  re-run the isolation test once a real client case + assigned
  professional exist.
- [ ] Resend domain verification — verify the sender domain so
  `updates@niptei.com` (login codes + notifications) can send.
- [ ] Teacher approval flow — founder approves teacher accounts in
  `/admin/verifications` (the queue needs teacher rows wired).

## 10. Portal Deployment — separate Vercel project (Nov 24, 2026)

**Route (expert decision, Nov 24, 2026):** the portal deploys as its OWN
Vercel project, e.g. `itfw-portal`, under the nipteiapp-9260 account —
NOT into `itfw-live`. First target is the Vercel-assigned URL for that
new project (e.g. `https://itfw-portal.vercel.app`) — verify it live
there first. Do NOT assign `immigration.niptei.com` or any niptei.com
subdomain to it in this step; that DNS decision comes after the founder
sees it working on the Vercel URL. Do NOT link from the v33 site yet.
Do NOT touch the live v33 Production deployment `FgLzyTGab` (Nov 24,
2026), do NOT touch NIPTEI-Shop or any other Vercel project, do NOT
touch GovWin OS Stripe.

### Build re-verified Nov 24, 2026 (portal alone)

- `npx tsc --noEmit` — **exit 0**.
- One clean sequential `npm run build` (fresh `.next`, run alone) —
  **exit 0, 38/38 static pages** (was 37/37; the extra page is the new
  `/api/checkout` route). Routes include `/api/checkout` and
  `/api/stripe/webhook` (dynamic).

### GitHub push — BLOCKED, NOT pushed (Nov 24, 2026)

- Push manifest regenerated Nov 24, 2026:
  `~/workspace/itfw-push-manifest.txt` — **206 files, 4.57 MiB total**,
  NUL-terminated, all UTF-8, no missing files, no symlinks, no
  `node_modules/`, `.next/`, or `.env` files. Within the 2,000-file /
  16 MiB limits. Includes the corrected migration 0013 (drop-view fix)
  and the Stripe wiring files.
- **No sync record exists** (`~/workspace/itfw-live.muse-github-snapshot-sync.json`
  does not exist) — nothing has ever been pushed via the snapshot tool.
- **Repo verification FAILED — `thefeetwashers/ITFW-Live` was NOT found:**
  - `search_repositories "ITFW-Live user:thefeetwashers"` → total_count 0.
  - `search_repositories "user:thefeetwashers"` → 6 repos, none of them
    ITFW-Live: NIPTEI-Shop, clearpath-tax, govwin-site,
    Feet-Washers-Staffing, Wholesaling-OS, immigration-the-feet-washers.
    (Private repos ARE visible through this connector, so this is a
    real catalogue listing, not a visibility fluke.)
  - `list_commits thefeetwashers/ITFW-Live` → 404 Not Found.
  - `get_file_contents thefeetwashers/ITFW-Live README.md` → 404
    "failed to get repository info".
  - GitHub connector authenticated as `thefeetwashers` (id 282077324),
    account_id `0d44c6e5eed34c2db3bc37f63cdd1ef9`.
- **The push was STOPPED, per the task's hard rule — nothing was
  pushed, no commit SHA exists, no sync record was written.** The Nov 20
  discrepancy is now resolved the same way it appeared then: the repo
  does not exist under `thefeetwashers` as far as the connector can see,
  despite the founder's Nov 20 "repo created-ITFW-Live" message.
- **Two possible causes:** (a) the repo was never created, or was
  created under a different name/account; (b) it exists but was never
  added to the Muse GitHub App installation, so the connector cannot
  see it. **Do NOT force a push.** Resolution (founder / parent):
  open `https://github.com/thefeetwashers/ITFW-Live` in a browser and
  confirm whether it exists and is empty; if it exists but is invisible
  here, add it to the Muse GitHub App installation (repository
  selection). Note: `create_repository` via this connector returned 403
  on Nov 20, 2026 — GitHub App tokens cannot create user-account repos,
  so the repo must be created by the founder in the browser if it does
  not exist. Once the repo is confirmed to exist AND is empty, re-run
  the snapshot push with the regenerated manifest above (message:
  "ITFW Live: v33 public site + portal + Supabase migrations
  0001-0020"), verify with `list_commits` + `get_file_contents` for
  `static-site/index.html`, `portal/package.json`,
  `supabase/migrations/0020_itfw_login_codes.sql`, and write the sync
  record to `~/workspace/itfw-live.muse-github-snapshot-sync.json`.
- **Do NOT push to `thefeetwashers/immigration-the-feet-washers`** (the
  unrelated private repo created Nov 12, 2026) as a substitute.

### Vercel import — steps for the browser task (NOT run yet)

Prerequisite: the GitHub repo above must exist and contain the pushed
snapshot before this can run. Import as a NEW project in the browser,
signed in as nipteiapp@gmail.com (team nipteiapp-9260):

1. Vercel → Add New → Project → Import Git Repository →
   `thefeetwashers/ITFW-Live` (do NOT pick any other repo).
2. Project name: `itfw-portal`. Framework Preset: Next.js (auto-detected).
3. **Root Directory: `portal/`** (the Next.js app lives in
   `portal/`; static-site/ holds the static v33 `index.html` and must
   NOT be the root — deploying the repo root would serve the wrong app).
   No `portal/vercel.json` exists; Vercel auto-detects Next.js 14.2.5.
   The `itfw-live` project uses `static-site/vercel.json` with Root Directory `static-site/`.
   Build Command: `npm run build` (default). Output: default.
4. Environment variables (names only — values EMPTY here, never in a
   file or in chat; set in Vercel, Production + Preview):
   `NEXT_PUBLIC_SUPABASE_URL` (= https://jdxjskqdvwqarfhcqjlg.supabase.co),
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   (server-only), `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`,
   `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL` (set to the NEW
   project's Vercel URL first, e.g. `https://itfw-portal.vercel.app` —
   NOT `https://immigration.niptei.com` yet), `RESEND_API_KEY`,
   `RESEND_FROM_EMAIL`.
   **Still to be supplied/set:** Supabase anon + service-role keys are
   NOT yet in any Vercel project; Resend is NOT connected
   (`updates@niptei.com` unverified). Stripe keys ARE already set in
   project `itfw-live` — the SAME live keys must be set in `itfw-portal`
   too (each Vercel project holds its own copy; do NOT move them out of
   `itfw-live`).
5. Deploy. Verify the Vercel URL fresh: home page loads, `/login`,
   `/register`, `/portal`, `/teacher-dashboard`, `/p/[slug]` respond;
   `/api/checkout` without a key returns 501 (honest, not a crash).
   Do NOT assign any domain in this step.
6. **Webhook URL changes:** the Stripe webhook currently registered
   is `https://immigration.niptei.com/api/stripe/webhook`
   (events `checkout.session.completed` + `invoice.paid`). The portal's
   webhook will live at
   `https://<new-project>.vercel.app/api/stripe/webhook` — the Stripe
   webhook must be **re-registered for that new URL** (and
   `STRIPE_WEBHOOK_SECRET` in `itfw-portal` updated to the new signing
   secret) before live checkout works. Flagged here, NOT done in this
   task. Until then the monthly 6/12 stop is not applied automatically
   (manual fallback: Dashboard → Subscriptions → Duration → 6/12 cycles).
7. Do NOT wire Supabase Auth live until the founder decides 0003 §7a
   (§3). Login codes need Resend connected first (§2).

### Still NOT live (after this task)

- Portal: NOT deployed anywhere; no Vercel URL yet.
- GitHub push: NOT done (repo not found — see above).
- Supabase env vars: NOT in any Vercel project; Resend NOT connected;
  0003 §7a decision still open; live isolation test with real rows
  still open (DB empty).
- Live site: unchanged — v33 static site on `immigration.niptei.com`
  (deployment `FgLzyTGab`, Nov 24, 2026), Stripe keys effective there
  via its env vars; portal checkout is NOT reachable from it yet.

## 9. What the portal does NOT do yet

Saved accounts/logins, saved cases, document vault as a live system, real
SMS/email alerts, live USCIS lookup — all need the Supabase backend +
env vars above wired in. Stripe checkout is wired in code (§3A) but
returns 501 until the Stripe keys are set in Vercel and the webhook is
registered — do not claim payments work until both are done and a
Checkout Session has been created in a live test. The static live site
(`immigration.niptei.com`, v33) is NOT the portal.

## 11. SEO + free-tools lead generator — Search Console / Bing guide (Nov 28, 2026)

The portal's SEO + lead-generator system (free-tools hub, per-form /
per-topic / per-language landing pages, sitemap, robots, JSON-LD) is
code in `portal/` — see the full guide in `portal/DEPLOY.md` §15,
including the exact founder-only steps for Google Search Console and
Bing Webmaster Tools and the sitemap URL to submit
(`https://immigration.niptei.com/app/sitemap.xml`).

Short version: after the portal is deployed, the founder — signed in
to her own Google and Microsoft accounts — verifies
`https://immigration.niptei.com/` in Search Console (HTML tag, given
to the builder for `src/app/layout.tsx`) and in Bing Webmaster Tools
(or via Bing's "Import from Google Search Console"), then submits the
sitemap URL above in each. SEO makes the platform findable; it does
NOT guarantee a ranking, traffic, or clients, and the product says so
on every public page. One founder decision is still open (portal
DEPLOY.md §15.4): `/api/leads` refuses enquiries with no professional
identified, so search traffic with no referral/storefront link cannot
be saved until the founder designates a platform intake fallback.

## 12. Expert build — coordinator final verification (Nov 28, 2026)

On Nov 28, 2026 the founder delegated a full expert build (26 parallel
work streams, code + migrations + docs only — nothing deployed, pushed,
or run live). What was built is in `portal/`; the gap table before/after
and per-stream reports are in `portal/docs/` (one dated report per
stream, e.g. `leads-pipeline-2026-11-28.md`, `diy-flow-2026-11-28.md`,
`standout-five-2026-11-28.md`, `fullstack-sweep-2026-11-28.md`,
`strengths-weaknesses-2026-11-28.md`, `dashboard-email-2026-11-28.md`).

**Coordinator verification (this pass, Nov 28, 2026, ~6:30 AM EST):**
- `npx tsc --noEmit` — exit 0.
- ONE clean sequential `npm run build` (fresh `.next`) — exit 0.
  52 pages, 60 API routes. No live deploy.
- All 27 smoke scripts in `portal/scripts/smoke-*.ts` — 27/27 pass
  (~1,515 checks, fake data only, nothing sent/charged/written).
- Migrations reconciled: 0021–0036 are now unique and sequential. The
  build briefly held TWO files named 0030 and TWO named 0033; resolved
  by rename only, no content changed (`0030_itfw_more_added.sql` →
  `0035_itfw_more_added.sql`; `0033_itfw_expert_tools.sql` →
  `0036_itfw_expert_tools.sql`). None of 0021–0036 have been run live.
- ONE build failure found and fixed in verification: the SEO builder's
  `src/app/p/[slug]/layout.tsx` and `src/app/r/[code]/layout.tsx`
  called `metaForPublicPath("/p/example")!` / `("/r/example")!`, but
  the sitemap guard rightly rejects `/p/` and `/r/` paths without a
  real slug/code, so both returned null and the build crashed reading
  `.title`. Fixed by exporting `STOREFRONT_META` / `REFERRAL_META`
  from `src/lib/seo.ts` and using them directly in both layouts
  (same copy, no invented slug). Build passes after the fix.
- Five smoke tests failed on first run and were fixed in verification:
  three read migration files by their old names (paths updated to
  0035/0036); `smoke-paywall-interview` expected 5 paywall-audit
  surfaces but the audit now honestly lists 6 (`packet_rescue_fix`
  added by the standout-five builder — test updated to 6);
  `smoke-expert-additions` barred any migration filename containing
  "expert", which the later expert-tools migration (0036) now trips —
  narrowed to safety/privacy migrations, which is what that builder
  was barred from adding.

**What the build added (high level):** lead generator + pipeline,
case-status sync, instant-answer chat wired into messaging, 6 role
cheatsheets, interview prep (63 questions, 25 official civics) +
6 video scripts (scripts only — no video produced), server-side
paywall gating, 4 role dashboards, guided DIY flow with pay-to-unlock
$25/$99 + save-and-resume + auto-transfer to the form, form chaining
for the Green Card Bundle, quote requests, case-aware news, daily home
(/today), case tracking + NVC with the honest "cannot see inside the
officer's file" note, USCIS/NVC/Embassy backbone, family-in-one-case,
7 languages, Packet Rescue free check, verified flat-price directory,
renewal radar, fee-waiver checker, cost estimator, vault expiry,
Journey Map + tell-a-friend + SEO foundation, professional discovery +
Google (not connected) + document resend, 20 differentiators, biometrics
tracker, AR-11 helper, emergency guide, sponsor calculator, Quick Exit,
scam guide, privacy page, printable guides, full-stack sweep (RLS
gapfill migration 0031, audit logging, rate limits, error handling),
strengths/weaknesses review + business tools (migration 0032),
SEO + free-tools hub (migration 0033), expert tools — e-sign,
video meetings, OCR (kept honestly unavailable), translation orders,
receipts, founder analytics, case export (migration 0036) — and
in-dashboard email with 32 drafted templates (migration 0034).

**Webhook fix (Nov 28, 2026, URGENT — landed before any push/deploy):**
The Stripe webhook gap found in this build is FIXED in code (not yet
deployed, migration 0037 not yet run live):
- `portal/src/lib/webhookRecords.ts` (new) — the database writes for
  a verified `checkout.session.completed`, testable without Stripe
  or Supabase; `portal/src/app/api/stripe/webhook/route.ts` now only
  verifies the signature, applies the monthly 6/12 stop, and
  delegates the writes. `portal/src/app/api/checkout/route.ts` now
  puts `form_code` in the Checkout Session metadata (validated DIY
  registry code first, else the single Price's locked formCode).
- On `checkout.session.completed` (paid): the invoices row now
  carries `form_code`; a DIY purchase writes a `diy_unlocks` row
  (migration 0024) — form_code / is_bundle / price / Stripe
  checkout session id, status 'paid'; a subscription purchase
  writes a `subscriptions` row (migration 0037, new table) —
  account + locked price key/id + plan + status 'active' + Stripe
  subscription/customer/checkout ids. professional_profiles plan +
  status set to 'active' (is_published ONLY when already verified);
  student_profiles.subscription_status set to 'active' for the Law
  Student price (migration 0037 added the column). All three writes
  are idempotent on replay (invoice by case+client+description /
  stripe_invoice_id; unlock by checkout session id; subscription
  by stripe_subscription_id) — a replayed event never double-writes.
- `src/lib/paywall.ts` now reads `public.subscriptions` and
  `student_profiles.subscription_status`, so a paying Member
  ($9.80/mo) or Law Student ($35/mo) with no case — and therefore
  no invoices row — is recognised and allowed. Until migration
  0037 is run live, the reader treats a missing subscriptions
  table as "no rows" and the old denial stands.
- `invoice.paid` still marks the matching invoice paid by
  stripe_invoice_id (no row invented) and now also flips a
  matching subscriptions row back to 'active'.
- Verification: new `portal/scripts/smoke-webhook-fix.ts` — 44/44
  assertions pass (fake Stripe signature at route level, fake
  in-memory Supabase for the writes; no real keys, nothing
  charged); `smoke-stripe.ts` 22/22, `smoke-paywall-interview.ts`
  56/56, `smoke-diy-flow.ts` 201/201 all still pass; `npx tsc
  --noEmit` exit 0; ONE clean sequential `npm run build` (fresh
  `.next`) exit 0. Locked prices untouched (still 132).
- One deliberate narrowing: the webhook no longer touches
  professional_profiles for a bundle-monthly subscription (a client
  buying a bundle is not a professional); professional keys
  (preparer/attorney/DOJ/employer) behave exactly as before.
- Migration 0037 `0037_itfw_webhook_subscription_records.sql`:
  creates `public.subscriptions` + adds
  `student_profiles.subscription_status`. Written, NOT run live —
  run 0001–0037 in order before relying on paywall enforcement.

**Still NOT live / still needs the founder (unchanged from §7–§10):**
SES keys in Vercel + niptei.com verification + DKIM + production
access; §7a decision (founder/admin DB read of client documents);
real login test end-to-end; real video production; USCIS Production
API (Sandbox only); live SMS (Twilio not connected); Google Cloud
OAuth consent; submitting the sitemap to Search Console/Bing;
designating a platform intake fallback for search traffic (see §11);
referral reward amount ("to be announced"); migration 0037 must be
run live (with 0001–0037) before the webhook fix takes effect —
until then the paywall still denies a paying member/student.
Migrations 0021–0037 are written, not run live. The public v33 site
(`immigration.niptei.com`) is unchanged and frozen.

## 13. BYO messaging — Twilio / SMSGate / TextBee / WhatsApp (Nov 29, 2026)

Founder request: companies, firms, agencies, document preparers and
other professionals connect their OWN messaging accounts when they
register, so they can serve their own clients with their own
accounts — same BYOK model as WholesalingOS Slice 134 and the
Florida Property Compliance OS BYOK messaging.

- Migration `0038_itfw_byo_messaging.sql`: new table
  `messaging_provider_connections` (one row per account + provider;
  twilio / smsgate / textbee / whatsapp). `enc_credentials` holds
  AES-256-GCM ciphertext ONLY — never a plaintext key. RLS:
  owner-only on every operation; founder/admin read only.
  **Migration 0038 still needs running live in Supabase before
  the feature works.**
- Server lib `portal/src/lib/byoMessaging.ts` (server-only):
  AES-256-GCM under `MSG_ENCRYPTION_KEY`; send functions per
  provider (Twilio SMS, SMSGate SMS via the company's own phone +
  SIM, TextBee SMS via the company's own device, WhatsApp via Meta
  Cloud API — business-initiated messages REQUIRE an approved
  template, no template = no send). No platform SMS fallback.
- API: `POST /api/byo/messaging/connect`, `GET /api/byo/messaging/status`,
  `POST /api/byo/messaging/disconnect`, `POST /api/byo/messaging/test-send`
  (own phone only). Wired into `POST /api/documents/resend` (sms
  channel) and `POST /api/messages/send` (sms + whatsapp channels):
  with no provider connected they return honest 501 not_configured.
- UI: `portal/src/components/comms/ByoMessagingSettings.tsx` —
  mounted on the register page for professional roles (activates
  with the new accounts.id once registration succeeds) and in all
  three back offices (back-office, company-back-office,
  legal-back-office).
- **FOUNDER ACTION REQUIRED: set `MSG_ENCRYPTION_KEY` in Vercel
  project immigration-niptei (Production + Preview) before any real
  credential can be stored** — a 32-byte key as base64 (44 chars)
  or hex (64 chars). Generate with e.g. `openssl rand -base64 32`.
  Without it, connect fails honestly with
  `msg_encryption_key_missing` and nothing is stored in plaintext.
  Rotating the key later orphans every stored credential (each
  company must reconnect) — do not rotate silently.
- Verified Nov 29, 2026: `npx tsc --noEmit` exit 0; clean
  `npm run build` exit 0; `npx -y tsx scripts/smoke-byo-messaging.ts`
  40/40 checks passed (fake credentials only, no real message sent).

## 14. Nov 30, 2026 live-test fixes — BYO validation, legal role gate, portal empty state, registration confirmation email

Four problems proven live by browser tests on Nov 30, 2026, all fixed
in the portal code (no migration, no dashboard change by the agent):

1. **BYO connect validates credentials first** (`portal/src/lib/byoMessaging.ts`
   `validateProviderCredentials`, `portal/src/app/api/byo/messaging/connect/route.ts`).
   A clearly fake Twilio account was stored as CONNECTED with no check.
   Connect now calls the provider's own read-only verification endpoint
   before writing any row — Twilio GET Accounts/{SID}.json, SMSGate GET
   /devices, TextBee GET /gateway/devices, WhatsApp GET
   graph.facebook.com/v26.0/{phone_number_id}. On ANY failure (bad
   credentials, account not found, provider unreachable) the route returns
   an honest error (400 credentials_invalid / 502 provider_unreachable)
   and stores nothing. Error text is fixed and generic — provider error
   bodies are never echoed (they can contain the account id). test_status
   stays not_tested until a real test-send succeeds. Smoke:
   `scripts/smoke-byo-messaging.ts` 46/46 (was 40/40) — the new checks
   call the real verification endpoints with fake credentials and assert
   refusal.
2. **Legal Back Office is role-gated server-side**
   (`portal/src/app/api/me/route.ts` NEW, `portal/src/app/legal-back-office/page.tsx`,
   `portal/src/components/RoleNotice.tsx` NEW). A signed-in Preparer used
   to load /legal-back-office as a demo preview and read G-28 / EOIR-28
   content. The "Preview As Role (DEMO only)" switcher is REMOVED. The
   page now fetches GET /api/me (Bearer token verified server-side,
   role + verification_status read from public.accounts) and renders
   NOTHING legal until the gate confirms roles 3, 4 or 5 — only a
   "Checking your role…" message. Preparers are redirected to
   /back-office, other non-legal roles to /portal, signed-out visitors
   to /login, each with an honest one-shot message (RoleNotice, via
   sessionStorage, rendered on /back-office, /portal and /login).
   Verification now comes from the server (verification_status ===
   'verified'), never a hardcoded false. /company-back-office was
   REVIEWED, not changed: it shows only example/local state, no G-28
   content (only text saying preparers never see G-28), and its
   PermissionsPanel is scoped to the preparer role with LOCKED items.
3. **/portal empty state + ONE readiness number**
   (`portal/src/app/portal/page.tsx`, `portal/src/components/nextstep/CaseCommandPanel.tsx`,
   `ColourChecklist.tsx`, `CaseTracker.tsx`). A brand-new client with
   zero cases used to see the shared EXAMPLE I-130 case on /portal while
   /today correctly showed "No cases on file yet". A signed-in client
   with zero cases (role from /api/me, cases from /api/today) now sees
   the honest empty state first; the example case is available ONLY
   behind an explicit, clearly labelled "See an example case (example
   data — not your case)" action. The portal also showed three
   disagreeing readiness figures for the same case (64% colour score,
   88% audit score, 0% completeness score). The canonical score is now
   computePacketReadiness (lib/audit.ts) — the same score
   /api/generate-packet enforces at 100% — computed once in
   CaseCommandPanel and passed to both the colour checklist and the
   case tracker, so all three show 88% for the example case. Without
   an audit score, the colour checklist labels its own number
   "Document score (from document colours)", never "Packet Readiness".
   KNOWN LIMIT: a client WITH cases still sees the example case on
   /portal — real-case wiring into /portal is a separate job.
4. **Registration actually sends the confirmation email**
   (`portal/src/app/api/register-role/route.ts`,
   `portal/src/components/onboarding/RoleForms.tsx`,
   `portal/src/app/login/page.tsx`). Root cause: `admin.auth.admin.createUser()`
   does NOT send a confirmation email — three registrations left
   email_confirmed_at NULL with no email arriving, and each account had
   to be admin-confirmed by SQL. The route now generates the signup
   confirmation link itself (`admin.generateLink`, type "signup",
   redirectTo `{NEXT_PUBLIC_APP_URL}/login?email_confirmed=1`) and
   sends it with the platform SES sender. Every response carries
   `confirmationEmail: {sent, status, detail}` and the register form
   reports what the API actually did — it never claims an email was
   sent when it was not. /login shows "Your email is confirmed — sign
   in below." for ?email_confirmed=1.
   **FOUNDER ACTION TO VERIFY (browser, Supabase dashboard, project
   "Immigration"): Auth > URL Configuration > Redirect URLs must
   include `https://immigration-niptei.vercel.app/login` (and Site URL
   should be `https://immigration-niptei.vercel.app`). If the login URL
   is not allow-listed, Supabase ignores the redirectTo and lands the
   user on the Site URL instead — the email still confirms, but the
   user does not land on /login. No other dashboard setting needs to
   change: Auth > Email "Confirm email" is already ON (unconfirmed
   users were created), and no SMTP change is needed because the email
   goes out via the platform SES sender, not Supabase's mailer.**
   Verify with a dummy registration: the confirmation email must
   arrive from updates@niptei.com and clicking its link must set
   email_confirmed_at without any admin SQL.

Minors in the same pass: the portal user menu (PortalShell) now has a
working Sign out (clears the Supabase session, returns to /login); the
/today "Interview question of the day" lock note no longer says
"Sign in…" to a viewer who IS signed in (the page now passes the
signed-in state; a signed-in locked viewer sees the Interview
Preparation unlock note instead).

Verified Nov 30, 2026: `npx tsc --noEmit` exit 0; clean `npm run build`
exit 0 (new route /api/me listed in the build output); `scripts/smoke-byo-messaging.ts` 46/46;
`scripts/smoke-role-gate-portal-fix.ts` 38/38 (NEW);
`scripts/smoke-daily-home.ts` 15/15; `scripts/smoke-dashboard-embedded.ts`
6/6; `scripts/smoke-fullstack-sweep.ts` 28/28; `scripts/smoke-diy-flow.ts`
201/201. No migration was run live and no dashboard setting was changed.

## 15. BYO Stripe Connect (Express) — Nov 30, 2026

Built the same day Stripe Connect was enabled in live mode on the
Immigration Stripe account (acct_1UVh7DPfd9SRUcvh, Express,
business model "Customers pay your merchants, and your merchants
pay fees to you"). Founder instruction: "build it now".

A preparer, attorney or DOJ-accredited nonprofit connects their OWN
Stripe account from their back office and their clients pay them
directly through it. The platform NEVER holds client money and
NEVER takes a cut of professional fees.

New code (full report: `portal/docs/stripe-connect-2026-11-30.md`):
- `portal/src/lib/stripeConnect.ts` (+ client-safe
  `portal/src/lib/stripeConnectDefs.ts`) — Express account creation
  via the Stripe API (no OAuth client ID), onboarding Account
  Links, live account retrieve, Bearer-token caller verification
  (the /api/me pattern — the account id is derived from the token,
  never trusted from the request).
- `portal/src/app/api/stripe/connect/create|status|disconnect/route.ts`
  — status is checked LIVE against Stripe on every call; no
  webhook events were added. Disconnect clears the stored link
  only — it NEVER deletes the Stripe account.
- `portal/src/components/comms/StripeConnectSettings.tsx` — the
  "Connect Stripe" panel, mounted in all three professional back
  offices next to the BYO settings (clients/students never see it).
- `portal/src/app/stripe/connect/return|refresh/page.tsx` —
  return/refresh landing pages; ?account= is validated against the
  signed-in caller (400 malformed, 403 another account's link).
- `supabase/migrations/0039_itfw_stripe_connect.sql` — three new
  columns on public.professional_profiles:
  stripe_connect_account_id (unique), stripe_connect_status
  (not_connected / onboarding_incomplete / connected),
  stripe_connect_onboarded_at. No new RLS policies: the columns
  inherit the existing table-level policies (owner-only write,
  owner + admin read).

**TO RUN LIVE (parent / browser task, NOT done by this build):**
run migration 0039 once in the Supabase SQL Editor (project
"Immigration", after 0038), then redeploy the portal and verify
with a test professional: panel shows NOT CONNECTED -> onboarding
opens on Stripe -> return page shows the live status -> "Check
status" shows CONNECTED only when Stripe reports charges_enabled
AND payouts_enabled.

**OPEN ITEM — restricted key permission:** this build was verified
with a fake Stripe client only. The live portal key is the
restricted key "itfw-live-portal" (STRIPE_SECRET_KEY in Vercel).
If it lacks Connect write permission, POST
/api/stripe/connect/create answers 502 `stripe_permission`
honestly and creates nothing. The fix is a credential step for the
founder in Stripe (grant the restricted key Connect permission,
or replace it with the full secret key).

Verified Nov 30, 2026: `npx tsc --noEmit` exit 0; clean `npm run build`
exit 0 (new routes /api/stripe/connect/create, /api/stripe/connect/status,
/api/stripe/connect/disconnect and pages /stripe/connect/return +
/stripe/connect/refresh listed); `scripts/smoke-stripe-connect.ts` 37/37 (NEW);
`scripts/smoke-byo-messaging.ts` 46/46; `scripts/smoke-fullstack-sweep.ts`
28/28; `scripts/smoke-stripe.ts` 22/22 (locked prices still 132). No migration
was run live and no dashboard setting was changed.

### 15.1 Accounts v2 rewrite — Nov 30, 2026 (same day)

Live test (browser task 963eefbf, ~6:23 PM EST) proved the key
fix worked (the v1 403 was gone) but Stripe REJECTED the v1 call
itself with 400: "You tried to create an Accounts v1 connected
account using the legacy `type` field with your platform as the
losses collector. Use Accounts v2, remove `type`, and set
`losses_collector` to `stripe`." Full report appended to
`portal/docs/stripe-connect-2026-11-30.md` ("UPDATE — Accounts
v2 rewrite").

Changes: `stripe` SDK 17.5.0 -> **20.4.1 (pinned exact)** —
smallest version with typed `stripe.v2.core.accounts` +
`accountLinks` (17.5.0/18.5.0 have no v2 accounts surface;
19.3.1 has the runtime methods but no types). `createExpressAccount`
renamed `createConnectAccount`, now `stripe.v2.core.accounts.create`
with NO `type`: dashboard "full" (Stripe forbids express dashboard
with losses_collector=stripe), fees/losses collectors "stripe"
(Managed Risk), identity country US, merchant config with
card_payments requested, contact email, metadata account_id.
`createOnboardingLink` now `stripe.v2.core.accountLinks.create`
(use_case account_onboarding, configurations ["merchant"]).
`retrieveConnectAccount` KEEPS the v1 retrieve (documented
interop — the only shape with charges/payouts/details flags).
403 message now names "Accounts v2" Write. Two SDK-upgrade side
effects fixed: `getStripe()` apiVersion 2024-12-18.acacia ->
2026-02-25.clover (20.4.1 default); `applyMonthlyStop`
`iterations` -> `duration: {interval: "month", interval_count:
cycles}` (equal for the monthly-billed bundle plans).

Verified Nov 30, 2026 (fake credentials only): tsc exit 0; build
exit 0; `scripts/smoke-stripe-connect.ts` **49/49** (was 37);
`scripts/smoke-stripe.ts` **23/23** (was 22);
`scripts/smoke-byo-messaging.ts` 46/46;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-webhook-fix.ts` 44/44;
`scripts/smoke-diy-flow.ts` 201/201;
`scripts/smoke-paywall-interview.ts` 56/56. Locked prices 132.

**OPEN ITEM — "Accounts v2" Write on the key (founder step):**
the key now has Accounts Write + Account Links Write, but its
"Accounts v2" permission is Read-only. After this ships, the
founder must grant "Accounts v2" Write on "itfw-live-portal" in
Stripe before a real professional can connect. Until then, create
honestly answers 502 `stripe_permission`. Also re-prove the $25
DIY checkout live after deploy (proven Nov 30 on the old
SDK/apiVersion) plus the fresh-dummy Connect re-test. No migration
needed for this change (0039 columns already live); no redeploy
done by this build — push + deploy + re-test are the parent's
next steps.

## 16. Real-case wiring — Nov 30, 2026

Clients with cases see their own real cases on `/portal`;
professionals see assigned cases in their back offices; the
example case is behind a labelled button for everyone. No
migration needed (`accounts.phone` already exists in 0001; both
register routes already store it). No real case was created
during testing.

New: `portal/src/lib/caseReadiness.ts` (auditItemsFromRows — same
rule mapping as `/api/generate-packet`; caseReadinessFromItems —
no rows means audited:false, score null, never 0%;
deriveNextStep; myCasesScope — client + law_student ->
client_id, preparer / attorney / nonprofit ->
assigned_provider_id, **admin denied with the §7a reason, no
blanket admin SELECT**); `portal/src/app/api/my-cases/route.ts`
(GET, session verified server-side, 401 no/bad token, 403
admin, returns forms / status / contacts / readiness /
documents / invoices / next step, **no DOB / A-number / SSN /
passport**); `portal/src/components/portal/RealCasesSection.tsx`;
`portal/src/components/comms/AssignedCasesSection.tsx`
(role-aware empty states; students: cases come only from a
supervisor).

Edited: `portal/src/app/portal/page.tsx` (gate now fetches
`/api/my-cases`; real cases first; example only behind the
button; `?caseId=` banner only when the id matches a real case;
old clientHasNoCases gate, stale "Stripe checkout is NOT
connected" banner, and stale landed-case banner removed);
`portal/src/components/portal/PortalShell.tsx` (optional
caseLabel / orderLabel props; hardcoded "Case: Form I-130" and
INV-2049 badge gone); `portal/src/app/page.tsx` (home note now
says email codes are sent by email via SES); the three back
offices (honest banners; AssignedCasesSection mounted for
non-admin roles; real account id from `/api/me` threaded into
ByoMessagingSettings; Stripe Connect + BYO messaging panels no
longer say "Example profile only"; ByoSettings +
AskNipteiByoSettings keep the label — local-state demos);
`portal/src/components/onboarding/RoleForms.tsx` (Phone field,
required, added to preparer / attorney / nonprofit forms;
client form already had it).

Verified Nov 30, 2026 (fake credentials only): tsc exit 0;
build exit 0; NEW `scripts/smoke-real-cases.ts` **55/55**;
`scripts/smoke-stripe-connect.ts` 49/49;
`scripts/smoke-byo-messaging.ts` 46/46;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-diy-flow.ts` 201/201. Locked prices 132.
Full report: `portal/docs/real-cases-2026-11-30.md`.

**OPEN ITEM — §7a founder/admin decision (still open):**
`/api/my-cases` answers 403 for admins; no blanket SELECT was
granted on case-scoped tables; the admin verification queue is
unchanged. The founder still needs to decide: founder/admin DB
SELECT on all case-scoped tables, or the permissions-matrix
queue + audit-only model. Live dummy-case verification (client
sees own case, second client sees nothing, assigned professional
sees it, admin gets 403) is the parent's next step after deploy.

## 17. Real-case wiring, role-dashboard fix — Dec 1, 2026

The live dummy-case test (Dec 1, 2026, 2:20–3:04 AM EST) found a
real gap: a preparer assigned to a real case never saw it on
/preparer-dashboard, which never called GET /api/my-cases and
mounted no AssignedCasesSection. Fixed Dec 1, 2026 (build, fake
credentials only): AssignedCasesSection mounted on
/preparer-dashboard, /attorney-dashboard, /doj-dashboard and
/client-dashboard (client passes title="Your cases"); the shared
component gained an optional title prop and a client empty state
("No cases on file yet. Nothing has been filed with USCIS…");
/preparer-dashboard live banner now says assigned cases are real
(the "!live" banner stays — it only renders when env vars are
unset); the attorney / DOJ "no case-list API yet" copy is gone.
Student dashboard keeps its own /api/student/cases wiring and is
untouched; /portal and the three back offices were already wired
and are untouched. No migration. No change to /api/my-cases, the
132 locked prices, checkout, webhook, stripeConnect.ts, or v33.

Files: `portal/src/components/comms/AssignedCasesSection.tsx`
(title prop + client empty state);
`portal/src/app/preparer-dashboard/page.tsx` (mount + banner);
`portal/src/app/attorney-dashboard/page.tsx`,
`portal/src/app/doj-dashboard/page.tsx`,
`portal/src/app/client-dashboard/page.tsx` (mount + stale copy);
`portal/scripts/smoke-real-cases.ts` (new §5b, 20 checks);
`portal/docs/real-cases-preparer-dashboard-fix-2026-12-01.md`.

Verified Dec 1, 2026 (fake credentials only): tsc exit 0; build
exit 0; `scripts/smoke-real-cases.ts` **75/75** (was 55);
`scripts/smoke-stripe-connect.ts` 49/49;
`scripts/smoke-byo-messaging.ts` 46/46;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-diy-flow.ts` 201/201. Locked prices 132.
Full report: `portal/docs/real-cases-preparer-dashboard-fix-2026-12-01.md`.

**Still open:** §7a founder/admin decision; platform intake
fallback (no professional attached); client-dashboard "Paid tools"
still calls Packet Audit example data — not verified in this build.
Live re-test after deploy: assigned preparer sees the case on
/preparer-dashboard (and unassigned sees the empty state).

## §18 Google connections (Dec 1, 2026) — OAuth flow + Calendar/Drive/Gmail wiring

Real Google OAuth for the portal: Calendar, Drive, Gmail. New
`portal/src/lib/googleOAuth.ts` (plain fetch, no `googleapis`
dependency) — connect (HMAC-signed state cookie, no second
encryption key), callback (state verify + code exchange, throws
if Google returns no refresh token), status (live tokeninfo
check), disconnect (revoke at Google + delete rows). Tokens
stored ENCRYPTED (AES-256-GCM under the existing
`MSG_ENCRYPTION_KEY`) in `google_connections.enc_tokens` — no
plaintext token column anywhere. Scopes exactly four:
calendar.events, drive.file (NOT full Drive), gmail.send,
gmail.readonly (profile check only — never lists/reads mail).
Redirect URI from `GOOGLE_REDIRECT_URI` (defaults from
`NEXT_PUBLIC_APP_URL`) — not hardcoded, so the portal move to
immigration.niptei.com/app only needs the env var changed.

Real uses: Calendar POST /api/business-tools/calendar syncs a
CONFIRMED appointment (Meet link for video, idempotent via
google_event_id; booking requests are NOT auto-synced —
preferred/proposed time is free text). Gmail: new sender source
`byo_google_gmail` in the dashboard email composer sends via the
connected Gmail; AWS SES stays the platform sender for system
mail. Drive: POST /api/google-connections/drive uploads an owned
vault document (drive.file only) and stores drive_file_id +
drive_file_link. UI panel rewritten to the real endpoints
(connected account + granted scopes shown).

Migration **0040** (new, NOT run live): enc_tokens on
google_connections, google_event_id on appointments,
drive_file_id + drive_file_link on documents. Env vars needed
(documented, NOT set): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
GOOGLE_REDIRECT_URI — from a NEW Immigration Google Cloud
project + OAuth client; the Florida project 478171819242 and
its client/secret are NEVER reused and were not touched. No
Google Cloud resource was created in this build.

Files: `portal/src/lib/googleOAuth.ts` (new);
`portal/src/app/api/google-connections/connect/route.ts`,
`callback/route.ts`, `status/route.ts`, `disconnect/route.ts`,
`drive/route.ts` (new); `portal/src/app/api/google-connections/route.ts`
(rewritten to the real flow);
`portal/src/app/api/business-tools/calendar/route.ts` (rewritten:
sync); `portal/src/lib/googleIntegrations.ts` (gmail.readonly
scope, corrected setup steps), `googleWorkspace.ts` (founder
steps), `businessTools.ts` (googleEventId), `dashboardEmail.ts`
(byo_google_gmail source);
`portal/src/app/api/dashboard-email/route.ts` (Gmail send branch);
`portal/src/components/google/GoogleConnectionsPanel.tsx`
(rewritten to live endpoints);
`portal/src/components/preparer/PreparerDashboard.tsx` (comment
only); `portal/scripts/smoke-google-connections.ts` (new, 61
checks); `portal/docs/google-connections-2026-12-01.md`;
`supabase/migrations/0040_itfw_google_oauth_tokens.sql` (new).

Verified Dec 1, 2026 (fake credentials only): tsc exit 0; build
exit 0 (144 pages); `scripts/smoke-google-connections.ts`
**61/61**; `scripts/smoke-stripe-connect.ts` 49/49;
`scripts/smoke-byo-messaging.ts` 46/46;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-diy-flow.ts` 201/201;
`scripts/smoke-real-cases.ts` 75/75. Locked prices 132.
Full report: `portal/docs/google-connections-2026-12-01.md`.

**Still open:** §7a founder/admin decision; platform intake
fallback (no professional attached); client-dashboard "Paid tools"
still calls Packet Audit example data — not verified in this
build. Live steps after push: create the Immigration Google
Cloud project + consent screen + OAuth client (founder's Google
sign-in), set the three env vars in Vercel, run migration 0040
live, redeploy, then live-connect one professional and test
Calendar sync + Gmail send + Drive upload.

## §19 Gmail send defects — dashboard-email case lookup, Google status flap, disconnect rows (Dec 1, 2026)

Live re-test Dec 1, 2026 5:33–6:40 AM EST (browser task 763697ec)
found three defects after the open-case fix (c300342d); all three
fixed here, code only, no migration needed.

**Defect 1 — every dashboard-email send failed (BLOCKER).** The
composer loaded the case and offered "My own Gmail (Google — BYO)",
Send enabled — but clicking Send returned "Case not found: Cannot
coerce the result to a single JSON object" twice, deterministically.
Root cause (`portal/src/app/api/dashboard-email/route.ts`): the route
read the case with `getSupabase()` — the ANON client with no session
— so `auth.uid()` was NULL, `public.current_account_id()` was NULL,
and the `cases_select` RLS policy (migration 0001: client_id or
assigned_provider_id = current_account_id()) matched zero rows for
EVERY case; `.single()` on zero rows is PostgREST PGRST116. Fix: the
route Bearer-verifies the caller with `resolveDiyCaller` (same
pattern as /api/me and the Google routes), reads/writes with the
SERVICE-ROLE client, and enforces participation in code
(`resolveDashboardEmailCaseAccess` in `portal/src/lib/dashboardEmail.ts`:
preview needs client-or-assigned-provider, send/save-draft needs the
assigned provider; a stranger gets the same "Case not found" as a
missing case). The professional id used is the VERIFIED caller id —
a professionalId in the body is never trusted. The case lookup now
uses `.maybeSingle()`, never `.single()`. The composer
(`DashboardEmailComposer.tsx`) sends its session token
(`Authorization: Bearer`) with preview and send, and reports the
sign-in problem instead of sending without one.

**Defect 2 — status flapped.** GET /api/google-connections/status
and the panel read "Not connected" on most fresh loads and
"Connected" only after the page sat idle; a second reconnect
completed consent but the stored rows stayed frozen. Causes: (a)
Next 14 caches GET route handlers by default and the status route
reads its Authorization header from the raw Request, which does not
mark it dynamic — a stale "not connected" (or 401) could be served;
(b) the panel rendered the "Not connected" labels while the status
had not answered yet (and on any load failure), so a slow session
restore looked like no connection; (c) the callback redirected with
?google=connected without checking the save landed. Fixes:
`export const dynamic = "force-dynamic"` + `Cache-Control:
no-store` on the status route and the legacy GET route, and
force-dynamic on the connect and callback GET routes; the callback
re-reads the rows after `saveGoogleTokens` and redirects
?google=error&google_detail=save when nothing is stored; the panel
keeps "loading" ("Checking your Google connection…") and
"unverified" (401 / no session, with a retry once after 2s) distinct
from "not connected".

**Defect 3 — disconnect left rows.** Disconnect revoked the token
at Google but 3 google_connections rows stayed 'connected'. Fix:
the disconnect route re-reads the rows after the delete, retries
once, and returns an honest 500 (without revoking, so the
connection is left intact for a retry) while any row remains. The
panel re-checks status after a disconnect and warns when the
account still shows connected.

Files changed (portal only): `src/lib/dashboardEmail.ts` (new
`resolveDashboardEmailCaseAccess`); `src/app/api/dashboard-email/route.ts`
(Bearer verification + service client + participation check);
`src/components/comms/DashboardEmailComposer.tsx` (Bearer token on
preview/send); `src/app/api/google-connections/status/route.ts`,
`src/app/api/google-connections/route.ts`,
`src/app/api/google-connections/connect/route.ts`,
`src/app/api/google-connections/callback/route.ts`
(force-dynamic; status also no-store; callback verifies the save);
`src/app/api/google-connections/disconnect/route.ts` (verify-after-
delete); `src/components/google/GoogleConnectionsPanel.tsx`
(loading/unverified states, session retry, disconnect warning);
`scripts/smoke-dashboard-email.ts` (new §11, 14 checks);
`scripts/smoke-google-connections.ts` (new §18, 11 checks).

Verified Dec 1, 2026 (fake data only): tsc exit 0; build exit 0;
`scripts/smoke-dashboard-email.ts` **194/194** (was 180);
`scripts/smoke-google-connections.ts` **72/72** (was 61);
`scripts/smoke-stripe-connect.ts` 49/49;
`scripts/smoke-real-cases.ts` 75/75;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-diy-flow.ts` 201/201. Locked prices 132.
No migration needed. Live step after push: redeploy, then re-run
the Gmail send test (dummy preparer + real case, send via BYO
Gmail, verify arrival FROM the connected Gmail), plus the Calendar
sync + Drive upload tests still outstanding.

## §20 Google status read — "Not connected" while 3 connected rows exist (Dec 1, 2026)

Live re-test #2 (browser task 19897311, Dec 1, 2026 10:20–10:55 AM EST)
proved the §19 fix did NOT fix the status read: dummy preparer
"Gmail Final Three" (nipteiapp+gmailfinal3@gmail.com) connected Google
TWICE (grants 10:33 + 10:37 AM EST, exactly the 4 scopes), Supabase
verified 3 google_connections rows, status=connected, both times —
yet the panel flipped to "Not connected" within seconds and stayed
there across reloads, the second grant and a fresh re-login (9+ min,
never Connected). The composer therefore offered no "My own Gmail
(Google — BYO)" sender and no email could be sent. The dashboard-
email case fix from §19 WAS confirmed at UI level in the same run
(case 543cd32a shown, composer "Emailing about I-130").

Root cause (proved by EXECUTION, probe /tmp/probe-status.ts, fake
rows, no network): `buildGoogleConnectionStatus` itself is CORRECT —
given the 3 stored connected rows for the queried id it returns
"Connected — nipteiapp@gmail.com" for all three products. Given ZERO
rows for the queried id it returns exactly the live symptom:
"Not connected — Google Calendar / Drive / Gmail is not connected."
So the deployed read was finding zero rows for the account id the
status route resolved — the read and the callback stored under
different logins (the panel's Bearer token at status-check time
resolves to an account with no google_connections rows), while the
callback stored the rows under the connect-time login. The
§19 force-dynamic/no-store fix could not cover this: it fixed
caching, not identity. The production identity divergence itself
could not be reproduced from code after cleanup (all dummy rows
deleted, no server logs reachable from this build) — the most
likely mechanism is the shared-browser session thrash the §19
report flagged (preparer + client sharing one browser localStorage
session across tabs/tasks), so the panel's token at status time
belonged to a different login than the one that connected.

Two REAL defects found in the read path while proving the above,
both fixed here:
1. `defaultGoogleConnections()` seeded `scopes: [...p.scopes]` —
   the panel renders "Scopes connected" from that list, so a product
   that was NEVER connected still showed "Scopes connected" next to
   a "Not connected" label. That false line is what made the live
   failure look like a panel misread instead of a zero-row read.
   Defaults now carry `scopes: []` — "Scopes connected" only ever
   shows stored scopes. (The legacy notConnectedPayload inherits
   the fix.)
2. The status read failed SILENTLY: a signed-in caller with zero
   rows got a bare "Not connected" with no indication of WHAT was
   checked. The status payload now carries `resolvedAccountId`,
   `rowsFound` and a `diagnosis`; the status route also returns
   `accountEmail` (the login the status was read for). The panel
   renders the diagnosis whenever it shows Not connected
   ("Status checked for <email>. No Google connection is stored
   for this login (0 rows found). ...") with a Check again button,
   and re-checks once 3s after a ?google=connected redirect that
   still reads Not connected. The Disconnect button already renders
   whenever any product reads connected, so it becomes reachable as
   soon as the status reads Connected — the §19 disconnect fix can
   finally be exercised live. The composer needs no change: it gates
   on gmail status === "connected" and follows the fixed read.

Files changed (portal only): `src/lib/googleIntegrations.ts`
(defaults carry no scopes); `src/lib/googleOAuth.ts`
(`buildGoogleConnectionStatus` returns resolvedAccountId /
rowsFound / diagnosis); `src/app/api/google-connections/status/route.ts`
(returns accountEmail); `src/components/google/GoogleConnectionsPanel.tsx`
(diagnosis box + Check again + one delayed re-check after a
connected redirect); `scripts/smoke-google-connections.ts` (new §19,
14 checks — the status builder is now EXECUTED with fake rows,
not just source-checked; prices check renumbered §20).

Verified Dec 1, 2026 (fake data only): tsc exit 0; build exit 0;
`scripts/smoke-google-connections.ts` **86/86** (was 72);
`scripts/smoke-dashboard-email.ts` 194/194;
`scripts/smoke-stripe-connect.ts` 49/49;
`scripts/smoke-real-cases.ts` 75/75;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-diy-flow.ts` 201/201. Locked prices 132.
No migration needed. Live step after push: redeploy, then re-run
the Gmail send test (dummy preparer + real case, send via BYO
Gmail, verify arrival FROM the connected Gmail) — and this time
watch the panel's diagnosis line: if it still reads Not connected
it will now say which login it checked and how many rows it found,
which settles the identity question on the spot. Calendar sync +
Drive upload tests still outstanding after the Gmail send is proven.

## §21 Google identity mismatch — failed reads surface + the resolved id is shown (Dec 1, 2026)

Live re-test #3 (Dec 1, 2026, 11:09 AM–12:10 PM EST, browser task
90b4b85b) proved the §20 diagnosis line worked — and it settled the
question the other way: the panel said, verbatim, "Status checked
for nipteiapp+gmailfinal5@gmail.com. No Google connection is stored
for this login (0 rows found)." — while Supabase HAS 3 rows
status=connected under account_id d04a2fbd-f859-4f86-960a-8af44029ed6a,
which IS the preparer's accounts.id (connected_at 16:26:11 UTC,
refreshed 16:30:54 UTC by a second grant). The preparer's auth.users
id is 52ef37bc-ab0f-4bcb-8e48-57c7e32866ae — different from accounts.id,
as it always is (accounts.id is the portal's key; the auth id is
never a foreign key anywhere).

Root cause — what the code actually says (verified against GitHub
main, all six Google files byte-identical to local): every route
already resolves to the SAME canonical id. `resolveDiyCaller`
(src/lib/diy.ts) maps the Bearer token's auth user to accounts.id
via accounts.auth_user_id, and connect, status, disconnect, drive,
calendar and the dashboard-email Gmail sender ALL use it; the
callback stores under the id the connect route put in the signed
state cookie (the same resolveDiyCaller result). The schema forbids
any other reading: accounts.email is unique + not null, and
accounts.auth_user_id is unique + not null, so there cannot be a
second accounts row for the same login. The asserted mechanism —
"the status read resolves to the auth.users id" — is NOT in the
code. Two runtime causes remain possible for the live symptom, and
the code could not tell them apart: (a) the panel's Bearer token at
check time belonged to the OTHER login in the shared browser
(session thrash — run #1, one login, worked; runs #2–#4, two logins
in one browser, did not; run #2 flapped Connected after idle), or
(b) the google_connections read itself failed. What the code DID do
wrong, either way: `loadGoogleConnectionRows` returned [] on ANY
read error, so a failed read looked exactly like "no connection"
— and the panel never showed WHICH account id was resolved, so the
next test could not distinguish (a) from (b).

Fix (portal only, no migration): (1) `loadGoogleConnectionRows`
now THROWS on a read error (the raw error is logged server-side so
Vercel function logs capture it; the thrown message is generic).
A failed read is not "no connection" anywhere anymore.
(2) `buildGoogleConnectionStatus` retries the read once (250 ms)
and surfaces `readError` + a diagnosis that says the read failed;
the status route passes it through. (3) The panel shows the
resolved account id (first 8 chars) in the diagnosis box, and a
distinct read-error state — per-product labels read "Status could
not be read — try again." instead of "Not connected" when the read
fails. (4) `getGoogleAccessToken` returns a new `read_error` code
(never `not_connected`) when the read fails; calendar/drive/
dashboard-email surface its error text unchanged. (5) The
dashboard-email Gmail branch records `googleReadError` and fails
the send with that honest reason. (6) `deleteGoogleConnectionRows`
tolerates a failed load (rows are still deleted; the token dies
with them) but returns `loadError`, surfaced in the disconnect
responses. The calendar list endpoint already caught the throw
and reports not-connected without blocking the list — unchanged.

Audit of the other per-account reads (same pattern, no change in
this fix): Stripe Connect maps the auth id to accounts.id the same
way (stripeConnect.ts); dashboard-email already uses
resolveDiyCaller + service client. BYO messaging instead trusts a
client-supplied accountId with NO Bearer verification — a separate
authorization gap, not the identity mismatch fixed here; not
changed in this commit.

Files changed (portal only): `src/lib/googleOAuth.ts` (canonical-id
rule in the header; throwing loader; strict status builder with
retry + readError; getGoogleAccessToken read_error;
deleteGoogleConnectionRows loadError);
`src/app/api/google-connections/callback/route.ts` (verify-read
fail-closed on a read error);
`src/app/api/google-connections/disconnect/route.ts` (verify-read
fail-closed on a read error; loadError in the note);
`src/app/api/google-connections/route.ts` (legacy disconnect action
surfaces loadError); `src/app/api/dashboard-email/route.ts`
(Gmail branch records googleReadError);
`src/components/google/GoogleConnectionsPanel.tsx` (resolved
account id + read-error state);
`scripts/smoke-google-connections.ts` (new §21, 23 checks —
save/read/disconnect round-trip on an in-memory fake Supabase,
failing-read and fail-once-then-retry execution, canonical
resolver asserted in source, Stripe Connect audit; prices check
renumbered §22).

Verified Dec 1, 2026 (fake data only): tsc exit 0; build exit 0;
`scripts/smoke-google-connections.ts` **109/109** (was 86);
`scripts/smoke-dashboard-email.ts` 194/194;
`scripts/smoke-stripe-connect.ts` 49/49;
`scripts/smoke-real-cases.ts` 75/75;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-diy-flow.ts` 201/201. Locked prices 132.
No migration needed. Live step after push: redeploy, then re-run
the Gmail send test (dummy preparer + real case, send via BYO
Gmail, verify arrival FROM the connected Gmail). This time the
panel's diagnosis shows the resolved account id: if it still
reads Not connected with rowsFound 0 AND the resolved id is the
preparer's accounts.id, the read itself is failing (readError
will say so — check the Vercel function logs for the logged
error); if the resolved id is a different login's id, it is
session thrash — use a separate browser profile for the client.
Calendar sync + Drive upload tests still outstanding after the
Gmail send is proven.

## §22 Google disconnect false positive — panel still shows Connected after a verified delete (Dec 3, 2026)

Live re-run on the cross-check fix (Dec 3, 2026, ~10:47–11:00 AM
EST, browser task 26cdaaf2, deployment BjJGaAYektrFmnyXBDFLMmBgY57S
on commit 980a86e): the cross-check fix works in ONE direction —
with 3 rows stored the panel read Connected, and clicking
Disconnect deleted the rows in the database (3 → 0, no manual
deletion — that half of the disconnect fix is PROVEN live). The
remaining defect is the opposite direction: after the disconnect
the panel STILL showed all three services "Connected —
nipteiapp@gmail.com" with "Connected — verified live with Google
just now" plus the yellow "Disconnect may not have completed"
warning, even after a FULL page reload with an empty table. The
disconnect's own post-delete check also read connected (hence
the warning) even though its delete had succeeded. The gmailfinal10
dummy was fully deleted after the proof (accounts 0 /
google_connections 0 / auth_users 0).

Root cause — the panel, not the server. The status builder cannot
produce Connected from 0 rows (defaults are not_connected; the
label needs connectedAt; the live-verified note needs a stored
token passing a live Google tokeninfo check), so the payload the
panel rendered was the stale pre-disconnect one. Three defects,
all in `src/components/google/GoogleConnectionsPanel.tsx`:
(1) the status fetch sent no `cache: "no-store"` — the codebase
has NO client fetch anywhere with a cache option — so a cached
pre-disconnect Connected response could be served to the re-read
after disconnect and to a reload (the exact cache layer cannot
be settled from the repo — the live response headers were not
captured); (2) `loadStatus()` never cleared stale `connections`
state on any failure path (401 / non-ok / catch), so a failed
re-read left the old Connected on screen; (3)
`requestDisconnect` trusted the re-read over the verified
disconnect response (`ok: true, rowsDeleted: 3, rowsRemaining:
0`), deriving the false warning from stale state. Ruled out:
the status GET did NOT lose force-dynamic / no-store in the
cross-check edit (both still present); the builder does NOT
derive connected from anything but rows; the disconnect's verify
re-read is not the stale path (it deleted 3 → 0 live). No service
worker, no middleware, no segment cache config; Next 14.2.5 does
not patch fetch in client components.

Fix (portal only, no migration): (1) the panel's status fetch
sends `cache: "no-store"`; all three failure branches now clear
the stale state (`setConnections(null)`, `setRowsFound(null)`)
and non-ok/catch set `readError`, so the label reads "Status
could not be read" instead of a stale Connected (401 keeps the
unverified label path). (2) A VERIFIED disconnect
(`rowsRemaining === 0 && rowsDeleted > 0`) now sets the
not-connected state from the disconnect response itself
(`disconnectedStatusConnections()` + `applyDisconnected()`)
BEFORE re-reading; only a FRESH connected re-read can
contradict it, and a failed confirmation re-read leaves the
verified result standing. The 0-row-delete warning is unchanged.
(3) The dashboard-email composer's status fetch also sends
`cache: "no-store"` (same class — it would keep offering BYO
Gmail after a disconnect). (4) Both disconnect routes return
the MEASURED `rowsRemaining: result.rowsRemaining` instead of
a hardcoded `0` in the success payload.

Files changed (portal only): `src/components/google/
GoogleConnectionsPanel.tsx`; `src/components/comms/
DashboardEmailComposer.tsx`; `src/app/api/google-connections/
disconnect/route.ts`; `src/app/api/google-connections/route.ts`
(base-route disconnect action); `scripts/
smoke-google-connections.ts` (new §26, 14 checks — status after
a verified delete reads Not connected, never the live-verified
note; blind primary + empty verify agree on zero; the disconnect
counts satisfy the panel's verified condition while a 0-row
delete does not; static wiring for the cache option, the
state-clearing failure paths, the apply-from-response logic, and
the measured rowsRemaining); `portal/docs/
google-disconnect-false-positive-fix-2026-12-03.md`.

Verified Dec 3, 2026 (fake data only): tsc exit 0; build exit 0;
`scripts/smoke-google-connections.ts` **166/166** (was 152);
`scripts/smoke-dashboard-email.ts` 194/194;
`scripts/smoke-stripe-connect.ts` 49/49;
`scripts/smoke-real-cases.ts` 75/75;
`scripts/smoke-byo-messaging.ts` 68/68;
`scripts/smoke-fullstack-sweep.ts` 28/28;
`scripts/smoke-business-tools.ts` 52/52;
`scripts/smoke-stripe.ts` 23/23;
`scripts/smoke-diy-flow.ts` 201/201. Locked prices 132.
No migration needed. Live step after push: redeploy, then re-run
the disconnect proof with a FRESH dummy (gmailfinal11 —
gmailfinal10 was fully deleted): register + confirm + sign in,
connect Google, verify Connected, click Disconnect, verify BOTH
halves — Supabase rows 3 → 0 with no manual deletion AND the
panel reads Not connected after a full reload (no warning). If
the panel still shows Connected after reload with an empty table,
capture the raw status JSON + response headers to settle which
layer served the stale response. Calendar sync + Drive upload
tests still outstanding.

## §23 USCIS Sandbox client + case-status hardening (Dec 3, 2026)

Built locally, NOT pushed, NOT deployed. Plan:
`portal/docs/uscis-live-status-plan-2026-12-03.md` (§5 steps 0–3).
Report: `portal/docs/uscis-sandbox-build-2026-12-03.md`. Manifest:
`~/workspace/itfw-uscis-sandbox-push-manifest.txt`.

What it is: the first code in the portal that talks to USCIS at all.
`portal/src/lib/uscis.ts` (server-only) — OAuth 2.0 client
credentials against the Sandbox (`https://api-int.uscis.gov`,
30-min token cache, no refresh token), `GET
/case-status/{receiptNumber}`, RFC-9457 error handling with
error.message surfaced verbatim, rate guard (5 TPS / 1,000 per
day), receipt masking in every log/error. New route `GET
/api/uscis/case-status` — Bearer-verified, consent-checked (the
receipt must belong to a case the caller participates in), response
always labelled `source: uscis_sandbox, mock: true`. Wired into the
preparer CaseStatusSync panel as "Check live (sandbox)" + "Save this
sandbox status" (saves through the existing manual route with the
`uscis_sandbox` source label — never presented as a live lookup).
Hardening (same class as the Dec 3 BYO-messaging flaw): POST
/api/case-status now Bearer-verifies the caller, derives changedBy
server-side (a `changedBy` in the body is ignored), and enforces
participation (assigned provider or admin/founder). OneClickActions
and `syncCaseStatusUpdate` (lib/notify.ts) now send the session
token. Migration 0043 adds `uscis_status_source` +
`uscis_checked_at` to case_watch (FILE ONLY — not run live).

Verified Dec 3, 2026 (fake data only): tsc exit 0; build exit 0
(new route `/api/uscis/case-status` in the route table);
`scripts/smoke-uscis.ts` **56/56** (new); `scripts/smoke-status-sync.ts`
48/48; all 39 smoke scripts pass; locked prices 132. No live USCIS
call was made, no Supabase data touched.

Deploy order: (1) set `USCIS_CLIENT_ID` / `USCIS_CLIENT_SECRET` /
`USCIS_API_BASE_URL` in Vercel project **immigration-niptei** (portal)
— names + presence only, never values; the static project itfw-live
already has them, the portal project is unverified. (2) Push + deploy.
(3) Run migration 0043 in the Supabase SQL Editor (project
Immigration) — the route retries without the new columns until it
runs, so the order is not fatal, but run it promptly or
sandbox-checked statuses save without their label. (4) Founder:
click "Add key" in the USCIS Developer Portal for the "ITFW Case
Status" Team App — until then every sandbox call fails honestly
with 501 (no fake status). Live sandbox test after deploy: dummy
preparer + dummy client + case, sign in, type a receipt, "Check
live (sandbox)" with the documented sandbox receipt EAC9999103402
(mock data expected), "Save this sandbox status", verify the client
portal shows it labelled sandbox/mock, and verify an invalid
receipt shows the API error message. Production access is a USCIS
gate, not a switch: 5+ days of sandbox traffic + affidavit +
live demo (slots booked through April 2027, next available May
2027) — see the plan §3/§6.

## §24 Case-status SAVE fix — the save wrote nothing (Dec 3, 2026)

Report: `portal/docs/case-status-save-fix-2026-12-03.md`. Manifest:
`~/workspace/itfw-case-status-save-fix-push-manifest.txt` (11 paths).
Pushed in the same commit as the money-ladder privacy build (see the
Git-connect note above); no migration.

Live evidence (browser re-test Dec 3, 2026, 1:48–2:09 PM EST,
deployment `3EhMXwWdNeSTNA9dtUhYJuVZDoLc` on `f2ae830f`): Step 4
PASSED — the mounted panel's "Check live (sandbox)" with receipt
EAC9999103402 returned the mock I-130 result, correctly labelled
"Sandbox — mock data from the USCIS test system. Not a live lookup."
Step 5 FAILED — "Save this sandbox status" reported "Saved to case
filed, stage 5" but wrote NOTHING: RLS violations on `case_watch`,
`messages`, `case_lifecycle`, `case_agency_numbers` and
`notification_logs`, plus "Email: not_configured — No email address
on file for the client." Supabase confirmed `case_watch` EMPTY (0
rows for case `8459dcf1`) and the `cases` row UNTOUCHED (status
still `intake`, `updated_at` = `created_at`). Step 6 FAILED — the
client portal showed no sandbox status, `/today` said "No stage
recorded yet", no notification email. Two smaller bugs in the same
run: the address-change link in the USCIS status text rendered as
literal HTML instead of a link, and portal sign-out hung on
"Signing out…" for ~20 seconds.

Root causes (verified in code): (1) POST `/api/case-status` did
ALL writes with the anon client `getSupabase()` — no session, so
`auth.uid()` is NULL and every RLS policy keyed on
`current_account_id()` fails; UPDATEs that match zero rows under
RLS return SUCCESS with no error, which is why "case yes" was
false. The route's header claim that writes "stay on the anon
client (same pattern as /api/dashboard-email)" was FALSE —
`/api/dashboard-email` uses `serviceClient()` for all DB access.
The sibling draft-email route had the identical defect. (2) The
client-email lookup used the same anon client, so it found 0 rows
for a client whose email IS in `accounts.email`. (3) Dishonest
reporting: the route answered `ok: true` + HTTP 200
unconditionally, and the panel let a 500 *with* deliveries fall
through to the "Saved" box. (4) The USCIS Sandbox text contains a
real HTML anchor; the panel rendered it as escaped JSX text.
(5) `PortalShell` sign-out awaited the global sign-out POST with
no timeout.

What changed (11 files, no migration): every DB access in POST
`/api/case-status` and POST `/api/case-status/draft-email` now
runs through `serviceClient()`; participation is still enforced in
code first (`resolveDiyCaller` + `myCasesScope`) — the service key
bypasses RLS, so the code gate is what stops a stranger writing to
a case they do not participate in. Every write is VERIFIED by a
returned row (`.select()` after update/upsert/insert; a flag is set
only when the row comes back with the expected values);
`case_watch` upserts on the real unique constraint
(`case_id,receipt_number`, migration 0001 line 316). The route
returns an honest 500 when a core write fails (partial deliveries
are reported per table, never as "Saved"). USCIS status text is
sanitised so the address-change link renders as a link. `/today`
plumbing carries the sandbox source through to the payload instead
of a hardcoded suffix. `PortalShell` sign-out races the global
sign-out against a 5-second timer, falls back to local scope, and
always navigates.

Verified Dec 3, 2026 (combined tree, both builds): `npx tsc
--noEmit` 0 errors; `npm run build` exit 0;
`scripts/smoke-status-sync.ts` **107/107** (includes the new save,
sanitising, /today-source, and sign-out checks);
`scripts/smoke-founder-routing-admin.ts` 75/75;
`scripts/smoke-founder-routing-static.ts` 14/14; locked prices
still 132. No live USCIS call was made, no Supabase data touched.

Live re-test (separate job, after deploy): same dummies + case
`8459dcf1`, receipt EAC9999103402 — save must write a `case_watch`
row with `uscis_status_source = 'uscis_sandbox'` + `uscis_checked_at`
set, the client portal must show it labelled sandbox/mock, and the
notification email must name the sandbox source. Negative check (b)
("Case not found" for a case the preparer does not participate in)
still needs a live proof path — see the report.

## §25 Portal move to immigration.niptei.com/app (Dec 3, 2026)

Built + verified in an isolated GitHub-mirroring copy at base c9aaef80.
NOT pushed yet. Full report:
`portal/docs/portal-move-to-app-2026-12-03.md`. Manifest:
`~/workspace/itfw-portal-move-to-app-push-manifest.txt` (111 paths, no migration).

What it is: the portal moves to immigration.niptei.com/app (basePath '/app');
the public site stays at the root. All 103 portal `/api` fetch sites now go
through `apiUrl()` (new `portal/src/lib/apiPath.ts`), all 16 raw portal
anchors through `appPath()`, safeReturnTo / redirectAfterLogin / roleDestination
return `/app` paths, PORTAL_URL and the five env fallbacks point at
`https://immigration.niptei.com/app`, sitemap/canonical/robots are `/app`-aware,
static-site vercel.json rewrites `/app` and `/app/:path*` to the portal
deployment, and all 77 static-site portal links now point at
`https://immigration.niptei.com/app/...` (zero vercel.app portal links remain).

Verification in the copy: `npx tsc --noEmit` exit 0; `npm run build` exit 0;
local serve proved /app/login, /app/case-status, /app/free-tools/sponsor-income,
/app/p/ernaj, /app/portal all 200, bare /login and /api/public/case-status 404,
/app/api/public/case-status 501 (no USCIS env vars — honest). 25 smokes green
incl. the NEW smoke-portal-move-to-app 16/16. Prices still 132; founder
exemption intact.

HEAD moved during the build: c9aaef80 -> 145b7846 (styling fix, globals.css
only) -> 2a6c7f7b (four-feature, 45 paths). The push MUST re-base onto the
then-current HEAD. Exactly 2 files overlap four-feature and need their move
hunks re-applied on top of the 2a6c7f7b versions (do NOT push the c9aaef80-based
copies whole): portal/src/components/SmartIntakeCalculator.tsx (4 hunks) and
portal/src/app/student-dashboard/page.tsx (2 hunks) — exact hunks in the report
§6. No overlap with the styling fix. Fee-calculator overlap: static-site/index.html
(merge its 15 hunks) + buy/page.tsx PORTAL_ORIGIN must become appPath("/").

Dashboard steps owed (parent/founder, NOT done by the build):
- Vercel immigration-niptei: NEXT_PUBLIC_APP_URL ->
  https://immigration.niptei.com/app; GOOGLE_REDIRECT_URI ->
  https://immigration.niptei.com/app/api/google-connections/callback.
- Supabase: ADD redirect URLs https://immigration.niptei.com/app/login,
  https://immigration.niptei.com/app/auth/callback,
  https://immigration.niptei.vercel.app/app/login (keep existing; Site URL stays
  https://immigration-niptei.vercel.app). NOTE: vercel.app/login (no prefix) 404s
  after the move; the working direct URL is vercel.app/app/login.
- Google Cloud: register BOTH
  https://immigration.niptei.com/app/api/google-connections/callback AND
  https://immigration.niptei.vercel.app/app/api/google-connections/callback.
- Stripe: BOTH webhook endpoints move to /app/ URLs —
  we_1UfTffPfd9SRUcvh0XHcaGKr -> https://immigration.niptei.com/app/api/stripe/webhook;
  we_1UgW98Pfd9SRUcvhD33ITkiT -> https://immigration.niptei.vercel.app/app/api/stripe/webhook.
  (Editing an existing endpoint's URL does not rotate its secret.)
- DNS: NO CHANGE.

Known limits: Google connect from direct vercel.app access fails the host-only
OAuth state check (works from the canonical niptei.com/app front door); the
/guest invite link is a pre-existing broken link (route does not exist), out of
scope; buy/page.tsx is local-only (fee-calc build); static robots.txt/sitemap.xml
do not exist on GitHub. Live-verification steps (13) in the report §9.
