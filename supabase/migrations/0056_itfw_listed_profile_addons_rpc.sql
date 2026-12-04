-- 0056_itfw_listed_profile_addons_rpc.sql
--
-- Add-on read for the public storefront via a SECURITY DEFINER RPC
-- (Dec 4, 2026 — storefront checkout v2).
--
-- WHY THIS EXISTS: the 9 professional_addons rows for the founder
-- (professional_id 925d6855, is_active = true) exist and are correct,
-- and the founder's profile (id 9a4f220b, account_id 925d6855,
-- is_published true, subscription_status active) is listed — yet the
-- anonymous SELECT on professional_addons from the storefront page
-- returns 0 rows. The page's query succeeds (the "No additional
-- services listed" empty state shows, which only renders on a
-- successful 0-row read), so the keys, the published/active state
-- and the query are all correct. The remaining suspect is the RLS
-- layer: the public-listed SELECT policy on professional_addons from
-- migration 0015
-- (professional_addons_select_public_listed) likely never landed
-- live, even though the table DDL did. (The parent confirms with a
-- pg_policies check in a later browser run; the form-fee policy
-- from the same migration DOES work live — the 32 fees render —
-- so is_profile_listed itself exists and returns true.)
--
-- FIX: read the add-ons through this RPC instead of the direct table
-- query — the same pattern as listed_profile_storefront (migration
-- 0015), which the storefront page already uses successfully for
-- profile data. The RPC is SECURITY DEFINER, so it reads past RLS
-- entirely; the listing gate is INLINED (is_published + active
-- subscription + preparer-or-verified-account) so the function does
-- not depend on is_profile_listed or on the 0015 policy at all.
-- It returns ONLY active add-ons for LISTED profiles, else zero
-- rows. Safe columns only — no account or payment data.
--
-- FILE ONLY — do NOT apply live from the VM. Run in the Supabase
-- SQL Editor with founder approval, same as migration 0055. Until
-- it runs, the storefront page's RPC call fails and the page shows
-- the honest "Additional services are not loaded yet" state (it
-- never shows the false "No additional services listed" empty
-- state when the read itself failed).
--
-- The 9 add-on rows are NOT re-inserted here — they already exist.
-- The owner edit path (saveAddons, direct table upsert/delete)
-- is unchanged and still goes through the owner RLS policies.

create or replace function public.listed_profile_addons(p_profile_id uuid)
returns table (
  id uuid,
  professional_id uuid,
  name text,
  description text,
  price_cents integer,
  is_locked_price boolean,
  is_active boolean,
  sort_order integer
)
language sql stable security definer
set search_path = public
as $$
  select a.id, a.professional_id, a.name, a.description,
         a.price_cents, a.is_locked_price, a.is_active, a.sort_order
  from public.professional_addons a
  where a.professional_id = (
    select p.account_id
    from public.professional_profiles p
    where p.id = p_profile_id
  )
    and a.is_active = true
    and exists (
      select 1
      from public.professional_profiles p
      join public.accounts ac on ac.id = p.account_id
      where p.id = p_profile_id
        and p.is_published = true
        and p.subscription_status = 'active'
        and (p.role = 'preparer' or ac.is_verified = true)
    )
  order by a.sort_order, a.name;
$$;

grant execute on function public.listed_profile_addons(uuid) to anon, authenticated;

-- Verification (run in the SQL Editor after applying):
--   select * from public.listed_profile_addons('9a4f220b-973e-4e50-90dc-5ca3eb4aae2b');
-- Expected: the 9 active add-ons for the founder (Certified
-- Translation (per page) $45, Packet Rescue $199, Consultation —
-- 30 min $99, RFE Response — Basic $399, RFE Response — Standard
-- $799, RFE Response — Premium $1,499, FBI Background Check Prep
-- $149, FOIA Request Prep $149, Mock Interview $199).
--   select * from public.listed_profile_addons('00000000-0000-0000-0000-000000000000');
-- Expected: 0 rows (unknown profile).
