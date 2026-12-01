# Real-case wiring, role-dashboard fix — build report (Dec 1, 2026)

The live dummy-case test (Dec 1, 2026, 2:20–3:04 AM EST) proved the
client side of real-case wiring: /portal shows the client's real case
(stage, next step, honest "no readiness score yet"), and a second
client correctly sees nothing. It also found a real gap on the
professional side: **a preparer assigned to a real case does NOT see
it on /preparer-dashboard**. That page (70 lines) never called
GET /api/my-cases and mounted no AssignedCasesSection — it showed
only labelled example data. Preparers land on /preparer-dashboard
after login (loginCodes.ts, googleAuth.ts), so they never saw their
assigned cases. The same audit found the same gap on the attorney
and DOJ landing dashboards and on the client dashboard.

## What changed

### AssignedCasesSection (shared component, edited)
- `portal/src/components/comms/AssignedCasesSection.tsx` — new
  optional `title` prop (default "Your assigned cases";
  client-dashboard passes "Your cases") and a client-specific empty
  state: "No cases on file yet. Nothing has been filed with USCIS and
  no case status exists — because there is no case yet." (the /portal
  wording — the professional "matched to you" wording would be wrong
  for a client). Law-student empty state unchanged.

### /preparer-dashboard (the gap)
- `portal/src/app/preparer-dashboard/page.tsx` — mounts
  `<AssignedCasesSection />` between the cheatsheet and the example
  PreparerDashboard component, so real assigned cases come first.
  Live banner corrected: it used to say "Example rows below are
  still labelled example until live case data is wired in" — now
  "Supabase is connected. Your assigned cases below are real, from
  the database. The other sections on this page are still labelled
  examples until they are wired — nothing there is a live approval,
  charge, or filing." The `!live` ("Supabase is not connected")
  banner stays — it only renders when env vars are unset, which is
  honest in that case. The PreparerDashboard component itself still
  shows its example rows, still labelled example.

### /attorney-dashboard
- `portal/src/app/attorney-dashboard/page.tsx` — the "Your case
  pipeline" section's Empty block (which claimed "there is no
  attorney case-list API yet") is replaced by
  `<AssignedCasesSection />`. Header comment corrected: the pipeline
  is real via GET /api/my-cases. G-28 and supervision sections
  untouched (still honest empty states).

### /doj-dashboard
- `portal/src/app/doj-dashboard/page.tsx` — same fix in the "Your
  case pipeline" section (the "no nonprofit case-list API yet" copy
  is gone), `<AssignedCasesSection />` mounted. I-912 queue, EOIR
  tracker and accreditation sections untouched.

### /client-dashboard
- `portal/src/app/client-dashboard/page.tsx` — the "Your cases"
  section now mounts `<AssignedCasesSection title="Your cases" />`
  above the /today and /portal links, so a client sees their own
  cases here too (scoped server-side to their own account) or the
  honest empty state. Header comment corrected (the case-list API
  exists now).

### Audit notes (checked, NOT changed)
- **student-dashboard**: already wired — fetches its own real API
  GET /api/student/cases (case_student_assignments). Untouched.
- **teacher-dashboard**: confirms students, never cases. Untouched.
- **/portal, /back-office, /company-back-office,
  /legal-back-office**: already mount the real section / fetch
  /api/my-cases. Untouched.

## Migration

**None.** No schema change; GET /api/my-cases is unchanged.

## Verification (fake credentials only; no real case created)

- `npx tsc --noEmit` — exit 0.
- `npm run build` — exit 0.
- `portal/scripts/smoke-real-cases.ts` — **75/75** (was 55; +20 new
  checks in §5b: all four dashboards mount AssignedCasesSection,
  preparer banner says assigned cases are real, "no case-list API
  yet" copy is gone from attorney / DOJ / client dashboards, the
  client empty state and title prop exist, student dashboard keeps
  its own /api/student/cases wiring, /portal + the three back
  offices unchanged).
- Regressions: `smoke-stripe-connect` **49/49**,
  `smoke-byo-messaging` **46/46**, `smoke-fullstack-sweep` **28/28**,
  `smoke-diy-flow` **201/201**.

## How to verify live (parent's steps)

1. Push to GitHub main; Vercel redeploys `immigration-niptei`.
   No migration to run.
2. Re-run the dummy-case test: create a test case in Supabase
   assigned to a dummy preparer (or pay the $25 through the real
   intake flow — founder's choice), then:
   - Log in as the assigned dummy preparer → /preparer-dashboard
     lists the real case; /back-office shows it too.
   - Unassign the case (assigned_provider_id NULL) → both pages
     show the honest empty state.
   - Log in as a dummy attorney / nonprofit with an assigned case →
     /attorney-dashboard / /doj-dashboard lists it.
   - Log in as the dummy client → /client-dashboard lists their own
     case; a second client sees the empty state.
3. Cleanup to 0 counts after (dummy accounts, case rows, audit rows).

## Open items (unchanged)

- **§7a founder/admin decision** — still open; /api/my-cases
  answers 403 for admins, no blanket admin SELECT granted.
- **Platform intake fallback** (no professional attached) — still an
  open founder decision; the guided intake only creates a case after
  Stripe payment and needs a verified professional's storefront.
- Found, not fixed here (separate stale line, needs its own check):
  client-dashboard "Paid tools" still says Packet Audit is "example
  data in this build; real audit loads once Supabase is wired" —
  Supabase is wired now, but whether /portal/packet-audit reads the
  real audit was not verified in this build.

## Untouched, as required

GET /api/my-cases, 132 locked Stripe prices, /api/checkout,
/api/stripe/webhook, stripeConnect.ts, the static v33 site. No
migration run live, no redeploy done by this build — push + deploy
+ live dummy-case re-test are the parent's next steps.
