-- ============================================================================
-- ITFW Live — Supabase migration 0041: login_codes purpose
-- (password reset codes share the login_codes table)
-- Run AFTER 0001–0040, in order.
-- Do NOT run live until the founder / browser task says so. If any
-- statement errors, STOP and report the error verbatim.
--
-- WHAT THIS IS (see portal/src/lib/loginCodes.ts + /api/auth/login +
-- /api/auth/verify-code + /api/auth/forgot-password +
-- /api/auth/reset-password + /api/auth/change-password):
--   The forgot-password flow reuses the PROVEN login_codes mechanism
--   (6-digit code, SHA-256 hash only, 10-minute expiry, one use,
--   3 wrong codes lock 15 minutes, SES email) instead of Supabase
--   recovery links — see portal/docs/founder-routing-passwords-
--   2026-12-03.md for why the recovery-link path was not used (no
--   cause for the Dec 3 instant otp_expired could be established from
--   code, and the portal has no recovery-token handling at all).
--
--   One column: purpose ('login' | 'password_reset'). A code is
--   single-purpose — a reset code can never be spent as a login code
--   and vice versa — because both API paths filter by purpose.
--   Existing rows default to 'login', so the login flow is unchanged.
--
-- RLS: unchanged (enabled, no policies — service-role only, see 0020).
-- No seed rows, no keys, no passwords, no plaintext codes.
-- ============================================================================

alter table public.login_codes
  add column if not exists purpose text not null default 'login'
    check (purpose in ('login', 'password_reset'));

create index if not exists login_codes_account_purpose_idx
  on public.login_codes (account_id, purpose, created_at desc);

comment on column public.login_codes.purpose is
  'What the code is for: login (second factor) or password_reset (forgot-password flow). Single-purpose — a code of one purpose can never be spent as the other.';

-- ============================================================================
-- END OF 0041. After running, the forgot-password + change-password
-- flows can work live (env vars + AWS SES must also be connected).
-- Until 0041 has run, /api/auth/forgot-password and
-- /api/auth/reset-password answer 500 and say so honestly.
-- ============================================================================
