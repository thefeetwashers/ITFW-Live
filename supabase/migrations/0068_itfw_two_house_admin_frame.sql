-- 0068 — TWO-HOUSE DATABASE TEETH: the admin frame at the RLS layer
-- (BACK-OFFICE #9, Dec 12, 2026).
--
-- =====================================================================
-- NUMBERING / COLLISION HISTORY (read before renaming anything)
-- =====================================================================
-- portal/src/lib/isolation.ts has cited this migration since the
-- Two-House Law was decided (Dec 10, 2026) as
-- "0057_itfw_two_house_admin_frame.sql". That number was never
-- free: 0056 is 0056_itfw_listed_profile_addons_rpc.sql and the
-- tree's 0057 is 0057_itfw_service_agreement_countersign.sql.
-- The draft name survives in isolation.ts as history; THIS file is
-- the migration it meant, numbered 0068 — the next free number in
-- the tree's sequence when authored (0064 lead activity, 0065
-- books, 0066 inbound messages, 0067 autopilot switch precede it
-- in this same sweep). isolation.ts's header is updated to point
-- here.
--
-- =====================================================================
-- THE LAW (founder, Dec 10, 2026 — lib/isolation.ts is the mirror)
-- =====================================================================
--   (a) Two houses: main-platform clients belong to the founder;
--       each storefront preparer's clients belong to that preparer.
--   (b) Strict tenant isolation for every non-admin role —
--       UNCHANGED by this migration.
--   (c) Founder/Admin sees a storefront's FRAME only — existence,
--       status, counts — never case CONTENTS.
--   (d) The ONE exception is complaint / support access, written
--       to admin_case_access_log BEFORE the content is opened,
--       and visible to the case's assigned preparer.
--   (e) Main-house exception: a case assigned to the founder's OWN
--       preparer account is her own case; its contents are hers
--       like any assigned provider's — no grant needed.
--
-- Until today the database did NOT enforce (c)/(d): migration
-- 0003 §7a created select_founder_admin_* SELECT policies giving
-- role 'admin'/'founder' a blanket read of every case-scoped
-- table. The app layer (isolation.ts + owner-gated API routes)
-- already follows the law; this migration makes the DATABASE
-- follow it too.
--
-- =====================================================================
-- WHAT THIS MIGRATION DOES
-- =====================================================================
-- 1. Creates admin_case_access_log — the persisted grant rows of
--    law (d). isolation.ts's AdminCaseAccessGrant (reason
--    complaint|support, caseId, loggedAt, grantedBy) is exactly
--    this table's shape.
-- 2. Creates two SECURITY DEFINER helpers (the 0008 pattern —
--    RLS-safe, search_path pinned):
--      * public.is_main_house_case(p_case_id) — the case's
--        assigned_provider_id is the founder's preparer account
--        (the FOUNDER_ACCOUNT_ID literal from
--        portal/src/lib/founder.ts, embedded and commented).
--      * public.admin_has_case_grant(p_case_id) — a grant row
--        exists in admin_case_access_log for this case granted by
--        the CALLER (grants are personal: one admin's logged
--        reason never opens content for a different account).
-- 3. Replaces the §7a blanket SELECT policy on the eleven
--    case-keyed CONTENT tables — inbox_items, documents, messages,
--    invoices, signatures, appointments, case_watch,
--    payment_plans, nvc_trackers, rfe_uploads, family_invites —
--    with: role admin/founder AND (main-house case OR a logged
--    grant held by the caller). Participant policies are NOT
--    touched; non-admin roles see exactly what they saw before.
--
-- =====================================================================
-- WHAT IT DELIBERATELY DOES NOT CHANGE (the residue — read it)
-- =====================================================================
-- R1. public.cases keeps its §7a admin SELECT. The cases ROW is
--     the frame (existence, status, forms list, counts source).
--     It holds no document, message or file content. Removing it
--     would break the owner frame views the law itself mandates.
-- R2. fee_schedules keeps its §7a policy. It is keyed by
--     professional profile, not by case — a shop's price config,
--     not client case contents. (Its tier columns are the retired
--     Dec-3 model; that cleanup is a separate decision.)
-- R3. Tables §7a never covered keep their own policies:
--     messaging_provider_connections (0038: founder/admin read —
--     business config; secrets are ciphertext, label + last4
--     only), filing_desk_cases (0062: the Desk is the founder's
--     own operation by design), notification_logs (0010:
--     participant-only already), preparer_leads and the rest.
-- R4. SERVICE-ROLE API ROUTES BYPASS RLS BY DESIGN — unchanged.
--     The app-layer gates (isolation.ts canViewCaseContents,
--     requireOwner, per-route participant checks) remain the
--     enforcement on those paths, exactly as today. This
--     migration closes the DIRECT-DATABASE / RLS path (browser
--     clients, PostgREST, any future direct reader); it does not
--     weaken or replace the app layer.
-- R5. Law-student reads (0011 is_assigned_student policies) and
--     family/helper reads are untouched — they were never part
--     of the §7a blanket.
--
-- FOUNDER-RUN (Sitting A): authored, not applied. Until it runs,
-- §7a still governs RLS and nothing changes at runtime. Apply
-- order: after 0067. Verify with
-- supabase/tests/two_house_isolation.sql (rolls back; safe to
-- run in the SQL editor after applying).

-- --------------------------------------------------------------------------
-- 1. The grant log (law (d))
-- --------------------------------------------------------------------------
create table public.admin_case_access_log (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  granted_by uuid not null references public.accounts(id) on delete cascade,
  reason text not null check (reason in ('complaint', 'support')),
  note text,
  created_at timestamptz not null default now()
);

create index admin_case_access_log_case_idx
  on public.admin_case_access_log (case_id, created_at desc);
create index admin_case_access_log_grantor_idx
  on public.admin_case_access_log (granted_by, created_at desc);

comment on table public.admin_case_access_log is
  'Two-House Law (Dec 10, 2026) grant log: a founder/admin writes a row (reason complaint|support) BEFORE opening a storefront case''s contents. The row is visible to the case''s assigned preparer. Content RLS (migration 0068) checks for the caller''s own row here. Append-only: no update/delete policies.';
comment on column public.admin_case_access_log.granted_by is
  'The admin/founder account that recorded the access. Grants are personal — another admin account needs its own logged reason.';

alter table public.admin_case_access_log enable row level security;

-- The grantor reads their own grants; the case's assigned
-- preparer reads grants ABOUT their cases (the law: the access
-- is visible to the preparer); founder/admin read all.
create policy admin_case_access_log_select on public.admin_case_access_log for select
  using (
    granted_by = public.current_account_id()
    or public.current_account_role() in ('admin', 'founder')
    or exists (
      select 1 from public.cases c
      where c.id = case_id
        and c.assigned_provider_id = public.current_account_id()
    )
  );
-- Only an admin/founder can write a grant, and only as themselves.
create policy admin_case_access_log_insert on public.admin_case_access_log for insert
  with check (
    public.current_account_role() in ('admin', 'founder')
    and granted_by = public.current_account_id()
  );
-- No update / delete policies: the log is append-only.

-- --------------------------------------------------------------------------
-- 2. Helpers (SECURITY DEFINER, the 0008 pattern)
-- --------------------------------------------------------------------------

-- The founder's own preparer account — mirrors FOUNDER_ACCOUNT_ID
-- in portal/src/lib/founder.ts
-- (925d6855-fcbd-4fff-b188-9df79e5c101f, thefeetwashers@gmail.com).
-- If that constant ever changes, this literal must change with it;
-- the verification script asserts the two agree by checking that
-- a case assigned to this account reads as main-house.
create or replace function public.is_main_house_case(p_case_id uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cases c
    where c.id = p_case_id
      and c.assigned_provider_id = '925d6855-fcbd-4fff-b188-9df79e5c101f'::uuid
  )
$$;

create or replace function public.admin_has_case_grant(p_case_id uuid)
returns boolean language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_case_access_log g
    where g.case_id = p_case_id
      and g.granted_by = public.current_account_id()
  )
$$;

comment on function public.is_main_house_case(uuid) is
  'Two-House Law (e): true when the case is assigned to the founder''s own preparer account (FOUNDER_ACCOUNT_ID in portal/src/lib/founder.ts). SECURITY DEFINER per the 0008 pattern so policy use cannot recurse.';
comment on function public.admin_has_case_grant(uuid) is
  'Two-House Law (d): true when the CALLER holds a logged complaint/support grant for this case in admin_case_access_log. Personal to the grantor. SECURITY DEFINER per the 0008 pattern.';

-- --------------------------------------------------------------------------
-- 3. Replace the §7a blanket on the eleven content tables
-- --------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'inbox_items', 'documents', 'messages', 'invoices',
    'signatures', 'appointments', 'case_watch', 'payment_plans',
    'nvc_trackers', 'rfe_uploads', 'family_invites'
  ] loop
    execute format(
      'drop policy if exists %I on public.%I',
      'select_founder_admin_' || t, t);
    execute format(
      'create policy %I on public.%I for select using '
      || '(public.current_account_role() in (''admin'', ''founder'') '
      || 'and (public.is_main_house_case(case_id) '
      || 'or public.admin_has_case_grant(case_id)))',
      'select_founder_admin_' || t, t);
  end loop;
end $$;

-- cases and fee_schedules intentionally keep their §7a policies
-- (residue R1 / R2 in the header). Everything else §7a granted is
-- replaced above.
