# BYO Messaging Authorization Fix — Dec 3, 2026

## The defect (flagged Dec 1, 2026, fixed now)

Every BYO messaging endpoint trusted a client-supplied `accountId`
with NO Bearer verification:

- `POST /api/byo/messaging/connect` read `body.accountId` — any
  caller could store Twilio / SMSGate / TextBee / WhatsApp
  credentials on ANYONE ELSE'S account (and then send as them).
- `GET /api/byo/messaging/status?accountId=` read the id from the
  query string — any caller could read anyone else's provider
  labels, last-4s and connection status.
- `POST /api/byo/messaging/disconnect` read `body.accountId` — any
  caller could DELETE anyone else's provider connection and its
  encrypted credentials.
- `POST /api/byo/messaging/test-send` read `body.accountId` — any
  caller could SEND test messages through ANYONE ELSE'S connected
  account, spending their money and using their number.

The UI half of the same hole: `ByoMessagingSettings` let the user
PASTE any account id into the panel ("Use this account id"), and
the back-office pages threaded a prop-drilled id into it.

## The fix (pattern already proven in this codebase)

Same pattern as `/api/dashboard-email` after commit 636d8a0a and
the Google routes: Bearer-verify the caller with
`resolveDiyCaller` (`src/lib/diy.ts`) and derive the account id
server-side from the verified session. A client-supplied account
id is NEVER read anywhere any more.

### Routes — `src/app/api/byo/messaging/*/route.ts`

- `connect/route.ts` — `resolveDiyCaller(req)` first; 401/403/501
  from the resolver is returned as-is. `accountId =
  caller.accountId`. The body carries `provider` + `values` only;
  a body `accountId` is ignored (never read). The `UUID_RE`
  check on the body id is gone — the verified id is an
  `accounts.id` by construction.
- `status/route.ts` — same; `?accountId=` is no longer accepted.
  The response still echoes the (verified) `accountId` — it is the
  caller's own id, not a client input.
- `disconnect/route.ts` — same; the body carries `provider` only.
- `test-send/route.ts` — same; the body carries `provider` +
  `ownPhone` (+ optional `templateName` for WhatsApp) only.

Unchanged on purpose: AES-256-GCM encryption under
`MSG_ENCRYPTION_KEY`, provider validation before connect,
`resolveSenderMessagingProvider` / `sendByoMessage`, the
`messaging_provider_connections` upsert/delete/update shapes, and
every error code. No migration. No Stripe code touched. No
pricing touched — the 132 locked price IDs in
`src/lib/stripePrices.ts` are intact (verified: 132 unique
`price_1…` IDs; file untouched since Nov 24, 2026).

### Client — `src/components/comms/ByoMessagingSettings.tsx`

Rewritten on the `StripeConnectSettings` pattern:

- No `accountId` prop any more (the file contains zero
  occurrences of the string `accountId`).
- Session token from `getSupabase().auth.getSession()` on mount;
  all four fetches carry `Authorization: Bearer <token>`.
- The paste-an-account-id box is GONE. Without a signed-in
  session the panel shows an honest "Sign in first" note instead
  of an informational mode.
- Connect/disconnect/test-send bodies carry no account id.

### Mount sites — prop removed, dead plumbing removed

- `src/app/back-office/page.tsx` — prop removed; the
  `myAccountId` state + `/api/me` fetch that existed only to feed
  the panel is removed.
- `src/app/legal-back-office/page.tsx` — prop removed;
  `const myAccountId = gate.accountId` removed.
- `src/app/company-back-office/page.tsx` — prop removed; the
  `myAccountId` state + `/api/me` fetch removed.
- `src/app/register/page.tsx` — prop removed;
  `registeredAccountId` state removed; `handleComplete` now
  ignores the accounts.id argument (commented, on purpose — the
  panel identifies the caller from the session).
- `src/components/onboarding/RoleForms.tsx` — comment only: the
  `onComplete` 3rd-arg accountId is documented as intentionally
  ignored by the register page; signature unchanged.

### What was checked and deliberately NOT changed

- `POST /api/byo/test-send` (email test-send) takes no accountId
  at all — it sends platform SES to the caller's own email only.
  Out of scope; untouched.
- `src/lib/byoMessaging.ts` (encryption, validation, send) —
  untouched. `src/lib/byo.ts` / `src/lib/googleOAuth.ts` only
  reference the messaging lib, not the routes — untouched.
- RLS on `messaging_provider_connections` (migration 0038,
  owner-only select + founder/admin read) is a second layer, not
  the fix — the routes use the service-role client, so RLS never
  stopped the impersonation. The fix is the Bearer verification.

## Verification (all run Dec 3, 2026, local repo)

- `npx tsc --noEmit` — **0 errors**.
- `npm run build` (production) — **0 errors**, exit 0.
- `npx -y tsx scripts/smoke-byo-messaging.ts` — **68/68 checks
  passed** (was 45; new §13 adds 23 static checks: each route
  Bearer-verifies + never reads a body/query accountId + derives
  the id from the verified caller; the panel sends a Bearer token
  on all 4 fetches, sends no accountId, has no paste-id box and no
  accountId prop; all 4 mount sites no longer pass one).
- `npx -y tsx scripts/smoke-dashboard-email.ts` — **194/194**.
- `npx -y tsx scripts/smoke-google-connections.ts` — **109/109**.
- `npx -y tsx scripts/smoke-stripe-connect.ts` — **49/49**.
- `npx -y tsx scripts/smoke-real-cases.ts` — **75/75**.

Two smoke-script bugs found and fixed while verifying (both in
the NEW §13 checks, not in product code): relative paths must be
`src/…` from the portal dir (not `../src/…`), and the "never
reads body.accountId" check must strip `//` comments first
(the header comments describe the old code). The panel Bearer
check counts `${token}` and `${accessToken}` forms together
(status uses the `loadStatus(accessToken)` param name).

## Migration needed?

NO. No schema change. The `messaging_provider_connections`
table, its RLS policies and the `vault` bucket are untouched.

## Not yet proven live

This is built locally + verified by tsc / build / smokes only.
NOT pushed (per instructions), NOT deployed, NOT live-tested.
The live proof still needed: a signed-in dummy professional
connects a provider (Bearer path), a second signed-in dummy
cannot read / disconnect / send through the first dummy's
connection (expect 401 without a token, and the second dummy's
own empty status with one), and the panel shows "Sign in first"
when signed out. That is a browser live-test job, not part of
this fix.
