-- 0070 — client complaints (BACK-OFFICE #13, Dec 12, 2026).
--
-- Until today the platform had NO complaint record anywhere: the
-- Owner view's shop frames reported complaintFlags: null with an
-- honest note, because a flag can only ever come from a real
-- complaint. This table is that record.
--
-- A client files from their portal (POST /api/complaints),
-- against a case (provider_id is derived from the case's
-- assigned provider — never typed by the client) or against the
-- platform generally (case_id + provider_id null = a Main House
-- complaint). Complaints land in the Owner queue
-- (/admin/complaints). The house complained about can READ the
-- complaints about its own cases (a shop must know it was
-- complained about) but cannot change their status — status and
-- resolution belong to the founder/admin alone.
--
-- THE GRANT PATH (Two-House Law (d), migration 0068): when the
-- founder needs to open the complained-about case's CONTENTS,
-- POST /api/complaints/grant writes the admin_case_access_log
-- row FIRST (reason 'complaint') and stamps its id here as
-- access_grant_id. No grant row, no content access — the RLS in
-- 0068 enforces it at the database even if a future UI forgets.
--
-- RUN AFTER 0068: access_grant_id references
-- admin_case_access_log, which 0068 creates.
--
-- FOUNDER-RUN (Sitting A): authored, not applied. Until it runs:
-- the complaint API answers migrationPending, the shop frames
-- keep reporting complaintFlags: null with the pending note, and
-- the audit viewer (which reads audit_log, a 0001 table) works
-- without it.

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.accounts(id) on delete cascade,
  case_id uuid references public.cases(id) on delete set null,
  provider_id uuid references public.accounts(id) on delete set null,
  subject text not null,
  body text not null,
  status text not null default 'open'
    check (status in ('open', 'under_review', 'resolved', 'dismissed')),
  resolution_note text,
  resolved_by uuid references public.accounts(id) on delete set null,
  resolved_at timestamptz,
  access_grant_id uuid references public.admin_case_access_log(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index complaints_provider_idx
  on public.complaints (provider_id, status, created_at desc);
create index complaints_client_idx
  on public.complaints (client_id, created_at desc);
create index complaints_status_idx
  on public.complaints (status, created_at desc);

comment on table public.complaints is
  'Client complaints (migration 0070). The complaint-flag store the Owner shop frames report. provider_id is derived server-side from the case — never client-supplied. access_grant_id points at the admin_case_access_log row (0068) that a complaint opened, if any.';
comment on column public.complaints.status is
  'open | under_review | resolved | dismissed — changed by founder/admin only, with the resolution written in resolution_note.';

-- --------------------------------------------------------------------------
-- RLS: the filer reads their own; the house reads complaints about
-- itself; founder/admin read all. Filing is the filer's own row.
-- Status changes have NO user policy — the API writes them with
-- the service role after its owner gate, so a house can never
-- resolve a complaint about itself at the database layer either.
-- --------------------------------------------------------------------------
alter table public.complaints enable row level security;

create policy complaints_select on public.complaints for select
  using (
    client_id = public.current_account_id()
    or provider_id = public.current_account_id()
    or public.current_account_role() in ('admin', 'founder')
  );
create policy complaints_insert on public.complaints for insert
  with check (client_id = public.current_account_id());
