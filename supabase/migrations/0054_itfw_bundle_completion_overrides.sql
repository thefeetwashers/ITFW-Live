-- ============================================================================
-- ITFW Live — Supabase Migration 0054: bundle completion overrides
-- Run AFTER 0001–0053, in order.
-- Do NOT run live until the founder / browser task says so. If any
-- statement errors, STOP and report the error verbatim.
--
-- WHAT THIS IS (Stream 4, Addition A — Bundle Completion Check,
-- founder Dec 3, 2026 ~4:27 PM — portal/docs/
-- tier-bundle-clarification-2026-12-03.md):
--
--   The bundle completion check marks a case ready for filing only
--   when EVERY item in the selected bundle is complete (computed live
--   from packet_audit_items + invoices — no stored readiness flag).
--   A preparer may override that with a RECORDED note + reason —
--   never silently. This table is the record.
--
--   public.bundle_completion_overrides — one row per override:
--
--     * case_id — the case the override applies to.
--     * bundle_id — the cheatsheet bundle id (e.g. "family-adjustment").
--     * reason — WHY the case is being marked ready despite incomplete
--       items (required, plain language).
--     * note — optional extra context from the preparer.
--     * overridden_by — accounts.id of the preparer/admin who recorded it.
--     * revoked_at / revoked_by — an override can be withdrawn; the row
--       stays as the record. Only the latest non-revoked row counts.
--
-- RLS: preparers/attorneys/nonprofits see overrides only for cases
-- assigned to them; clients see overrides on their own cases;
-- admin/founder see all. INSERT is preparer/admin only — a client
-- can never override their own case ready. (The API route enforces
-- the same rules server-side; RLS is the second gate.)
-- ============================================================================

create table if not exists public.bundle_completion_overrides (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  bundle_id text not null,
  reason text not null check (char_length(trim(reason)) > 0),
  note text,
  overridden_by uuid not null references public.accounts (id),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references public.accounts (id)
);

create index if not exists bundle_completion_overrides_case_idx
  on public.bundle_completion_overrides (case_id, created_at desc);

alter table public.bundle_completion_overrides enable row level security;

-- Read: the case's client, its assigned provider, admin/founder.
drop policy if exists bundle_completion_overrides_read on public.bundle_completion_overrides;
create policy bundle_completion_overrides_read
  on public.bundle_completion_overrides for select
  using (
    exists (
      select 1 from public.cases c
      where c.id = bundle_completion_overrides.case_id
        and (
          c.client_id = auth.uid()
          or c.assigned_provider_id = auth.uid()
          or exists (
            select 1 from public.accounts a
            where a.id = auth.uid() and a.role in ('admin', 'founder')
          )
        )
    )
  );

-- Insert: assigned provider or admin/founder only (never the client).
drop policy if exists bundle_completion_overrides_insert on public.bundle_completion_overrides;
create policy bundle_completion_overrides_insert
  on public.bundle_completion_overrides for insert
  with check (
    overridden_by = auth.uid()
    and exists (
      select 1 from public.cases c
      where c.id = bundle_completion_overrides.case_id
        and (
          c.assigned_provider_id = auth.uid()
          or exists (
            select 1 from public.accounts a
            where a.id = auth.uid() and a.role in ('admin', 'founder')
          )
        )
    )
  );

-- Update (revoke only): same writers as insert.
drop policy if exists bundle_completion_overrides_update on public.bundle_completion_overrides;
create policy bundle_completion_overrides_update
  on public.bundle_completion_overrides for update
  using (
    exists (
      select 1 from public.cases c
      where c.id = bundle_completion_overrides.case_id
        and (
          c.assigned_provider_id = auth.uid()
          or exists (
            select 1 from public.accounts a
            where a.id = auth.uid() and a.role in ('admin', 'founder')
          )
        )
    )
  );
