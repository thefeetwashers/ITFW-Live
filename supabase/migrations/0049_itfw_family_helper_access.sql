-- ============================================================================
-- ITFW Live — Supabase migration 0049: family helper access
-- Run AFTER 0048 (WhatsApp case updates). Do NOT run live until the founder / browser task says so.
--
-- WHY THIS MIGRATION EXISTS (Founder decision, Dec 3, 2026 — "family
-- helper access", one of the differentiators that make this the only
-- platform to use):
--   A client can invite a TRUSTED HELPER (a daughter, sister, friend —
--   whoever actually does the paperwork with them) to help with their
--   case. A helper is NOT a party to the case: not the petitioner, not
--   the beneficiary, not a child, not a joint sponsor. The existing
--   whole-family machinery (0009 + 0022) covers only case parties —
--   its family_invites.role CHECK and its case_family_members.
--   relationship CHECK have no 'helper' value at all, so a helper
--   invite cannot even be created today.
--
-- WHAT A HELPER MAY DO (founder, Dec 3, 2026 — fixed scope, never
-- wider): see the document checklist and what is missing, upload
-- documents, read the case status. A helper NEVER sees the full file,
-- NEVER sees payment methods, NEVER sees sensitive IDs, and can NEVER
-- sign or submit anything. The client can remove the helper at any
-- time; removal cuts access immediately.
--
-- WHAT IS ADDED — additive columns + widened CHECKs + a recreated
-- helper, all guarded. No table is created, no column is renamed, no
-- existing CHECK is narrowed, no seed rows, no keys, no passwords.
--   1. family_invites.role CHECK widened with 'helper' (drop by
--      definition, not by assumed constraint name — the 0022 pattern).
--   2. case_family_members.relationship CHECK widened with 'Helper'
--      (same drop-by-definition pattern).
--   3. case_family_members.revoked_at — null = active. Revocation is
--      a timestamp, not a delete: the history of who helped, and when
--      they were removed, stays in the table; access is cut by the
--      helper function below, not by losing the row.
--   4. case_family_members_helper_scope_check — a DB-level guard no
--      app code can bypass: a row whose relationship is 'Helper' can
--      NEVER have can_view_invoices or can_view_messages true. The
--      helper's fixed scope is enforced in the database, not only in
--      the app layer (the app layer — src/lib/helperAccess.ts
--      scopeHelperCaseView() — additionally never returns invoice or
--      message data for a helper, the same redaction pattern as
--      src/lib/familyCase.ts scopeFamilyCaseView()).
--   5. is_case_participant() recreated (same 0008 SECURITY DEFINER
--      pattern, search_path pinned) so a REVOKED family member or
--      helper no longer counts as a participant. The change is only
--      the added `and m.revoked_at is null` on the family-member
--      branch; every existing row has revoked_at NULL, so no existing
--      member loses access. Client / provider branches are untouched.
--   6. family_invites.code_attempts — wrong-code guard for the
--      helper accept flow (the login-code pattern, migration 0020):
--      3 wrong 6-digit codes lock the invite (the route sets
--      expires_at to now). Without it a 6-digit code could be
--      brute-forced. The client re-invites in seconds if a helper
--      is locked out by typos.
--
-- WHAT THIS MIGRATION DOES NOT DO (honest limits):
--   * RLS now lets a linked, non-revoked helper READ case-scoped rows
--     (documents select, cases select via is_case_participant). The
--     FINER hiding — no invoices, no messages, no full file, no
--     sensitive IDs — is enforced by scopeHelperCaseView() + the API
--     routes, which return a redacted summary for helper cases (see
--     /api/my-cases). Do not claim the database alone enforces the
--     per-helper hiding; the DB CHECK only guarantees the two flags
--     can never be granted to a helper.
--   * No new account_role enum value is added. A helper's accounts
--     row is role 'client'; "helper" exists only as a relationship
--     on case_family_members and as a viewer concept in
--     src/lib/isolation.ts (Viewer.role "family", scoped to the ONE
--     invited case via familyCaseId) — the same pattern 0022 uses
--     for family members.
--   * DOB / A-Number / SSN / passport: NO new columns. They live only
--     where migrations already provide them. No SSN column exists
--     and none is added here. Masking is in src/lib/familyCase.ts.
-- ============================================================================

-- 1. Widen the family_invites role CHECK with 'helper'.
-- Drop by definition, not by assumed constraint name.
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.family_invites'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%spouse%'
  loop
    execute format(
      'alter table public.family_invites drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.family_invites
  add constraint family_invites_role_check
    check (role in (
      'spouse', 'joint_sponsor', 'relative_abroad',
      'petitioner', 'beneficiary', 'child', 'helper'
    ));

-- 2. Widen the case_family_members relationship CHECK with 'Helper'.
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.case_family_members'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%Spouse%'
  loop
    execute format(
      'alter table public.case_family_members drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.case_family_members
  add constraint case_family_members_relationship_check
    check (relationship in (
      'Spouse', 'Beneficiary', 'Petitioner', 'Joint Sponsor', 'Child',
      'Helper'
    ));

-- 3. Revocation timestamp — null = active, set = removed by the client.
alter table public.case_family_members
  add column if not exists revoked_at timestamptz;

create index if not exists case_family_members_case_revoked_idx
  on public.case_family_members (case_id, revoked_at)
  where revoked_at is null;

-- 4. DB-level guard: a helper can NEVER be granted invoice or message
-- access, whatever the app layer asks for. The flags are forced false
-- for relationship 'Helper' by this CHECK, not by convention.
alter table public.case_family_members
  add constraint case_family_members_helper_scope_check
    check (
      relationship <> 'Helper'
      or (can_view_invoices = false and can_view_messages = false)
    );

-- 5. A revoked family member / helper no longer counts as a case
-- participant (0008 pattern: SECURITY DEFINER, search_path pinned,
-- so the lookup bypasses RLS instead of recursing through it).
-- Only the family-member branch gains the revoked_at condition;
-- every existing row has revoked_at NULL, so nothing live changes.
create or replace function public.is_case_participant(p_case_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.cases c
    where c.id = p_case_id
      and (c.client_id = public.current_account_id()
           or c.assigned_provider_id = public.current_account_id()))
  or exists (
    select 1 from public.case_family_members m
    where m.case_id = p_case_id
      and m.account_id = public.current_account_id()
      and m.revoked_at is null)
$$;

-- 6. Wrong-code guard for the helper accept flow.
alter table public.family_invites
  add column if not exists code_attempts integer not null default 0;

-- ============================================================================
-- END OF 0049 — schema only. No seed rows, no keys, no passwords.
-- Nothing here runs live, touches Supabase/Vercel/GitHub, or edits
-- the public site. After running, re-run the isolation check: a
-- helper invite can be created (role 'helper'); a helper row with
-- can_view_invoices = true is REFUSED by the database; a revoked
-- helper passes NO RLS gate; an unrevoked linked helper reads only
-- their ONE invited case, and the API layer still hides invoices,
-- messages and the full file from them.
-- ============================================================================
