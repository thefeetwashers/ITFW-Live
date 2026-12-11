-- ---------------------------------------------------------------------------
-- 0061 — USCIS filing addresses (lockbox routing table) + the
-- case_shipments_and_notices contents_note column.
--
-- WHAT CHANGES
--   * New table public.uscis_filing_addresses: the 9 USCIS lockbox
--     rows (3 categories x 3 lockboxes) the filing-address suggestion
--     routes by filer's state + category + carrier.
--   * public.case_shipments_and_notices gains contents_note (text,
--     nullable) — what was inside the packet. /api/case-shipments
--     already writes it when present and honestly reports
--     contentsNoteSaved: false until this column exists.
--
-- VERIFICATION: the 9 rows were verified Dec 11, 2026 against the
-- three official USCIS pages named in each row's source_url:
--   * family_aos  — uscis.gov/forms/all-forms/uscis-lockbox-filing-
--     locations-chart-for-certain-family-based-forms (page updated
--     2026-12-01)
--   * non_family  — uscis.gov/uscis-lockbox-filing-locations-chart
--   * vawa_t_u    — uscis.gov/Certain-VAWA-T-U-Filing-Locations
--     (page updated 2026-11-10)
-- The app reads src/lib/lockboxAddresses.ts (the SAME rows) so the
-- suggestion works before this migration runs; this table is the
-- database copy of that verified data. Addresses change — re-verify
-- against the official pages before relying on them.
--
-- STATUS: written Dec 11, 2026. Do NOT run live until the founder
-- says so.
-- ---------------------------------------------------------------------------

begin;

-- ---------------------------------------------------------------------------
-- 1. uscis_filing_addresses
-- ---------------------------------------------------------------------------
create table if not exists public.uscis_filing_addresses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('family_aos', 'non_family', 'vawa_t_u')),
  forms text[] not null,
  states text[] not null,
  lockbox_name text not null,
  attn_line text not null,
  usps_address text not null,
  courier_address text not null,
  source_url text not null,
  source_page_updated date,
  last_verified_date date not null,
  created_at timestamptz not null default now()
);

alter table public.uscis_filing_addresses enable row level security;

-- Readable by any signed-in account (the suggestion is shown to
-- clients and professionals alike); writes are service-role only
-- (no insert/update/delete policy is created on purpose).
drop policy if exists uscis_filing_addresses_select_signed_in
  on public.uscis_filing_addresses;
create policy uscis_filing_addresses_select_signed_in
  on public.uscis_filing_addresses for select
  using (public.current_account_id() is not null);

-- ---------------------------------------------------------------------------
-- 2. The 9 verified rows (Dec 11, 2026)
-- ---------------------------------------------------------------------------
insert into public.uscis_filing_addresses
  (category, forms, states, lockbox_name, attn_line, usps_address,
   courier_address, source_url, source_page_updated, last_verified_date)
values
  -- A. Family-based adjustment (family_aos) -------------------------------
  (
    'family_aos',
    array['I-130','I-131','I-360','I-485','I-765','I-824','I-864'],
    array['GA','MS','TX','VA','WV'],
    'USCIS Dallas Lockbox',
    'Attn: AOS',
    $$USCIS
Attn: AOS
P.O. Box 650288
Dallas, TX 75265-0288$$,
    $$USCIS
Attn: AOS (Box 650288)
2501 S. State Hwy. 121 Business, Suite 400
Lewisville, TX 75067-8003$$,
    'https://www.uscis.gov/forms/all-forms/uscis-lockbox-filing-locations-chart-for-certain-family-based-forms',
    '2026-12-01',
    '2026-12-11'
  ),
  (
    'family_aos',
    array['I-130','I-131','I-360','I-485','I-765','I-824','I-864'],
    array['AL','AK','AZ','AR','CO','HI','ID','KS','KY','LA','MT','NE','NV','NM','NY','ND','OK','OR','SD','TN','UT','WA','WY'],
    'USCIS Phoenix Lockbox',
    'Attn: AOS',
    $$USCIS
Attn: AOS
P.O. Box 20500
Phoenix, AZ 85036-0500$$,
    $$USCIS
Attn: AOS (Box 20500)
2108 E. Elliot Rd.
Tempe, AZ 85284-1806$$,
    'https://www.uscis.gov/forms/all-forms/uscis-lockbox-filing-locations-chart-for-certain-family-based-forms',
    '2026-12-01',
    '2026-12-11'
  ),
  (
    'family_aos',
    array['I-130','I-131','I-360','I-485','I-765','I-824','I-864'],
    array['AS','AA','AE','AP','CA','MP','CT','DE','DC','FL','GU','IL','IN','IA','ME','MH','MD','MA','MI','FM','MN','MO','NH','NJ','NC','OH','PW','PA','PR','RI','SC','VI','VT','WI'],
    'USCIS Chicago Lockbox',
    'Attn: AOS',
    $$USCIS
Attn: AOS
P.O. Box 805887
Chicago, IL 60680$$,
    $$USCIS
Attn: AOS (Box 805887)
131 S. Dearborn St., 3rd Floor
Chicago, IL 60603-5517$$,
    'https://www.uscis.gov/forms/all-forms/uscis-lockbox-filing-locations-chart-for-certain-family-based-forms',
    '2026-12-01',
    '2026-12-11'
  ),
  -- B. Non-family filings (non_family) ------------------------------------
  (
    'non_family',
    array['I-131','I-360','I-485','I-765'],
    array['AL','AK','AS','AR','AA','AE','AP','CO','MP','DE','FL','GA','GU','HI','ID','KS','KY','LA','MH','FM','MS','MT','NE','NV','NM','NY','NC','ND','OK','PW','PR','SC','SD','TN','TX','VI','UT','WY','OUTSIDE_US'],
    'USCIS Dallas Lockbox',
    'Attn: NFB',
    $$USCIS
Attn: NFB
P.O. Box 660867
Dallas, TX 75266-0867$$,
    $$USCIS
Attn: NFB (Box 660867)
2501 S. State Hwy. 121 Business, Suite 400
Lewisville, TX 75067-8003$$,
    'https://www.uscis.gov/uscis-lockbox-filing-locations-chart',
    null,
    '2026-12-11'
  ),
  (
    'non_family',
    array['I-131','I-360','I-485','I-765'],
    array['AZ','CA','MN','NJ','OR','PA','VA'],
    'USCIS Phoenix Lockbox',
    'Attn: NFB',
    $$USCIS
Attn: NFB
P.O. Box 21281
Phoenix, AZ 85036-1281$$,
    $$USCIS
Attn: NFB (Box 21281)
2108 E. Elliot Rd.
Tempe, AZ 85284-1806$$,
    'https://www.uscis.gov/uscis-lockbox-filing-locations-chart',
    null,
    '2026-12-11'
  ),
  (
    'non_family',
    array['I-131','I-360','I-485','I-765'],
    array['CT','DC','IL','IN','IA','ME','MD','MA','MI','MO','NH','OH','RI','VT','WA','WV','WI'],
    'USCIS Chicago Lockbox',
    'Attn: NFB',
    $$USCIS
Attn: NFB
P.O. Box 805371
Chicago, IL 60680-5371$$,
    $$USCIS
Attn: NFB (Box 805371)
131 S. Dearborn St. - 3rd Floor
Chicago, IL 60603-5517$$,
    'https://www.uscis.gov/uscis-lockbox-filing-locations-chart',
    null,
    '2026-12-11'
  ),
  -- C. VAWA / T / U filings (vawa_t_u) -------------------------------------
  (
    'vawa_t_u',
    array['I-102','I-131','I-192','I-212','I-290B','I-360','I-539','I-601','I-765','I-824'],
    array['AL','GA','KY','LA','MS','TN','TX'],
    'USCIS Dallas Lockbox',
    'Attn: 1367',
    $$USCIS
Attn: 1367
P.O. Box 650745
Dallas, TX 75265-0745$$,
    $$USCIS
Attn: 1367 (Box 650745)
2501 S. State Hwy. 121 Business, Suite 400
Lewisville, TX 75067-8003$$,
    'https://www.uscis.gov/Certain-VAWA-T-U-Filing-Locations',
    '2026-11-10',
    '2026-12-11'
  ),
  (
    'vawa_t_u',
    array['I-102','I-131','I-192','I-212','I-290B','I-360','I-539','I-601','I-765','I-824'],
    array['AS','AZ','AR','AA','AE','AP','CA','CO','MP','FL','GU','HI','ID','IA','KS','MH','FM','MN','MO','MT','NE','NV','NM','ND','OK','OR','PW','PR','SD','VI','UT','WA','WY'],
    'USCIS Phoenix Lockbox',
    'Attn: 1367',
    $$USCIS
Attn: 1367
P.O. Box 20020
Phoenix, AZ 85036-0020$$,
    $$USCIS
Attn: 1367 (Box 20020)
2108 E. Elliot Rd.
Tempe, AZ 85284-1806$$,
    'https://www.uscis.gov/Certain-VAWA-T-U-Filing-Locations',
    '2026-11-10',
    '2026-12-11'
  ),
  (
    'vawa_t_u',
    array['I-102','I-131','I-192','I-212','I-290B','I-360','I-539','I-601','I-765','I-824'],
    array['AK','CT','DE','DC','IL','IN','ME','MD','MA','MI','NH','NJ','NY','NC','OH','PA','RI','SC','VT','VA','WV','WI'],
    'USCIS Chicago Lockbox',
    'Attn: 1367',
    $$USCIS
Attn: 1367
P.O. Box 8075
Chicago, IL 60680-8075$$,
    $$USCIS
Attn: 1367 (Box 8075)
131 S. Dearborn St. - 3rd Floor
Chicago, IL 60603-5517$$,
    'https://www.uscis.gov/Certain-VAWA-T-U-Filing-Locations',
    '2026-11-10',
    '2026-12-11'
  );

-- ---------------------------------------------------------------------------
-- 3. contents_note on case_shipments_and_notices (migration 0006 table)
-- ---------------------------------------------------------------------------
alter table public.case_shipments_and_notices
  add column if not exists contents_note text;

commit;
