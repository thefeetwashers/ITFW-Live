-- ITFW Live — Supabase migration 0038: BYO messaging provider connections
-- Run AFTER 0037.
--
-- WHY THIS MIGRATION EXISTS (founder request, Nov 29, 2026): companies,
-- firms, agencies, document preparers and other professionals connect
-- their OWN Twilio, SMSGate, TextBee, or WhatsApp account when they
-- register, so they can serve their own clients with their own accounts
-- — the same BYOK model as WholesalingOS (Slice 134) and the Florida
-- Property Compliance OS BYOK messaging built Nov 29, 2026.
--
-- WHY A NEW TABLE (not provider_settings, migration 0014):
-- provider_settings stores generic BYO key REFERENCES keyed to
-- professional_profiles. This table is messaging-specific and keyed to
-- the ACCOUNT (accounts.id), so a company / firm / agency can connect
-- even when it has no professional_profile row, and it stores the
-- AES-256-GCM encrypted credential BLOB itself (encrypted in server
-- code with MSG_ENCRYPTION_KEY, portal/src/lib/byoMessaging.ts) —
-- never a plaintext key, token, or password anywhere in this table.
-- The blob is opaque to the database: only the server decrypts it,
-- in memory, at send time. No client ever receives it.
--
-- PROVIDERS:
--   twilio   — SMS from the professional's own Twilio number.
--   smsgate  — SMS from the professional's own Android phone + SIM
--              (SMSGate app). No device linked = not configured.
--   textbee  — SMS from the professional's own TextBee device.
--              No device linked = not configured.
--   whatsapp — WhatsApp via the Meta WhatsApp Business Cloud API.
--              Business-initiated messages REQUIRE an approved Meta
--              template (template_name in config) — no template, no
--              send. The platform never sends free-form WhatsApp.
--
-- NO platform fallback: ITFW has no platform phone and no SMSGate
-- device linked. When a sender has no provider connected, sends
-- return "not configured" (honest 501), never a fake success.
-- Platform email stays AWS SES (src/lib/email.ts).
--
-- No seed rows. No real keys. No DOB, A-Number, SSN, or passport
-- number is stored here. config holds NON-SECRET values only
-- (device id, SIM slot, template name/language, sender number) —
-- never a key, token, or secret.

create table public.messaging_provider_connections (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  provider text not null
    check (provider in ('twilio', 'smsgate', 'textbee', 'whatsapp')),
  -- AES-256-GCM ciphertext (base64(iv || authTag || ciphertext)),
  -- produced by portal/src/lib/byoMessaging.ts encryptCredentials().
  -- Opaque here; never plaintext, never returned to the browser.
  enc_credentials text,
  -- Non-secret display label: the sender number / WhatsApp business
  -- number the messages come from. Never a key or secret.
  label text,
  -- Last 4 characters of the primary secret ONLY — the only key
  -- fragment ever shown in the UI or stored in plain text.
  key_last4 text check (key_last4 is null or char_length(key_last4) = 4),
  -- Non-secret config only: device id, SIM slot, template name and
  -- language, sender number. NEVER a key, token, or secret.
  config jsonb not null default '{}'::jsonb,
  status text not null default 'not_connected'
    check (status in ('connected', 'not_connected', 'test_pending')),
  test_status text not null default 'not_tested'
    check (test_status in ('not_tested', 'passed', 'failed', 'not_configured')),
  connected_at timestamptz,
  last_verified_at timestamptz,
  last_tested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, provider)
);
create index messaging_provider_connections_account_idx
  on public.messaging_provider_connections (account_id, provider);

comment on table public.messaging_provider_connections is
  'BYO messaging (0038): one row per account + provider (twilio / smsgate / textbee / whatsapp). enc_credentials holds AES-256-GCM ciphertext only — never a plaintext key. One company''s credentials are never visible to, or usable by, another company.';
comment on column public.messaging_provider_connections.enc_credentials is
  'AES-256-GCM encrypted credential blob (base64(iv || authTag || ciphertext)), encrypted in server code with MSG_ENCRYPTION_KEY. Decrypted in memory only, at send time. Never returned to the browser, never logged, never emailed.';

alter table public.messaging_provider_connections enable row level security;

-- Owner-only on every operation: an account reads/writes only its
-- own provider connections. RLS is the boundary between companies.
create policy messaging_provider_connections_select_own on public.messaging_provider_connections for select
  using (account_id = public.current_account_id());
create policy messaging_provider_connections_insert_own on public.messaging_provider_connections for insert
  with check (account_id = public.current_account_id());
create policy messaging_provider_connections_update_own on public.messaging_provider_connections for update
  using (account_id = public.current_account_id())
  with check (account_id = public.current_account_id());
create policy messaging_provider_connections_delete_own on public.messaging_provider_connections for delete
  using (account_id = public.current_account_id());

-- Founder/admin read (0006 pattern) — read only, never write.
create policy select_founder_admin_messaging_provider_connections on public.messaging_provider_connections for select
  using (public.current_account_role() in ('admin', 'founder'));

drop trigger if exists set_updated_at_messaging_provider_connections on public.messaging_provider_connections;
create trigger set_updated_at_messaging_provider_connections before update on public.messaging_provider_connections
  for each row execute function public.set_updated_at();
