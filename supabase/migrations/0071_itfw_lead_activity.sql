-- 0071 — lead activity / contact history (BACK-OFFICE #3, Dec 12, 2026).
-- Numbering note: authored as 0064; renumbered to 0071 before it
-- landed because 0064 was taken by itfw_checkout_state_log while
-- this sweep was in flight. Nothing about the table changed.
--
-- preparer_leads (0010) records the lead, its quote, stage and
-- follow-up date — but nothing that HAPPENS to the lead: the calls
-- made, emails sent, texts, promises given. Arrival context was
-- stuffed into preparer_leads.notes at capture time because there
-- was nowhere else for it to live (see the /api/leads POST comments).
--
-- lead_activity is the append-only per-lead timeline: one row per
-- contact or system event, owned by the lead's preparer, written by
-- the app (service role) after it verifies the caller owns the lead,
-- and read back only by that preparer. Kind 'call' doubles as the
-- lead half of the back-office call log (#11) — a call logged on a
-- lead is a lead_activity row with kind = 'call'.
--
-- Append-only by design: RLS grants select + insert to the owning
-- preparer; there is NO update or delete policy — a contact history
-- that can be rewritten is not a history. The service role bypasses
-- RLS for the app's verified writes, as elsewhere.
--
-- FOUNDER-RUN (Sitting A): this file is authored, not applied. Until
-- it runs, /api/leads/activity answers honestly (empty history +
-- migrationPending, and POST refuses with 501) and the lead queue
-- says so on its face. Nothing in the app invents activity rows.

create table public.lead_activity (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.preparer_leads(id) on delete cascade,
  preparer_id uuid not null references public.accounts(id) on delete cascade,
  kind text not null
    check (kind in (
      'call', 'email', 'text', 'whatsapp', 'note',
      'stage_change', 'quote_sent', 'converted', 'reminder')),
  body text not null default '',
  created_by uuid references public.accounts(id) on delete set null,
  created_at timestamptz not null default now()
);

create index lead_activity_lead_idx
  on public.lead_activity (lead_id, created_at desc);
create index lead_activity_preparer_idx
  on public.lead_activity (preparer_id, created_at desc);

comment on table public.lead_activity is
  'Append-only per-lead contact history (migration 0071): calls, emails, texts, WhatsApp, notes and stage events for one preparer_leads row. Owned by the lead''s preparer; no update/delete — history is not rewritten.';
comment on column public.lead_activity.kind is
  'call | email | text | whatsapp | note | stage_change | quote_sent | converted | reminder. ''call'' rows are the lead call log (back-office #11).';
comment on column public.lead_activity.body is
  'What happened, in the preparer''s words (or the system event text for stage_change / converted rows). Never an SSN, A-Number or date of birth — the same rule as every other free-text field on a lead.';

-- --------------------------------------------------------------------------
-- RLS — the owning preparer reads and appends; nobody else. Mirrors
-- the preparer_leads policies in 0010 (current_account_id()).
-- --------------------------------------------------------------------------
alter table public.lead_activity enable row level security;

create policy lead_activity_select_own on public.lead_activity for select
  using (preparer_id = public.current_account_id());
create policy lead_activity_insert_own on public.lead_activity for insert
  with check (preparer_id = public.current_account_id());
-- No update / delete policies: append-only.
