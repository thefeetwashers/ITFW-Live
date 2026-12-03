# USCIS Sandbox Build — Dec 3, 2026

**Status:** built locally and verified. **NOT pushed, NOT deployed.**
No live USCIS call was made, no Supabase data was touched, no real
credentials exist anywhere in this build (fake values only, in the
smoke test).

**Task:** build plan §5 steps 0–3 of
`portal/docs/uscis-live-status-plan-2026-12-03.md` + the security
hardening the plan flags. Base: GitHub main HEAD
`7c0c358d818b6e86a0ec968421d71c423072c0c6` (languages build; sync
record `~/workspace/itfw-live.muse-github-snapshot-sync.json`, 21
entries — verified before editing).

**Founder request:** make the USCIS case-status checking actually
work — the system checking USCIS by itself instead of only showing a
status the professional typed in.

**Honest bottom line:** the system can now check USCIS by itself —
against the **Sandbox test system, with mock data only**. That is the
most any code can do today: production access is a USCIS gate (5 days
of sandbox traffic + wet-signed affidavit + live demo, slots booked
through April 2027), not a switch. Nothing in this build presents
sandbox data as a live lookup.

---

## 0. Env check (report only — no Vercel changes)

- `portal/.env.example` had **no** `USCIS_*` names at all (the plan
  said so, verified). Added, names only, no values:
  `USCIS_CLIENT_ID`, `USCIS_CLIENT_SECRET`, `USCIS_API_BASE_URL`,
  `USCIS_ENV`, `USCIS_DEMO_ID` — with comments (sandbox only, mock
  data; "Add key" still needed; secret never in `NEXT_PUBLIC_*` or
  client code).
- Whether Vercel project **immigration-niptei** (portal) has the
  `USCIS_*` vars is **still unverified from the repo** — the static
  project (itfw-live) is known to have them. The parent/browser must
  confirm names + presence only, never values, before deploy.
- **Founder still needs to click "Add key"** in the USCIS Developer
  Portal for the "ITFW Case Status" Team App before any live sandbox
  call can happen. Until then every sandbox call fails honestly with
  501 — never a fake status.

## 1. Sandbox client — `portal/src/lib/uscis.ts` (new, server-only)

- `getUscisConfig()` — reads `USCIS_CLIENT_ID` /
  `USCIS_CLIENT_SECRET` / `USCIS_API_BASE_URL` (default
  `https://api-int.uscis.gov`) / `USCIS_ENV` (sandbox | production,
  default sandbox) / `USCIS_DEMO_ID` (4-digit, sent as the `demo_id`
  header only when issued, removed after the demo). **Fails closed:**
  a non-https base, a non-uscis.gov host, production env pointing at
  the sandbox host, sandbox env pointing elsewhere, or a malformed
  demo ID are all config errors — credentials are never sent to the
  wrong host.
- `getUscisAccessToken()` — POST
  `https://api-int.uscis.gov/oauth/accesstoken`, `grant_type=
  client_credentials`, form-urlencoded. In-memory cache, refreshed
  30 s before the 30-minute expiry (`expires_in` 1799, no refresh
  token). The token is never logged.
- `getCaseStatus(receipt)` — validates the receipt first with the
  existing `validateReceiptNumber` (no fetch on an invalid receipt),
  enforces the rate guard, then `GET
  https://api-int.uscis.gov/case-status/{receiptNumber}`. Maps the
  payload (formType, submitted/modified dates, EN + ES status text
  and description, history passthrough) and feeds the EN text through
  the existing `explainPublicStatus` — unknown text is never guessed
  (the documented sandbox receipt returns "Case Approval Was
  Affirmed", which is **not** in the platform's 12 public status
  words: explanation comes back `known: false` with the "cannot
  explain it here" text and the raw text kept alongside).
- `UscisApiError` — parses the RFC-9457 `errors[]` shape and carries
  the API's `error.message` **verbatim** for the UI (USCIS requires
  it to be displayed), with the same HTTP status and the API's code.
  Every error message carries the **masked** receipt only (prefix +
  last 4) — never the full receipt, never a token or secret.
- Rate guard — `nextUscisCallDelayMs` (pure, testable): 5 TPS (1
  request per 200 ms, enforced by waiting) and a 1,000/day in-process
  counter that fails closed at the cap (429, honest message) and
  resets on a new UTC day.
- Backend-only by construction: the secret lives in env vars, the
  module is imported by server routes only, and it is never imported
  from a client component.

## 2. Route — `GET /api/uscis/case-status` (new)

- Query `?receipt=IOE…&caseId=<uuid>`. Both required.
- **Bearer-verified** via `resolveDiyCaller` (401 without a token).
- **Consent** (DHS Terms of Use III.D.3.a.i): the receipt is checked
  only for a case the caller participates in — the client, the
  assigned provider, or an admin/founder (`myCasesScope`). Anyone
  else gets the same "Case not found" as a missing case (never a leak
  that the receipt exists).
- **Missing env → honest 501**, never a fake status.
- Response is labelled, always: `{ source: "uscis_sandbox", mock:
  true, receiptMasked, formType, submittedDate, modifiedDate,
  currentStatusTextEn/DescEn/TextEs/DescEs, history, message,
  explanation, checkedAt }`. The label flips to
  `uscis_production` / `mock: false` only when `USCIS_ENV` is
  production with production credentials.
- API errors pass through with the API's `error.message` verbatim
  and the same status (USCIS demo requirement).
- `force-dynamic` + `revalidate = 0` (no stale reads — same pattern
  as the Dec 3 status-read fix).

## 3. Wiring into the case-status flow (sandbox-labelled)

- **Preparer panel** (`components/preparer/CaseStatusSync.tsx`):
  "Check live (sandbox)" button beside the receipt input. Shows the
  sandbox result with its label ("Sandbox — mock data from the USCIS
  test system. Not a live lookup."), form type, status text +
  description, plain-English explanation + next step, submitted /
  last-changed dates — and the API's error message verbatim on
  failure. "Save this sandbox status" saves the checked status
  through the existing `POST /api/case-status` with
  `statusSource: "uscis_sandbox"`. Nothing is saved automatically.
- **Client portal read path unchanged**: it shows the saved status
  exactly as today. `/api/my-cases` untouched.
- **Manual entry stays the fallback** — and stays the only path
  until production is granted.
- **Migration 0043** (`supabase/migrations/
  0043_itfw_case_watch_uscis_source.sql`, **file only — NOT run
  live**): adds `uscis_status_source` (`manual` | `uscis_sandbox` |
  `uscis_production`, default `manual`) + `uscis_checked_at` to
  `case_watch`. The label must survive any UI rewrite — the plan's
  preferred columns over a jsonb note.
- The saved email body names the source honestly
  (`buildStatusEmailBody` gains an optional `statusSource`):
  sandbox → "checked just now in the USCIS sandbox test system —
  mock data, not a live USCIS lookup"; production → "checked live
  with USCIS just now"; manual → the existing "manually entered"
  line, unchanged.

## Hardening — POST /api/case-status (the flagged flaw, fixed now)

The plan's §1.3 flag is fixed in this build, **before** the route
becomes the write path for USCIS data:

- **Bearer verification first** (`resolveDiyCaller`). No token →
  401; no account → 403.
- **`changedBy` from the request body is IGNORED** — the code no
  longer reads `body.changedBy` at all. The sender is the verified
  caller id, always. The old "no changedBy given, in-app copy
  skipped" branch is gone: the in-app copy is always stored now.
- **Participation enforced in code** (`myCasesScope`): the caller
  must be the case's assigned provider, or an admin/founder. A
  client or a stranger gets the same "Case not found" as a missing
  case. The sender role in the thread + audit log now reflects the
  real role (attorney / nonprofit / admin / preparer).
- **`statusSource` labelling**: `manual_entry` (default) |
  `uscis_sandbox` | `uscis_production`, validated against
  `USCIS_ENV` by the pure helper `resolveStatusSource` (a production
  label in sandbox env is a 400; an unknown label is a 400). Stored
  on `case_watch` (migration 0043) and in the audit-log detail
  (`receipt_source`).
- **0043-not-yet-run retry**: if the `case_watch` upsert fails
  because the new columns do not exist yet, the route retries the
  base upsert and adds an honest warning ("migration 0043 has not
  run yet") — the sync never 500s on the label. (Same pattern as
  the routing build's 0042 CHECK-violation hardening.)
- **Callers updated so nothing breaks**: `CaseStatusSync.tsx` and
  `OneClickActions.tsx` now send the session Bearer token (same
  `sessionToken()` pattern as DashboardEmailComposer);
  `syncCaseStatusUpdate` (`lib/notify.ts`) accepts an optional
  `accessToken` and passes it through — without one the hardened
  route returns 401 and it fails honestly. (It has no live callers
  today; verified by grep.) The `draft-email` route still takes
  `professionalId` from the body — **flagged, not fixed here**: same
  class, separate small job.
- Honest labelling unchanged: receipts stay manually entered /
  sandbox-labelled; the route header comment and the email-body
  wording say so.

## Verification (Dec 3, 2026 — fake data only)

- `npx tsc --noEmit` — **0 errors**.
- `npm run build` — **0 errors**; new route `/api/uscis/case-status`
  in the route table.
- `npx -y tsx scripts/smoke-uscis.ts` — **56/56** (new): config
  fail-closed cases, token cache + expiry refresh, the documented
  EAC9999103402 payload mapping, unknown-text-never-guessed,
  RFC-9457 verbatim surfacing with masked receipt only, invalid
  receipt makes no fetch, lowercase normalisation, rate-guard pure
  function (150 ms delay at 50 ms spacing, 0 at 250 ms, cap at
  1,000, new-day reset), route text checks (Bearer verification,
  sandbox labelling, no `body.changedBy`, 0043 retry), migration
  file checks, masking.
- `scripts/smoke-status-sync.ts` — **48/48** (was 38; +10 new §5
  source-label checks).
- **Full suite: all 39 smoke scripts pass** (backbone 113,
  business-tools 52, byo-messaging 68, case-tracking 42, daily-home
  15, dashboard-email 194, dashboard-embedded 6, diy-extras 61,
  diy-flow 201, diy-save-resume pass, expert-additions 21,
  expert-tools 73, final-sweep 9, form-chains 70,
  founder-routing-admin 59, founder-routing-leads 54,
  founder-routing-passwords 34, founder-routing-payments 46,
  founder-routing-static pass, founder-routing-uscis 57,
  fullstack-sweep 28, google-connections 166, instant-chat 42,
  leads-pipeline 59, more-added 18, paywall-interview 56,
  pro-discovery-google 58, real-cases 76, role-gate-portal-fix 38,
  seo-leadgen 153, ses 10, sixth-addition 113, standout-five 70,
  status-sync 48, stripe-connect 49, stripe 23, surprise-seo 50,
  twenty pass, uscis 56, webhook-fix 44).
- **Prices still 132** (unique `price_1…` IDs in
  `src/lib/stripePrices.ts` — untouched).
- **No live USCIS call was made** (every call in verification went
  through a stubbed fetch), **no Supabase data touched**, **no
  migration run live**.

## Files changed (see the push manifest)

- New: `portal/src/lib/uscis.ts`,
  `portal/src/app/api/uscis/case-status/route.ts`,
  `portal/scripts/smoke-uscis.ts`,
  `supabase/migrations/0043_itfw_case_watch_uscis_source.sql`,
  `portal/docs/uscis-sandbox-build-2026-12-03.md` (this report).
- Modified: `portal/.env.example`, `portal/src/lib/caseStatusSync.ts`,
  `portal/src/lib/notify.ts`,
  `portal/src/app/api/case-status/route.ts`,
  `portal/src/components/preparer/CaseStatusSync.tsx`,
  `portal/src/components/nextstep/OneClickActions.tsx`,
  `portal/scripts/smoke-status-sync.ts`, `DEPLOY.md` (§23).

## What still needs the founder (only she / USCIS can do these)

1. **Click "Add key"** in the USCIS Developer Portal for the "ITFW
   Case Status" Team App. Without it, no live sandbox call works.
2. **Vercel env vars** (parent/browser to confirm names + presence
   only, never values): `USCIS_CLIENT_ID`, `USCIS_CLIENT_SECRET`,
   `USCIS_API_BASE_URL` in project **immigration-niptei** (portal).
   The static project already has them; the portal project is
   unverified.
3. **Run migration 0043** in the Supabase SQL Editor (project
   Immigration) after deploy — the route tolerates it missing, but
   sandbox-checked statuses save without their label until it runs.
   Verify with the query in the migration file's header comment.
4. **Production is USCIS's, not ours**: 5+ consecutive days of
   sandbox traffic (200 + 4xx) → email
   developersupport@uscis.dhs.gov → affidavit (print + wet
   signature; DBA proof for THE FEET WASHERS, INC. dba NIPTEI) →
   4-digit `demo_id` (`USCIS_DEMO_ID`) → live demo (slots booked
   through April 2027, next available May 2027) → letterhead email
   with production keys/endpoints/token URL. No code substitutes
   for any of that.

## Live sandbox test (after push + deploy + 0043 + "Add key")

Dummy preparer + dummy client + one case (same pattern as the Dec 1
real-case re-test). Preparer signs in, opens the case, types a
receipt, clicks "Check live (sandbox)":

- With the documented sandbox receipt `EAC9999103402`: expect the
  sandbox result (form I-130, "Case Approval Was Affirmed") with the
  "Sandbox — mock data" label and the "cannot explain it here" note
  (the text is not in the platform's 12 public status words).
- Click "Save this sandbox status": verify the client portal shows
  it labelled sandbox/mock, the SES email names the sandbox source,
  and `case_watch.uscis_status_source = 'uscis_sandbox'` with
  `uscis_checked_at` set.
- With an invalid receipt: expect a 400 before any USCIS call.
- With a well-formed but unknown receipt: expect the API's error
  message shown verbatim in the panel.
- Negative: signed out → 401; a receipt on a case the caller does
  not participate in → "Case not found" (same as a missing case).

## Deliberately NOT in this build (plan steps 4–7)

- **Step 4 — sandbox traffic generator** (Vercel Cron, 5+
  consecutive days, mock dynamic data, `uscis_sandbox_calls` log
  table). Needed before the production-access email. Separate job.
- **Step 5 — demo-readiness** (architecture note, demo script).
- **Step 6 — production application** (USCIS + founder steps above).
- **Step 7 — scheduled re-check worker** (daily, active receipts
  only, notify-on-change). Needs production first.
- Scraping Case Status Online, NVC/CEAC automation, officer-file
  views, checking non-clients' receipts, any client-side USCIS call
  — all excluded per the plan.
