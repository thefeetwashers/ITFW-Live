# Google Connections — Build Report (Dec 1, 2026)

Real Google OAuth for the ITFW portal: Calendar, Drive, Gmail.
Built Dec 1, 2026. Fake credentials only — no real Google API was
called in any test; no Google Cloud resource was created in this
build. The founder's live steps (create the Cloud project + consent
screen + OAuth client, set the three env vars, run migration 0040,
redeploy) are in §5–§7 below.

## 1. What was built

### OAuth flow (new `portal/src/lib/googleOAuth.ts`, plain fetch — no `googleapis` dependency)
- `POST/GET /api/google-connections/connect` — Bearer-verified
  (resolveDiyCaller); the professional is sent to Google with the
  Immigration OAuth client. State is an HMAC-SHA256-signed httpOnly
  cookie (signed under the existing `MSG_ENCRYPTION_KEY` — no second
  encryption key). GET returns the URL as JSON for callers that want
  it; POST redirects straight to Google. Only professional roles
  (preparer / attorney / nonprofit) may connect; clients, students
  and admins get 403.
- `GET /api/google-connections/callback` — verifies the state
  cookie + query state (mismatch / tampered / expired > 10 min
  fails closed), exchanges the code for tokens, fetches the Gmail
  profile email, and stores the tokens. **An exchange that returns
  no refresh token THROWS — a partial connection is never stored.**
  On success it upserts one row per product (calendar, drive,
  gmail) in `google_connections` and redirects to the caller's
  return page with `?google=connected`.
- `GET /api/google-connections/status` — Bearer-verified; a live
  tokeninfo check per product. "connected" only when Google says
  the token is still valid. Falls back to a stored-token
  `not_connected` state instead of a fake success when the
  tokeninfo call fails.
- `POST /api/google-connections/disconnect` — revokes the token at
  Google, then deletes the row(s) for that product (or all three).
  404 when nothing was connected.
- Tokens are stored **ENCRYPTED** (AES-256-GCM, the same format as
  BYO messaging, under the server-only `MSG_ENCRYPTION_KEY`) in
  `google_connections.enc_tokens`. No plaintext token column
  exists anywhere. `packGoogleTokens` throws when the key is
  missing — there is no plaintext fallback. Tokens are never
  logged and never returned to the browser. Access tokens refresh
  transparently (refresh token is kept when Google omits a new
  one); a dead refresh token deletes the row and returns
  `not_connected`, never a stale "connected".

### Scopes (least privilege — exactly four, nothing broader)
| Product | Scope |
|---|---|
| Calendar | `https://www.googleapis.com/auth/calendar.events` |
| Drive | `https://www.googleapis.com/auth/drive.file` (app-created files only — NOT full Drive scope) |
| Gmail | `https://www.googleapis.com/auth/gmail.send` |
| Gmail | `https://www.googleapis.com/auth/gmail.readonly` (used ONLY for `gmail.users.getProfile` on the live status check — the portal never lists or reads messages) |

The auth URL requests `access_type=offline` + `prompt=consent` so
Google returns a refresh token, and `include_granted_scopes=false`
so no extra scope is silently added.

### UI (rewritten `portal/src/components/google/GoogleConnectionsPanel.tsx`)
The panel self-resolves the account id via `/api/me`, fetches live
status on mount, calls the real connect / disconnect endpoints and
navigates to the returned Google URL. It shows the connected Google
account (email), which scopes are granted per product, per-product
Connect / Disconnect, and honest "Not connected" + reason text when
the OAuth client is not configured yet. The redirect URI is NOT
hardcoded to one domain — it comes from `GOOGLE_REDIRECT_URI`
(defaulting from `NEXT_PUBLIC_APP_URL`), so the portal move to
`immigration.niptei.com/app` only needs the env var changed.

### Real uses (one per service)
- **Calendar** — `POST /api/business-tools/calendar` (rewritten):
  syncs a CONFIRMED `appointments` row to the connected Google
  Calendar (primary). Video appointments get a Meet link
  (`conferenceData.createRequest`, requestId = appointment id).
  Idempotent via `appointments.google_event_id` — a second sync
  returns `alreadySynced` instead of creating a duplicate event.
  GET reports the real connected state and the stored event id.
  **Booking requests are NOT auto-synced**: `preferred_time` /
  `proposed_time` are free text and no confirmed time exists until
  a professional confirms — `PATCH /api/bookings` is unchanged
  (verified in smoke: it contains no Google event creation).
- **Gmail** — new sender source `byo_google_gmail` in the
  in-dashboard email composer (`src/lib/dashboardEmail.ts` +
  `src/app/api/dashboard-email/route.ts`): when the professional
  has Gmail connected and picks "My own Gmail (Google — BYO)", the
  message sends via `gmail.users.messages.send` from their own
  account. **AWS SES stays the platform sender** for system mail
  (login codes, registration confirmation) — untouched. Gmail is
  optional: without a connection the composer falls back to SES /
  BYO messaging as before; a Google send failure returns an honest
  `google_send_failed` error.
- **Drive** — `POST /api/google-connections/drive`: uploads an
  owned vault document to the professional's Drive
  (multipart/related, `drive.file` only) and stores
  `drive_file_id` + `drive_file_link` on the document. Ownership
  is checked first (document `uploaded_by` or case
  `assigned_provider_id` must be the caller). Idempotent: a
  document that already has a `drive_file_id` returns
  `alreadyUploaded`.

### Migration 0040 (new — NOT run live)
`supabase/migrations/0040_itfw_google_oauth_tokens.sql` — alters
only:
- `google_connections`: + `enc_tokens text` (encrypted token
  blob; `credentials` kept for the old reference-style rows).
- `appointments`: + `google_event_id text` (idempotency key).
- `documents`: + `drive_file_id text`, `drive_file_link text`.
No new table, no RLS change (the 0030 policies already cover
owner-only access).

### Other files touched
- `portal/src/lib/googleIntegrations.ts` — Gmail scopes now
  include `gmail.readonly`; the setup steps say step 1 = create a
  NEW Google Cloud project for Immigration, step 4 = the exact
  redirect URI, step 5 = the exact env names, step 6 = "Token
  exchange built" (was a TODO).
- `portal/src/lib/googleWorkspace.ts` — `googleWorkspaceConnectState`
  founder steps updated (own project + own client, env vars,
  consent-screen verification for Drive + Gmail) instead of the
  old "add scopes to the existing client" wording, which would
  have pointed at the Florida project.
- `portal/src/lib/businessTools.ts` — `googleEventId` on
  `CalendarEvent` + `AppointmentRowInput`; `CALENDAR_CONNECTED`
  constant; the merge sets `googleEventId`.
- `portal/src/app/api/google-connections/route.ts` — rewritten:
  real status via the shared builder, connect/disconnect
  delegation to the real flow, `save_contact` now accepts
  `accountId`; the old static "not_connected" answers are gone.
- `portal/src/components/preparer/PreparerDashboard.tsx` —
  comment only: the Google panel is live code now.

## 2. Env vars (DOCUMENTED — NOT set by this build)

| Variable | Value / source |
|---|---|
| `GOOGLE_CLIENT_ID` | From the NEW Immigration OAuth client (Web application), created in the NEW Immigration Google Cloud project (§5). |
| `GOOGLE_CLIENT_SECRET` | Same client, same project. |
| `GOOGLE_REDIRECT_URI` | The callback URL registered on that client, e.g. `https://immigration-niptei.vercel.app/api/google-connections/callback` — after the portal move to `immigration.niptei.com/app`, `https://immigration.niptei.com/app/api/google-connections/callback`. When unset, it defaults to `${NEXT_PUBLIC_APP_URL}/api/google-connections/callback`. |
| `MSG_ENCRYPTION_KEY` | Already set in Vercel (BYO messaging). Reused — do NOT create a second encryption key. |

All four go in Vercel project `immigration-niptei`
(Production + Preview), like the other portal vars. The portal
answers honest `google_oauth_not_configured` (501) until all
three Google vars are present — nothing looks connected before
then.

## 3. Separation rule (hard rule, founder Nov 19, 2026)

Immigration gets its OWN Google Cloud project + OAuth client.
**Do NOT reuse the Florida app's Google Cloud project
478171819242 or its OAuth client/secret, and do NOT touch the
Florida platform's Google setup in any way.** This build never
created or touched any Google Cloud resource. The Supabase Auth
Google sign-in (already configured, same Supabase project) is a
separate client and is NOT reused for the API scopes.

## 4. Verification (fake credentials only)

- `npx tsc --noEmit` — exit 0.
- `npm run build` — exit 0 (144 static pages). New routes
  present: `/api/google-connections`, `/callback`, `/connect`,
  `/disconnect`, `/drive`, `/status`, `/api/business-tools/calendar`,
  `/api/dashboard-email`.
- `scripts/smoke-google-connections.ts` — **61/61 checks passed**
  (connect URL shape + scopes, state validation + mocked token
  exchange, encrypted storage with no plaintext, status/disconnect
  behaviour, UI wiring, calendar idempotency + no booking
  auto-sync, Gmail send, Drive upload, migration 0040 text,
  locked prices still 132).
- Regressions: `smoke-stripe-connect` 49/49,
  `smoke-byo-messaging` 46/46, `smoke-fullstack-sweep` 28/28,
  `smoke-diy-flow` 201/201, `smoke-real-cases` 75/75.
- Locked prices still 132. `/api/checkout`, `/api/stripe/webhook`,
  `stripeConnect.ts`, `/api/my-cases`, and the static v33 site
  untouched. No migration was run live; no redeploy was done in
  this build.

## 5. Live setup — OAuth consent screen + client (parent + founder)

1. **New Google Cloud project** (founder's Google sign-in):
   create a project named e.g. "Immigration with NIPTEI" — never
   the Florida project 478171819242.
2. **Enable APIs** in that project: Google Calendar API,
   Google Drive API, Gmail API.
3. **OAuth consent screen** (APIs & Services → OAuth consent
   screen): User type **External**. App name "Immigration with
   NIPTEI", user support email + developer contact =
   nipteiapp@gmail.com. **Scopes — add exactly these four:**
   `.../auth/calendar.events`, `.../auth/drive.file`,
   `.../auth/gmail.send`, `.../auth/gmail.readonly`.
   Note: `drive.file` is a **sensitive** scope; `gmail.send` /
   `gmail.readonly` are **restricted** — Google will ask for
   verification before the app can be published.
4. **Test vs production publishing:** while the consent screen is
   in **Testing**, only the test users you add can connect (add
   the founder + the test professional). Publish to
   **Production** only after Google's verification for the
   sensitive/restricted scopes completes — until then the app
   shows Google's "unverified app" warning to new users.
5. **OAuth client** (Credentials → Create Credentials → OAuth
   client ID, type **Web application**): name it e.g.
   "ITFW Portal API". **Authorized redirect URIs — add exactly:**
   `https://immigration-niptei.vercel.app/api/google-connections/callback`
   (and, after the portal move,
   `https://immigration.niptei.com/app/api/google-connections/callback`).
   Copy the Client ID + Client Secret.
6. **Vercel** (project `immigration-niptei`, Production +
   Preview): set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `GOOGLE_REDIRECT_URI` (to the callback URL in step 5).
   `MSG_ENCRYPTION_KEY` is already set — do not rotate it (that
   would orphan the BYO messaging credentials already stored).
7. **Run migration 0040 live** in the Supabase SQL Editor for
   project Immigration (paste the file, run once, expect
   "Success. No rows returned").
8. **Redeploy** the portal (Vercel auto-deploys on the push).

## 6. What to verify live (after §5)

1. `/api/google-connections/status` with no connection returns
   all three products `not_connected` (honest, no 500).
2. As a test professional (preparer), open the Google
   Connections panel in the back office → "Connect Google" →
   Google's consent page shows exactly the four scopes → allow
   → back on the panel with "Connected" + the Google account
   email shown, per product.
3. Confirm an appointment → POST `/api/business-tools/calendar`
   → a real event appears on the connected Google Calendar (with
   a Meet link for video) → sync again → `alreadySynced`, no
   duplicate event.
4. Dashboard email composer → sender "My own Gmail (Google —
   BYO)" → send to your own address → it arrives from the
   professional's Gmail, not from updates@niptei.com.
5. Drive: upload a vault document via
   POST `/api/google-connections/drive` → the file appears in
   the professional's Drive (My Drive, uploaded by the app) and
   the document row carries `drive_file_id` + `drive_file_link`.
6. Disconnect one product → the token is revoked at Google
   (Google's "Third-party access" page no longer lists the app
   for that product) and the row is gone in Supabase.
7. Platform mail is unchanged: a login-code email still comes
   from updates@niptei.com via AWS SES.

## 7. Known limits (honest)

- Google's consent-screen verification for the sensitive /
  restricted scopes is NOT done and cannot be done by code —
  the app stays in Testing (test users only) until Google
  approves it.
- One Google account grants all three product scopes at once;
  per-product connect is a UI affordance on top of the same
  grant (disconnecting one product revokes that product's token
  row; the other two keep working).
- Access tokens are refreshed on demand per call, not on a
  schedule; a token that expires between calls is refreshed
  silently on the next use.
- The live status check uses `tokeninfo` (a Google endpoint) on
  every status call — if Google is unreachable, status falls
  back to `not_connected` instead of a fake "connected".
- No Google Cloud resource was created or touched by this build;
  nothing in the Florida app was touched.
