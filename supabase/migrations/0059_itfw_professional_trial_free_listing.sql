-- ============================================================================
-- ITFW Live — Supabase migration 0059: 30-day professional trial +
-- founder-approved FREE LISTING (Dec 4, 2026).
-- Run AFTER 0058, in order. Schema only — do NOT run live until the
-- founder / browser task says so (SQL Editor; the Management API
-- cannot run it). No seed rows, no keys, no passwords.
--
-- FOUNDER APPROVALS (Dec 4, 2026):
--   * 30-day free trial for new professional sign-ups, card saved at
--     sign-up, auto-charged at day 30 if they do not cancel (NOT 3
--     months). Preparer $49/mo, Attorney $99/mo, DOJ 50% off
--     ($24.50 / $49.50/mo), Law Student $35/mo, Employer $49/mo.
--   * FREE LISTING (founder "love that"): after a trial ends without
--     payment, or after cancellation, the professional's name, role,
--     languages and service area stay visible in the directory, with
--     their verified badge if verified. That is ALL — no new paying
--     clients, no case acceptance, no messaging, no booking, no
--     invoicing, no Back Office, until they pay again.
--
-- WHAT THIS MIGRATION ADDS:
--   1. public_profiles VIEW widened (was: is_published + subscription
--      _status = 'active' only). Now: is_published AND (role =
--      'preparer' OR the linked account is_verified), with a new
--      `listing_tier` column — 'full' when subscription_status is
--      'active' or 'trialing', 'free' otherwise — and a new
--      `is_verified` column (status only, never a bar/EOIR number).
--      The view still NEVER exposes email, phone, bar_number,
--      eoir_number, stripe_customer_id, subscription_plan or
--      current_period_end. A profile becomes published ONLY via the
--      Stripe webhook (active / trialing + verified) or the founder
--      exemption, exactly as before — a never-paid profile stays
--      unpublished and hidden. Nothing here flips is_published, and
--      nothing in the trial flow ever flips it false: that is what
--      keeps the free listing visible after a trial ends or a
--      subscription is cancelled.
--   2. public.subscriptions trial-reminder dedup columns:
--      trial_reminder_21d_sent_at / trial_reminder_28d_sent_at
--      (timestamptz, nullable). The daily trial-reminders cron sets
--      them after a successful send and skips when already set, so a
--      reminder goes out once even if the cron runs twice. Until this
--      migration runs live, the cron HOLDS reminders (it never sends
--      without dedup) and reports the hold honestly.
--   3. No Stripe price is created, deleted or archived here. No
--      founder row is touched. The trial rides the existing locked
--      subscription Prices; subscription_status 'trialing' already
--      exists in the enum (migration 0001).
--
-- CODE THAT READS THIS (portal/src/lib/trial.ts):
--   * The directory (/professionals) and storefront (/p/<slug>) read
--     listing_tier + is_verified in a SEPARATE best-effort query, so
--     both pages keep working before this migration runs (every row
--     then defaults to 'full' — correct, because the old view only
--     ever contained active subscriptions).
--   * The trial itself (checkout + webhook + paywall + reminders)
--     works WITHOUT this migration; only the free-listing VISIBILITY
--     and the reminder DEDUP need it. Until it runs, a trial-ender
--     drops out of the directory entirely instead of showing as a
--     free listing — report that honestly, do not claim otherwise.
--
-- VERIFY AFTER RUNNING (browser task, with the anon key):
--   select slug, listing_tier, is_verified from public.public_profiles;
--   -> 'full' for active/trialing published profiles, 'free' for
--      published-but-not-paying profiles; no email/phone/bar/stripe
--      columns available to select (they are not in the view).
-- ============================================================================

-- 1) Widen the public_profiles view. DROP first (CREATE OR REPLACE
-- cannot add columns in new positions — same 42P16 reason as 0013).
drop view if exists public.public_profiles;
create view public.public_profiles as
  select p.id, p.slug, p.account_id, a.full_name, p.company_name, p.role,
         p.bio, p.languages_spoken, p.service_area, p.amenities,
         p.accepting_new_clients, p.practice_areas, p.accreditation_level,
         a.is_verified as is_verified,
         case when p.subscription_status in ('active', 'trialing')
              then 'full' else 'free' end as listing_tier
  from public.professional_profiles p
  join public.accounts a on a.id = p.account_id
  where p.is_published = true
    and (p.role = 'preparer' or a.is_verified = true);

-- Explicit owner-context execution (same as 0013): the view runs as
-- its owner, so base-table RLS does not block anonymous reads; the
-- view's WHERE clause above is the only filter.
alter view public.public_profiles set (security_invoker = false);

-- Anonymous + signed-in visitors may read the public projection.
grant select on public.public_profiles to anon, authenticated;

comment on view public.public_profiles is
  'Public directory projection for /p/<slug> and /professionals: published profiles (is_published + preparer-or-verified). listing_tier = full while the subscription is active/trialing, free otherwise — a free listing shows name, role, languages and service area (+ verified badge) only. Safe columns only — never add email, phone, bar_number, eoir_number, stripe_customer_id, subscription_plan or current_period_end. Anonymous reads work via security_invoker = false + GRANT SELECT to anon. (Migration 0059, Dec 4, 2026.)';

-- 2) Trial-reminder dedup columns on the subscriptions record.
alter table public.subscriptions
  add column if not exists trial_reminder_21d_sent_at timestamptz,
  add column if not exists trial_reminder_28d_sent_at timestamptz;

comment on column public.subscriptions.trial_reminder_21d_sent_at is
  'Set by the trial-reminders cron after the day-21 (9 days left) reminder email is sent. Dedup only — the cron skips when already set. (Migration 0059, Dec 4, 2026.)';
comment on column public.subscriptions.trial_reminder_28d_sent_at is
  'Set by the trial-reminders cron after the day-28 (2 days left) reminder email is sent. Dedup only — the cron skips when already set. (Migration 0059, Dec 4, 2026.)';

-- ============================================================================
-- END OF 0059 — schema only. No seed rows, no keys, no passwords.
-- Nothing here runs live, touches Supabase/Vercel/GitHub, or edits
-- migrations 0001–0058.
-- ============================================================================
