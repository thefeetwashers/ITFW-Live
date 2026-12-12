-- 0065 — the books' second half: expenses + refund records
-- (BACK-OFFICE #4, Dec 12, 2026).
--
-- Until today the platform recorded money IN (invoices, written by
-- the Stripe webhook with service fees and USCIS fees always in
-- separate columns — lib/reporting.ts law) but had no expense side
-- at all and no refund recording: the invoice status enum carried
-- 'refunded' yet nothing ever wrote it, so a refund issued in the
-- Stripe Dashboard left the books claiming money the business no
-- longer has.
--
-- Two tables:
--
-- 1. expense_entries — the expense log. One row per real expense,
--    owned by a house (provider_id; NULL = the Main House / the
--    platform's own operation, matching how generic checkout
--    invoices carry provider_id NULL). Categories are the plain
--    Schedule-C-shaped buckets a small preparer business actually
--    has. Amounts are integer cents, always positive.
--
-- 2. refund_records — the refund ledger, written ONLY by the
--    Stripe webhook's charge.refunded handler (service role).
--    Stripe reports amount_refunded CUMULATIVELY on the charge, so
--    each row stores the DELTA this event added plus the cumulative
--    total after it: replays (same cumulative) write nothing, a
--    partial-then-rest sequence writes two honest rows, and the
--    tax view sums deltas. stripe_charge_id + cumulative is the
--    idempotency key. When the cumulative reaches the full charge
--    amount, the handler also flips the matched invoices row to
--    'refunded' (the status that existed since 0001, finally
--    written by something).
--
-- FOUNDER-RUN (Sitting A): authored, not applied. Until it runs,
-- the Books & Taxes API answers its expense/refund sections with
-- an honest migrationPending state and the webhook's refund
-- handler logs a warning instead of a row — the refund still
-- happened at Stripe; the books say plainly that they cannot see
-- it yet. Nothing invents an expense or a refund.

create table public.expense_entries (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references public.accounts(id) on delete cascade,
  category text not null
    check (category in (
      'stripe_fees', 'postage', 'software', 'office',
      'travel', 'education', 'filing_supplies', 'other')),
  description text not null,
  amount_cents integer not null check (amount_cents > 0),
  incurred_on date not null,
  created_by uuid references public.accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expense_entries_provider_idx
  on public.expense_entries (provider_id, incurred_on desc);

comment on table public.expense_entries is
  'Business expense log (migration 0065). provider_id NULL = Main House / platform operation, the same convention as generic checkout invoices. The revenue side lives in invoices; the two are never merged into one pile.';
comment on column public.expense_entries.category is
  'stripe_fees | postage | software | office | travel | education | filing_supplies | other — plain buckets shaped for a small preparer business tax summary.';

create table public.refund_records (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid references public.invoices(id) on delete set null,
  case_id uuid references public.cases(id) on delete set null,
  provider_id uuid references public.accounts(id) on delete set null,
  stripe_charge_id text not null,
  stripe_payment_intent_id text,
  stripe_invoice_id text,
  amount_refunded_cents integer not null check (amount_refunded_cents > 0),
  cumulative_refunded_cents integer not null check (cumulative_refunded_cents > 0),
  charge_amount_cents integer not null check (charge_amount_cents > 0),
  full_refund boolean not null default false,
  refunded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint refund_records_charge_cumulative_unique
    unique (stripe_charge_id, cumulative_refunded_cents)
);

create index refund_records_provider_idx
  on public.refund_records (provider_id, refunded_at desc);
create index refund_records_invoice_idx
  on public.refund_records (invoice_id) where invoice_id is not null;

comment on table public.refund_records is
  'Refund ledger (migration 0065), written only by the Stripe webhook charge.refunded handler. amount_refunded_cents is the DELTA this event added; cumulative_refunded_cents is the charge total after it. Sum deltas for the books; never edit a row.';
comment on column public.refund_records.full_refund is
  'True when the cumulative refund reached the full charge amount; the handler then also sets the matched invoices row to status refunded.';

-- --------------------------------------------------------------------------
-- RLS. Expenses: the owning house reads/writes its own rows;
-- founder/admin read every house (money oversight is an owner
-- surface — these are business books, not case contents). Refund
-- records: read by the owning house + founder/admin; writes are
-- service-role only (the webhook), so no insert/update/delete
-- policy exists for users.
-- --------------------------------------------------------------------------
alter table public.expense_entries enable row level security;
alter table public.refund_records enable row level security;

create policy expense_entries_select on public.expense_entries for select
  using (
    provider_id = public.current_account_id()
    or public.current_account_role() in ('admin', 'founder')
    or (provider_id is null and public.current_account_role() in ('admin', 'founder'))
  );
create policy expense_entries_insert on public.expense_entries for insert
  with check (
    provider_id = public.current_account_id()
    or (provider_id is null and public.current_account_role() in ('admin', 'founder'))
  );
create policy expense_entries_update on public.expense_entries for update
  using (
    provider_id = public.current_account_id()
    or (provider_id is null and public.current_account_role() in ('admin', 'founder'))
  )
  with check (
    provider_id = public.current_account_id()
    or (provider_id is null and public.current_account_role() in ('admin', 'founder'))
  );
create policy expense_entries_delete on public.expense_entries for delete
  using (
    provider_id = public.current_account_id()
    or (provider_id is null and public.current_account_role() in ('admin', 'founder'))
  );

create policy refund_records_select on public.refund_records for select
  using (
    provider_id = public.current_account_id()
    or public.current_account_role() in ('admin', 'founder')
  );
-- No insert/update/delete policies: append-only, webhook-written.
