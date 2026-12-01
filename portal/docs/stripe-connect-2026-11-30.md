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

## UPDATE — Accounts v2 rewrite (Nov 30, 2026, same day)

Live test (browser task 963eefbf, ~6:23 PM EST) proved the key
fix worked — the v1 permission error (403) was gone — but Stripe
now REJECTED the v1 call itself with 400
(req_q6MbCCZpnL5qax): "You tried to create an Accounts v1
connected account using the legacy `type` field with your
platform as the losses collector. Use Accounts v2, remove `type`,
and set `losses_collector` to `stripe`, then retry your request."

What changed (commit to follow — see DEPLOY.md §15):
- `stripe` SDK 17.5.0 -> **20.4.1 (pinned exact)**. 17.5.0 and
  18.5.0 have NO v2 accounts surface at runtime; 19.3.1 has the
  runtime methods but NO TypeScript types for them; 20.4.1 is the
  smallest version with typed `stripe.v2.core.accounts` +
  `accountLinks`. Verified by probing each major in /tmp.
- `createExpressAccount` -> renamed `createConnectAccount`, now
  calls `stripe.v2.core.accounts.create` with NO `type` field:
  dashboard "full" (Stripe forbids dashboard=express together
  with losses_collector=stripe — error
  account_controller_express_dash_without_application_losses_or_fees;
  the Managed Risk sample uses dashboard=full), defaults
  responsibilities fees_collector + losses_collector "stripe"
  (Managed Risk), identity country US, configuration.merchant
  with card_payments requested, contact email, metadata
  account_id. `requirements_collector` is NOT sent (20.4.1's
  create params do not expose it; Stripe defaults requirements
  collection to Stripe for Stripe-hosted onboarding). Payouts
  come with the merchant configuration itself —
  `stripe_balance.payouts` is not a requestable capability at
  creation in 20.4.1.
- `createOnboardingLink` now calls
  `stripe.v2.core.accountLinks.create` with use_case
  account_onboarding, configurations ["merchant"], return +
  refresh URLs.
- `retrieveConnectAccount` KEEPS the v1 call
  (`stripe.accounts.retrieve`): Stripe documents that a v2
  Account id may be passed to a v1 endpoint, which returns the
  v1-shaped Account — the only shape carrying charges_enabled /
  payouts_enabled / details_submitted.
- 403 error message updated: it now names the "Accounts v2"
  Write permission (code still `stripe_permission`, status 502).
- Two side effects of the SDK upgrade, both fixed and tested:
  (1) `getStripe()` apiVersion pinned 2024-12-18.acacia ->
  2026-02-25.clover (the 20.4.1 default; the old value no longer
  typechecks). The v1 call shapes the portal uses are unchanged.
  (2) `applyMonthlyStop` in stripeClient.ts: `iterations` was
  removed in the 2026-02-25 API version; the replacement is
  `duration: {interval: "month", interval_count: cycles}` —
  equal to the old iterations count for the monthly-billed
  bundle plans this is ever called with. smoke-stripe.ts
  updated to assert the duration shape (23 assertions).

Verification (Nov 30, 2026, fake credentials only — no real
Stripe account created):
- `npx tsc --noEmit` exit 0; `npm run build` exit 0.
- `scripts/smoke-stripe-connect.ts` **49/49** (was 37; +12 new
  v2 request-shape assertions, incl. "no legacy type field").
- `scripts/smoke-stripe.ts` **23/23** (was 22; duration shape).
- `scripts/smoke-byo-messaging.ts` 46/46;
  `scripts/smoke-fullstack-sweep.ts` 28/28;
  `scripts/smoke-webhook-fix.ts` 44/44;
  `scripts/smoke-diy-flow.ts` 201/201;
  `scripts/smoke-paywall-interview.ts` 56/56.
  Locked prices still 132.

## OPEN ITEM — "Accounts v2" Write on the key (founder step)

The portal's restricted key "itfw-live-portal" now has Accounts
(Read->Write) and Account Links (None->Write), granted Nov 30,
2026 — but its "Accounts v2" permission is currently
**Read-only**. After this v2 build ships, the founder must grant
"Accounts v2" **Write** on the "itfw-live-portal" restricted key
in Stripe before a real professional can connect (a credential
step for her, not for an agent). Until then, create will honestly
answer 502 `stripe_permission` and create nothing.

Also re-prove live after deploy: the $25 DIY checkout was proven
Nov 30 on the old SDK/apiVersion — re-prove it once on
stripe 20.4.1 / apiVersion 2026-02-25.clover (checkout session
creation, no charge), plus the fresh-dummy Connect re-test.
