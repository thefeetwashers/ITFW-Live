// Smoke test for Google connections — src/lib/googleOAuth.ts +
// the four /api/google-connections/* routes + Calendar sync (POST
// /api/business-tools/calendar) + Gmail send (dashboard-email
// byo_google_gmail) + Drive upload (POST /api/google-connections/
// drive) + migration 0040.
//
// Code-level only, FAKE credentials only — no real Google API is
// ever called: global fetch is stubbed to return canned Google
// responses, and no live Supabase call is ever made. The route
// files are checked by text (they use next/headers cookies(), which
// cannot run outside Next.js). Run with:
//   npx -y tsx scripts/smoke-google-connections.ts
//
// Asserts:
//   1. Config: no env -> googleOAuthConfig() null and
//      missingGoogleOAuthEnvs lists GOOGLE_CLIENT_ID,
//      GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI (or
//      NEXT_PUBLIC_APP_URL) and MSG_ENCRYPTION_KEY. With fake env
//      set, the redirect URI defaults from NEXT_PUBLIC_APP_URL and
//      GOOGLE_REDIRECT_URI wins when set.
//   2. Auth URL shape: Google authorize endpoint, client_id,
//      redirect_uri, response_type=code, all four scopes,
//      access_type=offline, prompt=consent,
//      include_granted_scopes=false, state present.
//   3. State cookie: build -> verify round-trips accountId +
//      returnTo; tampered signature fails; wrong query state fails;
//      expired state fails; safeReturnTo rejects absolute URLs,
//      //host and backslashes (falls back to /preparer-dashboard).
//   4. Token exchange (mocked fetch): returns access + refresh;
//      a response without a refresh token throws (never a partial
//      connection). Refresh returns a new access token and keeps
//      the old refresh token when Google omits one.
//   5. Profile + tokeninfo (mocked): getGoogleProfileEmail returns
//      the Gmail address; tokeninfo valid -> valid:true, 400 ->
//      valid:false.
//   6. Calendar create (mocked): returns event id + Meet link for
//      video; no conferenceData is sent when video is false.
//   7. Gmail send (mocked): returns a message id; the raw body
//      decodes to the To/Subject/text.
//   8. Drive upload (mocked): returns file id + view link; the
//      request is multipart/related with the file name in it.
//   9. Token encryption: pack/unpack round-trips; the blob never
//      contains the plaintext refresh token; a different key cannot
//      unpack it (null); pack throws without a key (no plaintext
//      fallback).
//  10. Migration 0040 text: enc_tokens on google_connections,
//      google_event_id on appointments, drive_file_id + drive_file_link
//      on documents; no plaintext token column anywhere.
//  11. Route files: connect (POST+GET, startGoogleConnect),
//      callback (verifyGoogleStateCookie, exchangeGoogleCode,
//      saveGoogleTokens), status (resolveDiyCaller,
//      buildGoogleConnectionStatus), disconnect (revokeGoogleToken,
//      deleteGoogleConnectionRows), drive (uploadGoogleDriveFile,
//      ownership check on uploaded_by / assigned_provider_id).
//  12. Panel wiring: GoogleConnectionsPanel calls
//      /api/google-connections/connect, /status and /disconnect and
//      navigates to the returned Google URL.
//  13. Calendar route: POST sync exists (createGoogleCalendarEvent,
//      google_event_id, alreadySynced); GET selects google_event_id.
//  14. Dashboard email: byo_google_gmail in SENDER_SOURCES +
//      SENDER_SOURCE_LABELS; resolveSenderSource has the google
//      branch; the route sends via sendGoogleGmail.
//  15. Bookings PATCH unchanged: no Google event is created on a
//      booking decision (requests stay collected-only —
//      preferred_time / proposed_time are free text, no confirmed
//      time exists to sync).
//  16. googleIntegrations: Gmail scopes include gmail.readonly;
//      the setup steps name the OWN Cloud project and forbid reusing
//      the Florida project 478171819242; step 6 says the token
//      exchange is BUILT.
//  17. (Locked prices check lives at §24 — renumbered when §19,
//      §21 and §23 were added.)
//  18. Status flap + reconnect + disconnect (Dec 1, 2026 —
//      live-test defects): the status endpoint read "Not connected"
//      on most fresh loads and "Connected" only after the page sat
//      idle; a second reconnect completed consent but the stored
//      rows stayed frozen; disconnect revoked at Google but left
//      the rows 'connected'. The live-status GET routes are now
//      force-dynamic + no-store, the callback verifies the save
//      landed, the disconnect verifies the delete, and the panel
//      keeps loading/unverified distinct from not-connected.
//  19. Status read executes (Dec 1, 2026 — final re-test defect):
//      the panel still read "Not connected" for 9+ minutes while
//      3 connected rows existed, and listed "Scopes connected"
//      lines next to the Not connected labels. Proved by execution
//      (probe, Dec 1, 2026): buildGoogleConnectionStatus returns
//      "Connected — <email>" when the rows are found for the
//      queried id, and exactly the live "Not connected" labels
//      when no rows exist for that id — so the read was finding
//      zero rows for the resolved login. Fixes: the defaults no
//      longer seed scopes (a not-connected product must never
//      show "Scopes connected"); the status payload carries the
//      resolved account id, rows found and a diagnosis, and the
//      panel shows it with a Check again button; after a
//      ?google=connected redirect the panel re-checks once when
//      the first read still shows nothing connected.
//  20. (Locked prices check lives at §24 — renumbered when §19,
//      §21 and §23 were added.)
//  21. Identity mismatch — failed reads surface + the resolved id
//      is shown (Dec 1, 2026 — final re-test #3 defect): the panel
//      said "Not connected (0 rows found)" for
//      nipteiapp+gmailfinal5@gmail.com while 3 connected rows
//      existed under that login's accounts.id. Code inspection
//      + the schema (accounts.email unique, accounts.auth_user_id
//      unique) prove every route already resolves to the SAME
//      canonical id — public.accounts.id via resolveDiyCaller —
//      so the live read either failed silently or ran for the
//      wrong login, and neither was visible. Fixes: the loader
//      now THROWS on a read error (a failed read is not "no
//      connection"); the status builder retries once and surfaces
//      readError; the panel shows the resolved account id and a
//      distinct read-error state; getGoogleAccessToken returns
//      read_error (never not_connected) when the read fails;
//      disconnect tolerates a failed load but says so. Executed
//      here with an in-memory fake Supabase (no network): save
//      under id X then read with X reads Connected; read with Y
//      reads Not connected; a failing read surfaces readError; a
//      fail-once read succeeds on retry; disconnect deletes
//      exactly the rows the save stored.
//  22. Caller-authenticated reads (Dec 3, 2026 — re-test #4
//      defect): the status route already Bearer-verified the
//      caller and read with the service client, the deployed code
//      was verified byte-identical to the source on GitHub, and
//      the panel STILL read "Not connected (0 rows found)" while
//      3 connected rows existed under exactly the account id the
//      panel checked, with no read-error state. A service-role
//      query cannot return 0 rows with no error for existing rows;
//      the only condition that yields exactly that is the
//      effective role not being service_role, so the owner-only
//      RLS policy silently filters every row. Fix: user-facing
//      reads of the caller's OWN google_connections rows run AS
//      THE CALLER (their own JWT + the anon key), so the
//      owner-only policy matches by design and the read no longer
//      depends on the service key; getGoogleAccessToken takes an
//      optional client and the status builder passes its client
//      through to the token check; a misconfigured service key
//      is named at runtime (getGoogleServiceKeyProblem) instead
//      of silently emptying a read. The OAuth callback save keeps
//      the service client (it has no user token). Executed here
//      with the in-memory fake Supabase (no network): a provided
//      client serves the token without Supabase env; the status
//      builder reports Connected + tokenValid true through the
//      caller client; the key-role check names an anon key, clears
//      a service-role key, and cannot judge an opaque key.
//  23. Disconnect row cleanup (Dec 3, 2026 — re-test #4
//      defect): disconnect reported success while 3 connected
//      rows remained, because the verify re-read used the same
//      client as the delete and saw the same empty result. Fix:
//      the exact deleted count is compared against the rows the
//      load found, the delete is retried with the service client
//      when the count is short, the final re-read uses both
//      clients, and both disconnect routes fail closed on the
//      same shared check. Executed here with mocks: a normal
//      disconnect, a delete that silently removes nothing
//      (detected, fails the check), the service-client retry
//      recovering it, and a blind read (detected by the service
//      verify, recovered by the service retry).
//  24. Locked prices untouched: LOCKED_STRIPE_PRICE_COUNT is 132.
//  25. Status-read cross-check (Dec 3, 2026 — Test Two live
//      regression): a fresh dummy preparer connected Google and
//      3 connected rows existed under the checked account id,
//      yet the panel persistently read "Not connected (0 rows
//      found)" while the read code was byte-identical to the
//      version that had proved Connected hours earlier (the
//      95899c0 disconnect fix touched only the disconnect path).
//      The status builder now cross-checks a zero-row primary
//      read with a second (service) client — rows found there
//      prove the primary read was blind, so the verify client's
//      rows are used and the diagnosis says so; both clients
//      agreeing on zero rows is genuinely not connected. The
//      panel also renders serviceKeyProblem now (returned by the
//      API since Dec 3 but never displayed).
//  26. False-positive Connected after disconnect (Dec 3, 2026 —
//      the cross-check fix proved live in one direction only):
//      with 3 rows stored the panel read Connected, the disconnect
//      deleted the rows (3 → 0, no manual deletion — that half is
//      PROVEN live), but the panel STILL showed all three services
//      Connected with "Connected — verified live with Google just
//      now" plus the "Disconnect may not have completed" warning,
//      even after a full reload with an empty table. The status
//      builder cannot produce Connected from 0 rows (the defaults
//      are not_connected and the label needs connectedAt), so the
//      payload the panel rendered was the stale pre-disconnect
//      one. Fixes: the panel's status fetch sends cache:
//      "no-store" (same for the dashboard-email composer's status
//      fetch, which would otherwise keep offering BYO Gmail after
//      a disconnect); a failed status read clears the stale
//      Connected state instead of leaving it on screen; a VERIFIED
//      disconnect (rowsDeleted covers the load, rowsRemaining 0)
//      sets the not-connected state from the disconnect response
//      itself, and only a FRESH connected re-read can contradict
//      it; both disconnect routes return the MEASURED
//      rowsRemaining instead of a hardcoded 0. Executed here with
//      the in-memory fake Supabase: status after a verified
//      delete reads Not connected (never a live-verified note), a
//      blind primary + an empty verify read agree on zero, and
//      the disconnect counts satisfy the panel's verified
//      condition while a 0-row delete does not.
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { randomBytes, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.GOOGLE_REDIRECT_URI = "";
process.env.NEXT_PUBLIC_APP_URL = "";
process.env.MSG_ENCRYPTION_KEY = "";

import * as google from "../src/lib/googleOAuth";
import { GOOGLE_SCOPES, GOOGLE_OAUTH_SETUP_STEPS, defaultGoogleConnections } from "../src/lib/googleIntegrations";
import { LOCKED_STRIPE_PRICE_COUNT } from "../src/lib/stripePrices";

const file = (p: string) => readFileSync(`${__dirname}/${p}`, "utf8");

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 1. Config: nothing set -> null + the missing list.
  check("no env -> config null", google.googleOAuthConfig() === null);
  const missing = google.missingGoogleOAuthEnvs();
  check("missing envs list the three OAuth vars + encryption key",
    missing.includes("GOOGLE_CLIENT_ID") &&
    missing.includes("GOOGLE_CLIENT_SECRET") &&
    missing.some((m) => m.startsWith("GOOGLE_REDIRECT_URI")) &&
    missing.includes("MSG_ENCRYPTION_KEY"));

  // Fake env for the rest of the script.
  const key = randomBytes(32).toString("base64");
  process.env.MSG_ENCRYPTION_KEY = key;
  process.env.GOOGLE_CLIENT_ID = "fake-client-id.apps.googleusercontent.com";
  process.env.GOOGLE_CLIENT_SECRET = "fake-client-secret";
  process.env.NEXT_PUBLIC_APP_URL = "https://immigration.niptei.com/app";
  const cfg = google.googleOAuthConfig();
  check("fake env -> config present", cfg !== null);
  check("redirect URI defaults from NEXT_PUBLIC_APP_URL",
    cfg!.redirectUri === "https://immigration.niptei.com/app/api/google-connections/callback");
  process.env.GOOGLE_REDIRECT_URI = "https://immigration-niptei.com/app/api/google-connections/callback";
  check("GOOGLE_REDIRECT_URI wins over the default",
    google.googleOAuthConfig()!.redirectUri === "https://immigration-niptei.com/app/api/google-connections/callback");
  delete process.env.GOOGLE_REDIRECT_URI;

  // 2. Auth URL shape.
  const built = google.buildGoogleStateCookie("acct-123", "/preparer-dashboard");
  check("state cookie builds", built !== null);
  const url = new URL(google.buildGoogleAuthUrl(cfg!, built!.state));
  check("auth URL is Google authorize",
    url.origin === "https://accounts.google.com" && url.pathname === "/o/oauth2/v2/auth");
  check("auth URL carries client_id + redirect_uri + code flow",
    url.searchParams.get("client_id") === "fake-client-id.apps.googleusercontent.com" &&
    url.searchParams.get("redirect_uri") === cfg!.redirectUri &&
    url.searchParams.get("response_type") === "code");
  const scopes = (url.searchParams.get("scope") ?? "").split(" ");
  check("auth URL requests exactly the four least-privilege scopes",
    scopes.length === 4 &&
    scopes.includes("https://www.googleapis.com/auth/calendar.events") &&
    scopes.includes("https://www.googleapis.com/auth/drive.file") &&
    scopes.includes("https://www.googleapis.com/auth/gmail.send") &&
    scopes.includes("https://www.googleapis.com/auth/gmail.readonly"));
  check("auth URL forces offline + consent (refresh token)",
    url.searchParams.get("access_type") === "offline" &&
    url.searchParams.get("prompt") === "consent" &&
    url.searchParams.get("include_granted_scopes") === "false");
  check("auth URL state matches the cookie state",
    url.searchParams.get("state") === built!.state);

  // 3. State cookie verification.
  const verified = google.verifyGoogleStateCookie(built!.cookieValue, built!.state);
  check("state verifies and round-trips accountId + returnTo",
    verified !== null && verified.accountId === "acct-123" && verified.returnTo === "/preparer-dashboard");
  const [payload, sig] = built!.cookieValue.split(".");
  check("tampered signature fails",
    google.verifyGoogleStateCookie(`${payload}.tampered`, built!.state) === null);
  check("wrong query state fails",
    google.verifyGoogleStateCookie(built!.cookieValue, "other-state") === null);
  check("missing cookie fails",
    google.verifyGoogleStateCookie(null, built!.state) === null);
  const oldPayload = Buffer.from(JSON.stringify({
    state: "old-state", accountId: "acct-123", returnTo: "/portal",
    createdAt: Date.now() - 11 * 60 * 1000,
  })).toString("base64url");
  const oldSig = createHmac("sha256", Buffer.from(key, "base64")).update(oldPayload).digest("base64url");
  check("expired state fails",
    google.verifyGoogleStateCookie(`${oldPayload}.${oldSig}`, "old-state") === null);
  check("safeReturnTo rejects absolute URLs and //host",
    google.safeReturnTo("https://evil.com/x") === "/app/preparer-dashboard" &&
    google.safeReturnTo("//evil.com/x") === "/app/preparer-dashboard" &&
    google.safeReturnTo("/\\evil") === "/app/preparer-dashboard" &&
    google.safeReturnTo("") === "/app/preparer-dashboard");
  check("safeReturnTo keeps a same-origin path (under /app)",
    google.safeReturnTo("/back-office") === "/app/back-office");
  check("safeReturnTo is idempotent on an already-/app path",
    google.safeReturnTo("/app/portal") === "/app/portal");

  // ---- Mocked Google fetch from here on. ----
  const calls: { url: string; body: string; headers: Record<string, string> }[] = [];
  const realFetch = globalThis.fetch;
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async (input: unknown, init?: { body?: unknown; headers?: Record<string, string> }) => {
    const url = String(input);
    let body = "";
    const rawBody = (init as { body?: unknown } | undefined)?.body;
    if (typeof rawBody === "string") body = rawBody;
    else if (rawBody instanceof Uint8Array || Buffer.isBuffer(rawBody)) body = Buffer.from(rawBody as Uint8Array).toString("utf8");
    calls.push({ url, body, headers: (init as { headers?: Record<string, string> } | undefined)?.headers ?? {} });
    const json = (data: unknown, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => data });
    // NOTE: tokeninfo must be checked BEFORE token — the tokeninfo
    // URL starts with the token URL prefix.
    if (url.startsWith("https://oauth2.googleapis.com/tokeninfo")) {
      if (url.includes("bad-token")) return json({ error: "invalid_token" }, false);
      return json({ expires_in: "3500", scope: "https://www.googleapis.com/auth/gmail.readonly" });
    }
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      const params = new URLSearchParams(body);
      if (params.get("grant_type") === "authorization_code") {
        if (params.get("code") === "no-refresh-code") {
          return json({ access_token: "ya29.access-only", expires_in: 3600, token_type: "Bearer" });
        }
        return json({
          access_token: "ya29.fake-access",
          refresh_token: "1//fake-refresh",
          expires_in: 3600,
          scope: "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly",
          token_type: "Bearer",
        });
      }
      // refresh_token grant
      return json({ access_token: "ya29.fake-access-2", expires_in: 3600, token_type: "Bearer" });
    }
    if (url.startsWith("https://gmail.googleapis.com/gmail/v1/users/me/profile")) {
      return json({ emailAddress: "pro@example.com" });
    }
    if (url.startsWith("https://www.googleapis.com/calendar/v3/calendars/primary/events")) {
      return json({ id: "evt_fake123", htmlLink: "https://calendar.google.com/event?eid=fake", hangoutLink: "https://meet.google.com/fake-meet" });
    }
    if (url.startsWith("https://gmail.googleapis.com/gmail/v1/users/me/messages/send")) {
      return json({ id: "msg_fake123" });
    }
    if (url.startsWith("https://www.googleapis.com/upload/drive/v3/files")) {
      return json({ id: "drive_fake123", webViewLink: "https://drive.google.com/file/d/fake/view" });
    }
    if (url.startsWith("https://oauth2.googleapis.com/revoke")) {
      return json({});
    }
    throw new Error(`unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    // 4. Token exchange.
    const exchanged = await google.exchangeGoogleCode(cfg!, "auth-code-123");
    check("exchange returns access + refresh tokens",
      exchanged.accessToken === "ya29.fake-access" && exchanged.refreshToken === "1//fake-refresh" && exchanged.expiresIn === 3600);
    await assert.rejects(() => google.exchangeGoogleCode(cfg!, "no-refresh-code"));
    check("exchange without a refresh token throws (never a partial connection)", true);
    const refreshed = await google.refreshGoogleAccessToken(cfg!, "1//fake-refresh");
    check("refresh returns a new access token and keeps the old refresh token",
      refreshed.accessToken === "ya29.fake-access-2" && refreshed.refreshToken === "1//fake-refresh");

    // 5. Profile + tokeninfo.
    check("getProfile returns the Gmail address",
      (await google.getGoogleProfileEmail("ya29.fake-access")) === "pro@example.com");
    const valid = await google.checkGoogleAccessToken("ya29.fake-access");
    check("tokeninfo valid -> valid:true", valid.valid === true);
    const invalid = await google.checkGoogleAccessToken("bad-token");
    check("tokeninfo 400 -> valid:false", invalid.valid === false);

    // 6. Calendar create.
    const event = await google.createGoogleCalendarEvent("ya29.fake-access", {
      summary: "Immigration with NIPTEI — video appointment",
      description: "Immigration with NIPTEI appointment. Case case-1.",
      startIso: "2026-12-02T15:00:00-05:00",
      endIso: "2026-12-02T15:30:00-05:00",
      timeZone: "America/New_York",
      video: true,
    });
    check("calendar create returns event id + Meet link",
      event.eventId === "evt_fake123" && event.meetLink === "https://meet.google.com/fake-meet");
    const calCall = calls.find((c) => c.url.includes("/calendars/primary/events"));
    check("video event requests conferenceData",
      !!calCall && calCall.body.includes("hangoutsMeet"));
    calls.length = 0;
    await google.createGoogleCalendarEvent("ya29.fake-access", {
      summary: "Immigration with NIPTEI — phone appointment",
      description: "Immigration with NIPTEI appointment. Case case-1.",
      startIso: "2026-12-02T15:00:00-05:00",
      endIso: "2026-12-02T15:30:00-05:00",
      timeZone: "America/New_York",
    });
    const phoneCall = calls.find((c) => c.url.includes("/calendars/primary/events"));
    check("phone event sends no conferenceData",
      !!phoneCall && !phoneCall.body.includes("hangoutsMeet"));

    // 7. Gmail send.
    const sent = await google.sendGoogleGmail("ya29.fake-access", {
      to: "client@example.com",
      subject: "Your case update",
      text: "Hello from NIPTEI.",
    });
    check("gmail send returns a message id", sent.messageId === "msg_fake123");
    const gmailCall = calls.find((c) => c.url.includes("/messages/send"));
    const raw = Buffer.from(JSON.parse(gmailCall!.body).raw as string, "base64url").toString("utf8");
    check("gmail raw body carries To/Subject/text",
      raw.includes("To: client@example.com") && raw.includes("Subject: Your case update") && raw.includes("Hello from NIPTEI."));

    // 8. Drive upload.
    const uploaded = await google.uploadGoogleDriveFile("ya29.fake-access", {
      fileName: "passport.pdf",
      mimeType: "application/pdf",
      bytes: new Uint8Array(Buffer.from("%PDF-fake")),
    });
    check("drive upload returns file id + view link",
      uploaded.fileId === "drive_fake123" && uploaded.webViewLink === "https://drive.google.com/file/d/fake/view");
    const driveCall = calls.find((c) => c.url.includes("/upload/drive/v3/files"));
    check("drive upload is multipart/related with the file name",
      !!driveCall &&
      driveCall.body.includes("passport.pdf") &&
      (driveCall.headers["Content-Type"] ?? "").includes("multipart/related"));

    // Revoke (disconnect path).
    check("revoke returns true", (await google.revokeGoogleToken("1//fake-refresh")) === true);
  } finally {
    globalThis.fetch = realFetch;
  }

  // 9. Token encryption.
  const tokens: google.GoogleTokens = {
    refresh_token: "1//super-secret-refresh-token",
    access_token: "ya29.secret-access",
    access_token_expires_at: Date.now() + 3600 * 1000,
    scope: "calendar.events",
    token_type: "Bearer",
  };
  const blob = google.packGoogleTokens(tokens);
  check("packed blob never contains the plaintext refresh token",
    !blob.includes("1//super-secret-refresh-token") && blob.length > 40);
  const back = google.unpackGoogleTokens(blob);
  check("unpack round-trips the token blob",
    back !== null && back.refresh_token === tokens.refresh_token && back.access_token === tokens.access_token);
  process.env.MSG_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  check("a different key cannot unpack the blob (null, never silent)",
    google.unpackGoogleTokens(blob) === null);
  process.env.MSG_ENCRYPTION_KEY = key;
  check("unpack of garbage returns null",
    google.unpackGoogleTokens("not-base64!!!") === null && google.unpackGoogleTokens(null) === null);
  process.env.MSG_ENCRYPTION_KEY = "";
  assert.throws(() => google.packGoogleTokens(tokens), /not configured/);
  check("pack throws without a key (no plaintext fallback)", true);
  process.env.MSG_ENCRYPTION_KEY = key;

  // getGoogleAccessToken without Supabase env -> not_configured (no live call).
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const noDb = await google.getGoogleAccessToken("acct-123", "gmail");
  check("getGoogleAccessToken without Supabase env -> not_configured, no live call",
    noDb.ok === false && (noDb as { code?: string }).code === "not_configured");

  // 10. Migration 0040 text.
  const mig = file("../../supabase/migrations/0040_itfw_google_oauth_tokens.sql");
  check("migration 0040 adds enc_tokens to google_connections",
    mig.includes("alter table public.google_connections") && mig.includes("enc_tokens"));
  check("migration 0040 adds google_event_id to appointments",
    mig.includes("alter table public.appointments") && mig.includes("google_event_id"));
  check("migration 0040 adds drive_file_id + drive_file_link to documents",
    mig.includes("alter table public.documents") && mig.includes("drive_file_id") && mig.includes("drive_file_link"));
  check("migration 0040 stores no plaintext token column",
    !/refresh_token text|access_token text/.test(mig));

  // 11. Route files.
  const connectRoute = file("../src/app/api/google-connections/connect/route.ts");
  check("connect route has POST+GET and uses startGoogleConnect",
    connectRoute.includes("export async function POST") &&
    connectRoute.includes("export async function GET") &&
    connectRoute.includes("startGoogleConnect"));
  const callbackRoute = file("../src/app/api/google-connections/callback/route.ts");
  check("callback route verifies state, exchanges the code, saves encrypted tokens",
    callbackRoute.includes("verifyGoogleStateCookie") &&
    callbackRoute.includes("exchangeGoogleCode") &&
    callbackRoute.includes("saveGoogleTokens") &&
    callbackRoute.includes("GOOGLE_OAUTH_STATE_COOKIE"));
  const statusRoute = file("../src/app/api/google-connections/status/route.ts");
  check("status route is Bearer-verified and uses the shared status builder",
    statusRoute.includes("resolveDiyCaller") && statusRoute.includes("buildGoogleConnectionStatus"));
  const disconnectRoute = file("../src/app/api/google-connections/disconnect/route.ts");
  check("disconnect route revokes at Google and deletes the rows",
    disconnectRoute.includes("revokeGoogleToken") && disconnectRoute.includes("deleteGoogleConnectionRows"));
  const googleLib = file("../src/lib/googleOAuth.ts");
  const driveRoute = file("../src/app/api/google-connections/drive/route.ts");
  check("drive route uploads via Google and checks ownership",
    driveRoute.includes("uploadGoogleDriveFile") &&
    driveRoute.includes("uploaded_by") &&
    driveRoute.includes("assigned_provider_id"));
  const legacyRoute = file("../src/app/api/google-connections/route.ts");
  check("legacy route delegates connect/disconnect to the real flow",
    legacyRoute.includes("startGoogleConnect") && legacyRoute.includes("deleteGoogleConnectionRows"));

  // 12. Panel wiring.
  const panel = file("../src/components/google/GoogleConnectionsPanel.tsx");
  const composer = file("../src/components/comms/DashboardEmailComposer.tsx");
  check("panel calls the real connect/status/disconnect endpoints",
    panel.includes("/api/google-connections/connect") &&
    panel.includes("/api/google-connections/status") &&
    panel.includes("/api/google-connections/disconnect"));
  check("panel navigates to the returned Google URL and offers Disconnect",
    panel.includes("window.location.assign") && panel.includes("Disconnect Google"));
  check("panel shows granted scopes + the connected Google account",
    panel.includes("Scopes connected") && panel.includes("Google account:"));

  // 13. Calendar route.
  const calRoute = file("../src/app/api/business-tools/calendar/route.ts");
  check("calendar POST sync exists (create event, google_event_id, alreadySynced)",
    calRoute.includes("export async function POST") &&
    calRoute.includes("createGoogleCalendarEvent") &&
    calRoute.includes("google_event_id") &&
    calRoute.includes("alreadySynced"));
  check("calendar GET selects google_event_id and reports the real connected state",
    calRoute.includes("google_event_id") && calRoute.includes("calendarConnected"));

  // 14. Dashboard email Gmail wiring.
  const emailLib = file("../src/lib/dashboardEmail.ts");
  check("byo_google_gmail is a sender source with a label",
    emailLib.includes('"byo_google_gmail"') && emailLib.includes("My own Gmail (Google — BYO)"));
  check("resolveSenderSource has the Google Gmail branch",
    emailLib.includes('args.requested === "byo_google_gmail"'));
  const emailRoute = file("../src/app/api/dashboard-email/route.ts");
  check("dashboard-email route sends via Gmail when byo_google_gmail is chosen",
    emailRoute.includes("byo_google_gmail") && emailRoute.includes("sendGoogleGmail") && emailRoute.includes("getGoogleAccessToken"));

  // 15. Bookings PATCH unchanged (requests stay collected-only).
  const bookingsRoute = file("../src/app/api/bookings/route.ts");
  check("bookings PATCH creates no Google event (no confirmed time to sync)",
    !bookingsRoute.includes("createGoogleCalendarEvent"));

  // 16. googleIntegrations.
  check("Gmail scopes include gmail.readonly",
    GOOGLE_SCOPES.gmail.includes("https://www.googleapis.com/auth/gmail.readonly") &&
    GOOGLE_SCOPES.gmail.includes("https://www.googleapis.com/auth/gmail.send"));
  const gi = file("../src/lib/googleIntegrations.ts");
  check("setup steps name the OWN project and forbid the Florida project",
    gi.includes("478171819242") && gi.includes("Do NOT reuse"));
  check("setup step 6 says the token exchange is BUILT",
    GOOGLE_OAUTH_SETUP_STEPS[5].title.includes("BUILT"));

  // 18. Status flap + reconnect + disconnect (Dec 1, 2026 —
  //     live-test defects): the status endpoint read "Not connected"
  //     on most fresh loads and "Connected" only after the page sat
  //     idle; a second reconnect completed consent but the stored
  //     rows stayed frozen; disconnect revoked at Google but left
  //     the rows 'connected'. Fixes: the live-status GET routes are
  //     force-dynamic + no-store (Next 14 caches GET route handlers
  //     by default and the raw-Request auth read does not mark them
  //     dynamic); the callback verifies the save landed before
  //     claiming "connected"; the disconnect verifies the delete
  //     (retry once, honest error while rows remain); the panel
  //     keeps "loading" and "unverified" distinct from "not
  //     connected" and warns when a disconnect does not take.
  check("status route is force-dynamic with no-store (never a cached stale read)",
    statusRoute.includes('export const dynamic = "force-dynamic"') &&
    statusRoute.includes('"Cache-Control": "no-store"'));
  const legacyStatusRoute = file("../src/app/api/google-connections/route.ts");
  check("legacy status GET route is force-dynamic with no-store",
    legacyStatusRoute.includes('export const dynamic = "force-dynamic"') &&
    legacyStatusRoute.includes('"Cache-Control": "no-store"'));
  check("connect route is force-dynamic (a cached GET would replay a spent state)",
    connectRoute.includes('export const dynamic = "force-dynamic"'));
  check("callback route is force-dynamic (the exchange + redirect must never be cached)",
    callbackRoute.includes('export const dynamic = "force-dynamic"'));
  check("callback verifies the save landed before claiming connected",
    callbackRoute.includes("loadGoogleConnectionRows") &&
    callbackRoute.includes('r.status === "connected"') &&
    callbackRoute.includes('"error", "save"'));
  check("disconnect verifies the delete through the shared helper (count check + dual-client re-read)",
    disconnectRoute.includes("deleteGoogleConnectionRows") &&
    disconnectRoute.includes("googleDisconnectCheck") &&
    googleLib.includes("rowsDeleted < rowsLoaded") &&
    googleLib.includes("rowsRemaining"));
  check("disconnect refuses to claim success while rows remain (shared fail-closed check, no revoke then)",
    googleLib.includes("could not be fully removed") &&
    googleLib.includes("Nothing was revoked") &&
    disconnectRoute.includes("googleDisconnectCheck") &&
    legacyRoute.includes("googleDisconnectCheck"));
  check("panel keeps loading distinct from not-connected (no false 'Not connected' on fresh loads)",
    panel.includes('"Checking your Google connection…"') &&
    panel.includes('statusState') &&
    panel.includes('"loading"'));
  check("panel keeps an unverified sign-in distinct from not-connected",
    panel.includes('"unverified"') &&
    panel.includes("Your sign-in could not be verified"));
  check("panel retries the status load once when the session is not restored yet",
    panel.includes("statusRetryRef") && panel.includes("2000"));
  check("panel warns when a disconnect does not take (status still connected after)",
    panel.includes("Disconnect may not have completed") &&
    panel.includes("after?.some((c) => c.status === \"connected\")"));

  // 19. Status read executes (Dec 1, 2026 — final re-test
  //     defect): the panel read "Not connected" for 9+ minutes
  //     while 3 connected rows existed, and listed "Scopes
  //     connected" lines next to the Not connected labels.
  //     Executed here with a fake Supabase client (no network, no
  //     real Google call): stored connected rows for the queried
  //     id MUST read Connected; no rows for the id MUST read Not
  //     connected with EMPTY scopes (the old defaults seeded the
  //     full scope list, so the panel printed "Scopes connected"
  //     for a product that was never connected); rows stored
  //     under a DIFFERENT id MUST read Not connected (the status
  //     is per-account — the live read found zero rows for the
  //     resolved login). Supabase env is cleared so the internal
  //     live token check cannot reach a network (it reports
  //     not_configured and the labels are unaffected — only
  //     status / labels / scopes / diagnosis are asserted here).
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const STATUS_ACCOUNT_ID = "2e2d36a5-1f5d-43a4-8a82-b3878ced0807";
  const statusBlob = google.packGoogleTokens({
    refresh_token: "fake-refresh-token",
    access_token: "fake-access-token",
    access_token_expires_at: Date.now() + 3600 * 1000,
    scope: google.GOOGLE_REQUESTED_SCOPES.join(" "),
    token_type: "Bearer",
  });
  const statusRows = [
    { product: "calendar", status: "connected", scopes: ["https://www.googleapis.com/auth/calendar.events"], google_account_email: "nipteiapp@gmail.com", connected_at: "2026-12-01T15:33:39.000Z", last_checked_at: "2026-12-01T15:33:39.000Z", enc_tokens: statusBlob },
    { product: "drive", status: "connected", scopes: ["https://www.googleapis.com/auth/drive.file"], google_account_email: "nipteiapp@gmail.com", connected_at: "2026-12-01T15:33:39.000Z", last_checked_at: "2026-12-01T15:33:39.000Z", enc_tokens: statusBlob },
    { product: "gmail", status: "connected", scopes: ["https://www.googleapis.com/auth/gmail.send", "https://www.googleapis.com/auth/gmail.readonly"], google_account_email: "nipteiapp@gmail.com", connected_at: "2026-12-01T15:33:39.000Z", last_checked_at: "2026-12-01T15:33:39.000Z", enc_tokens: statusBlob },
  ];
  // Fake Supabase client: .from().select().eq("account_id", id)
  // returns only the rows stored under that id.
  const fakeStatusClient = (rows: unknown[]) => ({
    from: () => ({
      select: () => ({
        eq: async (_col: string, val: string) => ({
          data: val === STATUS_ACCOUNT_ID ? rows : [],
          error: null,
        }),
      }),
    }),
  });
  const connectedStatus = await google.buildGoogleConnectionStatus(
    fakeStatusClient(statusRows) as never,
    STATUS_ACCOUNT_ID
  );
  check("stored connected rows read Connected for all three products",
    connectedStatus.connections.every((c) => c.status === "connected"));
  check("stored connected rows label 'Connected — <google account email>'",
    connectedStatus.connections.every((c) => c.label === "Connected — nipteiapp@gmail.com"));
  check("stored connected rows report rowsFound 3 + the resolved id",
    connectedStatus.rowsFound === 3 && connectedStatus.resolvedAccountId === STATUS_ACCOUNT_ID);
  check("stored connected rows carry no diagnosis",
    connectedStatus.diagnosis === "");
  const missingStatus = await google.buildGoogleConnectionStatus(
    fakeStatusClient([]) as never,
    STATUS_ACCOUNT_ID
  );
  check("no rows for the login reads Not connected for all three products",
    missingStatus.connections.every((c) => c.status === "not_connected"));
  check("no rows reads Not connected labels (never a Connected claim)",
    missingStatus.connections.every((c) => c.label.startsWith("Not connected")));
  check("no rows carries EMPTY scopes — never 'Scopes connected' for an unconnected product",
    missingStatus.connections.every((c) => c.scopes.length === 0));
  check("no rows reports rowsFound 0 + a diagnosis that says so",
    missingStatus.rowsFound === 0 && missingStatus.diagnosis.includes("0 rows"));
  const wrongIdStatus = await google.buildGoogleConnectionStatus(
    fakeStatusClient(statusRows) as never,
    "00000000-0000-0000-0000-000000000000"
  );
  check("rows stored under a different account id read Not connected for the queried login",
    wrongIdStatus.connections.every((c) => c.status === "not_connected") && wrongIdStatus.rowsFound === 0);
  check("defaults carry no scopes (a not-connected product claims nothing)",
    defaultGoogleConnections().every((c) => c.scopes.length === 0));
  check("status builder returns the resolved id, rows found and a diagnosis",
    googleLib.includes("resolvedAccountId") && googleLib.includes("rowsFound") && googleLib.includes("diagnosis"));
  check("status route returns the checked login email",
    statusRoute.includes("accountEmail"));
  check("panel shows the diagnosis + which login was checked, with a Check again button",
    panel.includes("diagnosis") && panel.includes("Status checked for") && panel.includes("Check again"));
  check("panel re-checks once after a ?google=connected redirect that still reads Not connected",
    panel.includes("connectedRetryRef") && panel.includes("3000"));

  // 21. Identity mismatch — failed reads surface + the resolved
  //     id is shown (Dec 1, 2026 — final re-test #3 defect).
  //     Executed with an in-memory fake Supabase (no network, no
  //     real Google call): the callback's save (saveGoogleTokens)
  //     and the status read (buildGoogleConnectionStatus) use the
  //     same canonical id — public.accounts.id. Save under id X,
  //     read with X: Connected. Read with a different id Y: Not
  //     connected (per-account isolation — the status is read for
  //     the resolved login, never for another account). A read
  //     that FAILS surfaces readError (never a bare "Not
  //     connected"); a read that fails once succeeds on the retry.
  //     Disconnect deletes exactly the rows the save stored.
  const IDENTITY_ACCOUNT_ID = "d04a2fbd-f859-4f86-960a-8af44029ed6a";
  const OTHER_ACCOUNT_ID = "52ef37bc-ab0f-4bcb-8e48-57c7e32866ae";
  process.env.MSG_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const identityBlob = google.packGoogleTokens({
    refresh_token: "fake-refresh-token",
    access_token: "fake-access-token",
    access_token_expires_at: Date.now() + 3600 * 1000,
    scope: google.GOOGLE_REQUESTED_SCOPES.join(" "),
    token_type: "Bearer",
  });
  // In-memory google_connections store, keyed `${accountId}:${product}`.
  const identityStore = new Map<string, Record<string, unknown>>();
  const identityClient = {
    from: () => ({
      select: () => ({
        eq: async (_col: string, val: string) => ({
          data: [...identityStore.values()].filter((r) => r.account_id === val),
          error: null,
        }),
      }),
      upsert: async (row: Record<string, unknown>) => {
        identityStore.set(`${row.account_id as string}:${row.product as string}`, { ...row });
        return { error: null };
      },
      delete: () => ({
        eq: async (_col: string, val: string) => {
          let n = 0;
          for (const [k, r] of [...identityStore.entries()]) {
            if (r.account_id === val) {
              identityStore.delete(k);
              n += 1;
            }
          }
          return { error: null, count: n };
        },
      }),
    }),
  };
  await google.saveGoogleTokens(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    {
      refresh_token: "fake-refresh-token",
      access_token: "fake-access-token",
      access_token_expires_at: Date.now() + 3600 * 1000,
      scope: google.GOOGLE_REQUESTED_SCOPES.join(" "),
      token_type: "Bearer",
    },
    "nipteiapp@gmail.com",
    google.GOOGLE_REQUESTED_SCOPES.join(" ")
  );
  check("callback save stores 3 rows under the preparer's accounts.id",
    identityStore.size === 3);
  const identityStatus = await google.buildGoogleConnectionStatus(
    identityClient as never,
    IDENTITY_ACCOUNT_ID
  );
  check("save under accounts.id X then status read with X reads Connected",
    identityStatus.connections.every((c) => c.status === "connected"));
  check("status read with the same id reports rowsFound 3 + no readError",
    identityStatus.rowsFound === 3 && identityStatus.readError === null && identityStatus.diagnosis === "");
  const otherIdStatus = await google.buildGoogleConnectionStatus(
    identityClient as never,
    OTHER_ACCOUNT_ID
  );
  check("status read with a different id reads Not connected (per-account isolation)",
    otherIdStatus.connections.every((c) => c.status === "not_connected") && otherIdStatus.rowsFound === 0);
  check("status read with a different id carries no readError (empty is not an error)",
    otherIdStatus.readError === null);
  // A read that fails outright: the loader throws, the builder
  // retries once, then surfaces readError — never a bare
  // "Not connected (0 rows found)".
  const failingClient = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: null, error: { message: "fake read failure" } }),
      }),
    }),
  };
  const failedStatus = await google.buildGoogleConnectionStatus(
    failingClient as never,
    IDENTITY_ACCOUNT_ID
  );
  check("a failing read surfaces readError (never a bare Not connected)",
    failedStatus.readError !== null && failedStatus.readError.includes("could not be read"));
  check("a failing read carries the read failure in the diagnosis, not '0 rows found'",
    failedStatus.diagnosis.includes("could not be read") && !failedStatus.diagnosis.includes("0 rows"));
  check("a failing read claims no product connected",
    failedStatus.connections.every((c) => c.status === "not_connected"));
  // A read that fails once then succeeds: the retry lands it.
  let flakyAttempts = 0;
  const flakyClient = {
    from: () => ({
      select: () => ({
        eq: async (_col: string, val: string) => {
          flakyAttempts += 1;
          if (flakyAttempts === 1) return { data: null, error: { message: "fake read failure" } };
          return {
            data: [...identityStore.values()].filter((r) => r.account_id === val),
            error: null,
          };
        },
      }),
    }),
  };
  const flakyStatus = await google.buildGoogleConnectionStatus(
    flakyClient as never,
    IDENTITY_ACCOUNT_ID
  );
  check("a read that fails once succeeds on the retry (Connected, no readError)",
    flakyStatus.connections.every((c) => c.status === "connected") && flakyStatus.readError === null);
  // Disconnect deletes exactly the rows the callback stored.
  const deleted = await google.deleteGoogleConnectionRows(
    identityClient as never,
    IDENTITY_ACCOUNT_ID
  );
  check("disconnect deletes the 3 rows the save stored (rowsDeleted 3, no loadError)",
    deleted.rowsDeleted === 3 && deleted.loadError === null && identityStore.size === 0);
  const afterDeleteStatus = await google.buildGoogleConnectionStatus(
    identityClient as never,
    IDENTITY_ACCOUNT_ID
  );
  check("after disconnect the status read finds 0 rows (no readError)",
    afterDeleteStatus.rowsFound === 0 && afterDeleteStatus.readError === null);
  // Disconnect under a different id deletes nothing.
  await google.saveGoogleTokens(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    {
      refresh_token: "fake-refresh-token",
      access_token: "fake-access-token",
      access_token_expires_at: Date.now() + 3600 * 1000,
      scope: google.GOOGLE_REQUESTED_SCOPES.join(" "),
      token_type: "Bearer",
    },
    "nipteiapp@gmail.com",
    google.GOOGLE_REQUESTED_SCOPES.join(" ")
  );
  const wrongDelete = await google.deleteGoogleConnectionRows(
    identityClient as never,
    OTHER_ACCOUNT_ID
  );
  check("disconnect under a different id deletes nothing (rowsDeleted 0)",
    wrongDelete.rowsDeleted === 0 && identityStore.size === 3);
  // Canonical resolution, asserted in source: every Google route
  // and every other reader resolves the caller through the ONE
  // resolver (resolveDiyCaller -> accounts.id); the callback
  // stores under the id the connect route resolved (state cookie).
  const calendarRoute = file("../src/app/api/business-tools/calendar/route.ts");
  const dashboardEmailRoute = file("../src/app/api/dashboard-email/route.ts");
  check("connect / status / disconnect / drive / calendar / dashboard-email all resolve the caller through resolveDiyCaller (one canonical resolver)",
    connectRoute.includes("resolveDiyCaller") &&
    statusRoute.includes("resolveDiyCaller") &&
    disconnectRoute.includes("resolveDiyCaller") &&
    driveRoute.includes("resolveDiyCaller") &&
    calendarRoute.includes("resolveDiyCaller") &&
    dashboardEmailRoute.includes("resolveDiyCaller"));
  check("callback stores under the id the connect route resolved (state cookie accountId)",
    connectRoute.includes("caller.accountId") &&
    callbackRoute.includes("stored.accountId") &&
    callbackRoute.includes("saveGoogleTokens(supabase, stored.accountId"));
  check("save / load / delete all key google_connections by account_id (never the auth id)",
    googleLib.includes('.eq("account_id", accountId)') &&
    googleLib.includes("account_id: accountId") &&
    !googleLib.includes('.eq("auth_user_id"'));
  check("the loader throws on a read error (never a silent [] that reads as 'not connected')",
    googleLib.includes('throw new Error("The stored Google connection could not be read.")'));
  check("the status builder surfaces readError and retries the read once",
    googleLib.includes("readError") && googleLib.includes("setTimeout(resolve, 250)"));
  check("getGoogleAccessToken returns read_error (never not_connected) when the read fails",
    googleLib.includes('"read_error"') &&
    googleLib.includes("The stored Google connection could not be read (database error)"));
  check("panel shows the resolved account id in the diagnosis",
    panel.includes("resolvedAccountId") && panel.includes("Account checked:"));
  check("panel shows a distinct read-error state (never Not connected labels for a failed read)",
    panel.includes("readError") && panel.includes("Status could not be read"));
  check("dashboard-email Gmail branch reports a failed read honestly (googleReadError)",
    dashboardEmailRoute.includes("googleReadError") &&
    dashboardEmailRoute.includes("could not be read (database error)"));
  check("disconnect tolerates a failed load but says so (loadError)",
    googleLib.includes("loadError") && disconnectRoute.includes("loadError"));
  // Audit of the other per-account reads (same pattern checked,
  // no change in this fix): Stripe Connect maps the auth id to
  // accounts.id the same way (stripeConnect.ts); BYO messaging
  // instead trusts a client-supplied accountId with no Bearer
  // verification — a separate authorization gap, not the identity
  // mismatch fixed here, and not changed in this commit.
  const stripeConnectLib = file("../src/lib/stripeConnect.ts");
  check("Stripe Connect resolves the same way (auth id -> accounts.id, never the auth id as the key)",
    stripeConnectLib.includes('.eq("auth_user_id", userId)') &&
    stripeConnectLib.includes("accountId: row.id"));

  // 22. Caller-authenticated reads (Dec 3, 2026 — re-test #4
  //     defect). The status route already Bearer-verified the
  //     caller and read with the service client, yet the panel
  //     read "Not connected (0 rows found)" while 3 connected
  //     rows existed under the checked account id, with no
  //     read-error state. The fix: user-facing reads of the
  //     caller's OWN rows run AS THE CALLER, so the owner-only
  //     RLS policy matches by design and the read no longer
  //     depends on the service key.
  //     Executed with the in-memory fake Supabase (no network, no
  //     real Google call): the identity store still holds the 3
  //     rows saved under IDENTITY_ACCOUNT_ID in §21, with
  //     unexpired tokens.
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const callerToken = await google.getGoogleAccessToken(
    IDENTITY_ACCOUNT_ID,
    "gmail",
    identityClient as never
  );
  check("getGoogleAccessToken with a provided caller client returns a token with NO Supabase env set (never touches the service client)",
    callerToken.ok === true && callerToken.accessToken === "fake-access-token");
  // The status builder through the caller client: Connected on
  // all three products, tokenValid true (tokeninfo stubbed
  // locally — the global stub was restored after §8).
  const realFetch22 = globalThis.fetch;
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ expires_in: "3500", scope: "https://www.googleapis.com/auth/gmail.readonly" }),
  })) as typeof fetch;
  try {
    const callerStatus = await google.buildGoogleConnectionStatus(
      identityClient as never,
      IDENTITY_ACCOUNT_ID
    );
    check("status builder through the caller client reads Connected for all three products",
      callerStatus.connections.every((c) => c.status === "connected"));
    check("status builder through the caller client reports rowsFound 3, no readError, tokenValid true",
      callerStatus.rowsFound === 3 && callerStatus.readError === null && callerStatus.tokenValid === true);
  } finally {
    globalThis.fetch = realFetch22;
  }
  // Bearer extraction + caller-client construction (pure).
  check("getBearerToken extracts the token, empty when absent",
    google.getBearerToken(new Request("https://example.com", { headers: { Authorization: "Bearer abc123" } })) === "abc123" &&
    google.getBearerToken(new Request("https://example.com")) === "");
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://fake.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fake-anon-key";
  check("googleAuthenticatedClient builds a client with URL + anon key + token, null without a token",
    google.googleAuthenticatedClient("user-jwt-token") !== null &&
    google.googleAuthenticatedClient("") === null);
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  check("googleAuthenticatedClient is null without the anon key",
    google.googleAuthenticatedClient("user-jwt-token") === null);
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Service-key role inspection (pure — no network, no Supabase).
  const fakeJwt = (role: string) =>
    `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${Buffer.from(JSON.stringify({ role, iss: "supabase" })).toString("base64url")}.fakesig`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = fakeJwt("anon");
  check("an anon key in SUPABASE_SERVICE_ROLE_KEY is named as the problem",
    (google.getGoogleServiceKeyProblem() ?? "").includes('"anon"'));
  process.env.SUPABASE_SERVICE_ROLE_KEY = fakeJwt("service_role");
  check("a service-role key reports no problem",
    google.getGoogleServiceKeyProblem() === null);
  process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_fake-opaque-key";
  check("an opaque key cannot be inspected (no false problem)",
    google.getGoogleServiceKeyProblem() === null);
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  check("a missing key reports no problem (routes already 501 on a missing key)",
    google.getGoogleServiceKeyProblem() === null);
  // Static wiring: every user-facing Google read runs as the
  // caller; the callback save keeps the service client (it has
  // no user token); the token check uses the same client as the
  // status read.
  check("status route reads as the caller and reports a service-key problem instead of trusting a silent read",
    statusRoute.includes("googleAuthenticatedClient(getBearerToken(req))") &&
    statusRoute.includes("getGoogleServiceKeyProblem") &&
    statusRoute.includes("serviceKeyProblem"));
  check("base route reads as the caller when Bearer-verified",
    legacyRoute.includes("googleAuthenticatedClient(getBearerToken(req))"));
  check("disconnect deletes as the caller",
    disconnectRoute.includes("googleAuthenticatedClient(getBearerToken(req))"));
  check("drive + calendar pass the caller client to getGoogleAccessToken",
    driveRoute.includes("googleAuthenticatedClient(getBearerToken(req))") &&
    calendarRoute.includes("googleAuthenticatedClient(getBearerToken(req))"));
  check("dashboard-email Gmail branch reads + sends as the caller",
    dashboardEmailRoute.includes("googleCallerClient ?? googleServiceClient()") &&
    dashboardEmailRoute.includes('getGoogleAccessToken(professionalId, "gmail", googleCallerClient)'));
  check("status builder passes the client that saw the rows through to the token check",
    googleLib.includes('getGoogleAccessToken(accountId, "gmail", effectiveClient)'));
  check("getGoogleAccessToken accepts an optional caller client",
    googleLib.includes("client?: SupabaseClient | null"));
  check("callback save keeps the service client (no user token exists there)",
    callbackRoute.includes("googleServiceClient()") && !callbackRoute.includes("googleAuthenticatedClient"));

  // 23. Disconnect row cleanup (Dec 3, 2026 — re-test #4
  //     defect). Disconnect reported success ("Your Google
  //     account is disconnected and the token was revoked at
  //     Google") while the 3 google_connections rows stayed
  //     'connected' in the database. The load HAD found the rows
  //     (the token WAS revoked), the delete ran without error,
  //     and the verify re-read found 0 rows — because the re-read
  //     used the SAME client as the delete and saw the same empty
  //     result. The fix: the exact deleted count is compared
  //     against the rows the load found (a count cannot be fooled
  //     by a blind read), the delete is retried with the service
  //     client when the count is short, and the final re-read
  //     uses BOTH clients; both disconnect routes fail closed on
  //     the same shared check, and the panel warns when a
  //     disconnect removes 0 rows while products showed
  //     connected. Executed here with the in-memory fake
  //     Supabase: the identity store still holds the 3 rows saved
  //     under IDENTITY_ACCOUNT_ID in §21.
  const verifiedDelete = await google.deleteGoogleConnectionRows(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    identityClient as never
  );
  check("verified disconnect deletes the 3 rows (rowsLoaded 3, rowsDeleted 3, rowsRemaining 0)",
    verifiedDelete.rowsLoaded === 3 && verifiedDelete.rowsDeleted === 3 &&
    verifiedDelete.rowsRemaining === 0 && verifiedDelete.loadError === null &&
    verifiedDelete.refreshToken === "fake-refresh-token" && identityStore.size === 0);
  check("verified disconnect passes the shared fail-closed check",
    google.googleDisconnectCheck(verifiedDelete).ok === true);
  // The live defect, reproduced with mocks: a delete that
  // silently removes nothing while the load found 3 rows. The
  // mock's select sees the rows (like the live load did); its
  // delete is a no-op returning count 0.
  const fakeTokens = {
    refresh_token: "fake-refresh-token",
    access_token: "fake-access-token",
    access_token_expires_at: Date.now() + 3600 * 1000,
    scope: google.GOOGLE_REQUESTED_SCOPES.join(" "),
    token_type: "Bearer",
  };
  await google.saveGoogleTokens(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    fakeTokens,
    "nipteiapp@gmail.com",
    google.GOOGLE_REQUESTED_SCOPES.join(" ")
  );
  const blindDeleteClient = {
    from: () => ({
      select: () => ({
        eq: async (_col: string, val: string) => ({
          data: [...identityStore.values()].filter((r) => r.account_id === val),
          error: null,
        }),
      }),
      delete: () => ({
        eq: async () => ({ error: null, count: 0 }),
      }),
    }),
  };
  const blindResult = await google.deleteGoogleConnectionRows(
    blindDeleteClient as never,
    IDENTITY_ACCOUNT_ID,
    null
  );
  check("a delete that removes nothing is DETECTED (rowsLoaded 3, rowsDeleted 0, rowsRemaining 3) — the route must fail closed on this",
    blindResult.rowsLoaded === 3 && blindResult.rowsDeleted === 0 &&
    blindResult.rowsRemaining === 3 && identityStore.size === 3);
  check("the detected failure fails the shared check (no revoke, no success)",
    google.googleDisconnectCheck(blindResult).ok === false &&
    (google.googleDisconnectCheck(blindResult) as { ok: false; error: string }).error.includes("could not be fully removed"));
  // The same blind delete, WITH a service client to retry
  // through: the retry removes the rows and the disconnect is
  // verified instead of failing.
  const recovered = await google.deleteGoogleConnectionRows(
    blindDeleteClient as never,
    IDENTITY_ACCOUNT_ID,
    identityClient as never
  );
  check("the service-client retry recovers a filtered delete (rowsDeleted 3, rowsRemaining 0)",
    recovered.rowsDeleted === 3 && recovered.rowsRemaining === 0 && identityStore.size === 0);
  check("the recovered delete passes the shared fail-closed check",
    google.googleDisconnectCheck(recovered).ok === true);
  // A blind READ (load finds 0 rows) must not read as a clean
  // disconnect either: the service-client verify sees the rows
  // the caller client cannot, and the service retry removes them.
  await google.saveGoogleTokens(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    fakeTokens,
    "nipteiapp@gmail.com",
    google.GOOGLE_REQUESTED_SCOPES.join(" ")
  );
  const blindReadClient = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: [], error: null }),
      }),
      delete: () => ({
        eq: async () => ({ error: null, count: 0 }),
      }),
    }),
  };
  const blindRead = await google.deleteGoogleConnectionRows(
    blindReadClient as never,
    IDENTITY_ACCOUNT_ID,
    identityClient as never
  );
  check("a blind read does not produce a false clean disconnect (service verify finds the rows, service retry removes them)",
    blindRead.rowsLoaded === 0 && blindRead.rowsDeleted === 3 &&
    blindRead.rowsRemaining === 0 && identityStore.size === 0);
  // Static wiring: both routes share the check, log the counts,
  // and the panel warns on a 0-row delete.
  check("both disconnect routes use the shared fail-closed check and report the delete counts",
    disconnectRoute.includes("googleDisconnectCheck") &&
    legacyRoute.includes("googleDisconnectCheck") &&
    disconnectRoute.includes("rowsDeleted") &&
    legacyRoute.includes("rowsDeleted") &&
    disconnectRoute.includes("rowsRemaining") &&
    legacyRoute.includes("rowsRemaining"));
  check("both disconnect routes log the delete counts for diagnosis",
    disconnectRoute.includes('console.error("google-connections disconnect incomplete"') &&
    legacyRoute.includes('console.error("google-connections disconnect incomplete"'));
  check("the verified delete compares the deleted count against the rows the load found",
    googleLib.includes("rowsDeleted < rowsLoaded"));
  check("the verified delete retries with the service client when the count is short and re-reads with both clients",
    googleLib.includes("verifyWith") && googleLib.includes("rowsRemaining"));
  check("panel warns when a disconnect removes 0 rows while products showed connected",
    panel.includes("rowsDeleted") && panel.includes("no stored connection rows were removed"));

  // 24. Locked prices untouched.
  check("locked Stripe price count is 59 (flat model + method ladder)", LOCKED_STRIPE_PRICE_COUNT === 59);

  // 25. Status-read cross-check (Dec 3, 2026 — Test Two live
  //     regression). A fresh dummy preparer connected Google and
  //     3 connected rows existed under the checked account id,
  //     yet the panel persistently read "Not connected (0 rows
  //     found)", even though the read code was byte-identical to
  //     the version that had proved Connected hours earlier
  //     (diff 5df5d74 -> 95899c0 touches only the disconnect
  //     path — the disconnect fix did NOT regress the read). A
  //     single-client zero-row read has no way to tell "not
  //     connected" from "blind read". Fix: the status builder
  //     cross-checks a zero-row primary read with a second
  //     (service) client — rows found there prove the primary
  //     read was blind, so the verify client's rows are used,
  //     the diagnosis says so, and the token check runs through
  //     the client that saw the rows. Both clients agreeing on
  //     zero rows is genuinely not connected. The panel also
  //     renders serviceKeyProblem now (it was returned by the API
  //     since Dec 3 but never displayed, so "no serviceKeyProblem
  //     diagnostic" told nothing). Executed here with the
  //     in-memory fake Supabase: the identity store is empty
  //     after §23, so the 3 rows are saved again first.
  await google.saveGoogleTokens(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    fakeTokens,
    "nipteiapp@gmail.com",
    google.GOOGLE_REQUESTED_SCOPES.join(" ")
  );
  check("§25 setup: 3 rows saved again under the preparer's accounts.id",
    identityStore.size === 3);
  // The live defect, reproduced with mocks: the primary
  // (caller) client reads 0 rows with no error while the rows
  // exist; the service client sees them.
  const blindCallerClient = {
    from: () => ({
      select: () => ({
        eq: async () => ({ data: [], error: null }),
      }),
    }),
  };
  const realFetch25 = globalThis.fetch;
  (globalThis as unknown as { fetch: typeof fetch }).fetch = (async () => ({
    ok: true,
    status: 200,
    json: async () => ({ expires_in: "3500", scope: "https://www.googleapis.com/auth/gmail.readonly" }),
  })) as typeof fetch;
  try {
    const crossChecked = await google.buildGoogleConnectionStatus(
      blindCallerClient as never,
      IDENTITY_ACCOUNT_ID,
      identityClient as never
    );
    check("a blind primary read + a service read that sees the rows reports Connected (rows from the verify read)",
      crossChecked.connections.every((c) => c.status === "connected"));
    check("the cross-checked status reports rowsFound 3, no readError, tokenValid true",
      crossChecked.rowsFound === 3 && crossChecked.readError === null && crossChecked.tokenValid === true);
    check("the cross-checked status flags readCrossChecked",
      crossChecked.readCrossChecked === true);
    check("the cross-checked diagnosis names the blind read and never says '0 rows found'",
      crossChecked.diagnosis.includes("server check found 3 connected") &&
      !crossChecked.diagnosis.includes("0 rows found"));
    // Both clients agree on zero rows: genuinely not connected.
    const bothEmpty = await google.buildGoogleConnectionStatus(
      blindCallerClient as never,
      OTHER_ACCOUNT_ID,
      identityClient as never
    );
    check("both clients agreeing on zero rows is genuinely not connected (rowsFound 0, no cross-check)",
      bothEmpty.connections.every((c) => c.status === "not_connected") &&
      bothEmpty.rowsFound === 0 && bothEmpty.readCrossChecked === false &&
      bothEmpty.readError === null);
    check("the genuinely-not-connected diagnosis still says '0 rows found'",
      bothEmpty.diagnosis.includes("0 rows found"));
    // The primary read finds the rows itself: no cross-check.
    const directStatus = await google.buildGoogleConnectionStatus(
      identityClient as never,
      IDENTITY_ACCOUNT_ID,
      identityClient as never
    );
    check("a primary read that finds the rows does not cross-check (readCrossChecked false)",
      directStatus.connections.every((c) => c.status === "connected") &&
      directStatus.readCrossChecked === false && directStatus.diagnosis === "");
  } finally {
    globalThis.fetch = realFetch25;
  }
  // No verify client at all: the old behaviour stands (a
  // zero-row read with no second opinion is still reported as
  // not connected) — documented limitation, not a silent fix.
  const noVerifyStatus = await google.buildGoogleConnectionStatus(
    blindCallerClient as never,
    IDENTITY_ACCOUNT_ID
  );
  check("with no verify client a blind read still reports 0 rows found (no second opinion available)",
    noVerifyStatus.rowsFound === 0 && noVerifyStatus.readCrossChecked === false &&
    noVerifyStatus.diagnosis.includes("0 rows found"));
  // Static wiring: both status routes pass the service client
  // as the verify client; the panel renders the service-key
  // problem and the cross-check diagnosis.
  check("both status routes cross-check a zero-row read with the service client",
    statusRoute.includes("buildGoogleConnectionStatus(supabase, caller.accountId, googleServiceClient())") &&
    legacyRoute.includes("buildGoogleConnectionStatus(supabase, accountId, googleServiceClient())"));
  check("the status builder cross-checks a zero-row read and threads the effective client to the token check",
    googleLib.includes("readCrossChecked") &&
    googleLib.includes("verifyWith") &&
    googleLib.includes('getGoogleAccessToken(accountId, "gmail", effectiveClient)'));
  check("panel renders the service-key problem when the API reports one",
    panel.includes("serviceKeyProblem") && panel.includes("Server configuration problem"));
  check("panel shows the cross-check diagnosis even when products read connected",
    panel.includes("readCrossChecked"));

  // 26. False-positive Connected after disconnect (Dec 3, 2026 —
  //     the live re-run on the cross-check fix). The identity
  //     store still holds the 3 rows saved at the §25 setup.
  check("§26 setup: 3 rows stored under the preparer's accounts.id",
    identityStore.size === 3);
  const deletedAfterProof = await google.deleteGoogleConnectionRows(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    identityClient as never
  );
  check("verified disconnect deletes the 3 rows (rowsLoaded 3, rowsDeleted 3, rowsRemaining 0)",
    deletedAfterProof.rowsLoaded === 3 && deletedAfterProof.rowsDeleted === 3 &&
    deletedAfterProof.rowsRemaining === 0 && identityStore.size === 0);
  check("verified disconnect passes the shared fail-closed check",
    google.googleDisconnectCheck(deletedAfterProof).ok === true);
  // The live defect, executed with mocks: status after the
  // verified delete must read Not connected — never Connected,
  // never the live-verified note, which can only have come from
  // the pre-disconnect payload.
  const statusAfterDelete = await google.buildGoogleConnectionStatus(
    identityClient as never,
    IDENTITY_ACCOUNT_ID,
    identityClient as never
  );
  check("status after a verified delete reads Not connected for all three products",
    statusAfterDelete.connections.every((c) => c.status === "not_connected"));
  check("status after a verified delete reports rowsFound 0, no readError, and never the live-verified note",
    statusAfterDelete.rowsFound === 0 && statusAfterDelete.readError === null &&
    statusAfterDelete.tokenValid === null &&
    statusAfterDelete.note === "Google is not connected yet — connect your own Google account below." &&
    !statusAfterDelete.note.includes("verified live with Google"));
  check("status after a verified delete still says '0 rows found' in the diagnosis",
    statusAfterDelete.diagnosis.includes("0 rows found"));
  // A blind primary read + an empty verify read agree on zero
  // after the delete — the cross-check must not resurrect a
  // connection that is gone.
  const statusAfterDeleteBlind = await google.buildGoogleConnectionStatus(
    blindCallerClient as never,
    IDENTITY_ACCOUNT_ID,
    identityClient as never
  );
  check("a blind primary read after the delete still reads Not connected (both clients agree on zero)",
    statusAfterDeleteBlind.connections.every((c) => c.status === "not_connected") &&
    statusAfterDeleteBlind.rowsFound === 0 && statusAfterDeleteBlind.readCrossChecked === false);
  // The panel's verified-disconnect condition, evaluated on the
  // disconnect result itself: rowsRemaining 0 + rowsDeleted > 0
  // is a verified disconnect; a 0-row delete (the §23 blind
  // result) is not.
  check("the verified disconnect counts satisfy the panel's verified condition (rowsRemaining 0, rowsDeleted 3)",
    deletedAfterProof.rowsRemaining === 0 && deletedAfterProof.rowsDeleted > 0);
  check("a 0-row delete does not satisfy the verified condition (rowsDeleted 0, rowsRemaining 3)",
    !(blindResult.rowsRemaining === 0 && blindResult.rowsDeleted > 0));
  // Static wiring: the panel's status fetch opts out of caching,
  // a failed read clears the stale state, and a verified
  // disconnect sets the not-connected state from the response
  // before re-reading.
  check("panel status fetch sends cache: no-store (never a stored copy for live status)",
    panel.includes('cache: "no-store"'));
  check("panel clears stale Connected state on a failed status read and says the read failed",
    panel.includes("setConnections(null)") &&
    panel.includes('setReadError("The Google connection status could not be read — try again.")'));
  check("panel sets the not-connected state from a verified disconnect response before re-reading",
    panel.includes("disconnectedStatusConnections()") &&
    panel.includes("applyDisconnected") &&
    panel.includes("remaining === 0 && removed > 0"));
  check("dashboard-email composer status fetch also sends cache: no-store",
    composer.includes('cache: "no-store"'));
  check("both disconnect routes return the MEASURED rowsRemaining, never a hardcoded 0",
    disconnectRoute.includes("rowsRemaining: result.rowsRemaining") &&
    legacyRoute.includes("rowsRemaining: result.rowsRemaining") &&
    !disconnectRoute.includes("rowsRemaining: 0") &&
    !legacyRoute.includes("rowsRemaining: 0"));

  console.log(`\n${passed} checks passed.`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
