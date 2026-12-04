-- ============================================================================
-- ITFW Live — Supabase migration 0058: booking calendar-event record
-- (Dec 4, 2026, prof-missing-pieces build)
-- Schema only — do NOT run live until the founder / browser task says so.
-- No seed rows, no keys, no passwords.
--
-- WHAT THIS ADDS (only what is genuinely missing):
--   google_event_id + calendar_event_created_at on
--   public.preparer_appointments (0012 + decision columns 0017).
--   PATCH /api/bookings now creates a real Google Calendar event when
--   the professional accepts / proposes with a concrete date and time
--   AND their Google Calendar is connected (lib/googleCalendar.ts).
--   The event id is the proof the event exists and the handle the
--   professional needs to find, change, or cancel it in Google
--   Calendar. Until this migration runs, PATCH still creates the
--   event and returns its id + Meet link in the response, but cannot
--   record it on the row — it says so honestly in the response
--   (calendar.notRecorded names 0058) instead of claiming the event
--   was recorded. No event is ever invented: with no event id on the
--   row and none in the response, no event exists.
-- ============================================================================

alter table public.preparer_appointments
  add column if not exists google_event_id text,
  add column if not exists calendar_event_created_at timestamptz;
