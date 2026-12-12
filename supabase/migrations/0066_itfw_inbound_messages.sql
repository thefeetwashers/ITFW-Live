-- 0066 — inbound messaging log (BACK-OFFICE #5, Dec 12, 2026).
--
-- Outbound BYO messaging has existed since 0038 (each house sends
-- through its OWN Twilio / SMSGate / TextBee / WhatsApp). Until
-- today nothing could come BACK: no webhook landed a client's
-- reply in the case's Unified Thread. The route
-- POST /api/messaging/inbound/[provider]/[accountId] now does —
-- verified against the house's own credentials, matched to a
-- client account by phone, then to that client's open case with
-- this house.
--
-- This table is the log of EVERY verified inbound delivery —
-- including the ones that could not be placed. A reply from a
-- number with no account, or a client with no open case here, is
-- recorded (status says why) and NEVER guessed into a thread:
-- messages.sender_id is a real account or the message does not
-- exist. An inbound photo that matches a case becomes a documents
-- row only when the case has an open document request to suggest
-- (suggested_inbox_item_id); the preparer confirms the match
-- (POST /api/messaging/inbound/confirm) before the document is
-- linked to the request — the machine suggests, the human decides.
-- Media that could not be placed keeps its storage path in
-- detail, so nothing a client sent is silently lost.
--
-- Replay safety: (account_id, provider, provider_message_id) is
-- unique where a provider message id exists — a redelivered
-- webhook writes nothing twice.
--
-- FOUNDER-RUN (Sitting A): authored, not applied. Until it runs,
-- the inbound route still verifies and matches, lands TEXT replies
-- in the thread (messages needs no new table), and answers its
-- processing with logPending — the photo→request suggestion and
-- the confirm path wait for this table, and the route says so
-- instead of pretending the log exists.

create table public.inbound_messages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  provider text not null
    check (provider in ('twilio', 'smsgate', 'textbee', 'whatsapp')),
  provider_message_id text,
  from_phone text,
  to_phone text,
  body text,
  media_count integer not null default 0,
  matched_case_id uuid references public.cases(id) on delete set null,
  matched_client_id uuid references public.accounts(id) on delete set null,
  message_id uuid references public.messages(id) on delete set null,
  document_id uuid references public.documents(id) on delete set null,
  suggested_inbox_item_id uuid references public.inbox_items(id) on delete set null,
  suggestion_confirmed_at timestamptz,
  suggestion_confirmed_by uuid references public.accounts(id) on delete set null,
  status text not null
    check (status in (
      'delivered', 'delivered_with_photo', 'photo_unplaced',
      'unmatched_sender', 'unmatched_case', 'ambiguous_case',
      'media_failed')),
  detail text,
  created_at timestamptz not null default now()
);

create unique index inbound_messages_replay_idx
  on public.inbound_messages (account_id, provider, provider_message_id)
  where provider_message_id is not null;
create index inbound_messages_account_idx
  on public.inbound_messages (account_id, created_at desc);
create index inbound_messages_case_idx
  on public.inbound_messages (matched_case_id, created_at desc)
  where matched_case_id is not null;

comment on table public.inbound_messages is
  'Inbound BYO messaging log (migration 0066): every verified provider webhook delivery, placed or not. Unplaced replies are recorded with the reason — never guessed into a thread. suggested_inbox_item_id is a machine suggestion; a preparer confirms before the document links to the request.';
comment on column public.inbound_messages.status is
  'delivered | delivered_with_photo | photo_unplaced (photo stored, no open request to suggest) | unmatched_sender (no account owns the number) | unmatched_case (client has no open case with this house) | ambiguous_case (several open cases — landed on the most recent, flagged) | media_failed (text landed, photo download failed).';

-- --------------------------------------------------------------------------
-- RLS: the house reads its own inbound log; founder/admin read all
-- (frame oversight). Writes are service-role only (the webhook) —
-- no insert/update/delete policies for users.
-- --------------------------------------------------------------------------
alter table public.inbound_messages enable row level security;

create policy inbound_messages_select on public.inbound_messages for select
  using (
    account_id = public.current_account_id()
    or public.current_account_role() in ('admin', 'founder')
  );
