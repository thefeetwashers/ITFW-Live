-- 0065 — Privacy requests (the client's own door, Dec 12, 2026).
--
-- WHY THIS TABLE EXISTS: a client of this platform holds sensitive
-- immigration records here, and "your file is yours" is only real
-- if the client has a door of their own to knock on. This table is
-- the store behind that door (portal page src/app/portal/privacy):
-- a signed-in CLIENT may ask for (a) a copy of their file or
-- (b) deletion of their account and file. The request lands in the
-- founder's Owner-view queue (src/lib/privacyRequests.ts) and is
-- decided BY A HUMAN — nothing in this schema, and nothing in the
-- code that reads it, deletes anything. A decision records what
-- was answered: for a copy, that it was provided (fulfilment rides
-- the client's own Keep-Your-Copy vault downloads); for a
-- deletion, what was deleted AND what had to be kept, and why —
-- some records must be kept by law (payment and tax records,
-- signed agreements), and the response_note is where that is said
-- plainly to the client. The decide path REFUSES a decision with
-- no response note.
--
-- One row per request. A client may ask again (a second request is
-- a new row — each request is decided on its own), so there is no
-- unique constraint here; the queue shows the full history.
--
-- Access runs ONLY through the service-role API. RLS is enabled
-- with NO policies, so anon and authenticated clients can neither
-- read nor write this table directly; the service role (which
-- bypasses RLS) is the only door, and the routes scope it: a
-- client reads and writes ONLY their own rows (account_id = the
-- verified caller), the queue is owner-gated.
--
-- NOT APPLIED by the build — founder runs migrations in the
-- Supabase SQL Editor (Sitting A), same gate as 0061 / 0062 /
-- 0063. Until this runs, the privacy door renders and explains,
-- and its API answers an honest 503: the request could NOT be
-- recorded — it never pretends a request was saved.

create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  request_type text not null
    check (request_type in ('copy', 'deletion')),
  note text,
  status text not null default 'received'
    check (status in ('received', 'answered')),
  response_note text,
  decided_by uuid references public.accounts(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists privacy_requests_account_idx
  on public.privacy_requests (account_id, created_at desc);
create index if not exists privacy_requests_status_idx
  on public.privacy_requests (status, created_at desc);

alter table public.privacy_requests enable row level security;

-- No policies on purpose (see header): service-role API only.
