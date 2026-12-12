-- 0063 — Email opt-outs (the /unsubscribe store, Dec 12, 2026).
--
-- WHY THIS TABLE EXISTS: every nurture draft promises an
-- unsubscribe link, and the Marketing panel has carried a standing
-- pre-send blocker — "no nurture email may send until a real
-- /unsubscribe page with real opt-out storage exists." This table
-- is that storage. The public, no-login page at
-- immigration.niptei.com/app/unsubscribe (portal route
-- src/app/unsubscribe) records an address here through
-- POST /api/unsubscribe; the nurture drafting path
-- (src/lib/emailOptOut.ts + src/lib/leadNurture.ts) checks this
-- list before drafting and fails closed when the check itself
-- cannot run.
--
-- One row per address, ever (no-duplicate rule): email is citext
-- (case-insensitive, the preparer_leads precedent in 0010) with a
-- UNIQUE constraint — a second opt-out for the same address finds
-- the first row and reports "already recorded" instead of writing
-- a twin. `source` says how the opt-out arrived; `created_at` is
-- when. Nothing else is stored: no name, no lead id, no case —
-- an opt-out list is a suppression list, not a marketing asset.
--
-- Access runs ONLY through the service-role API. RLS is enabled
-- with NO policies, so anon and authenticated clients can neither
-- read nor write this table directly; the service role (which
-- bypasses RLS) is the only door, and the routes scope it.
--
-- NOT APPLIED by the build — founder runs migrations in the
-- Supabase SQL Editor, same gate as 0055 / 0057 / 0061 / 0062.
-- Until this runs, /api/unsubscribe answers an honest 503
-- (storage unavailable, nothing recorded) and the Marketing
-- panel's probe keeps the sending blocker up.

create table if not exists public.email_opt_outs (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  source text not null default 'unsubscribe_page'
    check (source in (
      'unsubscribe_page',
      'nurture_email_link',
      'reply_stop',
      'phone_request',
      'email_request'
    )),
  created_at timestamptz not null default now()
);

alter table public.email_opt_outs enable row level security;

-- No policies on purpose (see header): service-role API only.
