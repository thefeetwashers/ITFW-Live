# Security / Auth Fixes — 2026-12-03

**Scope:** the three security/auth blockers from the go-live audit
(`portal/docs/go-live-audit-2026-12-03.md`, §7), blockers **B4, B5, B8**.
**Build + verify only — NO push.** Base: local working tree in
`~/workspace/itfw-live` (git HEAD `0bac70d` + untracked `portal/`).
Last live GitHub main HEAD at build time:
`2cfe22d385f0dba0eb1425e7c0e7316507b0c822` (Dec 3, 2026 ~2:38 PM).
**No migration. No resend-confirmation endpoint** (needs a founder decision —
NOT built here). **Migration 0041 untouched.** Prices still **132**.
Founder exemption intact. No charges, no deletions, no founder data changed.

## Fix 1 — POST /api/notify-stage: no authentication (audit blocker B4)

**File:** `portal/src/app/api/notify-stage/route.ts`

**What was wrong:** the route took `caseId` / `stage` / `recipients` from the
request body and sent real SES email from `updates@niptei.com` to arbitrary
addresses, with no caller authentication at all.

**What changed:**

- Caller is resolved **first**, via `resolveDiyCaller(req)` (Bearer-verified
  Supabase session token). No token → **401**. Token valid but no account →
  **403**.
- Rate limit keyed on the verified `caller.accountId`:
  `NOTIFY_STAGE_LIMIT = { limit: 10, windowMs: 60_000 }` (10/min per
  account) in `portal/src/lib/rateLimit.ts`. Tripping it returns an honest
  **429** with `retryAfterSeconds`.
- Per-case authorisation after the `caseId` validation, via the new
  `canNotifyForCase()` (`portal/src/lib/caseAuth.ts`): **admin, or a
  provider assigned to the case**. The case and the caller's role are read
  through a new service-role `serviceClient()` — the anon client sees zero
  rows under RLS, so the check is real. A missing case and a
  non-participant both return **404 "Case not found"** (no existence leak),
  exactly like `POST /api/case-status`.
- The verified caller is recorded as `actor_id` / `actor_role` in
  `audit_log` (new optional `actor` param on `persistLogEntry`). Log
  persistence itself is unchanged (still anon-client best-effort — out of
  scope).
- Header comment documents the auth. The case's own client may **not**
  trigger notifications (recipients come from the request body) — deliberate.

**Supporting file — `portal/src/lib/notify.ts`:** `NotifyRequest` gained an
optional `accessToken`. `notifyStage()` sends it **only** as the
`Authorization` header and strips it out of the JSON body before sending.
No callers of `notifyStage()` / `notifyStageAdvance()` exist in the tree
today (grep confirmed — only the route imports the lib), so nothing else
needed updating.

## Fix 2 — /api/generate-packet: no caller authentication (audit blocker B5)

**File:** `portal/src/app/api/generate-packet/route.ts`

**What was wrong:** the family-helper report's PRE-PUSH BLOCKER, confirmed
real — the route enforced no caller authentication; the audit log recorded a
body-supplied `actorId` / `actorRole`, and the handler returned a 24-hour
signed URL to the full packet to anyone who asked.

**What changed:**

- Caller is resolved **first**, via `resolveDiyCaller(req)`. No token →
  **401**; no account → **403**.
- Body `actorId` / `actorRole` reads **removed**, along with the now-unused
  `ACTOR_ROLES` / `ActorRole` definitions (grep: zero references remain
  anywhere in `portal/src`).
- After the case load, the caller's role is read and participation enforced
  via `canGeneratePacketForCase()` (`portal/src/lib/caseAuth.ts`): **admin,
  or the case's own client, or a provider assigned to the case**. Case
  select extended with `assigned_provider_id`. Missing case and
  non-participant both → **404 "Case not found"**.
- The actor is always the verified caller (`actorId = caller.accountId`,
  `actorRole = callerRole`) and that is what the `audit_log` insert records.
- Header comment + GET docs updated: GET docs now say auth is
  `Authorization: Bearer <token>`; the "Caller authentication is not
  enforced yet" `notLiveYet` line is removed.
- Deliberate difference from Fix 1: the case's own client **may** generate a
  packet (the DIY flow) but may **not** trigger notifications.

**Internal DIY callers forward the token** (they already resolve the caller
via `resolveDiyCaller(req)` on the outer request, and called
`generatePacketPost` with a synthetic `Request` carrying no `Authorization`
header — so without this the new auth would have broken the DIY packet
flow):

- `portal/src/app/api/diy/packet/route.ts`
- `portal/src/app/api/diy/email-packet/route.ts`
- `portal/src/app/api/diy/transfer/route.ts`

Each now forwards `req.headers.get("authorization")` into the synthetic
request and no longer sends the dead `actorId` / `actorRole` in the
synthetic body. `/api/export/case` is GET-only and does not call the handler
(comment only) — untouched. No browser fetch callers of
`/api/generate-packet` exist in the tree.

## Fix 3 — Login-code lock bypass D3-1 (audit blocker B8)

**File:** `portal/src/app/api/auth/login/route.ts`

**What was wrong:** no `locked_until` check in the login route — "Resend
code" defeated the 15-minute lock (the login page resends by calling this
route again).

**What changed:** after the account lookup + founder/admin Google refusal
and **before** the code insert, the route queries the latest unused
`purpose="login"` row for the account. If
`loginCodeBlockReason(row) === "locked"` → **429** with `retryAfterSeconds`
(from `loginCodeLockSecondsLeft`) and "No new code was issued while
locked." An expired row does not block (verify-code already tells the user
to request a new code). A lookup error fails closed with a **500** naming
migration 0041. This one check covers login + resend, since resend is the
same route. Imports added: `LOGIN_CODE_LOCK_MINUTES`,
`loginCodeBlockReason`, `loginCodeLockSecondsLeft`, `LoginCodeRow`.

## Shared helper — `portal/src/lib/caseAuth.ts` (new)

Pure per-case authorisation decisions (no Supabase, no secrets,
unit-testable). Policy mirrors `myCasesScope`
(`portal/src/lib/caseReadiness.ts`):

- `canNotifyForCase(scope, isAssignedProvider)` → admin OR (provider AND
  assigned).
- `canGeneratePacketForCase(scope, isCaseClient, isAssignedProvider)` →
  admin OR own-client OR (provider AND assigned).

## Verification

### New smoke — `portal/scripts/smoke-security-auth-fixes.ts`: **51/51 PASS**

Run with `npx -y tsx scripts/smoke-security-auth-fixes.ts`. Code-level,
fake data only, no DB, no network (the one fetch in §5 is a local stub).
Covers:

- Pure participation decisions for every role (admin / provider assigned /
  provider unassigned / client own / client other / signed-out).
- **Signed-out → 401 on both routes** (fake env vars so `resolveDiyCaller`
  reaches the empty-token check with no network call).
- Source checks: caller resolved first, participation enforced, body actor
  ignored, lock check before the insert.
- `notifyStage` token-as-header-only + stripped from the JSON body.
- Rate limit allows exactly 10 then blocks the 11th with
  `retryAfterSeconds > 0`.
- Lock decisions with fake `login_codes` rows via `pickLatestUnusedCode`:
  locked blocks, expired does not block, used row invisible,
  `password_reset` row invisible to login, no rows = nothing to block,
  fresh row allows.
- Prices still **132**.

### Regressions — all pass

| Smoke | Result |
|---|---|
| `smoke-diy-flow` | 201 pass |
| `smoke-diy-extras` | 61 pass |
| `smoke-diy-save-resume` | 67 pass |
| `smoke-status-sync` | 107/107 pass |
| `smoke-founder-routing-passwords` | 34/34 pass |

### Type check — `npx tsc --noEmit`: **exit 0, zero errors**

Final run Dec 3, 2026 ~5:03 PM EST. (An earlier tsc attempt was interrupted
by a service restart — outcome unknown, re-ran. The first completed tsc
showed exactly 3 errors, all mine in `generate-packet/route.ts`:
`accountRow` redeclared — my insert collided with the existing
client-account read later in the file; fixed by renaming mine to
`callerAccountRow` — then tsc 0.) Note: this tsc ran **before** the
dashboard build landed its new route file (see Build below).

### Full build — `npm run build`: **FAILED — on another build's file, not mine**

Run Dec 3, 2026 ~10:00 PM UTC on a quiet machine (waited for quiet, 6
checks; two concurrent `next build` processes had been running, load
10.42). `BUILD_EXIT:1`. Compilation succeeded; the failure is at the
"Linting and checking validity of types" step:

```
./src/app/api/preparer-dashboard/route.ts:33:33
Type error: Cannot find module '@/lib/supabaseServer' or its corresponding type declarations.
```

- `src/app/api/preparer-dashboard/route.ts` (mtime 2026-12-03 22:03:36 UTC —
  landed one minute before this build ran) imports `@/lib/supabaseServer`
  (line 33) and `@/lib/diyAuth` (line 34). **Neither module exists anywhere
  in the tree** (`ls` confirms both missing; the route is the only file
  referencing them).
- **Owner: the dashboard honesty fix build** (spawned Dec 3 ~4:51 PM from
  the same audit fix list; owns preparer dashboard demo mounts +
  server-side role gate). Its file landed mid-work; the lib files are
  presumably still to come from that build. **Not fixed here** — other
  builds' files are out of scope for this task.
- No failure in any file touched by this build. The build must be re-run
  after the dashboard build lands its libs (or fixes the imports), and the
  push coordinator must re-verify `tsc 0` + a green build on the
  then-current tree before pushing.

## Open live-verification steps (needs a live server + real accounts)

The smoke proves the decisions + the signed-out 401s code-level. **NOT
proven here** — list for after push:

1. Signed-in non-participant → 404 on both `/api/notify-stage` and
   `/api/generate-packet`.
2. Participant call succeeds end to end on both routes (incl. the DIY
   packet flow through the forwarded token).
3. The lock end to end: request a code → 3 wrong codes → request another
   code → 429; after expiry → works.
4. The rate limit tripping against a live server.

## Files changed (11 — see `~/workspace/itfw-security-auth-fixes-push-manifest.txt`)

- `portal/src/lib/caseAuth.ts` — new
- `portal/src/lib/rateLimit.ts` — `NOTIFY_STAGE_LIMIT` added
- `portal/src/lib/notify.ts` — `accessToken` (header-only, stripped from body)
- `portal/src/app/api/notify-stage/route.ts` — Fix 1
- `portal/src/app/api/generate-packet/route.ts` — Fix 2
- `portal/src/app/api/diy/packet/route.ts` — token forwarding
- `portal/src/app/api/diy/email-packet/route.ts` — token forwarding
- `portal/src/app/api/diy/transfer/route.ts` — token forwarding
- `portal/src/app/api/auth/login/route.ts` — Fix 3 (D3-1)
- `portal/scripts/smoke-security-auth-fixes.ts` — new, 51/51
- `portal/docs/security-auth-fixes-2026-12-03.md` — this report

## Not done / deliberately out of scope

- No resend-confirmation endpoint (founder decision required — not approved).
- Migration 0041 untouched (founder confirmation of its live status required).
- No other build's files touched (popup, agreement, audio, qualifier,
  checker, homepage, removal, stay-and-return, four-feature, dashboard
  honesty).
- No push — a separate push coordinator handles it after the push wave.
