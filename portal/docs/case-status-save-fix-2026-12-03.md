# Case-Status SAVE Fix — 2026-12-03

## What was broken (live evidence)

Browser re-test Dec 3, 2026, 1:48–2:09 PM EST (deployment
`3EhMXwWdNeSTNA9dtUhYJuVZDoLc` on `f2ae830f`):

- Step 4 PASSED — the panel is mounted; "Check live (sandbox)" with
  receipt `EAC9999103402` returned the mock I-130 result, correctly
  labelled "Sandbox — mock data from the USCIS test system. Not a
  live lookup." The READ path works.
- Step 5 FAILED — clicking "Save this sandbox status — send to
  client" reported **"Saved to case filed, stage 5. Stored: case
  yes, lifecycle no, receipt not given, in-app no, email log no."**
  with errors: `Receipt could not be saved to case_watch: new row
  violates row-level security policy for table "case_watch"` — the
  SAME RLS violation for `messages`, `case_lifecycle`,
  `case_agency_numbers` and `notification_logs` — and `Email:
  not_configured — No email address on file for the client. Nothing
  was sent.` Supabase confirmed `case_watch` EMPTY (0 rows for case
  `8459dcf1-a1a4-462f-9d2e-1005d703a2a7`) and the `cases` row
  UNTOUCHED (status still `intake`, `updated_at` = `created_at`
  2026-12-03 18:22:57 UTC) — despite the panel's "Saved to case
  filed" message and the Stage selector showing "5 — Submitted to
  USCIS / NVC" afterwards (local UI state only; the `cases` table
  has NO stage column).
- Step 6 FAILED — client portal shows no sandbox status; `/today`
  says "No stage recorded yet"; no notification email in Gmail.

## Root causes (verified in code, not guessed)

### 1. Save-path RLS — the USCIS sandbox build's claim was FALSE

`portal/src/app/api/case-status/route.ts` performed ALL writes
with the anon client `getSupabase()` (`portal/src/lib/supabase.ts`
— a plain anon client, no session). In a server route that client
has no session, so `auth.uid()` is NULL →
`public.current_account_id()` (migration 0001: `select id from
public.accounts where auth_user_id = auth.uid()`) is NULL → every
RLS policy keyed on it fails. Policy bodies confirmed:

- `cases_update_participant` (0001): `client_id` or
  `assigned_provider_id = current_account_id()`
- `case_watch_insert` (0003): `WITH CHECK
  is_case_participant(case_id) AND client_id =
  current_account_id()`
- `messages_insert` (0003): `WITH CHECK is_case_participant AND
  sender_id = current_account_id()`
- `case_lifecycle_insert` + `notification_logs_insert` (0010):
  `WITH CHECK is_case_participant(case_id)`
- `case_agency_numbers_insert` (0011): `assigned_provider_id =
  current_account_id()`

INSERTs fail hard with RLS violations (matches the live errors).
UPDATEs are worse: an UPDATE that matches zero rows under RLS
returns SUCCESS with no error — so the route's
`stored.caseUpdated = true` ("case yes") was false, and the
`cases` row was untouched.

The route's own header said *"The WRITES below stay on the anon
client (getSupabase) exactly as before… (Same pattern as
/api/dashboard-email and /api/my-cases.)"* — that claim is FALSE:
`/api/dashboard-email` uses `serviceClient()` for ALL DB access
(line 193: `const supabase = serviceClient();`); `/api/my-cases`
reads via service client. The USCIS sandbox build's claim that
"reads/writes moved to the service-role client" is FALSE for this
route — only the case + role reads used the service client; all
writes + the client lookup used anon. The sibling draft-email
route (`portal/src/app/api/case-status/draft-email/route.ts`) had
the identical defect (its header also said "writes stay on the
anon client exactly as /api/case-status does"; its reads already
used the service client, its writes — `insertCaseThreadMessage`,
`recordEmailSend`, `notification_logs`, `audit_log` — used anon).

### 2. Client-email lookup — same anon-client defect

The client accounts read in the same route also used the anon
client: `accounts_select_own` requires `id =
current_account_id()` → 0 rows → `.single()` fails → client
null → "No email address on file" (matches live evidence) for a
client whose email IS in `accounts.email` (dummy client
`nipteiapp+sbxtest2@gmail.com`, accounts id
`accdae91-a752-40d1-a9ce-38dc015a9753`).

### 3. Dishonest save reporting — two layers

- Route: `ok: true` + HTTP 200 unconditionally (only an `error`
  field was added when *nothing* was delivered). A save that
  failed every write still answered "ok".
- Panel (`portal/src/components/preparer/CaseStatusSync.tsx`,
  `saveStatus`): the old check `if (!res.ok && !data.deliveries)`
  let a 500 **with** deliveries fall through to `setResult(data)`
  — so the "Saved" box rendered for a failed save. The "Stored:
  case yes" line read a flag that was set on "no error", not on a
  verified write. The Stage selector implied a persisted stage;
  the `cases` table has no stage column — a stage shown without a
  `case_lifecycle` row is local state only.

### 4. HTML in status text

The USCIS Sandbox API's `current_case_status_desc_en` for the
documented receipt contains a real HTML anchor (the
address-change link, `https://www.uscis.gov/addresschange`). The
GET route returned the raw text and the panel rendered it as JSX
text, so React escaped it — the panel showed the literal
`<a href="...">` markup instead of a link.

### 5. Sign-out hang

`portal/src/components/portal/PortalShell.tsx` `signOut` did
`await sb.auth.signOut()` with no timeout, then
`router.replace("/login")`. The global sign-out POST to the Auth
server can stall — the UI sat on "Signing out…" for ~20s before
completing. Unbounded await on a network call, nothing else.

## What changed (11 files, no migration)

No migration was needed — the service role bypasses RLS, so the
fix is the write-client pattern, not a policy change. No price,
exemption, sandbox-labelling, or email-template changes.

### `portal/src/app/api/case-status/route.ts` — the save path
- **Every DB access now runs through `serviceClient()`**
  (the real `/api/dashboard-email` pattern). `getSupabase` import
  removed; the 501 gate is now on a missing service key, never on
  a missing anon client. The header comment now states the true
  history instead of the false claim.
- **Participation is still enforced in code first**
  (`resolveDiyCaller` + `myCasesScope`, unchanged) — the service
  key bypasses RLS, so the code gate is what stops a stranger
  writing to a case they do not participate in.
- **Every write is VERIFIED by a returned row** (`.select()`
  after update/upsert/insert; a flag is set only when the row
  comes back with the expected values):
  - `cases` update — selects `id,status` back; flag set only
    when the returned status is the new one.
  - `case_lifecycle` insert — selects `id` back; failure is a
    core error.
  - `case_watch` upsert (onConflict `case_id,receipt_number`,
    the real unique constraint, migration 0001 line 316) —
    selects `id` back; the 0043-not-yet-run retry fallback kept.
  - `case_agency_numbers` — update/insert verified by returned
    rows (warning only on failure, not core).
  - `insertCaseThreadMessage` / `recordEmailSend` /
    `notification_logs` / `audit_log` — all now run through the
    service client; the client-email lookup reads `accounts`
    through the service client, so the SES notification resolves
    the real client address.
- **Honest response**: core-write failures are collected in
  `coreErrors`; the route answers `ok: false` + HTTP 500 naming
  the first failing table (never a "Saved" claim). Email send
  failures are NOT core — a stored update with a failed email is
  still saved, and the delivery list says so honestly. The
  returned `caseStatus` / `lifecycleStage` are RE-READ from the
  database (the persisted truth, never the intended values).

### `portal/src/app/api/case-status/draft-email/route.ts` — the second caller
- Same pattern: every read AND write now runs through
  `serviceClient()`; the header's false "writes stay on the anon
  client" claim is gone. `professionalId` is still derived from
  the verified caller (never read from the body), participation
  via `myCasesScope`.
- Honest response: when NOTHING was delivered (in-app message
  failed AND no email sent) the route answers `ok: false` + 500
  — never an `ok: true` with an error footnote the panel may not
  surface.

### `portal/src/lib/uscis.ts` + `portal/src/app/api/uscis/case-status/route.ts` — sanitised USCIS text
- New pure `sanitizeUscisText`: an `<a>` anchor becomes
  `label (URL)` (the address stays visible and copyable); every
  other tag is dropped, keeping its text; entities are decoded
  AFTER the tags are gone, so a decoded `<` / `>` can only ever
  appear as literal text, never as markup. Returns null for null
  input; never throws on odd input.
- New `extractUscisGovLinks`: returns the real links found in
  the API text — USCIS-owned hosts only, deduplicated by URL, in
  first-seen order. Anything else is ignored (bare URLs stay
  visible as plain text after sanitising).
- The GET route sanitises all four text fields
  (`currentStatusTextEn/DescEn/TextEs/DescEs`) and returns a
  `links` array. No `dangerouslySetInnerHTML` anywhere.

### `portal/src/components/preparer/CaseStatusSync.tsx` — the panel
- Any non-ok response, or any `ok: false` body, is an error: the
  result box is cleared (`setResult(null)`) and the route's own
  error is shown (it names the failing table). "Saved" can never
  render on failure.
- The saved box now reads per-table, from the verified flags:
  "case row updated/unchanged, history row written/not written,
  receipt recorded/not given, in-app message sent/not sent,
  email log written/not written."
- Stage label: "The stage is saved to the case history when you
  save — the case itself has no stage field, so a stage shown
  here is only a choice until the save succeeds."
- Sandbox links render as real anchors (from the `links` array),
  never as raw markup.

### `/today` — the sandbox source reaches the client
- `portal/src/app/api/today/route.ts` now selects
  `case_watch.uscis_status_source` and plumbs it through
  `caseAtAGlance` as `recordedAgencyStatusSource`
  (`portal/src/lib/dailyHome.ts`); the shared
  `agencyStatusSourceNote` renders "Sandbox — mock data from the
  USCIS test system, not a live lookup." for sandbox rows, and
  the manual-entry wording ("entered by your provider from a
  USCIS or NVC letter, not a live lookup.") otherwise.
- `portal/src/components/today/TodayHome.tsx` renders the note
  next to the recorded agency status. No hardcoded suffix
  anywhere.

### `portal/src/components/portal/PortalShell.tsx` — sign-out
- Global sign-out now races a 5-second timer (5000 ms); on timeout it
  falls back to a local-scope sign-out (clears the local
  session) and always navigates to `/login`. The ~20s stall is
  gone.

### `portal/scripts/smoke-status-sync.ts` — new §8 (36 checks)
- §8 pins the fix with source-level checks: service-role writes
  in both case-status routes, verified flags, honest 500s
  (core-write failure → `ok: false` + 500; draft-email 500 when
  nothing delivered), the sanitiser / link-extractor unit
  checks, the `/today` source plumbing, the sign-out race, and
  401s on the save route with no/invalid token.

## Verification

Run Dec 3, 2026 (combined tree, both builds — the save fix and
the money-ladder privacy build):

- `npx tsc --noEmit`: **0 errors**.
- `npm run build`: **0 errors** (exit 0).
- `scripts/smoke-status-sync.ts`: **107/107** (was 71/71; new §8
  adds 36 checks).
- All **40 smoke scripts pass** (including real-cases 88/88,
  founder-routing-payments 46/46, google-connections 166,
  stripe 33, uscis 56/56).
- Locked prices still **132** distinct Stripe price IDs.
- Founder exemption intact (`portal/src/lib/founder.ts`
  untouched; paywall/checkout references intact).
- Sandbox labelling (`uscis_sandbox`, `mock: true`) unchanged.
- No email-template changes beyond the notification content.
- No chatbot. No tax-preparer referral. No migration.

No live USCIS call was made in this build (fake values only in
smoke), and no Supabase data was touched.

## Live re-test steps (separate job, after deploy)

Same dummies + case as the failed re-test — all still exist live.
No new accounts, no payment, no Stripe checkout. Do NOT delete
the dummy rows (a separate cleanup verification handles that).

- Preparer: "Sandbox Test Prep", `nipteiapp+sbxtest1@gmail.com`,
  accounts id `dad2829d-6401-40f9-8ad5-919844d289a9`.
- Client: "Sandbox Test Client",
  `nipteiapp+sbxtest2@gmail.com`, accounts id
  `accdae91-a752-40d1-a9ce-38dc015a9753`.
- Case: `8459dcf1-a1a4-462f-9d2e-1005d703a2a7` (I-130, intake,
  client `accdae91…`, assigned provider `dad2829d…`).
- Receipt: the documented sandbox receipt `EAC9999103402`.
- Dummy password for both accounts (agent-created, throwaway):
  `SandboxT1!Test`. Login codes come from the founder in chat
  (10-minute expiry — ask for a fresh code if one expires);
  type credentials MANUALLY — the browser credential service
  keeps auto-filling a stale saved login.

1. **Deploy check** — verify the portal deployment on the new
   HEAD is Ready (Vercel `immigration-niptei`, Production).
2. **Step 4 (check)** — sign in as the preparer; on the
   preparer dashboard Command Center tab the "Case Status —
   Enter Once, Send Automatically" panel must be mounted for the
   real case. Enter receipt `EAC9999103402`, click "Check live
   (sandbox)". Expect the mock I-130 result labelled
   "Sandbox — mock data from the USCIS test system. Not a live
   lookup." ("Case Approval Was Affirmed"), and the
   address-change link must render as a real link, not literal
   `<a href=…>` markup.
3. **Step 5 (save)** — click "Save this sandbox status — send
   to client". Expect a "Saved" box whose per-table lines all
   read positively (case row updated, history row written,
   receipt recorded, in-app message sent, email log written).
   Then verify in Supabase (project Immigration): a `case_watch`
   row exists for case `8459dcf1` with
   `uscis_status_source = 'uscis_sandbox'` and `uscis_checked_at`
   set; `messages`, `case_lifecycle`, `case_agency_numbers` and
   `notification_logs` rows exist for the case; the `cases` row
   shows the new status with `updated_at` after `created_at`.
4. **Step 6 (client sees it)** — sign in as the client; the
   client portal must show the sandbox status for the real case,
   labelled sandbox/mock; `/today` must show the status with the
   sandbox note (not "No stage recorded yet"). Check Gmail
   (`nipteiapp@gmail.com`): the notification email must have
   arrived and must name the sandbox source.
5. **Negative checks**:
   - (a) Signed-out GET to
     `/api/uscis/case-status?caseId=8459dcf1…&receipt=EAC9999103402`
     → refused without a token ("Sign in first — no access token
     was sent.").
   - (b) Non-participating case → "Case not found": the panel
     hard-binds `caseId` to the open assigned case and cannot
     drive this from the UI, so prove it at the API level — a
     second dummy case the preparer does NOT participate in,
     called with the preparer's Bearer token, must return
     "Case not found".
   - (c) Invalid receipt (`BAD`) through the panel → "Invalid
     receipt number… USCIS receipt number must be 13 characters
     (3-letter prefix + 10 digits)" with no USCIS call result.
6. **Sign-out check** — portal sign-out must complete in a few
   seconds (no ~20s "Signing out…" stall).

## Files

Manifest: `~/workspace/itfw-case-status-save-fix-push-manifest.txt`
(11 paths). No migration. DEPLOY.md §24 holds the deploy
record; this report is the full build record.

- `portal/src/app/api/case-status/route.ts`
- `portal/src/app/api/case-status/draft-email/route.ts`
- `portal/src/app/api/uscis/case-status/route.ts`
- `portal/src/app/api/today/route.ts`
- `portal/src/lib/uscis.ts`
- `portal/src/lib/dailyHome.ts`
- `portal/src/components/preparer/CaseStatusSync.tsx`
- `portal/src/components/today/TodayHome.tsx`
- `portal/src/components/portal/PortalShell.tsx`
- `portal/scripts/smoke-status-sync.ts`
- `portal/docs/case-status-save-fix-2026-12-03.md` (this file)
