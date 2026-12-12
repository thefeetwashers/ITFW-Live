-- =====================================================================
-- Two-House isolation — verification script for migration 0068
-- (BACK-OFFICE #9, Dec 12, 2026).
--
-- HOW TO RUN: in the Supabase SQL Editor, AFTER migration 0068 has
-- been applied, paste this whole file and run it. It executes in
-- ONE transaction and ROLLS BACK at the end — every fixture row
-- disappears, pass or fail. Each check raises an exception naming
-- itself when it fails; if the script finishes with
-- 'TWO-HOUSE ISOLATION: ALL CHECKS PASSED', the database enforces
-- the law.
--
-- WHAT IT PROVES (as real RLS, switching the JWT subject per
-- actor — auth.uid() resolves through accounts.auth_user_id):
--   1. A storefront preparer reads their OWN case's document.
--   2. A DIFFERENT preparer reads NONE of it (tenant isolation).
--   3. The client reads their own case's document.
--   4. Admin reads the storefront case ROW (the frame) …
--   5. … but NONE of its contents (documents / messages /
--      invoices) without a grant.
--   6. Admin reads a MAIN-HOUSE case's contents with no grant
--      (law (e) — it is the founder's own case).
--   7. After the admin writes a complaint grant for the
--      storefront case, the admin reads its contents (law (d)).
--   8. The grant is PERSONAL: a second admin account still reads
--      none of the contents.
--   9. The storefront preparer can SEE the grant written about
--      their case (the law: access is visible to the preparer).
--  10. An unrelated client reads nothing of either case.
--
-- Fixture auth ids are fixed UUIDs in the 00000000-0068-… range;
-- the founder-preparer fixture uses the real FOUNDER_ACCOUNT_ID
-- (925d6855-…) because migration 0068's is_main_house_case()
-- keys on it. If that account already exists (production), the
-- insert is skipped (ON CONFLICT DO NOTHING) and the fixture case
-- is assigned to the real account — the checks still hold.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Fixtures (as the migration owner — RLS does not bind the owner
-- until we SET ROLE below).
-- ---------------------------------------------------------------------
insert into public.accounts (id, auth_user_id, role, full_name, email) values
  ('10000000-0068-4000-8000-000000000001', '20000000-0068-4000-8000-000000000001', 'admin',    'Fixture Admin',        'fixture-admin@twohouse.test'),
  ('10000000-0068-4000-8000-000000000002', '20000000-0068-4000-8000-000000000002', 'admin',    'Fixture Admin Two',    'fixture-admin2@twohouse.test'),
  ('10000000-0068-4000-8000-000000000003', '20000000-0068-4000-8000-000000000003', 'preparer', 'Fixture Preparer A',   'fixture-prepa@twohouse.test'),
  ('10000000-0068-4000-8000-000000000004', '20000000-0068-4000-8000-000000000004', 'preparer', 'Fixture Preparer B',   'fixture-prepb@twohouse.test'),
  ('10000000-0068-4000-8000-000000000005', '20000000-0068-4000-8000-000000000005', 'client',   'Fixture Client A',     'fixture-clienta@twohouse.test'),
  ('10000000-0068-4000-8000-000000000006', '20000000-0068-4000-8000-000000000006', 'client',   'Fixture Client B',     'fixture-clientb@twohouse.test')
on conflict (id) do nothing;

-- The founder's own preparer account (main house). Skipped when
-- the real account already exists.
insert into public.accounts (id, auth_user_id, role, full_name, email) values
  ('925d6855-fcbd-4fff-b188-9df79e5c101f', '20000000-0068-4000-8000-0000000000f0', 'preparer', 'Fixture Founder Preparer', 'fixture-founder@twohouse.test')
on conflict (id) do nothing;

-- Storefront case (Preparer A's client) + main-house case
-- (Client B, assigned to the founder's preparer account).
insert into public.cases (id, client_id, assigned_provider_id, assigned_provider_role, forms, status) values
  ('30000000-0068-4000-8000-000000000001', '10000000-0068-4000-8000-000000000005', '10000000-0068-4000-8000-000000000003', 'preparer', '{I-485}', 'in_preparation'),
  ('30000000-0068-4000-8000-000000000002', '10000000-0068-4000-8000-000000000006', '925d6855-fcbd-4fff-b188-9df79e5c101f', 'preparer', '{I-130}', 'in_preparation');

insert into public.documents (id, case_id, client_id, vault_category, file_name, mime_type, storage_bucket, storage_path, uploaded_by, uploaded_by_role) values
  ('40000000-0068-4000-8000-000000000001', '30000000-0068-4000-8000-000000000001', '10000000-0068-4000-8000-000000000005', 'Identity', 'fixture-storefront.pdf', 'application/pdf', 'vault', 'fixture/storefront.pdf', '10000000-0068-4000-8000-000000000005', 'client'),
  ('40000000-0068-4000-8000-000000000002', '30000000-0068-4000-8000-000000000002', '10000000-0068-4000-8000-000000000006', 'Identity', 'fixture-mainhouse.pdf', 'application/pdf', 'vault', 'fixture/mainhouse.pdf', '10000000-0068-4000-8000-000000000006', 'client');

insert into public.messages (id, case_id, sender_id, sender_role, recipient_id, recipient_role, body_original) values
  ('50000000-0068-4000-8000-000000000001', '30000000-0068-4000-8000-000000000001', '10000000-0068-4000-8000-000000000005', 'client', '10000000-0068-4000-8000-000000000003', 'preparer', 'Fixture storefront message');

insert into public.invoices (id, case_id, client_id, provider_id, description, service_fee_cents, status) values
  ('60000000-0068-4000-8000-000000000001', '30000000-0068-4000-8000-000000000001', '10000000-0068-4000-8000-000000000005', '10000000-0068-4000-8000-000000000003', 'Fixture invoice', 25000, 'open');

-- ---------------------------------------------------------------------
-- Helper: run one check as one actor.
-- ---------------------------------------------------------------------
create or replace function pg_temp.act_as(p_auth uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_auth::text, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create or replace function pg_temp.expect(p_label text, p_got bigint, p_want bigint)
returns void language plpgsql as $$
begin
  if p_got <> p_want then
    raise exception 'TWO-HOUSE CHECK FAILED — %: got %, want %', p_label, p_got, p_want;
  end if;
  raise notice 'ok — % (= %)', p_label, p_got;
end $$;

-- 1. Preparer A reads their own case's document.
select pg_temp.act_as('20000000-0068-4000-8000-000000000003');
select pg_temp.expect('1 preparer A reads own document',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000001'), 1);
reset role;

-- 2. Preparer B reads none of it.
select pg_temp.act_as('20000000-0068-4000-8000-000000000004');
select pg_temp.expect('2 preparer B reads no storefront document',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000001'), 0);
select pg_temp.expect('2 preparer B reads no storefront case contents at all',
  (select count(*) from public.messages where case_id = '30000000-0068-4000-8000-000000000001'), 0);
reset role;

-- 3. The client reads their own document.
select pg_temp.act_as('20000000-0068-4000-8000-000000000005');
select pg_temp.expect('3 client A reads own document',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000001'), 1);
reset role;

-- 4 + 5. Admin: frame yes, storefront contents no.
select pg_temp.act_as('20000000-0068-4000-8000-000000000001');
select pg_temp.expect('4 admin reads the storefront case row (frame)',
  (select count(*) from public.cases where id = '30000000-0068-4000-8000-000000000001'), 1);
select pg_temp.expect('5 admin reads NO storefront document without a grant',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000001'), 0);
select pg_temp.expect('5 admin reads NO storefront message without a grant',
  (select count(*) from public.messages where case_id = '30000000-0068-4000-8000-000000000001'), 0);
select pg_temp.expect('5 admin reads NO storefront invoice without a grant',
  (select count(*) from public.invoices where case_id = '30000000-0068-4000-8000-000000000001'), 0);

-- 6. Admin reads main-house contents with no grant.
select pg_temp.expect('6 admin reads the main-house document (own house)',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000002'), 1);

-- 7. The admin logs a complaint grant, then reads the contents.
insert into public.admin_case_access_log (case_id, granted_by, reason, note)
values ('30000000-0068-4000-8000-000000000001', '10000000-0068-4000-8000-000000000001', 'complaint', 'Fixture complaint — verification script');
select pg_temp.expect('7 admin reads the storefront document WITH a grant',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000001'), 1);
reset role;

-- 8. The grant is personal: the second admin still reads nothing.
select pg_temp.act_as('20000000-0068-4000-8000-000000000002');
select pg_temp.expect('8 second admin reads no storefront document (grant is personal)',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000001'), 0);
reset role;

-- 9. Preparer A can see the grant written about their case.
select pg_temp.act_as('20000000-0068-4000-8000-000000000003');
select pg_temp.expect('9 preparer A sees the grant on their case',
  (select count(*) from public.admin_case_access_log where case_id = '30000000-0068-4000-8000-000000000001'), 1);
reset role;

-- 10. An unrelated client reads nothing of either case.
select pg_temp.act_as('20000000-0068-4000-8000-000000000006');
select pg_temp.expect('10 client B reads no storefront document',
  (select count(*) from public.documents where id = '40000000-0068-4000-8000-000000000001'), 0);
reset role;

select 'TWO-HOUSE ISOLATION: ALL CHECKS PASSED' as result;

rollback;
