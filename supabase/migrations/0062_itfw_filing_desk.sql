-- 0062 — Filing Desk cases (Part 7, Dec 11, 2026).
--
-- The Filing Desk is a paid service TO attorneys and DOJ-accredited
-- representatives: the attorney sends a case (their own client
-- REFERENCE, the form codes, notes, and the documents already
-- uploaded on their platform case), the Desk completes the forms
-- clerically at the locked $250 PER FORM under the attorney's
-- direction, and the status flows Received → In preparation →
-- Ready / Returned to attorney. The attorney's clients remain the
-- attorney's (Two-House Law): a Desk case stores NO client account
-- and NO client money — fee_cents is the ATTORNEY's fee, computed
-- server-side at $250 × forms.
--
-- Access runs through the service-role API (/api/filing-desk),
-- which scopes every read: the sending attorney sees only their
-- own Desk cases; the queue side is the founder/admin (all) plus
-- the preparer a case is assigned to (theirs only). The RLS
-- policies below mirror that scoping for any direct client access.
--
-- NOT APPLIED by the build — founder runs migrations in the
-- Supabase SQL Editor, same gate as 0055 / 0057 / 0061.

create table if not exists public.filing_desk_cases (
  id uuid primary key default gen_random_uuid(),
  attorney_id uuid not null references public.accounts(id) on delete cascade,
  client_reference text not null,
  source_case_id uuid references public.cases(id) on delete set null,
  forms text[] not null default '{}',
  notes text,
  document_ids uuid[] not null default '{}',
  status text not null default 'received'
    check (status in ('received', 'in_preparation', 'ready', 'returned')),
  fee_cents integer not null check (fee_cents >= 0),
  fee_status text not null default 'unpaid'
    check (fee_status in ('unpaid', 'paid')),
  assigned_to uuid references public.accounts(id) on delete set null,
  -- No duplicates (founder rule, Dec 11, 2026): the sending form
  -- generates one submission key per send; a double-tap or retry
  -- carries the same key and the unique index below makes the
  -- second write impossible — the API returns the first case.
  submission_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists filing_desk_cases_attorney_idx
  on public.filing_desk_cases (attorney_id, created_at desc);
create index if not exists filing_desk_cases_queue_idx
  on public.filing_desk_cases (status, created_at);
create index if not exists filing_desk_cases_assignee_idx
  on public.filing_desk_cases (assigned_to) where assigned_to is not null;
create unique index if not exists filing_desk_cases_submission_key_idx
  on public.filing_desk_cases (attorney_id, submission_key)
  where submission_key is not null;

alter table public.filing_desk_cases enable row level security;

create policy filing_desk_cases_select_attorney on public.filing_desk_cases for select
  using (attorney_id = public.current_account_id());
create policy filing_desk_cases_insert_attorney on public.filing_desk_cases for insert
  with check (attorney_id = public.current_account_id());
create policy filing_desk_cases_select_assignee on public.filing_desk_cases for select
  using (assigned_to = public.current_account_id());
