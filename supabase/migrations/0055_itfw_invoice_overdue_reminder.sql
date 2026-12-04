-- 0055 — 48-hour overdue reminder stamp (Dec 3, 2026 — professional
-- dashboards).
--
-- FILE ONLY — do NOT apply live from the VM. Migrations run via the
-- Supabase SQL Editor browser route with founder approval.
--
-- One column on the REAL invoices table (migration 0001). The
-- overdue reminder route (POST /api/reminders + GET cron sweep)
-- sends at most one reminder email per invoice every 48 hours; the
-- last-sent time lives here. Until this migration runs live, the
-- route returns 501 naming 0055 and sends nothing (the established
-- honest-fail pattern).
--
-- No new table, no RLS change (the column inherits invoices RLS),
-- no backfill (NULL = never sent, which is true for every existing
-- invoice).
alter table public.invoices
  add column if not exists last_overdue_reminder_at timestamptz;

comment on column public.invoices.last_overdue_reminder_at is
  'Last time a 48-hour overdue reminder email was sent for this invoice (POST /api/reminders manual trigger and GET cron sweep). At most one reminder per 48 hours per invoice; NULL means never sent.';
