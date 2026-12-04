# 30-Day Free Trial for Professionals — Build Record (Dec 4, 2026)

Founder approved Dec 4, 2026 ~9:51 AM: 30-day free trial, card on file,
auto-charge. Founder approved the free-listing definition Dec 4 ~9:53 AM
("love that"). Built in mirror `~/workspace/.verify-prof-trial/` against
GitHub main `77569b12`; pushed as [COMMIT — fill in on push].

## What the trial is

- WHO: new professional sign-ups only — Preparer $49/mo, Attorney $99/mo,
  DOJ nonprofit 50% off ($24.50 / $49.50/mo), Law Student $35/mo,
  Employer $49/mo. Founder accounts (thefeetwashers@gmail.com preparer
  ernaj, nipteiapp@gmail.com admin) EXEMPT — never charged, never
  trialed, never downgraded.
- CARD ON FILE: Stripe Checkout in subscription mode with
  `trial_period_days: 30` + `payment_method_collection: "always"`. No
  custom card form, no card details in Supabase, no card data logged.
  The card is charged automatically at trial end if not cancelled.
- EXACT CARD NOTICE (signup page, confirmation email, dashboard):
  "Your card is saved now. You pay nothing for 30 days. If you do not
  cancel before day 30, your card is charged automatically."
- ONE TRIAL EVER: checked server-side before the Checkout Session is
  created (`checkTrialEligibility` in `src/lib/trial.ts`): any prior
  trial-price `subscriptions` row, any status — 409. Founder → 400.
  Wrong price → 400. Email mismatch → 400. Wrong role → 400.
- CANCEL ANYTIME: POST `/api/professional/cancel-trial` cancels the
  Stripe subscription immediately (no charge) and drops the account to
  the free listing. Nothing is deleted.
- PAYMENT FAILS AT TRIAL END: Stripe retries per its default; the
  account drops to the free listing after failed payment, with an
  in-app banner + email notice to update the card.
- REMINDERS: day 21 and day 28, email (SES) + in-app banner, exact
  wording: "Your free trial ends in 9 days / 2 days. Cancel anytime
  before then and you will not be charged."

## Free listing (founder-approved, exact)

Name, role, languages, and service area stay visible in the directory,
with the verified badge if verified. That is ALL. No new paying
clients, no case acceptance, no messaging, no booking, no invoicing,
no Back Office, until they pay again.

## Where it lives

- `src/lib/trial.ts` — single source of truth (TRIAL_DAYS=30,
  TRIAL_PRICE_KEYS, TRIAL_CARD_NOTICE, trialReminderText,
  listingTierForStatus, FREE_LISTING_NOTICE, trialDaysRemaining,
  checkTrialEligibility, trialPriceForKey).
- `supabase/migrations/0059_itfw_professional_trial_free_listing.sql`
  — FILE ONLY, not applied live. Widens the `public_profiles` view
  (0013) to include published verified/preparer profiles with a
  `listing_tier` ('full' / 'free') + `is_verified` column, and adds
  `trial_reminder_21d_sent_at` / `trial_reminder_28d_sent_at` dedup
  columns to `subscriptions`. Run via the SQL Editor with founder
  approval. Until it runs: the directory/storefront read the tier in
  a best-effort query and default to 'full' (correct — the old view
  only ever held active subscriptions); a trial-ender drops out of
  the directory entirely instead of showing as a free listing; trial
  reminders are HELD with an honest error naming 0059.
- `src/lib/checkoutSession.ts` + `src/app/api/checkout/route.ts` +
  `src/components/CheckoutButton.tsx` — `trial` flag, accountId +
  email attribution. The checkout eligibility check verifies
  server-side that the account exists, its email matches, and its
  role matches the price's role. Trial metadata `trial:"true"` +
  `trial_days:"30"`; session creation adds
  `subscription_data { trial_period_days: 30 }`.
- `src/lib/webhookRecords.ts` + `src/app/api/stripe/webhook/route.ts`
  — trial recording (`trialing` + `current_period_end` = Stripe trial
  end; fallback signup + 30 days with a warning), trial-started /
  trial-ended-charged / trial-cancelled / payment-failed emails,
  `customer.subscription.updated` / `.deleted` sync,
  `invoice.payment_failed` sync, `customer.subscription.trial_will_end`
  safety-net reminder. Pay-in-3 schedule subscriptions are never
  mistaken for professional subscriptions (sync helpers no-op when
  no `subscriptions` row matches the Stripe subscription id).
  `is_published` is NEVER flipped false by any trial event — that is
  what keeps the free listing visible.
- `src/lib/paywall.ts` — `decidePaidAccess` accepts `trialing` in
  both branches, with the period check as the safety net (an expired
  trial denies even if the status row still says `trialing`).
- `src/lib/verifiedDirectory.ts` + `src/app/professionals/page.tsx` —
  free listings returned as a separate bucket (role/language filters
  only) and rendered in a "Free listings" section: name, role,
  languages, service area, verified badge, free-listing notice.
- `src/app/p/[slug]/page.tsx` — free listing shows name, role,
  languages, service area + verified badge ONLY. Photo, company,
  bio, years, amenities, office hours, platform plan, contact
  details, intake, services, cart, add-ons, free-form sections,
  reviews, quote form and booking form are hidden; a free-listing
  notice card is shown in their place. "Check we are real" (the
  verification badge detail) stays — it is the badge display.
- `src/app/for-professionals/page.tsx` — trial section with the exact
  card notice + per-role trial lines; verification paragraph now
  reads "active subscription or a 30-day free trial".
- `src/app/register/page.tsx` + `src/components/onboarding/RoleForms.tsx`
  + `src/components/onboarding/CheckoutSummary.tsx` — the register
  response's `accountId` + email are threaded to the trial
  CheckoutButton (the Dec 3 note about ignoring the account id
  applied to BYO messaging only — checkout attribution is the
  established PaywallLocked pattern). CheckoutSummary shows
  "$0 today — 30-day free trial" + the exact card notice for paid
  roles. Role blurbs mention the trial.
- `src/components/paywall/PaywallLocked.tsx` — trial button above
  the paid button for professional subscription prices, with the
  exact card notice; the server 409 covers an already-used trial.
- `src/app/api/professional/trial-status/route.ts` (GET) +
  `src/app/api/professional/cancel-trial/route.ts` (POST) — Bearer
  token caller resolution, founder guard, Stripe retrieve/cancel
  server-side, card last-4 best-effort, no card data stored.
- `src/components/TrialBanner.tsx` — mounted inside
  PreparerDashboard and DashboardTop (attorney/DOJ/student; renders
  nothing for clients/teachers, active subscriptions, founders).
  Trialing: days remaining + end date + card last-4 + first-charge
  amount/date + two-step Cancel. Day 21/28: exact reminder
  sentence. past_due: update-card notice + paid subscribe button.
  Free listing / never subscribed: notice + subscribe / trial-start
  button.
- Server-side free-listing gates (defence in depth — the UI hides
  the buttons, these refuse the call): POST `/api/bookings`, POST
  `/api/leads` (slug + both referral-code paths; never rerouted to
  the founder), POST `/api/storefront-checkout`, `createIntakeOrder`
  (`src/lib/intakeOrder.ts`). The storefront quote form inserts
  directly into `preparer_leads` via the anon client — UI-hide
  only there; no server gate is possible without rerouting the form.
- `portal/vercel.json` (NEW) — daily crons (14:00 UTC) for
  `/api/cron/trial-reminders` and `/api/cron/pay-in-3-reminders`.
  Hobby allows 2 cron jobs; `/api/cron/deadline-reminders` still has
  no cron entry (pre-existing, out of scope).
- `src/lib/trialEmails.ts` + `src/lib/emailCopy.ts` (trial builders)
  + `src/lib/trialReminders.ts` + `src/app/api/cron/trial-reminders/route.ts`
  — SES senders + daily sweep with 0059 dedup columns.
- `scripts/smoke-professional-trial.ts` — pure-function, webhook,
  paywall checks (see the file header).

## Verification (mirror, before push)

- `npx tsc --noEmit`: 0 errors (Dec 4). Note: the pre-existing
  service-agreement AuditAction tsc error another coordinator
  reported did NOT reproduce in this mirror — stale-mirror
  artifact, as suspected.
- `npm run build`: clean — "✓ Compiled successfully", 317/317
  static pages generated (Dec 4).
- `npx -y tsx scripts/smoke-professional-trial.ts`: 42/42 passed
  (Dec 4) — locked prices 132, exact card/reminder wording,
  one-trial-ever 400/409 cases, trial checkout + replay, sync
  (updated/canceled/invoice.paid/payment_failed, Pay-in-3
  exclusion), paywall trialing in/out of period.
- Regressions (same mirror, Dec 4): webhook-fix 44, paywall-interview
  56, professional-dashboards 104, storefront-checkout-v2 49/49,
  fee-calculator-account-purchase 114, pay-in-3-new-parts 14/14,
  professional-pricing 13, case-workspace 8,
  cheatsheet-homepage-static 16 — all passed.
- Fixes found by this verification (all in the trial push set):
  (1) the register-page trial button dropped the `resolveQuotedFee`
  import in `src/app/api/leads/route.ts` — restored;
  (2) `buildTrialStartedEmail` used the whole `TRIAL_CARD_NOTICE`
  record instead of `.en` — fixed;
  (3) `subRow = (data ?? null) as typeof subRow` in
  `src/lib/webhookRecords.ts` collapsed to `never` under tsc —
  replaced with a named `SubscriptionRowLite` type (3 sites);
  (4) the trial smoke's fake Supabase client returned live row
  references, so `recordInvoicePaid`'s post-update `subRow.status`
  read saw the mutated status — the fake now returns copies, like
  the real client (production code was correct).

## Push

- Commit: [fill in]
- Static deployment: [fill in]
- Portal deployment: [fill in]
- Live checks: [fill in]

## Still owed (do NOT claim as done)

1. Migration 0059 must be run in the SQL Editor with founder
   approval (see above for what stays wrong until then).
2. First REAL charge proof — only with the founder at checkout.
   No real charge was completed in this build.
3. Signed-in trial flow live check (register → trial checkout →
   banner → cancel) — needs a dummy professional account + a live
   Stripe test of the trial Checkout Session; the first real charge
   still waits for the founder.
4. Vercel cron entries actually firing (verify in Vercel after the
   first scheduled run).
5. Employer dashboard display is not yet verified (the employer has
   no professional_profiles row and no register-role route; trial
   works at checkout/webhook/email level).
6. Nonprofit Full tier ($49.50/mo) is not reachable from the
   register-page trial button (pre-existing: the button uses the
   Standard price; the form's tier choice does not reach it).
7. The storefront quote form has UI-hide only, no server gate (see
   above).
8. ES/HT translations of the trial card notice were drafted by the
   agent and need native-speaker review, like all other copy.
