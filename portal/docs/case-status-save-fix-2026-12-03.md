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
...[truncated 10448 chars]