# Real-case wiring — build report (Nov 30, 2026)

Founder's ask: "make it real for real cases". Clients with cases now
see their own real cases on `/portal`; professionals see the cases
assigned to them in their back offices. The example case is behind a
labelled button for everyone. No migration was needed. No real case
was created during testing.

## What changed

### New — server-side case reads
- `portal/src/lib/caseReadiness.ts` — the shared derivation layer:
  `auditItemsFromRows` (same rule mapping as `/api/generate-packet`,
  unknown rules skipped, never counted), `caseReadinessFromItems`
  (canonical readiness score — no audit rows means `audited: false`,
  score `null`, never 0%, because 0% would claim a failed audit),
  `deriveNextStep` (from status / missing documents / blocking
  items / open invoices), `myCasesScope` (client + law_student see
  their own cases via `client_id`; preparer / attorney / nonprofit
  see assigned cases via `assigned_provider_id`; **admin is denied
  with the §7a reason — no blanket admin SELECT**; unknown role
  denied), `CASE_STATUS_LABELS`, `MyCaseSummary`.
- `portal/src/app/api/my-cases/route.ts` — `GET /api/my-cases`.
  Verifies the session server-side (the `/api/me` pattern via
  `resolveDiyCaller`), scopes every read to the caller's own
  `accounts.id`, and returns per case: forms, status, client and
  provider contact (name, email, phone — **no DOB, A-number, SSN, or
  passport**), readiness from `packet_audit_items`, documents
  summary, missing-documents count from `inbox_items`, invoices
  with open-invoice cents, and next step. No token → 401; bad
  token → 401; admin → 403 with the §7a message.

### New — real case UI
- `portal/src/components/portal/RealCasesSection.tsx` — real case
  cards (forms, status, readiness bar, next step, documents,
  invoices) plus the "See an example case (example data — not your
  case)" button; `showExampleButton` prop (default true).
- `portal/src/components/comms/AssignedCasesSection.tsx` — fetches
  `/api/my-cases` with the session token; loading / signed-out /
  error / empty states; renders `RealCasesSection` with the example
  button hidden (the back offices are professional-only surfaces).
  Law students get the honest empty state that cases come only
  when a supervisor assigns them.

### Edited — /portal
- `portal/src/app/portal/page.tsx` — the gate now fetches
  `/api/my-cases` (replacing `/api/me` + `/api/today`). Signed-in
  client or professional WITH real cases → `RealCasesSection`;
  zero-case client → the honest empty state (unchanged); example
  dashboard only behind the labelled button, or for signed-out /
  student / admin viewers. The `?caseId=` landing banner only
  appears when the id matches a real case. `PortalShell` gets
  `caseLabel` from the first real case's forms. Removed: the old
  `clientHasNoCases` gate, the stale "Stripe checkout is NOT
  connected" banner, and the stale landed-case banner inside the
  example dashboard.
- `portal/src/components/portal/PortalShell.tsx` — optional
  `caseLabel` / `orderLabel` props; the hardcoded "Case: Form I-130"
  label and "Active Order #INV-2049" badge are gone; nothing is
  shown when there is no real case.

### Edited — stale labels fixed
- `portal/src/app/page.tsx` — home note now says email login codes
  are sent by email (SES) and to sign in with email + 6-digit code.
  The "not set up yet — set RESEND_API_KEY…" note is gone.
- `portal/src/app/back-office/page.tsx`,
  `portal/src/app/company-back-office/page.tsx`,
  `portal/src/app/legal-back-office/page.tsx` — honest banners now
  say assigned cases are real and the Stripe Connect + BYO
  messaging panels are live; the rest stays labelled example.
  Each mounts `AssignedCasesSection` (non-admin roles). Each
  threads the real account id from `/api/me` into
  `ByoMessagingSettings` (was `accountId={null}`). The Stripe
  Connect and BYO messaging panels no longer say "Example profile
  only". `ByoSettings` and `AskNipteiByoSettings` KEEP that label —
  they are local-state demos with no live vault yet.

### Edited — phone field on registration
- `portal/src/components/onboarding/RoleForms.tsx` — Phone field
  (required, `type="tel"`, autocomplete tel) added to the preparer,
  attorney, and nonprofit forms (client form already had it) and
  posted in all register payloads, email and Google flows.

## Migration

**None.** `accounts.phone` already exists (migration 0001,
`phone text`), and both register routes
(`/api/register-role`, `/api/google-profile`) already store it
(`phone: phone || null`). No `0040` file was created.

## Verification (fake credentials only, no real case created)

- `npx tsc --noEmit` — exit 0.
- `npm run build` — exit 0.
- NEW `portal/scripts/smoke-real-cases.ts` — **55/55**: readiness
  derivation (worked 88/100 example, 2 blocking items, unknown
  rules skipped, no rows → audited false / score null, 100% →
  ready to file); next-step derivation (intake / missing docs /
  blocking / RFE / filed / denied / ready-to-sign); role scoping
  (client + law_student → client_id; preparer / attorney /
  nonprofit → assigned_provider_id; admin → denied with §7a;
  unknown → denied); route auth (no token → 401, garbage token →
  401); file checks (portal gate, stale labels gone, phone fields
  for all four roles, back-office mounts, no DOB/SSN/passport in
  the select); no migration needed; locked prices still 132.
- Regressions: `smoke-stripe-connect` **49/49**,
  `smoke-byo-messaging` **46/46**, `smoke-fullstack-sweep`
  **28/28**, `smoke-diy-flow` **201/201**.

## How to verify live (parent's steps)

1. Push to GitHub main; Vercel redeploys `immigration-niptei`.
   No migration to run.
2. Dummy end-to-end: register a dummy client, run the Dynamic
   Intake Engine to create a real case (or assign an existing case
   to a dummy professional), then:
   - Log in as the dummy client → `/portal` lists the real case
     with its real readiness score and next step; the example is
     only behind the labelled button.
   - Log in as a second dummy client → the first client's case is
     nowhere visible (empty state instead).
   - Log in as the assigned dummy professional → the case appears
     in their back office; an unassigned professional sees the
     honest empty state.
   - Log in as admin → `/api/my-cases` answers 403 (the §7a
     decision is still open — see below).
3. Register a dummy preparer and confirm the phone field is
   required and stored on `accounts.phone`.

## Open item — §7a founder/admin decision

Still open. Founder/admin full-case visibility was NOT built:
`/api/my-cases` answers 403 for admins, and no blanket SELECT was
granted on case-scoped tables. The admin verification queue is
unchanged. The founder still needs to decide: founder/admin DB
SELECT on all case-scoped tables, or the permissions-matrix
queue + audit-only model.

## Untouched, as required

132 locked Stripe prices, `/api/checkout`, `/api/stripe/webhook`,
`stripeConnect.ts`, the static v33 site. No migration run live,
no redeploy done by this build — push + deploy + live dummy-case
verification are the parent's next steps.
