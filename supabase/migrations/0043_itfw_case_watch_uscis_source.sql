-- 0043: case_watch USCIS source label — Dec 3, 2026 (USCIS sandbox build).
--
-- The plan (portal/docs/uscis-live-status-plan-2026-12-03.md §5 step 3)
-- prefers real columns over a jsonb note: the source label must survive
-- any UI rewrite. case_watch already holds receipt_number +
-- uscis_status + uscis_status_at + milestones (migration 0001); this
-- adds WHERE the status came from and WHEN it was checked.
--
-- uscis_status_source:
--   'manual'           — a status the professional typed in (default;
--                        every row written before this migration).
--   'uscis_sandbox'    — checked against the USCIS Sandbox API
--                        (MOCK data — never presented as a live lookup).
--   'uscis_production' — checked against the USCIS Production API
--                        (only after production access is granted).
-- uscis_checked_at: when the check ran (null for manual entries).
--
-- RUN ORDER: run AFTER the deploy that carries the hardened
-- POST /api/case-status (the route retries without these columns if
-- they are not there yet, so the order is not fatal — but run it
-- promptly, or sandbox-checked statuses save without their label).
-- This file is NOT run by the build agent. Run it once in the
-- Supabase SQL Editor (project Immigration) and verify with:
--   select column_name, data_type from information_schema.columns
--   where table_name = 'case_watch'
--   and column_name in ('uscis_status_source', 'uscis_checked_at');

alter table public.case_watch
  add column if not exists uscis_status_source text not null default 'manual'
    check (uscis_status_source in ('manual', 'uscis_sandbox', 'uscis_production')),
  add column if not exists uscis_checked_at timestamptz;

comment on column public.case_watch.uscis_status_source is
  'Where uscis_status came from: manual (typed in), uscis_sandbox (USCIS Sandbox API — mock data, never a live lookup), uscis_production (USCIS Production API).';
comment on column public.case_watch.uscis_checked_at is
  'When the USCIS check ran. Null for manual entries.';
