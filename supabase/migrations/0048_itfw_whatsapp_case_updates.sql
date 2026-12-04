-- 0048 — WhatsApp case updates: explicit per-case opt-in (Dec 3, 2026).
--
-- A client opts in EXPLICITLY to case updates on WhatsApp, per case,
-- in their preferred language. The opt-in is recorded here and is
-- revocable at any time (status -> 'revoked', revoked_at set). The
-- dispatcher (src/lib/whatsappCaseUpdates.ts) sends ONLY when an
-- active consent row exists for (account, case) AND the client's
-- notification_preference allows text ('sms' | 'all'). No consent
-- row, no WhatsApp — the update falls back to SMS/email honestly,
-- never silently, and a revoked consent stops WhatsApp immediately.
--
-- One row per (account, case). The phone is stored E.164 (the
-- WhatsApp number the client gave, or their accounts.phone).
-- No message bodies, no receipt numbers, no A-Numbers, no SSN are
-- ever stored here — only the consent itself.
create table if not exists public.whatsapp_update_consents (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  case_id uuid not null references public.cases(id) on delete cascade,
  phone_e164 text not null,
  language preferred_language not null default 'en',
  status text not null default 'active'
    check (status in ('active', 'revoked')),
  source text not null default 'client_portal'
    check (source in ('client_portal', 'preparer', 'intake', 'admin')),
  consented_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_update_consents_one_per_case
    unique (account_id, case_id),
  constraint whatsapp_update_consents_revoked_at_consistency check (
    (status = 'revoked' and revoked_at is not null)
    or (status <> 'revoked' and revoked_at is null)
  )
);

create index if not exists whatsapp_update_consents_account_idx
  on public.whatsapp_update_consents (account_id, status);
create index if not exists whatsapp_update_consents_case_idx
  on public.whatsapp_update_consents (case_id, status);

alter table public.whatsapp_update_consents enable row level security;

-- The client owns their own consent rows (read / insert / update).
drop policy if exists whatsapp_update_consents_select_own
  on public.whatsapp_update_consents;
create policy whatsapp_update_consents_select_own
  on public.whatsapp_update_consents for select
  using (account_id = public.current_account_id());

drop policy if exists whatsapp_update_consents_insert_own
  on public.whatsapp_update_consents;
create policy whatsapp_update_consents_insert_own
  on public.whatsapp_update_consents for insert
  with check (account_id = public.current_account_id());

drop policy if exists whatsapp_update_consents_update_own
  on public.whatsapp_update_consents;
create policy whatsapp_update_consents_update_own
  on public.whatsapp_update_consents for update
  using (account_id = public.current_account_id())
  with check (account_id = public.current_account_id());

-- Founder / admin read (0003 section 7a pattern).
drop policy if exists select_founder_admin_whatsapp_update_consents
  on public.whatsapp_update_consents;
create policy select_founder_admin_whatsapp_update_consents
  on public.whatsapp_update_consents for select
  using (public.current_account_role() in ('admin', 'founder'));

-- updated_at trigger (existing set_updated_at() from 0003).
drop trigger if exists set_updated_at_whatsapp_update_consents
  on public.whatsapp_update_consents;
create trigger set_updated_at_whatsapp_update_consents
  before update on public.whatsapp_update_consents
  for each row execute function public.set_updated_at();
