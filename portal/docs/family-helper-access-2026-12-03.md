# Family Helper Access — Immigration with NIPTEI (Dec 3, 2026)

**Stream 2 — build locally + verify only. NO push in this run.**
**Base claimed by task:** GitHub main HEAD `2cfe22d385f0dba0eb1425e7c0e7316507b0c822`.
**Base actually present locally:** `2cfe22d…` does NOT exist in this clone (no remote
configured, `git cat-file` fails). Local HEAD is `0bac70d8f398a42c0795f86034c28483bf5178e1`
("ITFW Live: static Live Public webapp + Supabase migrations"), branch `main`, and the
whole `portal/` tree is untracked in the working tree. All work below is built against
that tree as found. The base-commit mismatch is a fact to resolve at push time, not
something this stream can fix locally.

**Status: IMPLEMENTATION COMPLETE — local verification done except the two
items blocked outside this stream (see below). NO push in this run.**

**Resume checkpoint 8 — FINAL, Dec 3, 2026 ~21:21 UTC:** all verification
steps that can run on this VM are done and recorded. BLOCKED (not this
stream's to fix): (1) `next build` fails on `portal/src/lib/bundles.ts`
syntax error — concurrent bundles stream still editing it (mtime 21:17
UTC); re-run on a quiet machine after their repair. (2) Migration 0049
apply test — no Postgres/psql/docker/Supabase CLI on this VM; deferred to
staging Supabase (live verification step 1). (3) Duplicate `0049`
(letter-reader stream) — numbering must be resolved before any live
apply. (4) `/api/generate-packet` caller auth — PRE-PUSH BLOCKER, founder
decision needed in writing. Report + manifest final for this run.

**Resume checkpoint 3 — Dec 3, 2026 ~21:00 UTC (subagent resumed after daemon
restart):** report + manifest re-read and verified against the tree — all 6 added
files present, migration 0049 present, WhatsApp `0048` untouched, local HEAD
still `0bac70d8`, no new writes since checkpoint 2. Verification steps 1–5 now
running in order (tsc → build → smoke → migration apply test → regression
smokes). NOTE found during resume check: a second `0049` now exists in the tree
— `0049_itfw_letter_reader.sql` (letter-reader stream, not this stream's) — so
the 0049 namespace now collides too; flagged, not touched; whoever owns
migration numbering must resolve 0049 before any live apply.

**Resume checkpoint 4 — Dec 3, 2026 ~21:00 UTC (subagent resumed after daemon
restart):** report (13,320 bytes) + manifest (2,979 bytes) re-read and verified
against the tree — all 6 added files present, migration 0049 present, WhatsApp
`0048` untouched, local HEAD still `0bac70d`, no new writes since checkpoint 3.
Verification steps 1–5 now running in order (tsc → build → smoke → migration
apply test → regression smokes). Duplicate `0049` (`0049_itfw_letter_reader.sql`,
letter-reader stream) still colliding — flagged, not touched; migration numbering
must be resolved before any live apply.

**Resume checkpoint 7 — Dec 3, 2026 ~21:18 UTC (subagent resumed after daemon
restart):** report + manifest re-read; tree verified — all 6 added files
present, migration 0049 present, WhatsApp `0048` untouched, local HEAD still
`0bac70d8`. Smoke script edited this run (0049 presence check split out +
Negative C lockout text check added + duplicate-0049 check moved last —
see Verification). `bundles.ts` mtime now 21:17 UTC — the concurrent bundles
stream is STILL editing it; `next build` remains blocked on that file, not on
any helper file. Duplicate `0049` (`0049_itfw_letter_reader.sql`) still
colliding — flagged, not touched.

**Popup coordinator's fix in this stream's file — VERIFIED IN PLACE, NOT
REVERTED (Dec 3, 2026 ~21:18 UTC):** the popup build fixed a missing `helper`
key in `FAMILY_ROLE_RELATIONSHIP` (`portal/src/lib/familyCase.ts`, popup
report Dec 3 ~4:17 PM). Verified just now: the key IS present at line 97 —
`helper: "Helper (not a case party)"` — inside
`FAMILY_ROLE_RELATIONSHIP: Record<FamilyRole, string>` (lines 92–98), matching
`FAMILY_ROLE_LABEL.helper` and the `FamilyRole` union, which already includes
`"helper"`. The fix is minimal and behaviour-preserving: the map holds display
strings only; helper scope enforcement lives in `src/lib/helperAccess.ts` +
migration 0049's DB CHECK, not in this map. The file's mtime is 20:44 UTC
(the key was already present from this stream's earlier work by then); the
popup coordinator's fix is confirmed in place and correct either way. It was
NOT reverted and will not be re-fixed. (`familyCase.ts` is otherwise
untouched by this stream except the 0048→0049 comment refs recorded in the
manifest.)

**Resume checkpoint 6 — Dec 3, 2026 ~21:13 UTC (subagent resumed after daemon
restart):** report (15,607 bytes, 21:08 UTC) + manifest (3,019 bytes, 21:02 UTC)
re-read and verified against the tree — all 6 added files present, migration
0049 present, WhatsApp `0048` untouched, local HEAD still `0bac70d8`, no new
writes since checkpoint 5. tsc already recorded (exit 2, 4 errors, none in
helper files — see Verification). Verification steps 2–5 now running in order
(build → smoke → migration apply test → regression smokes). Duplicate `0049`
(`0049_itfw_letter_reader.sql`, letter-reader stream) still colliding — flagged,
not touched; migration numbering must be resolved before any live apply.

**Resume checkpoint 5 — Dec 3, 2026 ~21:07 UTC (subagent resumed after daemon
restart):** report (13,935 bytes) + manifest (2,979 bytes) re-read and verified
against the tree — all 6 added files present, migration 0049 present, WhatsApp
`0048` untouched, local HEAD still `0bac70d`, no new writes since checkpoint 4.
Verification steps 1–5 running in order now.

## What the founder asked for

A client can invite a trusted helper (a daughter, sister, friend — whoever actually
does the paperwork with them) to help with their case, with the client's explicit
consent recorded. The helper gets LIMITED access only: see the document checklist
and what is missing, upload documents, read the case status. The helper NEVER sees
the full file, NEVER sees payment methods, NEVER sees sensitive IDs, and can NEVER
sign or submit anything. The client can remove the helper at any time. Every helper
action is audit-logged.

## Audit of what already existed in the tree (before this stream wrote anything)

A substantial helper implementation was already present in the untracked working
tree — apparently from an earlier interrupted attempt. This stream audited it line
by line instead of rebuilding it, and is finishing the gaps. What existed:

- `supabase/migrations/0048_itfw_family_helper_access.sql` — schema: widens
  `family_invites.role` with `'helper'`, widens `case_family_members.relationship`
  with `'Helper'`, adds `revoked_at` + `code_attempts`, adds the DB CHECK that a
  Helper row can NEVER have `can_view_invoices` / `can_view_messages` true, and
  recreates `is_case_participant()` so revoked members pass NO RLS gate.
  Schema-chain verified: `is_case_participant` is defined only in 0001, recreated
  in 0022 (adds the family-member branch), and recreated here (0022 body +
  `and m.revoked_at is null` — nothing else changes). `case_family_members`
  base columns (0009) and `can_view_messages` (0022) all exist as the migration
  assumes. No new role/permission is invented: a helper's `accounts` row is role
  `'client'`; "helper" exists only as a relationship + viewer concept.
- `portal/src/lib/helperAccess.ts` — `validateHelperInvite`, `scopeHelperCaseView`,
  `redactSummaryForHelper`, `helperMemberForCase`, `helperCasesForAccount`,
  invite email text (6-digit code NEVER emailed — client shares it verbally),
  7-day invite TTL, `HELPER_FIXED_SCOPE` (invoices/messages not grantable).
- `portal/src/app/api/helpers/invite/route.ts` — POST creates invite + member row
  (403 unless caller is the case client; 409 duplicate; rolls the invite back if
  the member insert fails; audit-logs `helper_invited`); GET returns a public
  invite summary by token (no code, no case id, no email).
- `portal/src/app/api/helpers/accept/route.ts` — POST token + 6-digit code, 3
  wrong codes lock the invite, revoked rows can never re-accept, accept by another
  account is 409, same-account re-accept is idempotent 200; audit-logs
  `helper_accepted`.
- `portal/src/app/api/helpers/revoke/route.ts` — POST sets `revoked_at` (client
  or admin/founder only — the assigned preparer may NOT revoke; idempotent);
  audit-logs `helper_revoked`.
- `portal/src/app/api/helpers/route.ts` — GET lists helpers on one case (client /
  assigned provider / admin only; never returns tokens or codes; revoked helpers
  listed with `revokedAt` for history).
- `portal/src/app/api/documents/upload/route.ts` — already helper-aware: a linked
  helper may upload (only when uploads granted), revoked / uploads-off / anyone
  else gets 403; helper uploads audit-log as `helper_document_uploaded`.
- `portal/src/app/api/my-cases/route.ts` — imports `helperCasesForAccount` and
  `redactSummaryForHelper` (see GAP 1 below).

## Gaps found by this stream (to fix in this run)

- **GAP 1 (critical) — `/api/my-cases` never calls the helper functions it
  imports.** `helperCasesForAccount` and `redactSummaryForHelper` are imported
  but unused: the handler only queries cases by the caller's scope column, so a
  helper (role `client`) sees ZERO cases. Fix: merge helper case ids into the
  case list and redact those summaries (`viaHelper: true`, client null, invoices
  `[]`, `openInvoiceCents` 0, qualifier null).
- **GAP 2 — no accept page.** The invite email links to `/helpers/accept?token=…`
  but `portal/src/app/helpers/` does not exist — the link 404s. Fix: build the
  accept page (invite summary → sign in/register → 6-digit code → accept →
  helper case view).
- **GAP 3 — no client UI to invite / list / remove helpers.** Nothing in
  `/client-dashboard` mentions helpers. Fix: `HelpersSection` client component
  (per-case invite form + helper list + remove button) mounted on the client
  dashboard.
- **GAP 4 — `scopeHelperCaseView` is never called anywhere.** No helper case
  view surface exists. Fix: `GET /api/helpers/case?caseId=` returning the scoped
  view, plus a `/helpers/case` page rendering checklist / missing items / status
  / document counts (counts only — no file contents, no download links).
- **GAP 5 — migration number collision.** TWO files are numbered `0048`
  (`0048_itfw_family_helper_access.sql` and `0048_itfw_whatsapp_case_updates.sql`,
  the latter owned by the WhatsApp stream). Supabase migration versions must be
  unique, so the helper migration is renumbered to `0049` and every `0048`
  reference in helper-owned files is updated to `0049`. (Pre-existing triple
  `0044` — `0044_itfw_community_referrers`, `0044_itfw_post_filing_rfe`,
  `0044_itfw_supervisor_invites` — is NOT this stream's; flagged, not touched.)

## Gaps found that this stream does NOT fix (reported, not edited)

- **`/api/generate-packet` enforces NO caller authentication — GAP CONFIRMED REAL
  (re-verified Dec 3, 2026 ~21:11 UTC, this run).** Its POST takes `actorId` /
  `actorRole` from the request body (lines 268–275) and its own header comment
  says so (lines 70–72: "this route does NOT yet enforce caller authentication.
  It must sit behind preparer/attorney auth before any live use"). A grep for
  `authorization|api-key|x-api|bearer|cookie|header` in the route finds NO auth
  check of any kind. It uses the Supabase **service-role** client (line 139–141)
  and, given only a `caseId`, builds the full packet PDF (forms + exhibits),
  saves it to the vault, and returns a **24-hour signed URL** (lines 909–923).
  Anyone who can reach the route — including a helper who knows a case id —
  can therefore obtain the full file. The helper "never sees the full file"
  guarantee is FALSE until this route gains caller auth. **PRE-PUSH BLOCKER:
  do NOT mark family-helper access "live" until this is closed or explicitly
  accepted by the founder in writing.** Fix belongs to the generate-packet
  owner / readiness work — NOT fixed by this stream (out of scope; files
  outside this stream were not touched).
- **Sign/submit routes are already helper-safe** (checked, not changed):
  `/api/service-agreement` returns 403 unless `caseRow.client_id` is the caller,
  so a helper can never sign/submit through it.
- **No document-download route exists** (`/api/documents/` has only `upload` and
  `resend`); packet downloads go through `/api/generate-packet` (see above).

## What this stream changes (done in this run)

1. Renumbered migration `0048` → `0049_itfw_family_helper_access.sql`
   (collision with the WhatsApp stream's `0048`); updated `0048` references
   to `0049` in helper-owned files only (`helperAccess.ts`, the invite/revoke
   routes, `familyCase.ts`, `caseReadiness.ts` — comment references to this
   migration). The WhatsApp `0048` file and its references were NOT touched.
2. Wired helper cases into `GET /api/my-cases` (GAP 1): helper case ids are
   merged for non-admin scopes and those summaries pass through
   `redactSummaryForHelper`; a case the caller already sees as client or
   provider keeps its full view and is never downgraded.
3. Added `GET /api/helpers/case?caseId=` (GAP 4, API half): verifies the
   active helper row in code, then returns `scopeHelperCaseView()` —
   checklist, missing titles, status, next step, document counts, agency
   status; invoices/messages/full file are redaction notices only. No
   signed URLs, no storage paths, no file contents. 403 for any non-helper,
   wrong-case helper, or revoked helper.
4. Added `/helpers/accept` page (GAP 2): invite summary → sign in/register
   → 6-digit code → accept → link to the helper case view. Invite used /
   revoked / expired states are shown honestly.
5. Added `/helpers/case` page (GAP 4, UI half): status, next step, checklist,
   still-missing list, document counts, upload form (same
   `/api/documents/upload` endpoint, JPG/PNG/PDF ≤ 10 MB), and the three
   "what you never see" notices.
6. Added `HelperManagerSection` (`portal/src/components/family/`) and mounted
   it on `/client-dashboard` (GAP 3): per own-case invite form (code shown
   once, to share verbally), helper list with accepted/invited/removed
   states, and Remove buttons. Cases reached only as a helper are excluded.
7. Added `portal/scripts/smoke-family-helper-access.ts` (11 groups, pure
   functions + migration/route text checks + price + exemption checks).
   Updated this run (Dec 3, 2026 ~21:17–21:18 UTC): the "0049 exists
   exactly once" assert was split out — helper-0049 presence is now its
   own check, and the duplicate-0049 collision is a separate LAST check
   (it aborts the script, so it runs after the price/exemption checks);
   a Negative C text check was added (accept route locks the invite on
   the 3rd wrong code: `code_attempts >= 3` → `expires_at` now, 410).
8. `portal/src/lib/familyCase.ts` — popup coordinator's fix VERIFIED IN
   PLACE, NOT REVERTED (see checkpoint 7): `FAMILY_ROLE_RELATIONSHIP`
   includes `helper: "Helper (not a case party)"` (line 97). Minimal,
   behaviour-preserving type fix; enforcement lives in helperAccess.ts +
   migration 0049, not in this map.

## Constraints checked (standing)

- Honest version only; no USCIS production claims (USCIS API is sandbox/mock
  only); no chatbot added.
- Locked prices unchanged: 132 Stripe Prices; bundles $999 / $1,799 / $2,799;
  single-form tiers unchanged. (Verification pending — see below.)
- Founder exemption intact: founder never charged $49/mo for her own preparer
  account. (Verification pending — see below.)
- Qualifier files, popup files, online-agreement files, readiness-audit files:
  NOT touched by this stream.

## Verification (this run — local only, nothing live)

- [x] `npx tsc --noEmit` — **exit 2, 4 errors — NONE in helper-stream files.**
  Full output saved at `/tmp/tsc-helper.txt` (8 lines). Errors: 2×
  `src/lib/letterReader.ts:425,437` TS2802 (letter-reader stream, not this
  stream — do not touch); 1× `.next/types/app/api/letter-reader/route.ts`
  TS2344 (letter-reader); 1× `.next/types/app/api/documents/upload/route.ts`
  TS2344 (`sanitizeFileName` export in the pre-existing upload route —
  pre-existing code this stream only audited, not edited; the error is in a
  generated `.next/types` file). Helper files — `helperAccess.ts`,
  `api/helpers/*`, `api/my-cases`, `client-dashboard`, `HelperManagerSection`,
  `/helpers/accept`, `/helpers/case`, smoke script — **0 errors**.
  Recorded Dec 3, 2026 ~21:09 UTC. NOTE: this tsc run predates the
  `bundles.ts` breakage (21:14 UTC) — a fresh `tsc --noEmit` will fail on
  `bundles.ts` until the bundles stream repairs it. Re-run tsc + build
  together on a quiet machine after that repair; helper files were clean
  at 21:09 and nothing in them has changed since (only the smoke script
  and this report were edited after 21:09).
- [ ] `npm run build` (`next build`) — 0 errors
  - **FAILED — exit 1, Dec 3, 2026 ~21:15 UTC — NOT a helper-stream failure.**
    Full output saved at `/tmp/build-helper.txt`. The ONLY error is a syntax
    error in `portal/src/lib/bundles.ts` line 440–444 (bundles 11–16 stream,
    Stream 4 — NOT this stream's file, do NOT touch): the array closes with
    `];` at line 440 and the Bundle 12 CAA object literal (`formCode:
    "I-485+CAA"`) was pasted AFTER the closing bracket instead of inside the
    array. The file's mtime is Dec 3 21:14 UTC — it was being written by the
    concurrent bundles stream DURING this build run. Grep of the build log
    for `helper|Helper` returns ZERO matches: no helper-stream file appears
    in any build error. tsc already confirms helper files type-check clean
    (see above). **Build is blocked until the bundles stream repairs
    `bundles.ts`; this stream cannot complete `npm run build` until then.**
    Re-run the build after the bundles stream finishes; record the result
    here. (Pre-push blocker #2, alongside `/api/generate-packet` auth.)
- [x] `npx -y tsx scripts/smoke-family-helper-access.ts` — **19 of 20 checks pass;
  exit 1 ONLY on the final check, by design (see below).** Full output saved
  at `/tmp/smoke-helper2.txt`. Run Dec 3, 2026 ~21:18 UTC. Passing: all 11
  helper-function groups (validateHelperInvite, HELPER_FIXED_SCOPE, code
  format, NEGATIVE A case A/B scoping, NEGATIVE B revoked/uploads-off,
  scopeHelperCaseView redaction + revoked-throw, redactSummaryForHelper,
  invite email with no code); migration 0049 presence + content checks;
  route-wiring text checks (`/api/my-cases` CALLS the helper functions,
  `/api/helpers/case` gates + scopes, upload route gates, accept/case pages
  exist); **NEGATIVE C (text): accept route locks the invite on the 3rd
  wrong code** (`code_attempts >= 3` → `expires_at` now, 410) — NEW check
  added this run; **132 locked Stripe Prices intact, bundles $999 / $1,799 /
  $2,799, preparer $49/mo intact**; **founder exemption intact** (by account
  id and by email, case-insensitive; everyone else not exempt). Failing:
  check 20/20 "no duplicate migration numbers" — `0049_itfw_family_helper_access.sql`
  + `0049_itfw_letter_reader.sql` — the KNOWN duplicate-0049 collision
  (letter-reader stream, not this stream). The check was deliberately moved
  LAST this run so it cannot hide the price/exemption results, and it stays
  red until migration numbering is resolved. First smoke run (21:17 UTC,
  `/tmp/smoke-helper.txt`) aborted at the old "0049 exists exactly once"
  assert before the price/exemption checks could run; the script was fixed
  accordingly (see "What this stream changes", item 8). Live-DB negative
  tests are still listed under "Live verification" below, NOT claimed here.
- [ ] Migration 0049 applies cleanly (scratch DB — method + result TBD)
  - **NO SCRATCH DB EXISTS ON THIS VM — real apply test NOT possible here.**
    Checked Dec 3, 2026 ~21:20 UTC: no `psql`, `postgres`, `initdb` or
    `docker` binary anywhere on the machine, no Supabase CLI, no `pg` /
    `pg-mem` in `portal/node_modules`, and no `.env` / live DATABASE_URL
    (only `.env.example`). Installing Postgres was not attempted: the VM
    restarts every ~3–4 minutes and a ~200 MB install + full 0001→0049
    chain run cannot survive that window. **The apply test is deferred to
    staging Supabase (live verification step 1) and must run before any
    live apply — do NOT claim 0049 applies cleanly until then.**
  - What WAS verified instead (static dependency check, Dec 3 ~21:20 UTC):
    every object 0049 touches is defined by an earlier migration in the
    chain, and the drop-by-definition patterns match the real CHECKs:
    `family_invites` table (0002) + role CHECK containing `'spouse'`
    (0022, same `%spouse%` drop pattern); `case_family_members` (0009) +
    relationship CHECK containing `'Spouse'` (0009 line 66, same `%Spouse%`
    drop pattern); `can_view_invoices` (0009 line 71) and
    `can_view_messages` (0022 line 82) columns exist; `cases.client_id` /
    `assigned_provider_id` (0001 lines 140–141); `current_account_id()`
    (0001 line 334); `is_case_participant` is created in exactly three
    files — 0001, 0022, 0049 — and 0049's body is byte-identical to 0022's
    except the added `and m.revoked_at is null` (verified by diff of the
    two bodies). The full 0049 SQL was read end-to-end (6 sections, no
    `create table`, no seed rows, no keys/passwords). This is a
    dependency + review check, NOT an apply test.
- [x] 132 Stripe Prices intact; bundle $999/$1,799/$2,799 intact
  - **VERIFIED Dec 3, 2026 ~21:18 UTC** via the helper smoke script checks
    18–19: `LOCKED_STRIPE_PRICE_COUNT` = 132, `bundle_basic` $999.00,
    `bundle_standard` $1,799.00, `bundle_premium` $2,799.00,
    `subscription_preparer` $49.00/mo.
- [x] Founder $49/mo exemption intact
  - **VERIFIED Dec 3, 2026 ~21:18 UTC** via smoke check 19:
    `isFounderExempt` true by founder account id and by email
    (case-insensitive, whitespace-tolerant); false for any other
    account/email/null.
- [x] No qualifier / popup / online-agreement / readiness-audit file modified
      (`git status` diff check at the end)
  - **No file in those areas was edited by this stream** (this stream's
    edits are exactly the manifest's ADDED + MODIFIED lists). Caveat:
    the whole `portal/` tree is untracked in this clone, so `git status`
    cannot prove non-touch by diff — the evidence is the manifest plus
    this stream's own edit history. One pre-existing untracked qualifier
    file (`supabase/migrations/0045_itfw_qualifier_results.sql`) is in
    the tree; it was already there before this stream started and was
    never opened or edited by it. The popup coordinator's one edit to
    this stream's `familyCase.ts` (missing `helper` key) was verified in
    place and kept — see checkpoint 7.
- [x] Regression smokes (helper-adjacent) — **all pass, Dec 3, 2026
  ~21:20 UTC:** `smoke-real-cases` 88/88 (exit 0), `smoke-case-tracking`
  42/42 (exit 0), `smoke-backbone` 113/113 (exit 0). Full 40-script suite
  NOT run (machine busy with five concurrent builds; the popup report
  notes the same). `next build` could not be re-run to completion in
  this window — see the build item above; the push agent MUST run it
  once on a quiet machine after the bundles stream repairs `bundles.ts`.

## Live verification steps (for later — NOT done in this run)

1. Apply migrations in order on staging Supabase (0001 → 0049, noting the
   pre-existing triple-0044 collision must be resolved by whoever owns those
   files first — do NOT apply with duplicate versions).
2. As the founder/test client: create a case, invite a helper (real email),
   confirm the invite email arrives with a working accept link and NO code in
   it; confirm the client sees the 6-digit code once in the invite response.
3. As the helper: register/sign in with the invited email, open the accept
   link, enter the code, confirm the helper case view shows checklist + missing
   items + status + document counts only — no invoices, no messages, no file
   contents, no download links, no DOB/A-Number/SSN/passport anywhere.
4. Negative test A: helper for case A calls `GET /api/helpers/case?caseId=<B>`
   and `GET /api/my-cases` as the helper — case B must NOT appear; the case
   endpoint must return 403.
5. Negative test B: client revokes the helper; the helper's next
   `/api/my-cases`, `/api/helpers/case`, and `/api/documents/upload` calls for
   that case must all return 403, and the helper must pass no RLS gate
   (direct Supabase query as the helper's user returns 0 case rows).
6. Negative test C: 3 wrong invite codes lock the invite (410); the client
   re-invites and the new code works.
7. DB check: attempt to insert a `case_family_members` row with
   `relationship='Helper'` and `can_view_invoices=true` — the database must
   refuse it (CHECK `case_family_members_helper_scope_check`).
8. Upload check: helper uploads a document to the case (200, audit-log row
   `helper_document_uploaded`); helper with uploads turned off gets 403;
   helper cannot download the file back (no download route returns it).
9. Regression: client and assigned preparer still see their full cases in
   `/api/my-cases`; invite/list/revoke still work for the client; 132 prices
   and founder exemption unchanged live.
10. Confirm `/api/generate-packet` caller auth is enforced before this goes
    live (see gap above) — do NOT mark family-helper access "live" until that
    is closed or explicitly accepted by the founder in writing.
