-- 0069 — the case call log (BACK-OFFICE #11, Dec 12, 2026).
--
-- "Log a call in two taps: time, who, outcome." Calls on a LEAD
-- already live in lead_activity (migration 0064, kind='call').
-- This is the case side: one append-only row per call, written by
-- the office (the assigned provider side), readable by the case's
-- participants so the log sits on the case history beside the
-- messages — the client sees the calls logged about their own
-- case, like they see the thread.
--
-- Click-to-call stays tel: links (connect-don't-build): nothing
-- here dials, records, or transcribes. who_label is the office's
-- own words for who was called ("Client", "USCIS", a name) — the
-- outcome is a short note. No call content is stored.
--
-- FOUNDER-RUN (Sitting A): authored, not applied. Until it runs,
-- the call-log API answers migrationPending and the workspace
-- section says so — nothing pretends a call was saved.

create table public.case_call_log (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  logged_by uuid not null references public.accounts(id) on delete cascade,
  called_at timestamptz not null default now(),
  who_label text not null,
  outcome text not null,
  created_at timestamptz not null default now()
);

create index case_call_log_case_idx
  on public.case_call_log (case_id, called_at desc);

comment on table public.case_call_log is
  'Case call log (migration 0069): time, who, outcome — two taps from the case workspace. Append-only. Lead calls live in lead_activity (0064). No dialing, no recording: click-to-call stays tel: links.';

-- --------------------------------------------------------------------------
-- RLS: participants read (the client sees the log about their own
-- case); the provider side writes (assigned provider, or the
-- client themselves noting a call — logged_by is always the
-- caller). Append-only: no update/delete policies.
-- --------------------------------------------------------------------------
alter table public.case_call_log enable row level security;

create policy case_call_log_select on public.case_call_log for select
  using (public.is_case_participant(case_id));
create policy case_call_log_insert on public.case_call_log for insert
  with check (
    public.is_case_participant(case_id)
    and logged_by = public.current_account_id()
  );
