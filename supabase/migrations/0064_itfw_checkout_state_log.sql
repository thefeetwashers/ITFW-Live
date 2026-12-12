-- 0064 — Checkout state log (Dec 12, 2026, Final Sweep B item 1).
--
-- The state geo-gate (portal/src/lib/stateGate.ts) decides, for
-- every paid PREPARER-service checkout, from the client's OWN
-- stated state: Tier 3 refuses, Tier 2 proceeds with the rider
-- notice, Tier 1 / unresearched proceed. The decision itself
-- needs no storage — it rides the Checkout Session metadata
-- (client_state / geo_tier / state_rider_status). This table is
-- the LOG the founder reads: one row per preparer-service
-- checkout decision (proceed or refused), so the Owner
-- state-coverage report (/api/owner-panels) can show real
-- traffic by state against the research tier map and the map
-- completes itself — above all, which UNRESEARCHED states real
-- clients are arriving from.
--
-- The checkout lib writes best-effort with the service role:
-- if this migration has not run, the insert fails, the error is
-- swallowed, and the gate still decides exactly as before (the
-- same degrade-honestly pattern as 0063's opt-out storage). The
-- Owner report probes this table and says plainly when logging
-- has not started.
--
-- Contents discipline: state code + tier + service class +
-- outcome + the locked Price keys + the caller's account/case
-- ids when the checkout carried them. No names, no emails, no
-- addresses, no amounts — the coverage report is counts only.
--
-- RLS on with NO policies: service-role access only (the 0063
-- pattern). Nothing client-facing reads this table directly.

create table if not exists public.checkout_state_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  client_state text not null,
  geo_tier text not null,
  service_class text not null default 'preparer',
  outcome text not null,
  price_keys text,
  source text,
  account_id uuid,
  case_id uuid
);

alter table public.checkout_state_log enable row level security;
