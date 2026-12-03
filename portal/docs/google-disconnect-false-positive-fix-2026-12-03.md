# Google disconnect false positive — panel still shows Connected after a verified delete (Dec 3, 2026)

## Live result (Dec 3, 2026 ~10:47–11:00 AM EST, browser task 26cdaaf2)

The status-read cross-check fix (commit 980a86e, deployment
BjJGaAYektrFmnyXBDFLMmBgY57S Ready) **works in one direction**:
with 3 `google_connections` rows in Supabase, the panel correctly
read Connected for Calendar, Drive and Gmail (scopes +
nipteiapp@gmail.com shown). Clicking Disconnect **deleted the rows
in the database: Supabase went 3 → 0 rows with NO manual deletion**
(total table count also 0). That half of the disconnect fix is
**PROVEN live**.

The remaining defect is the opposite direction — a **false
positive**: after the disconnect, the panel STILL showed all three
services "Connected — nipteiapp@gmail.com" with "Connected —
verified live with Google just now", plus a yellow warning
"Disconnect may not have completed — your Google account still
shows connected. Try disconnecting again." — and it STILL showed
Connected after a FULL page reload, while `google_connections` was
empty (0 rows). The disconnect's own post-delete check also read
the account as connected (hence the warning) even though its delete
had succeeded. **Do NOT treat this as a passed proof** — the
disconnect proof is still incomplete until a re-run shows Not
connected after reload.

The gmailfinal10 dummy was fully deleted after the proof (accounts
0 / google_connections 0 / auth_users 0), so the re-run needs a
FRESH dummy (e.g. gmailfinal11).

## Root cause — the panel, not the server

Three compounding defects, all in
`src/components/google/GoogleConnectionsPanel.tsx`. The server
builder is proven unable to produce this display from 0 rows:

- `defaultGoogleConnections()` returns status `not_connected`
  with scopes `[]` (`src/lib/googleIntegrations.ts`).
- `googleConnectionLabel()` returns "Connected" only when
  `status === "connected" && connectedAt !== null`.
- The note "Connected — verified live with Google just now" is
  set in `buildGoogleConnectionStatus` only when a stored row
  says connected AND the stored token just passed a live Google
  tokeninfo check.

So the payload the panel rendered after the disconnect was the
**stale pre-disconnect payload**. The defects that let it render:

1. **The status fetch never opts out of caching**
   (`GoogleConnectionsPanel.tsx`, `loadStatus`). It calls
   `fetch("/api/google-connections/status", { headers: {
   Authorization } })` with no `cache: "no-store"`. The codebase
   has NO client fetch anywhere with a cache option. The server
   sends `Cache-Control: no-store` and the route is
   `force-dynamic`, but the client side gives the browser no
   instruction of its own — so a cached pre-disconnect Connected
   response can be served to the re-read after disconnect and to
   a reload. The exact cache layer that served it live cannot be
   settled from the repo (the live response headers were not
   captured); the fix removes the panel's dependence on it.

2. **`loadStatus()` never clears stale `connections` state on
   any failure path.** The 401, non-ok and catch branches all
   left the previous Connected values in state. A failed re-read
   after disconnect therefore leaves "Connected —
   nipteiapp@gmail.com" on screen with the live-verified note,
   indistinguishable from a real connection.

3. **`requestDisconnect` trusted the re-read over the verified
   disconnect response.** The disconnect route returns the
   authoritative `ok: true, rowsDeleted: 3, rowsRemaining: 0`,
   but the panel ignored that as evidence and derived the outcome
   from `loadStatus()` instead. If the re-read is stale (or
   fails), the panel shows the false "still shows connected"
   warning. The warning was computed from stale state, not from
   the database.

Hypotheses checked and ruled out (with evidence):

- (a) The status GET lost `force-dynamic` / no-store in the
  cross-check edit — NO. Both status routes still carry
  `export const dynamic = "force-dynamic"` and
  `Cache-Control: no-store` on the success path (verified by
  grep + read of both route files).
- (c) The status builder derives "connected" from something
  other than `google_connections` rows — NO (see the three
  points above). It cannot emit Connected from 0 rows.
- (d) The disconnect route's verify re-read uses the same stale
  path — NO for the database side: the verified delete uses the
  count check + dual-client re-read, and live it deleted 3 → 0.
  The stale read was the PANEL's status re-read, not the
  disconnect's verify.
- No service worker, no middleware, no segment-level
  `fetchCache`/`revalidate` config anywhere in the portal;
  Next.js 14.2.5 does not patch `fetch` in client components
  (no `patchFetch` in `node_modules/next/dist/client`), so the
  panel's fetch is native browser fetch.

## Fix (portal only, no migration)

1. `GoogleConnectionsPanel.tsx` — `loadStatus` sends
   `cache: "no-store"` on the status fetch (never a stored copy
   for live status). All three failure branches now clear the
   stale state (`setConnections(null)` + `setRowsFound(null)`):
   401 keeps the "unverified" label path; non-ok and catch set
   `readError` ("The Google connection status could not be
   read — try again."), so the per-product label reads "Status
   could not be read" instead of a stale Connected.
2. `GoogleConnectionsPanel.tsx` — `requestDisconnect`: a
   VERIFIED disconnect (`rowsRemaining === 0 && rowsDeleted > 0`)
   now sets the not-connected state from the disconnect response
   itself (`disconnectedStatusConnections()` +
   `applyDisconnected()`), BEFORE re-reading. The re-read is only
   a confirmation (fresh, `cache: "no-store"`): only a fresh
   connected re-read can contradict the verified delete and
   restore the warning. If the confirmation re-read fails, the
   verified disconnect result stands (the state is re-applied,
   not left to a read failure). The 0-row-delete warning
   (`anyConnected && rowsDeleted === 0`) is unchanged.
3. `DashboardEmailComposer.tsx` — its status fetch also sends
   `cache: "no-store"`: the same stale-response class would
   otherwise keep offering "My own Gmail (Google — BYO)" as a
   sender after a disconnect.
4. Both disconnect routes
   (`src/app/api/google-connections/disconnect/route.ts` and the
   `disconnect` action in `src/app/api/google-connections/route.ts`)
   now return the MEASURED `rowsRemaining: result.rowsRemaining`
   instead of a hardcoded `0` in the success payload. After the
   shared fail-closed check passes it IS 0 — but the response no
   longer asserts what it did not measure, and the panel trusts
   this number as the disconnect result.

## Verification (Dec 3, 2026, fake data only)

- `npx tsc --noEmit`: **0 errors**.
- `npm run build`: **0 errors**.
- `scripts/smoke-google-connections.ts`: **166/166** (was 152;
  new §26, 14 checks executing this exact defect with mocks:
  status after a verified delete reads Not connected for all
  three products, rowsFound 0, no readError, never the
  live-verified note; a blind primary read + an empty verify
  read agree on zero after the delete; the disconnect counts
  satisfy the panel's verified condition while a 0-row delete
  does not; static wiring for the `cache: "no-store"` fetches,
  the state-clearing failure paths, the
  apply-from-disconnect-response logic, and the measured
  rowsRemaining in both routes).
- Regressions: `smoke-dashboard-email` 194/194,
  `smoke-stripe-connect` 49/49, `smoke-real-cases` 75/75,
  `smoke-byo-messaging` 68/68, `smoke-fullstack-sweep` 28/28,
  `smoke-business-tools` 52/52, `smoke-stripe` 23/23,
  `smoke-diy-flow` 201/201. Locked Stripe prices still 132.
- Pre-existing stale smoke unchanged:
  `smoke-pro-discovery-google` expects the gmail scope exactly
  `gmail.send`; the real set is `[gmail.send, gmail.readonly]`
  (readonly added Dec 1 for the profile check) — script
  expectation stale, scopes correct, left unchanged.

## Files changed (portal only, not pushed)

- `src/components/google/GoogleConnectionsPanel.tsx`
  (cache: no-store status fetch; failure paths clear stale
  state + readError; verified disconnect applies the
  not-connected state from the response before re-reading)
- `src/components/comms/DashboardEmailComposer.tsx`
  (cache: no-store status fetch)
- `src/app/api/google-connections/disconnect/route.ts`
  (measured rowsRemaining in the success payload)
- `src/app/api/google-connections/route.ts`
  (same, base-route disconnect action)
- `scripts/smoke-google-connections.ts` (new §26, 14 checks)
- `portal/docs/google-disconnect-false-positive-fix-2026-12-03.md`
  (this report)

No migration needed. Nothing pushed, nothing deployed, no
Supabase data touched.

## Live re-run needed after push + deploy

Needs a FRESH dummy (gmailfinal10 was fully deleted):
gmailfinal11, registered + confirmed + signed in, then connect
Google, verify the panel reads Connected, click Disconnect, and
verify BOTH halves: Supabase `google_connections` goes 3 → 0
with no manual deletion AND the panel reads Not connected after
a full reload (no warning). If the panel still shows Connected
after reload with an empty table, capture the raw status JSON
(GET /api/google-connections/status in the signed-in session)
and the response headers — that settles which layer served the
stale response.
