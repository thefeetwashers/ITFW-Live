-- ITFW Live — Supabase migration 0039: BYO Stripe Connect (Express)
-- Run AFTER 0038.
--
-- WHY THIS MIGRATION EXISTS (founder request, Nov 30, 2026):
-- Stripe Connect was ENABLED in live mode on the Immigration Stripe
-- account (acct_1UVh7DPfd9SRUcvh, Express, business model
-- "Customers pay your merchants, and your merchants pay fees to
-- you"). Professionals now connect their OWN Stripe account through
-- the portal (src/lib/stripeConnect.ts, /api/stripe/connect/*) and
-- their clients pay them directly through it.
--
-- THE MONEY RULE (founder, locked): the platform NEVER holds client
-- money and NEVER takes a cut of professional fees. It earns only
-- its own service fees and flat professional subscriptions. A
-- connected professional's clients pay the professional directly,
-- on the professional's own Stripe account. Nothing here moves
-- money, splits a fee, or takes an application fee.
--
-- WHAT IS STORED: only the Stripe Express account id (acct_...),
-- a cached status, and the onboarded timestamp. No bank details,
-- no ID documents, no tax information, no secret keys — Stripe
-- hosts the onboarding and holds all of that. The live status
-- (charges_enabled / payouts_enabled / details_submitted) is
-- checked against Stripe on every /api/stripe/connect/status call;
-- the stored status is only a cache of the last live check.
-- Disconnect clears the stored link only — it NEVER deletes the
-- Stripe account itself.
--
-- RLS: no new policies are needed. These columns live on
-- professional_profiles, which already has table-level RLS
-- (migration 0001): profiles_select (own row, or admin),
-- profiles_update_own (own row only), profiles_insert_own (own
-- row only). RLS is per-table, so the new columns inherit exactly
-- those rules — owner-only write, owner + admin read. No policy
-- here uses the 'founder' literal: account_role has no 'founder'
-- value, and a policy comparing the enum to it would fail at
-- query time.
--
-- The public_profiles view (migration 0001) selects an explicit
-- column list and does NOT include these columns — a Stripe
-- account id is never exposed in the public directory.
--
-- No seed rows. No real Stripe accounts.

alter table public.professional_profiles
  add column if not exists stripe_connect_account_id text unique,
  add column if not exists stripe_connect_status text not null default 'not_connected'
    check (stripe_connect_status in ('not_connected', 'onboarding_incomplete', 'connected')),
  add column if not exists stripe_connect_onboarded_at timestamptz;

comment on column public.professional_profiles.stripe_connect_account_id is
  'BYO Stripe Connect (0039): the professional''s own Stripe Express account id (acct_...). Stored by /api/stripe/connect/create. Masked (acct_•••• + last 4) in every API response — never returned in full. Disconnect clears it; the Stripe account itself is never deleted.';
comment on column public.professional_profiles.stripe_connect_status is
  'BYO Stripe Connect (0039): cached status of the last LIVE Stripe check — not_connected / onboarding_incomplete / connected. "connected" means Stripe reported charges_enabled AND payouts_enabled. The live flags are the source of truth; see /api/stripe/connect/status.';
comment on column public.professional_profiles.stripe_connect_onboarded_at is
  'BYO Stripe Connect (0039): when Stripe first reported charges_enabled AND payouts_enabled for this professional. Null until then.';
