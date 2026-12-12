-- 0064 — Shop staff seat (Dec 12, 2026).
--
-- WHY THIS MIGRATION EXISTS: the founder ruled twice on Dec 12,
-- 2026 — the Preparer rent ($49/mo, plan preparer_pro_49) includes
-- ONE staff seat, and the Attorney rent ($99/mo, plan
-- attorney_pro_99) includes ONE staff seat. Locked copy:
--   Preparer: "One staff seat included — your helper works in your
--              shop, under your name."
--   Attorney: "One staff seat included — your assistant works in
--              your office, under your name."
-- A second seat is NOT sold — no price exists for one, and none
-- may be invented; the invite surface says so in plain words.
-- DOJ / nonprofit plans are NOT included: the founder's rulings
-- named the $49 and $99 rows only. The entitlement map in
-- src/lib/staffSeat.ts carries the explicit not-included entry
-- (with this reason) so a one-word ruling flips it later.
--
-- WHAT A STAFF ACCOUNT IS: one named helper/assistant with their
-- OWN login, scoped to exactly ONE shop (the inviting
-- professional's professional_profiles row). Staff do the shop's
-- clerical work — cases, documents and their review, case
-- messages as the shop side, the shop's shared notes & to-dos,
-- and (attorney shops only) sending cases to the Filing Desk
-- clerically. Staff NEVER touch rent / billing / Stripe, prices
-- or services, the shop's verification identity, staff
-- management, student sign-off, G-28 signing or filing, or any
-- owner / admin surface — and never any other house. Enforcement
-- is server-side (src/lib/staffSeat.ts staffCan + the routes);
-- this migration is the storage + the database backstops.
--
-- WHAT IS ADDED:
--   1. account_role gains 'staff' (the 0003 ADD VALUE pattern).
--      messages.sender_role is account_role (0001), so a staff
--      member can also be recorded as the shop-side sender of a
--      case-thread message with no further change.
--   2. public.shop_staff — one row per seat. A row is created by
--      the invite (status 'invited', staff_account_id NULL) and
--      linked at accept (staff_account_id set, status
--      'accepted'). Revocation is a status + timestamp, never a
--      delete: who held the seat, and when it was taken away,
--      stays on the record.
--   3. THE SEAT LIMIT IN THE DATABASE: a unique partial index on
--      (profile_id) WHERE status IN ('invited','accepted') — a
--      shop can never hold two live seats, whatever the app layer
--      asks for. A second unique partial index on
--      (staff_account_id) WHERE status = 'accepted' — one person
--      holds at most one seat.
--   4. code_attempts — the wrong-code guard for the accept flow
--      (the 0049 helper pattern): 3 wrong 6-digit codes lock the
--      invite (the route expires it). Without it a 6-digit code
--      could be brute-forced.
--   5. A CHECK that the seat holder is never the shop owner
--      themself (staff_account_id <> owner_account_id).
--
-- Access runs ONLY through the service-role API (the 0063
-- pattern): RLS is enabled with NO policies, so anon and
-- authenticated clients can neither read nor write this table
-- directly; the routes scope every read and write by the
-- caller's own account.
--
-- NOT APPLIED by the build — founder runs migrations in the
-- Supabase SQL Editor (Sitting A), same gate as 0053 / 0061 /
-- 0062 / 0063. Until this runs, the staff-seat routes answer an
-- honest "not ready" (the lib reports migrationPending naming
-- this migration) and no seat can be invited or accepted.

-- 1. The staff role.
ALTER TYPE public.account_role ADD VALUE IF NOT EXISTS 'staff';

-- 2. The seat table.
create table if not exists public.shop_staff (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.professional_profiles(id) on delete cascade,
  owner_account_id uuid not null references public.accounts(id),
  staff_account_id uuid references public.accounts(id),
  invited_name text not null,
  invited_email citext not null,
  invite_token uuid not null unique,
  invite_code text not null,
  code_attempts integer not null default 0,
  status text not null default 'invited'
    check (status in ('invited', 'accepted', 'revoked')),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (staff_account_id is null or staff_account_id <> owner_account_id)
);

-- 3. The seat limit, in the database: one live seat per shop,
--    one accepted seat per person.
create unique index if not exists shop_staff_one_live_seat_per_shop
  on public.shop_staff (profile_id)
  where status in ('invited', 'accepted');

create unique index if not exists shop_staff_one_shop_per_staff
  on public.shop_staff (staff_account_id)
  where status = 'accepted';

create index if not exists shop_staff_owner_idx
  on public.shop_staff (owner_account_id, status);

alter table public.shop_staff enable row level security;

-- No policies on purpose (see header): service-role API only.
