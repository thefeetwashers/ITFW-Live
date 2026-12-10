-- ---------------------------------------------------------------------------
-- 0060 — Locked add-on prices re-based to the founder's Dec 10, 2026 locks.
--
-- WHAT CHANGES
--   * Certified Translation: $45/page -> $60/page.
--   * RFE Response ladder: Basic $399 / Standard $799 / Premium $1,499
--     -> Simple $50 / Mid $150 / Complex $250 (names change with prices).
--   * The CHECK constraint professional_addons_locked_price_matches
--     (migration 0015) is replaced with the Dec 10 name/price pairs, and
--     existing locked rows are rewritten to the new pairs so the new
--     constraint validates.
--   * All other locked pairs are unchanged (Packet Rescue $199,
--     Consultation — 30 min $99, FBI Background Check Prep $149,
--     FOIA Request Prep $149, Mock Interview $199).
--
-- STATUS: written Dec 10, 2026. NOT applied by this file alone — it runs
-- only when the founder (or her approved agent) runs it in the Supabase
-- SQL Editor. Until it runs, the database still enforces the OLD pairs
-- and the app code (src/lib/storefront.ts LOCKED_ADDONS, re-based the
-- same day) cannot save a locked add-on at the new prices.
-- No Stripe prices are touched — locked add-ons are billed by the
-- professional, never through a locked Stripe Price.
-- ---------------------------------------------------------------------------

begin;

-- 1. Rewrite existing locked rows to the Dec 10 pairs FIRST, so the new
--    constraint validates against data already in the table.
update public.professional_addons
   set price_cents = 6000
 where is_locked_price = true
   and name = 'Certified Translation (per page)'
   and price_cents = 4500;

update public.professional_addons
   set name = 'RFE Response — Simple', price_cents = 5000
 where is_locked_price = true
   and name = 'RFE Response — Basic'
   and price_cents = 39900;

update public.professional_addons
   set name = 'RFE Response — Mid', price_cents = 15000
 where is_locked_price = true
   and name = 'RFE Response — Standard'
   and price_cents = 79900;

update public.professional_addons
   set name = 'RFE Response — Complex', price_cents = 25000
 where is_locked_price = true
   and name = 'RFE Response — Premium'
   and price_cents = 149900;

-- 2. Replace the CHECK with the Dec 10 pairs.
alter table public.professional_addons
  drop constraint if exists professional_addons_locked_price_matches;

alter table public.professional_addons
  add constraint professional_addons_locked_price_matches check (
    is_locked_price = false or (name, price_cents) in (
      ('Certified Translation (per page)', 6000),
      ('Packet Rescue', 19900),
      ('Consultation — 30 min', 9900),
      ('RFE Response — Simple', 5000),
      ('RFE Response — Mid', 15000),
      ('RFE Response — Complex', 25000),
      ('FBI Background Check Prep', 14900),
      ('FOIA Request Prep', 14900),
      ('Mock Interview', 19900)
    ));

commit;
