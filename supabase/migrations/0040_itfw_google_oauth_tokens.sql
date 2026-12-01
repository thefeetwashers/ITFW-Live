-- 0040 Google OAuth tokens — Dec 1, 2026.
--
-- Google Calendar / Drive / Gmail are now REAL (portal/src/lib/
-- googleOAuth.ts): a professional connects their OWN Google account
-- with one OAuth consent, and the portal stores the tokens
-- ENCRYPTED, never plaintext, never logged, never returned to the
-- browser. The encryption is AES-256-GCM under the server-only
-- MSG_ENCRYPTION_KEY — the same format as
-- messaging_provider_connections.enc_credentials (migration 0038).
-- A missing or rotated MSG_ENCRYPTION_KEY orphans every stored
-- token (each professional must reconnect) — never a silent
-- plaintext fallback.
--
-- google_connections stays one row per (account_id, product) with
-- status + scopes + google_account_email. The encrypted token blob
-- is stored on EACH product row created by the same OAuth exchange
-- (one Google account grants all three product scopes at once).
-- Disconnect deletes all three rows and revokes the token at
-- Google. A row is only ever 'connected' after a real Google OAuth
-- code exchange succeeds.
--
-- appointments.google_event_id: the Google Calendar event id created
-- for a confirmed appointment (POST /api/business-tools/calendar).
-- Set once; a second sync returns the stored id instead of creating
-- a duplicate event.
--
-- documents.drive_file_id / drive_file_link: the Google Drive file
-- created from a vault document (POST /api/google-connections/drive).
-- Set once; a second upload returns the stored file instead of
-- uploading a duplicate.

alter table public.google_connections
  add column if not exists enc_tokens text;
comment on column public.google_connections.enc_tokens is
  'AES-256-GCM blob (MSG_ENCRYPTION_KEY) holding { refresh_token, access_token, access_token_expires_at, scope, token_type } for the professional''s own Google account. Never plaintext. Written only after a real Google OAuth code exchange succeeds; orphans on key rotation.';

alter table public.appointments
  add column if not exists google_event_id text;
comment on column public.appointments.google_event_id is
  'Google Calendar event id created for this appointment (POST /api/business-tools/calendar). Set once; a second sync returns this id instead of creating a duplicate event.';

alter table public.documents
  add column if not exists drive_file_id text;
comment on column public.documents.drive_file_id is
  'Google Drive file id created from this vault document (POST /api/google-connections/drive). Set once; a second upload returns this file instead of uploading a duplicate.';

alter table public.documents
  add column if not exists drive_file_link text;
comment on column public.documents.drive_file_link is
  'Google Drive web link for drive_file_id (view only — sharing is never changed by the portal).';
