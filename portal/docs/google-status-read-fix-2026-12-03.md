# Google status-read fix — Dec 3, 2026 (re-test #4 defect)

## Symptom (proven live, Dec 3, 2026)

Dummy preparer `nipteiapp+gmailfinal7@gmail.com`
(`accounts.id a6f7c51f-fa6f-4b9a-8a3d-645fcd103725`) granted all 4 Google
scopes as `nipteiapp@gmail.com`. The OAuth callback saved the rows —
direct Supabase SQL shows 3 rows, all `status: "connected"`,
`connected_at 2026-12-03 12:09:03 UTC`, under exactly that account id.
The preparer dashboard's Google panel still read "Not connected" for
all three services after reload + "Check again". Its diagnosis line:

> "Status checked for nipteiapp+gmailfinal7@gmail.com. No Google
> connection is stored for this login (0 rows found). … Account
> checked: a6f7c51f …"

No read-error state was shown. Deployed code: commit `262696e7`
(deployment `CsLMeYwKcVMQRcqcXiQGTtUs85mN`, Dec 1, 2026).

## Root cause — what the evidence actually proves

The task's prime suspect was WRONG, and the code proves it:

1. **The status route already did the 636d8a0a pattern.** It
   Bearer-verifies the caller with `resolveDiyCaller` and reads with
   the service-role client (`googleServiceClient()`), and the loader
   throws on a read error. There is no anon client in the status
   read path.
2. **Deployed code is byte-identical to the source.** Read back from
   GitHub at `262696e7` (via the GitHub MCP `get_file_contents`) and
   diffed against local: `status/route.ts`, `googleOAuth.ts`,
   `GoogleConnectionsPanel.tsx`, `callback/route.ts`, `diy.ts`,
   `google-connections/route.ts` — all IDENTICAL. This also
   completes the per-file read-back that was outstanding for
   `262696e7`.
3. **Identity is ruled out.** The panel checked exactly the account
   id the rows are stored under (`a6f7c51f…`), and the callback's
   verify-read found the rows (the redirect showed `?google=connected`).
4. **A service-role PostgREST query cannot return 0 rows with no
   error for existing rows.** Every other misconfiguration (wrong
   key, wrong project, bad JWT) produces an ERROR — and the
   `262696e7` code surfaces that as `readError`, which the panel
   did NOT show. The ONLY condition that yields exactly "0 rows,
   no error" against an owner-only RLS policy
   (`account_id = current_account_id()`, migration 0030) is the
   effective Postgres role NOT being `service_role`: with
   `auth.uid()` NULL, `current_account_id()` is NULL, the policy
   matches nothing, and PostgREST returns an empty array — silently.

So the live defect is in the deployed runtime's Supabase client
configuration (the service key the production deployment actually
runs with), not in the application code — and no code change can
observe that configuration from the repo. The fix therefore makes
user-facing reads independent of the service key, and makes a
misconfigured service key fail loudly instead of silently.

## The fix

**Read the caller's own rows AS THE CALLER.** A read executed with
the caller's own JWT runs as `role=authenticated` with `auth.uid()`
= the caller, so `current_account_id()` IS the caller and the
owner-only RLS policy matches the caller's own rows BY DESIGN.
The caller can read only their own rows (the policy enforces it
at the database), tokens stay server-side (the status builder
never returns `enc_tokens` to the browser), and the read no longer
depends on the service key.

- `src/lib/googleOAuth.ts` (new):
  - `getBearerToken(req)` — extract the Bearer token.
  - `googleAuthenticatedClient(accessToken)` — PostgREST client
    with the anon key as apikey + the caller's JWT as the
    Authorization bearer. Null when URL / anon key / token is
    missing (caller falls back to the service client).
  - `getGoogleServiceKeyProblem()` — decodes the configured
    service key JWT (when it is a JWT) and names it when the role
    is not `service_role` (e.g. the anon key was pasted into
    `SUPABASE_SERVICE_ROLE_KEY`). Opaque keys (`sb_secret_…`)
    and a missing key return null (not provable — routes already
    501 on a missing key).
  - `getGoogleAccessToken(accountId, product, client?)` — optional
    caller client; when supplied it is used for the token load AND
    the refresh write-back (the owner-only UPDATE policy allows
    the caller to update their own rows). Without one, the service
    client (unchanged default).
  - `buildGoogleConnectionStatus` passes its client through to
    the token check, so the read and the live token check can
    never disagree about which rows exist.
- `src/app/api/google-connections/status/route.ts` — reads as the
  caller (service client only as fallback); includes
  `serviceKeyProblem` in the response payload (null when fine) and
  logs it server-side when present.
- `src/app/api/google-connections/route.ts` — GET reads as the
  caller when Bearer-verified (legacy `?accountId=` fallback keeps
  the service client); POST `disconnect` deletes as the caller.
- `src/app/api/google-connections/disconnect/route.ts` — load,
  delete and verify-read run as the caller (previously a 0-row
  service read here would also have silently skipped the Google
  revocation by reporting no stored token).
- `src/app/api/google-connections/drive/route.ts` — token load as
  the caller; document / case reads + storage download stay on
  the service client (cross-table reads, not the caller's own
  token rows).
- `src/app/api/business-tools/calendar/route.ts` — POST token load
  as the caller; appointment read stays on the service client.
- `src/app/api/dashboard-email/route.ts` — Gmail connection read
  + `getGoogleAccessToken` run as the caller
  (`professionalId` IS the verified caller id in this route).
- The OAuth callback save is UNCHANGED (service client — it has
  no user token, and the service client is correct for writes).
- `scripts/smoke-google-connections.ts` — new §22 (18 checks).

No migration is needed: the RLS policies are unchanged — the fix
USES the existing owner-only policies as designed. No OAuth flow,
scope, encryption, price, or other route was changed. The 132
locked Stripe prices are untouched.

## Verification (all fake credentials, no live calls)

- `npx tsc --noEmit` — **0 errors**.
- `npm run build` — **0 errors** (144 pages).
- `npx -y tsx scripts/smoke-google-connections.ts` — **127/127**
  (was 109/109; +18 new §22 checks).
- `npx -y tsx scripts/smoke-dashboard-email.ts` — **194/194**.
- `npx -y tsx scripts/smoke-stripe-connect.ts` — **49/49**.
- `npx -y tsx scripts/smoke-real-cases.ts` — **75/75**.
- `npx -y tsx scripts/smoke-business-tools.ts` — **52/52**.
- `npx -y tsx scripts/smoke-fullstack-sweep.ts` — **28/28**.
- `npx -y tsx scripts/smoke-byo-messaging.ts` — **68/68**.
- `npx -y tsx scripts/smoke-stripe.ts` — **23/23**.

## Pre-existing failure (NOT caused by this fix)

`scripts/smoke-pro-discovery-google.ts` fails on "gmail scope is
exactly gmail.send (send only, never inbox read)". The real scope
set is `[gmail.send, gmail.readonly]` — `gmail.readonly` is needed
for the Gmail profile check and was added by the Dec 1 Google
build (`src/lib/googleIntegrations.ts`, last modified Dec 1, a file
this fix does not touch). The old Nov 28-era script's expectation
is stale. Left unchanged — the scopes themselves are correct and
locked; the script needs its expectation updated separately.

## Adjacent notes (not changed)

- Calendar GET (`/api/business-tools/calendar?providerId=…`) still
  reads `google_connections` with the service client for its
  boolean `calendarConnected` flag — it has no Bearer token (public
  read by provider id) and returns no token data. It still depends
  on the service key; a follow-up could pass a caller token there.
- The live dummy rows are untouched: preparer
  `nipteiapp+gmailfinal7@gmail.com` (`a6f7c51f…`) with its 3
  connected rows, and client `nipteiapp+gmailfinal8@gmail.com`
  signed in in a separate browser profile.

## Live proof still needed (after push)

After this fix is pushed and deployed, the re-test resumes at
Step 3 WITHOUT re-granting: reload the preparer dashboard and
confirm the panel reads "Connected" for all three services, then
continue Steps 4–6 (case, BYO Gmail send, arrival check from
`nipteiapp@gmail.com`, disconnect, cleanup to 0). If the panel
still reads 0 rows, the response's `serviceKeyProblem` field (and
the Vercel function log) will name the service-key defect, and
the Vercel `SUPABASE_SERVICE_ROLE_KEY` value must be checked
against the Immigration project's service-role key
(`jdxjskqdvwqarfhcqjlg`).
