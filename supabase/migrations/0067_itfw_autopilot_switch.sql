-- 0067 — the Missing-Document Autopilot's per-house switch
-- (BACK-OFFICE #6, Dec 12, 2026).
--
-- decideAutopilotSend() (portal/src/lib/missingDocAutopilot.ts)
-- has decided for a long time and NEVER sent — dry-run by design.
-- This table is the graduation: one row per house (account),
-- enabled defaulting to FALSE, and NO seed rows — the absence of
-- a row means OFF, so the safe state needs no data at all. A
-- house's founder/preparer flips their own switch
-- (POST /api/autopilot); the daily runner
-- (/api/cron/autopilot-reminders) sends ONLY for houses whose
-- row says enabled = true, ONLY the template logistics class the
-- decision function composes, ONLY through SES + the fail-closed
-- suppression list (email) or the house's own BYO provider
-- (sms/whatsapp), and logs every attempt in notification_logs
-- (stage_key autopilot_gentle / autopilot_firmer).
--
-- FOUNDER-RUN (Sitting A): authored, not applied. Until it runs,
-- the switch API answers settingsPending and every house reads
-- OFF — the autopilot keeps not sending, and the switch surface
-- says exactly why.

create table public.autopilot_settings (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  enabled boolean not null default false,
  updated_by uuid references public.accounts(id) on delete set null,
  updated_at timestamptz not null default now()
);

comment on table public.autopilot_settings is
  'Per-house Missing-Document Autopilot switch (migration 0067). No row = OFF. enabled=true lets the daily runner send the autopilot''s template reminders for that house''s cases only — never judgment content, never when the client opted out.';

-- --------------------------------------------------------------------------
-- RLS: a house reads/writes its own switch; founder/admin read
-- every switch (owner oversight of who turned automation on).
-- --------------------------------------------------------------------------
alter table public.autopilot_settings enable row level security;

create policy autopilot_settings_select on public.autopilot_settings for select
  using (
    account_id = public.current_account_id()
    or public.current_account_role() in ('admin', 'founder')
  );
create policy autopilot_settings_insert on public.autopilot_settings for insert
  with check (account_id = public.current_account_id());
create policy autopilot_settings_update on public.autopilot_settings for update
  using (account_id = public.current_account_id())
  with check (account_id = public.current_account_id());
