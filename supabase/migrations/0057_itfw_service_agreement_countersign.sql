-- ============================================================================
-- ITFW Live — Supabase migration 0057: service-agreement countersign
-- (Dec 4, 2026, prof-missing-pieces build)
-- Schema only — do NOT run live until the founder / browser task says so.
-- No seed rows, no keys, no passwords.
--
-- WHAT THIS ADDS (only what is genuinely missing):
--   Countersign columns on public.signatures (0001) for the Service
--   Agreement (form_code 'service_agreement' — see
--   portal/src/lib/serviceAgreement.ts SERVICE_AGREEMENT_FORM_CODE).
--   Today the signed copy says "PENDING — the preparer countersigns
--   later in their dashboard" but nothing can record that countersign:
--   PATCH /api/service-agreement has nowhere to write it. These three
--   columns are the record: who countersigned, when, and their name
--   as typed. The client signature is never touched — countersigning
--   only fills the office-representative line, and only while
--   countersigned_at IS NULL (the route guards re-countersigning with
--   a 409; a countersigned agreement is never countersigned again).
--
--   Students NEVER countersign (enforced in the route, not only in
--   the UI): only the case's assigned preparer/attorney/nonprofit or
--   an admin may countersign, and only after the client has signed
--   (signed_at IS NOT NULL). Until this migration runs, PATCH returns
--   501 naming 0057 and nothing is recorded — the same honest pattern
--   migration 0047 uses for the vault category.
-- ============================================================================

alter table public.signatures
  add column if not exists countersigned_by uuid references public.accounts(id),
  add column if not exists countersigned_at timestamptz,
  add column if not exists countersigner_full_name text;
