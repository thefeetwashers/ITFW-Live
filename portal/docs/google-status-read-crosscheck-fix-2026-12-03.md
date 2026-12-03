# Google status-read cross-check fix — Dec 3, 2026

## The live regression

Dec 3, 2026 ~10:22–10:26 AM EST, dummy preparer "Disconnect Test Two"
(nipteiapp+gmailfinal10@gmail.com, accounts id
a66d2aa7-6273-4de9-bca9-2026692469c3) connected Google — all 4 scopes
granted — and Supabase holds exactly 3 `google_connections` rows, all
status `connected`, for that exact account id (connected_at
2026-12-03 15:25:06 UTC after a reconnect upserted, did NOT duplicate).
Yet the preparer-dashboard Google panel persistently reports:

> "Status checked for nipteiapp+gmailfinal10@gmail.com. No Google
> connection is stored for this login (0 rows found). Account checked:
> a66d2aa7…"

— all three products "Not connected", no read-error state, no
serviceKeyProblem diagnostic, even after "Check again" and a full
reconnect. No "Disconnect Google" button appears, so the disconnect
row-cleanup fix (deployment 95899c0) could not be live-proofed.

The panel read WORKED hours earlier: re-test #4 at 8:15 AM EST on
commit 5df5d74 PROVED the panel reading Connected. The only push since
is 95899c0, the disconnect row-cleanup fix. Prime suspect: that fix
regressed the status read path.

## Root cause — established from the code (the suspect is exonerated)

**The 95899c0 disconnect fix did NOT touch the status read path.**
Verified by full diff of all eight read-path files between GitHub
main at 5df5d74 and at 95899c0 (via GitHub read-back):

- `portal/src/lib/googleOAuth.ts` — the ONLY changes are lines
  655–806: `deleteGoogleConnectionRows` rewritten as a verified
  delete + new `googleDisconnectCheck`. The read functions sit at
  IDENTICAL line numbers in both versions:
  `googleAuthenticatedClient` :253, `getGoogleServiceKeyProblem`
  :273, `loadGoogleConnectionRows` :607. `buildGoogleConnectionStatus`
  moved (802 → 925) only because the delete section above it grew.
- `portal/src/app/api/google-connections/status/route.ts` —
  byte-identical. `portal/src/app/api/google-connections/callback/route.ts`
  — byte-identical. `portal/src/lib/diy.ts` — byte-identical.
  `portal/src/lib/googleIntegrations.ts` — byte-identical.
- `portal/src/components/google/GoogleConnectionsPanel.tsx` —
  only the disconnect handler changed (0-row-delete warning).
- `portal/src/app/api/google-connections/route.ts` and
  `.../disconnect/route.ts` — only the disconnect branches changed.

So the read code live at 95899c0 is byte-identical to the code that
proved Connected at 8:15 AM. **There is no code regression in the
read path to revert.** The live failure is the same silent
blind-read failure class the Dec 3 fixes were built to eliminate:
a user-facing read returns 0 rows with no error for rows that
exist — and a single-client read has no way to tell "not connected"
from "blind", so the panel reports a false "Not connected
(0 rows found)" and hides the Disconnect button.

Hypotheses checked with evidence, not guesses:

- **Status route reverted to the service client** — ruled out.
  The status route at 95899c0 is byte-identical to 5df5d74:
  `googleAuthenticatedClient(getBearerToken(req)) ??
  googleServiceClient()`, `buildGoogleConnectionStatus(...)`,
  `getGoogleServiceKeyProblem()` (status/route.ts).
- **The read filters by something that cannot match** — ruled
  out. `loadGoogleConnectionRows` filters only
  `.eq("account_id", accountId)` (googleOAuth.ts :607); no status
  filter, no email filter. The panel displays the resolved id
  a66d2aa7…, which is the same id the rows carry.
- **The caller-JWT client lost the session/token** — ruled out
  as far as the repo can show. `resolveDiyCaller` (diy.ts :476)
  validates the same `Authorization` header the status route
  reads, and the panel displays the right email and the right
  resolved account id — the token reaches the server and maps
  to a66d2aa7. The client construction was verified line by line
  against the installed supabase-js 2.119.2 source:
  `createClient` merges user `global.headers` over the defaults
  (which carry only `X-Client-Info`, no Authorization), the
  PostgREST client gets exactly those headers, and the
  `fetchWithAuth` wrapper only sets `Authorization` when absent —
  so the user's JWT reaches PostgREST. The login flow mints a
  standard Supabase JWT (`signInWithPassword` on the anon client,
  `src/app/api/auth/verify-code/route.ts`).
- **An RLS policy blocking the read** — the policies as written
  cannot explain it, and the mapping is proven. Migration 0030:
  `google_connections_select_own ... using (account_id =
  public.current_account_id())`. Migration 0008:
  `current_account_id()` is `SELECT id FROM public.accounts WHERE
  auth_user_id = auth.uid()` (SECURITY DEFINER) — the exact
  mapping `resolveDiyCaller` uses to resolve the same token to
  a66d2aa7. No middleware exists to rewrite the request, and no
  route shadows `/api/google-connections/status` (the panel
  fetches that path explicitly).
- **The panel calling a different endpoint** — ruled out.
  `GoogleConnectionsPanel.tsx` fetches
  `/api/google-connections/status` with the session Bearer token.

Two further findings from the live evidence:

1. **The service key is proven genuine — the premise that
   motivated the caller-only read is disproven.** The OAuth
   callback's service-client upsert + post-save verify succeeded
   for both gmailfinal7 (8:15 AM) and gmailfinal10 (10:25 AM,
   connected_at updated on reconnect). An anon key pasted as
   `SUPABASE_SERVICE_ROLE_KEY` could not pass the insert policy
   (`with check (account_id = current_account_id())`,
   migration 0030) — the first connect's insert would have
   failed and no rows would exist. The rows exist, so the
   service key bypasses RLS. The 5df5d74 diagnosis ("the only
   condition that yields exactly that is the effective role not
   being service_role") was an inference, never directly
   verified — and it is now contradicted by the callback.
2. **The panel never renders `serviceKeyProblem` — the
   diagnostic added in 5df5d74 is dead UI.** The status route
   returns it, but the panel's response type has no such field
   and nothing renders it. The live observation "no
   serviceKeyProblem diagnostic" is therefore vacuous: the panel
   could not have shown it even if the API reported one.

What CANNOT be established from the repo (needs live checks,
see "Still needed" below): whether the deployment actually
serving traffic is the 95899c0 build (a stale deployment serving
pre-5df5d74 read code would produce exactly this symptom), or
whether the live database's RLS policy/function state differs
from migrations 0008/0030. Neither is visible in the code.

## The fix

Same doctrine as the disconnect fix (Dec 3, 2026): a single-client
read must never be the sole authority for a claim the user acts
on. The status read is now a **verified read** — the caller
client stays primary, and a zero-row result is cross-checked
with the service client before "not connected" is reported.

`portal/src/lib/googleOAuth.ts` — `buildGoogleConnectionStatus`
now takes an optional third client, `verifyWith` (the service
client), and returns a new `readCrossChecked: boolean`:

- After the primary read (including its one retry), if it found
  0 rows with no read error and a verify client is supplied, the
  rows are re-read with the verify client.
- Rows found there prove the primary read was blind: the verify
  client's rows are used for the status, `readCrossChecked` is
  true, and the diagnosis says so honestly — never "0 rows
  found". The live token check runs through the client that
  actually saw the rows (`effectiveClient`).
- Both clients agreeing on zero rows is genuinely not connected
  (the existing diagnosis stands). A verify read that itself
  fails proves nothing — the zero-row result stands as-is, with
  no false claim either way.
- The verify read is filtered by the same server-side account id
  the caller was verified as, so the caller can only ever see
  their own rows — no other account's data can leak through the
  cross-check.

`portal/src/app/api/google-connections/status/route.ts` and
`portal/src/app/api/google-connections/route.ts` (GET) — both
pass `googleServiceClient()` as the verify client.

`portal/src/components/google/GoogleConnectionsPanel.tsx` —
renders `serviceKeyProblem` when the API reports one (red box:
"Server configuration problem — connection status may be
incomplete."), and shows the cross-check diagnosis even when
products read connected (the diagnosis box previously rendered
only when nothing was connected, which would have hidden exactly
this case).

Untouched on purpose: OAuth flow, scopes, encryption,
`saveGoogleTokens`, the callback save (service client), the
disconnect routes (already dual-client), all Stripe code, and
`stripePrices.ts` (132 locked prices intact). No migration needed
— the fix uses the existing RLS policies.

## Files changed

- `portal/src/lib/googleOAuth.ts` — verified status read +
  `readCrossChecked`.
- `portal/src/app/api/google-connections/status/route.ts` —
  passes the service client as the verify client.
- `portal/src/app/api/google-connections/route.ts` — same, in
  the base GET.
- `portal/src/components/google/GoogleConnectionsPanel.tsx` —
  renders `serviceKeyProblem` + the cross-check diagnosis.
- `portal/scripts/smoke-google-connections.ts` — new §25
  (13 checks); one §22 static check updated to the new token-
  check call (`effectiveClient`); locked-prices check stays §24.
- `portal/docs/google-status-read-crosscheck-fix-2026-12-03.md`
  — this report.

## Verification (Dec 3, 2026, local, fake credentials only)

- `npx tsc --noEmit`: **0 errors**
- `npm run build`: **0 errors**, exit 0
- `smoke-google-connections`: **152/152** (was 139; +13 new
  §25 checks). New §25, executed with in-memory fake Supabase:
  - the live defect reproduced with mocks — a primary client
    that reads 0 rows with no error while 3 connected rows
    exist, cross-checked with the service client, reports
    Connected (rowsFound 3, tokenValid true), flags
    `readCrossChecked`, and its diagnosis names the blind read
    and never says "0 rows found";
  - both clients agreeing on zero rows is genuinely not
    connected (rowsFound 0, no cross-check, diagnosis still
    says "0 rows found");
  - a primary read that finds the rows does not cross-check;
  - with no verify client a blind read still reports 0 rows
    found (documented limitation — no second opinion available);
  - static wiring: both status routes pass the service client
    as the verify client; the builder threads the effective
    client to the token check; the panel renders
    `serviceKeyProblem` and the cross-check diagnosis.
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

## Still needed after push (live proof + live checks)

The Test Two dummy and its 3 rows are left intact in Supabase
as evidence — do NOT clean them up before the re-run:

1. Push + deploy, then sign in as the Test Two preparer
   (nipteiapp+gmailfinal10@gmail.com) and open the preparer
   dashboard. The panel must now read Connected for Calendar,
   Drive and Gmail (via the cross-check, with the diagnosis
   naming the blind primary read) — and the "Disconnect Google"
   button must appear.
2. Click Disconnect in the panel: the 3 rows must go to 0 in
   Supabase with NO manual deletion, and the panel must report
   rowsDeleted 3. That is the disconnect fix's live proof, which
   this regression blocked.
3. Two live checks this fix cannot settle from the repo — do
   them during the re-run and record the answers:
   a. Confirm the deployment actually serving
      immigration-niptei.vercel.app is the new build (Vercel
      dashboard: commit + deployment id) — a stale deployment
      serving pre-5df5d74 read code is the leading unexplained
      mechanism.
   b. Read the raw `GET /api/google-connections/status` JSON
      for Test Two (serviceKeyProblem? rowsFound?
      readCrossChecked?) and confirm the live RLS policies /
      `current_account_id()` match migrations 0008/0030.
   If the panel reads Connected WITHOUT the cross-check flag
   after the new deploy, the cause was the stale deployment;
   if it reads Connected WITH the flag, the caller read is
   blind live and the cross-check is doing the work — either
   way, record which one it was.
4. If the cross-check flag keeps firing live, the underlying
   blind caller read still wants a root-cause answer (it is a
   symptom, not a cure): the prime suspects are the live
   deployment's build and the live RLS state, per (3).
