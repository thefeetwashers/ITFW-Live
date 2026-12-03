# Google disconnect row-cleanup fix — Dec 3, 2026

## The defect (proven live, Gmail re-test #4, Dec 3, 2026)

Clicking "Disconnect Google" in the preparer dashboard revoked the
token at Google and the panel said "Your Google account is
disconnected and the token was revoked at Google" — but the 3
google_connections rows (drive, gmail, calendar, all status
"connected", connected_at 2026-12-03 13:16:15 UTC) did NOT delete
and stayed in the database; they had to be removed manually in
Supabase. The same symptom was seen before in re-test #2 (Dec 1,
2026). The Dec 1 three-defect fix (commit 636d8a0a) had made the
disconnect re-read rows after the delete and fail closed if rows
remained — yet the disconnect still reported success.

## Root cause — established from the code

Three holes, all in the disconnect path:

1. **The verify re-read trusted the same client as the delete.**
   The standalone disconnect route deleted with one client and
   verified with a re-read from that same client. The Dec 3
   status-read defect (commit 5df5d74) proved this deployment's
   reads can return 0 rows with no error for rows that exist
   (the effective Postgres role not being `service_role`, so the
   owner-only RLS policy silently filters every row). A verify
   that uses the same possibly-blind client as the operation it
   verifies is not a verification: the load inside the delete
   HAD found the rows (the token WAS revoked), the delete ran
   without error, and the verify re-read found 0 rows — while
   the rows remained. The exact live sub-mechanism (why the
   delete affected 0 rows while the load saw them) cannot be
   observed from the repo; the fix closes the failure class
   rather than one guessed sub-cause.

2. **The one number that would have exposed it was never
   checked.** `deleteGoogleConnectionRows` already returned the
   exact deleted count from PostgREST (`rowsDeleted`), but
   neither route compared it against the rows the load found.
   A count cannot be fooled by a blind read the way a re-read
   can: the load found 3 rows, so the delete must report at
   least 3 removals. In the live failure the count would have
   been 0 against 3 loaded — proof the delete did not take,
   whatever any re-read says.

3. **The base route returned success unconditionally.** `POST
   /api/google-connections` with `action === "disconnect"` called
   the same delete helper and returned `ok: true` with NO verify
   re-read, NO count check, NO fail-closed — any caller of that
   path got success even if zero rows were deleted.

A fourth gap: neither route logged the delete counts, so the
live failure left nothing in the Vercel function logs to
diagnose.

Notes on what was ruled out (read, not assumed):
- The panel calls the standalone route (`POST
  /api/google-connections/disconnect`) with the Bearer token —
  its success note matches that route's revoked-at-Google text.
- The caller-authenticated client is correct for PostgREST:
  verified against the installed supabase-js 2.119.2 source —
  the global `Authorization: Bearer <user JWT>` header survives
  (the fetch wrapper only sets Authorization when absent, and
  `_handleTokenChanged` only touches realtime), and the live
  status read proved SELECT works as the caller. The RLS delete
  policy (`using (account_id = current_account_id())`,
  migration 0030; `current_account_id()` is SECURITY DEFINER,
  migration 0008) matches the caller's rows by the same
  expression as the select policy.
- The account id is canonical everywhere (resolveDiyCaller →
  public.accounts.id); the load and the delete use the same id,
  and the revoke proves the load found the rows.

## The fix

`portal/src/lib/googleOAuth.ts` — `deleteGoogleConnectionRows`
rewritten as a verified delete, plus a new shared fail-closed
decision `googleDisconnectCheck`:
- Load the rows (refresh token + expected count). A failed load
  still deletes (the token dies with the rows) but the count is
  then unknown (`rowsLoaded: null`) and the note says so.
- Delete with the caller's client. Compare the exact deleted
  count against the rows the load found: fewer means the delete
  was filtered — retry once with the service client, which
  bypasses RLS.
- Verify with BOTH clients (caller + service when available):
  either one seeing rows means the disconnect is not verified.
  One retry of the delete when rows remain, then a final
  re-read with both clients.
- Returns `{ refreshToken, rowsLoaded, rowsDeleted,
  rowsRemaining, loadError }`. Callers MUST fail closed when
  `rowsRemaining > 0`, when `rowsDeleted < rowsLoaded`, or when
  the verify could not run at all (`rowsRemaining === null`).

Both disconnect routes now use it and fail closed on the shared
check — never revoke, never claim success — and log the delete
counts server-side (`console.error("google-connections
disconnect incomplete", { accountId, rowsLoaded, rowsDeleted,
rowsRemaining, serviceKeyProblem })`), so the next failure
leaves a trace in the Vercel function logs. The success payload
now carries `rowsLoaded`, `rowsDeleted`, `rowsRemaining` and
`serviceKeyProblem`.

`portal/src/components/google/GoogleConnectionsPanel.tsx` —
after a successful disconnect response, the panel now also warns
when the disconnect removed 0 rows while products showed
connected ("Disconnect may not have completed — no stored
connection rows were removed"), in addition to the existing
status re-read check. The panel knows products were connected;
the count is the check the re-read cannot replace.

Untouched on purpose: OAuth flow, scopes, encryption,
`saveGoogleTokens`, the callback save (service client), all
Stripe code, and `stripePrices.ts` (132 locked prices intact).
No migration needed — the fix uses the existing RLS policies.

## Files changed

- `portal/src/lib/googleOAuth.ts` — verified delete +
  `googleDisconnectCheck` + `GoogleDisconnectDeleteResult`.
- `portal/src/app/api/google-connections/disconnect/route.ts` —
  rewritten on the verified helper + shared check + logging.
- `portal/src/app/api/google-connections/route.ts` — disconnect
  branch now verified + fail-closed (was unconditional success).
- `portal/src/components/google/GoogleConnectionsPanel.tsx` —
  warn on a 0-row delete while products showed connected.
- `portal/scripts/smoke-google-connections.ts` — new §23 (12
  checks); §18 static checks updated to the new structure;
  locked-prices check renumbered to §24.
- `portal/docs/google-disconnect-rows-fix-2026-12-03.md` — this
  report.

## Verification (Dec 3, 2026, local, fake credentials only)

- `npx tsc --noEmit`: **0 errors**
- `npm run build`: **0 errors**, exit 0
- `smoke-google-connections`: **139/139** (was 127; +12 new §23
  checks). New §23, executed with in-memory fake Supabase:
  - verified disconnect deletes the 3 rows (rowsLoaded 3,
    rowsDeleted 3, rowsRemaining 0) and passes the shared check;
  - the live defect reproduced with mocks — a delete that
    silently removes nothing while the load found 3 rows is
    DETECTED (rowsLoaded 3, rowsDeleted 0, rowsRemaining 3) and
    fails the shared check (no revoke, no success);
  - the service-client retry recovers a filtered delete
    (rowsDeleted 3, rowsRemaining 0);
  - a blind read (load finds 0 rows) does not produce a false
    clean disconnect — the service verify finds the rows and
    the service retry removes them;
  - both routes use the shared check, report the delete counts
    and log them; the panel warns on a 0-row delete.
- `smoke-dashboard-email`: **194/194** · `smoke-stripe-connect`:
  **49/49** · `smoke-real-cases`: **75/75** ·
  `smoke-byo-messaging`: **68/68** · `smoke-fullstack-sweep`:
  **28/28** · `smoke-business-tools`: **52/52** ·
  `smoke-stripe`: **23/23** · `smoke-diy-flow`: **201/201**
- Locked Stripe price count still **132**.
- Pre-existing, not caused by this fix:
  `smoke-pro-discovery-google` fails on "gmail scope is exactly
  gmail.send" — the real scope set is `[gmail.send,
  gmail.readonly]` (readonly is needed for the profile check,
  added Dec 1). The script's expectation is stale; the scopes
  themselves are correct and locked. Left unchanged.

## Migration needed?

No. No schema change; tables and RLS policies untouched.

## Still needed after push (live proof)

Re-test #4's disconnect step, with a fresh dummy professional:
connect Google, then disconnect in the panel and confirm the
google_connections rows go to 0 in Supabase (no manual cleanup)
and the panel reports the disconnect with rowsDeleted 3. No
dummy rows exist right now (re-test #4 cleanup verified all
counts 0) — none were created for this fix; verification was
local/fake-credentials only.
