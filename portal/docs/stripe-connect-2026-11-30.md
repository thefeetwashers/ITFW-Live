# BYO Stripe Connect (Express) — build report, Nov 30, 2026

Built the same day Stripe Connect was enabled in live mode on the
Immigration Stripe account (acct_1UVh7DPfd9SRUcvh, Express,
business model "Customers pay your merchants, and your merchants
pay fees to you"). Founder instruction: "build it now".

## What it does

A document preparer, attorney or DOJ-accredited nonprofit connects
their OWN Stripe account from their back office. Their clients pay
them directly through it. The platform never holds client money and
never takes a cut of professional fees — it earns only its own
service fees and flat professional subscriptions. Onboarding is
hosted by Stripe (Express Account Link, new tab); the portal never
sees the professional's ID, bank details, or tax information.

## Files changed

New:
- `portal/src/lib/stripeConnect.ts` — server lib: Express account
  creation, onboarding Account Links, live account retrieve,
  caller verification (Bearer token, /api/me pattern), error
  mapping, return-link validation.
- `portal/src/lib/stripeConnectDefs.ts` — client-safe helpers
  (masking, return-link validation) so the return/refresh pages
  never import the server-only lib.
- `portal/src/app/api/stripe/connect/create/route.ts` — POST:
  creates (or reuses) the Express account, stores the acct_ id,
  returns the onboarding URL.
- `portal/src/app/api/stripe/connect/status/route.ts` — GET:
  checks the account LIVE against Stripe on every call
  (charges_enabled / payouts_enabled / details_submitted) and
  refreshes the cached status. No webhook events were added.
- `portal/src/app/api/stripe/connect/disconnect/route.ts` — POST:
  clears the stored link only; NEVER deletes the Stripe account.
- `portal/src/components/comms/StripeConnectSettings.tsx` — the
  "Connect Stripe" panel (NOT CONNECTED / ONBOARDING INCOMPLETE /
  CONNECTED with live charges/payouts flags, Connect button,
  Check status, Disconnect).
- `portal/src/app/stripe/connect/return/page.tsx` — Stripe returns
  here after onboarding; validates ?account= against the signed-in
  caller and shows the live status.
- `portal/src/app/stripe/connect/refresh/page.tsx` — Stripe returns
  here when onboarding was not finished; offers to continue (reuses
  the same Express account, never creates a second one).
- `supabase/migrations/0039_itfw_stripe_connect.sql` — three new
  columns on public.professional_profiles (see below).
- `portal/scripts/smoke-stripe-connect.ts` — 37 checks, fake
  credentials only (see Verification).

Edited:
- `portal/src/app/back-office/page.tsx`, `portal/src/app/company-back-office/page.tsx`,
  `portal/src/app/legal-back-office/page.tsx` — the panel is mounted
  next to the existing BYO settings, professional roles only
  (preparer in back-office/company, attorney/nonprofit in
  legal-back-office). Clients and students never see it.
- `portal/src/lib/stripe.ts` — header comment only: BYO Stripe is
  no longer skeleton-only; points at stripeConnect.ts.

Not touched: the 132 locked Stripe Prices, /api/checkout,
/api/stripe/webhook, the static v33 site, any other app.

## Migration 0039 (NOT run live yet)

`supabase/migrations/0039_itfw_stripe_connect.sql` adds to
public.professional_profiles:
- `stripe_connect_account_id text unique` (nullable)
- `stripe_connect_status text` default 'not_connected',
  check (not_connected / onboarding_incomplete / connected)
- `stripe_connect_onboarded_at timestamptz` (nullable)

No seed rows. No new RLS policies: the columns inherit the
existing table-level policies from migration 0001 (owner-only
write, owner + admin read) — RLS is per-table. No policy uses a
'founder' enum literal (account_role has no 'founder' value).
The public_profiles view selects an explicit column list and does
not expose the new columns.

To run live (parent / browser task, Supabase SQL Editor, project
"Immigration"): paste the file exactly once, in order after 0038.
Verify: the three columns exist on professional_profiles.

## How it behaves, honestly

- No STRIPE_SECRET_KEY -> every route answers 501 "Stripe not
  configured". Nothing is created, nothing is claimed.
- Stripe 403 (the portal's restricted key lacks Connect write
  permission) -> 502 `stripe_permission`, explaining the key needs
  Connect permission. Nothing is faked.
- "CONNECTED" in the panel means Stripe reports charges_enabled
  AND payouts_enabled right now. Payouts are never claimed live
  until Stripe says so.
- The Stripe account id is masked everywhere (acct_•••• + last 4).
- A return link for a different account is refused (403); a
  malformed ?account= is refused (400).
- Disconnect removes the portal link only. The Stripe account
  stays open in Stripe.

## Verification (Nov 30, 2026)

- `npx tsc --noEmit` exit 0.
- `npm run build` exit 0 (new routes /api/stripe/connect/create,
  /api/stripe/connect/status, /api/stripe/connect/disconnect and
  pages /stripe/connect/return + /stripe/connect/refresh listed).
- `scripts/smoke-stripe-connect.ts` 37/37 — fake Stripe client
  only; no real Express account created, no real key used.
- `scripts/smoke-byo-messaging.ts` 46/46;
  `scripts/smoke-fullstack-sweep.ts` 28/28;
  `scripts/smoke-stripe.ts` 22/22 (locked prices still 132).

## How to verify live (after migration 0039 runs + deploy)

1. Sign in as a test professional (preparer), open /back-office.
   The Connect Stripe panel shows NOT CONNECTED.
2. Press "Connect your Stripe account" — a Stripe onboarding tab
   opens. Complete it with Stripe test… no — live onboarding
   needs a real business + ID. Use a real test professional
   account and stop after onboarding; do NOT take a real client
   payment as the test.
3. Back on /stripe/connect/return the live status shows; the
   panel's "Check status" shows CONNECTED only when Stripe
   reports charges_enabled AND payouts_enabled.
4. Disconnect, then reconnect — the same Express account must be
   reused (no second acct_ id is created).

## OPEN ITEM — restricted key permission

This build was verified with a fake Stripe client only. The live
portal key is the restricted key "itfw-live-portal"
(STRIPE_SECRET_KEY in Vercel). If that key lacks Connect write
permission, POST /api/stripe/connect/create will answer 502
`stripe_permission` honestly and create nothing. The fix is a
credential step for the founder in Stripe: grant the restricted
key Connect permission (or replace it with the full secret key).
That step is NOT part of this build and must not be done by an
agent.
