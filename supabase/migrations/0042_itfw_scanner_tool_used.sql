-- ============================================================================
-- ITFW Live — Supabase migration 0042: allow 'scanner' as a
-- preparer_leads.tool_used value
-- Run AFTER 0001–0041, in order.
-- Do NOT run live until the founder / browser task says so. If any
-- statement errors, STOP and report the error verbatim.
--
-- WHAT THIS IS (see portal/src/lib/freeTools.ts EXTRA_TOOL_USED_IDS
-- + portal/src/components/scanner/Scanner.tsx + portal/docs/
-- founder-routing-uscis-scanner-2026-12-03.md):
--   The public scanner (/scanner, Dec 3, 2026) posts leads with
--   toolUsed "scanner". The code accepts it (freeTools.ts +
--   leadScoring.ts), but migration 0033's CHECK on
--   preparer_leads.tool_used lists only the five hub ids, so a live
--   lead with toolUsed "scanner" would fail the CHECK (23514) and
--   POST /api/leads would 500 — the route's missing-migration
--   fallback only catches missing-column errors (42P01/42703), not
--   CHECK violations. This migration widens the CHECK to include
--   'scanner'. Until 0042 has run, scanner leads save with
--   tool_used null (the tool id is still recorded in the notes).
--
--   The 0033 CHECK is an inline (auto-named) column constraint, so
--   this file drops whatever CHECK constraint mentions tool_used
--   (looked up in pg_constraint — no hardcoded auto-generated name)
--   and re-adds it as a NAMED constraint with 'scanner' included.
--   Idempotent: safe to re-run (the DO block finds nothing the
--   second time; the ADD CONSTRAINT is guarded by a name check).
--
-- RLS: unchanged. No seed rows, no keys, no passwords.
-- No DOB, A-Number, SSN, passport number, income figure, or
-- priority date is stored here.
-- ============================================================================

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.preparer_leads'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%tool_used%'
  loop
    execute format('alter table public.preparer_leads drop constraint %I', c.conname);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.preparer_leads'::regclass
      and conname = 'preparer_leads_tool_used_check'
  ) then
    alter table public.preparer_leads
      add constraint preparer_leads_tool_used_check
        check (tool_used in (
          'packet_health_check',
          'fee_calculator',
          'interview_question',
          'sponsor_income',
          'visa_bulletin',
          'scanner'
        ));
  end if;
end $$;

comment on column public.preparer_leads.tool_used is
  'Which free tool the lead used before leaving their details (src/lib/freeTools.ts FREE_TOOLS + EXTRA_TOOL_USED_IDS). Null = did not come from a free tool, or not recorded. Records only what the lead did on our own pages — never anything about people searching online.';

-- ============================================================================
-- END OF 0042. After running, scanner leads save with
-- tool_used = 'scanner'. Run BEFORE the Scanner.tsx toolUsed flip
-- is deployed (the flip is already in the code in this same push,
-- so run 0041 + 0042 live before or with the deploy).
-- ============================================================================
