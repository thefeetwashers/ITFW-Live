// Google OAuth (API scopes) — Calendar, Drive, Gmail. Server-only.
// Dec 1, 2026.
//
// WHAT THIS IS: the real Google OAuth flow for the portal. A
// professional connects THEIR OWN Google account (BYO, like BYO
// messaging and BYO Stripe): one consent grants the three product
// scopes, and the portal stores the tokens ENCRYPTED in
// google_connections.enc_tokens (migration 0040) — never plaintext,
// never logged, never returned to the browser. The encryption is
// AES-256-GCM under the server-only MSG_ENCRYPTION_KEY, the same
// format as messaging_provider_connections.enc_credentials
// (src/lib/byoMessaging.ts). A missing or rotated key orphans every
// stored token (each professional must reconnect) — never a silent
// plaintext fallback.
//
// SEPARATION (founder rule, Nov 19, 2026): this OAuth client belongs
// to Immigration with NIPTEI's OWN Google Cloud project. It is a
// DIFFERENT client from the Florida platform's Google project
// (478171819242) and from the Supabase Auth Google provider used
// for sign-in (src/lib/googleAuth.ts). A sign-in token does NOT
// carry Calendar/Drive/Gmail scopes and is never reused here.
//
// SCOPES (least privilege — nothing broader):
//   calendar.events — create/read calendar EVENTS only.
//   drive.file — access ONLY files this app creates or the user
//     opens with it. Never whole-Drive access.
//   gmail.send — send mail from the connected Gmail address.
//   gmail.readonly — used ONLY for gmail.users.getProfile (the live
//     status check: verifies the token still works and confirms the
//     connected account email). It never lists or reads messages —
//     no inbox access is ever used.
// No other scopes are requested.
//
// FLOW
//   1. POST /api/google-connections/connect (Bearer-verified) builds
//      the Google authorization URL and sets a signed, httpOnly
//      state cookie (state + accountId + returnTo, HMAC-SHA256 under
//      the MSG_ENCRYPTION_KEY). The panel navigates the browser to
//      the URL.
//   2. GET /api/google-connections/callback verifies the state
//      cookie against the ?state= query (mismatch / expired /
//      missing cookie → 400, nothing stored), exchanges the code for
//      tokens, reads the Google account email from gmail profile,
//      encrypts the token blob, and upserts one 'connected' row per
//      product (calendar / drive / gmail) with the granted scopes.
//      Then it redirects to the panel's returnTo.
//   3. API calls (Calendar event create, Gmail send, Drive upload)
//      load the stored blob, refresh the access token when expired,
//      and use the fresh token. A dead refresh token returns a
//      reconnect_needed error — never a fake success.
//   4. POST /api/google-connections/disconnect revokes the token at
//      Google and deletes all three rows. A disconnected account is
//      fully disconnected — no silent background access afterwards.
//
// CANONICAL IDENTITY (Dec 1, 2026 — the live re-test defect):
//   Every google_connections row is keyed by public.accounts.id
//   (the account_id column, FK to accounts) — NEVER by the
//   Supabase Auth user id, NEVER by an email, NEVER by a
//   professional_profiles id. Every route that reads or writes
//   these rows resolves the caller through ONE function,
//   resolveDiyCaller (src/lib/diy.ts), which maps the Bearer
//   token's auth user to accounts.id via accounts.auth_user_id.
//   The connect route puts THAT id in the signed state cookie, so
//   the callback stores under exactly the id the status route,
//   disconnect, drive, calendar and the dashboard-email Gmail
//   sender later read with. If two of those ever disagree, the
//   panel's diagnosis (which login was checked, how many rows
//   were found, and which account id was resolved) says so — a
//   stored connection must never read as a bare "Not connected".
//   A second rule, same defect: a FAILED read of
//   google_connections is NOT "no connection". loadGoogleConnectionRows
//   THROWS on a read error (callers catch it and say the read
//   failed); returning [] on error made a database failure look
//   exactly like a never-connected account, and the panel reported
//   "Not connected (0 rows found)" for a connection that existed.
//
//   Dec 3, 2026 — the re-test #4 defect, and why the read must not
//   depend on the service key: the status route already did
//   everything above (Bearer verification + service-role read +
//   throw on error + diagnosis), the deployed code was verified
//   byte-identical to the source on GitHub, and the panel STILL
//   read "Not connected (0 rows found)" while 3 connected rows
//   existed under exactly the account id the panel checked — with
//   NO read-error state. A service-role PostgREST query cannot
//   return 0 rows with no error for existing rows; the only
//   condition that yields exactly that is the effective role NOT
//   being service_role, so the owner-only RLS policy
//   (account_id = current_account_id(), migration 0030) silently
//   filters every row (auth.uid() NULL -> current_account_id()
//   NULL -> no match, no error). So a user-facing read of the
//   caller's OWN rows must run AS THE CALLER: the caller's own
//   JWT (role=authenticated, auth.uid() = the caller) satisfies
//   the owner-only policy BY DESIGN, and the read no longer
//   depends on the service key being correctly configured. The
//   service client stays for WRITES that have no user token (the
//   OAuth callback save) and for cross-account reads. See
//   googleAuthenticatedClient() below, and
//   getGoogleServiceKeyProblem(), which names a misconfigured
//   service key at runtime instead of letting it fail silently.
//
// ENV VARS (server-only — never NEXT_PUBLIC_, never in code, never
// in docs): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
// GOOGLE_REDIRECT_URI. The redirect URI defaults to
// ${NEXT_PUBLIC_APP_URL}/api/google-connections/callback when
// GOOGLE_REDIRECT_URI is unset — but the URI must ALSO be registered
// as an Authorized redirect URI in the Google Cloud console, or
// Google refuses the exchange. After the portal move to
// immigration.niptei.com/app, register THAT URI too (see
// portal/docs/google-connections-2026-12-01.md).
//
// No new npm dependency: Google is called with plain fetch against
// its REST endpoints (oauth2.googleapis.com, calendar, gmail,
// drive). Nothing here calls a real Google API in tests — the smoke
// script mocks fetch.
import { createHmac, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  decryptCredentials,
  encryptCredentials,
  getMsgEncryptionKey,
  isMsgEncryptionConfigured,
} from "./byoMessaging";
import {
  GOOGLE_OAUTH_SETUP_STEPS,
  GOOGLE_SCOPES,
  GOOGLE_SETUP_NOT_DONE_NOTE,
  defaultGoogleConnections,
  googleConnectionLabel,
  type GoogleConnection,
  type GoogleProduct,
} from "./googleIntegrations";
import { withBase, APP_BASE_PATH } from "@/lib/apiPath";

export const GOOGLE_CLIENT_ID_ENV = "GOOGLE_CLIENT_ID";
export const GOOGLE_CLIENT_SECRET_ENV = "GOOGLE_CLIENT_SECRET";
export const GOOGLE_REDIRECT_URI_ENV = "GOOGLE_REDIRECT_URI";
export const GOOGLE_OAUTH_STATE_COOKIE = "itfw_google_oauth_state";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";
const GOOGLE_GMAIL_PROFILE_URL =
  "https://gmail.googleapis.com/gmail/v1/users/me/profile";
const GOOGLE_CALENDAR_EVENTS_URL =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const GOOGLE_GMAIL_SEND_URL =
  "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const GOOGLE_DRIVE_UPLOAD_URL =
  "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";

export const GOOGLE_REQUESTED_SCOPES: string[] = [
  ...GOOGLE_SCOPES.calendar,
  ...GOOGLE_SCOPES.drive,
  ...GOOGLE_SCOPES.gmail,
];

export const GOOGLE_PRODUCTS: GoogleProduct[] = ["calendar", "drive", "gmail"];

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** The redirect URI Google sends the user back to. Env var wins;
 *  otherwise derived from the portal's own public URL. Empty when
 *  neither is set — connect then fails honestly (501). */
export function googleRedirectUri(): string {
  const fromEnv = process.env[GOOGLE_REDIRECT_URI_ENV]?.trim();
  if (fromEnv) return fromEnv;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (appUrl) return `${appUrl}/api/google-connections/callback`;
  return "";
}

export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** Null when the OAuth client is not configured (founder setup not
 *  done yet). Callers turn that into 501 / google_oauth_not_configured. */
export function googleOAuthConfig(): GoogleOAuthConfig | null {
  const clientId = process.env[GOOGLE_CLIENT_ID_ENV]?.trim() ?? "";
  const clientSecret = process.env[GOOGLE_CLIENT_SECRET_ENV]?.trim() ?? "";
  const redirectUri = googleRedirectUri();
  if (!clientId || !clientSecret || !redirectUri) return null;
  return { clientId, clientSecret, redirectUri };
}

/** Env vars missing for Google OAuth (empty when configured). */
export function missingGoogleOAuthEnvs(): string[] {
  const missing: string[] = [];
  if (!process.env[GOOGLE_CLIENT_ID_ENV]?.trim()) missing.push(GOOGLE_CLIENT_ID_ENV);
  if (!process.env[GOOGLE_CLIENT_SECRET_ENV]?.trim()) missing.push(GOOGLE_CLIENT_SECRET_ENV);
  if (!googleRedirectUri()) missing.push(`${GOOGLE_REDIRECT_URI_ENV} (or NEXT_PUBLIC_APP_URL)`);
  if (!isMsgEncryptionConfigured()) missing.push("MSG_ENCRYPTION_KEY");
  return missing;
}

/** Honest 501 payload used by every Google route when the OAuth
 *  client is not configured. Never a fake connection. */
export function googleOAuthNotConfiguredError() {
  return {
    error:
      "Google is not connected — the Immigration Google Cloud OAuth client is not set up yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_REDIRECT_URI are not set on the server). Nothing was connected.",
    deliveryStatus: "not_configured",
    missingEnvs: missingGoogleOAuthEnvs(),
  };
}

// ---------------------------------------------------------------------------
// Service-role DB client (server-only). getSupabase() is the ANON
// client — it cannot read/write google_connections rows for another
// account, and RLS would hide them. Google token rows are written
// only with the service key, after the caller is Bearer-verified.
// ---------------------------------------------------------------------------

export function googleServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

// ---------------------------------------------------------------------------
// Caller-authenticated DB client. The google_connections RLS
// policies are owner-only (migration 0030: account_id =
// public.current_account_id()). A read executed with the CALLER's
// own JWT runs as role=authenticated with auth.uid() = the caller,
// so current_account_id() IS the caller and the policy matches the
// caller's own rows BY DESIGN — the read does not depend on the
// service key being correctly configured (Dec 3, 2026: the status
// read already used the service client and still returned 0 rows
// with no error for rows that existed — the only condition that
// yields exactly that is the effective role not being service_role,
// which RLS then silences into an empty result). The caller can
// read ONLY their own rows this way (the policy enforces it at the
// database), and tokens stay server-side: the builder never returns
// enc_tokens to the browser. Writes that have no user token (the
// OAuth callback save) still use googleServiceClient() above.
// ---------------------------------------------------------------------------

/** Extract the Bearer token from a request (empty when absent). */
export function getBearerToken(req: Request): string {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
}

/** A PostgREST client that acts as the caller: the anon key as the
 *  apikey plus the caller's own JWT as the Authorization bearer.
 *  Null when the URL, the anon key, or the token is missing — the
 *  caller then falls back to the service client. */
export function googleAuthenticatedClient(accessToken: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey || !accessToken) return null;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/** Inspect the configured service key WITHOUT using it: Supabase
 *  service keys are JWTs, and the payload names the role. Returns a
 *  plain-English problem when the key is a JWT whose role is NOT
 *  "service_role" (for example the anon key was pasted into
 *  SUPABASE_SERVICE_ROLE_KEY — every server-side read then runs as
 *  anon, RLS silently empties it to 0 rows, and the panel reports a
 *  connection that exists as "Not connected"). Returns null when
 *  the key is missing, opaque (sb_secret_... — cannot be inspected),
 *  or a genuine service-role key. Callers log/return the problem
 *  instead of trusting a silent empty read. */
export function getGoogleServiceKeyProblem(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!key) return null;
  const parts = key.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      role?: unknown;
    };
    if (typeof payload.role === "string" && payload.role !== "service_role") {
      return `The server's Supabase service key is a "${payload.role}" key, not a service-role key — server-side reads that depend on it return no rows instead of the stored data.`;
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// OAuth state — signed cookie (HMAC-SHA256 under MSG_ENCRYPTION_KEY).
// The callback trusts ONLY the account id inside the signed cookie —
// never a query param, never the request body.
// ---------------------------------------------------------------------------

export interface GoogleOAuthState {
  state: string;
  accountId: string;
  returnTo: string;
  createdAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000;

function signState(payload: string): string | null {
  const key = getMsgEncryptionKey();
  if (!key) return null;
  return createHmac("sha256", key).update(payload).digest("base64url");
}

export function buildGoogleStateCookie(
  accountId: string,
  returnTo: string
): { cookieValue: string; state: string } | null {
  const state: GoogleOAuthState = {
    state: randomBytes(16).toString("base64url"),
    accountId,
    returnTo,
    createdAt: Date.now(),
  };
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  const sig = signState(payload);
  if (!sig) return null;
  return { cookieValue: `${payload}.${sig}`, state: state.state };
}

/** Verify the state cookie against the ?state= query. Returns the
 *  stored account id + returnTo, or null (mismatch / expired /
 *  bad signature / bad shape — nothing is trusted on failure). */
export function verifyGoogleStateCookie(
  cookieValue: string | null | undefined,
  queryState: string | null | undefined
): GoogleOAuthState | null {
  if (!cookieValue || !queryState) return null;
  const [payload, sig] = cookieValue.split(".");
  if (!payload || !sig) return null;
  const expected = signState(payload);
  if (!expected || sig !== expected) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const s = parsed as Partial<GoogleOAuthState>;
  if (typeof s.state !== "string" || s.state !== queryState) return null;
  if (typeof s.accountId !== "string" || !s.accountId) return null;
  if (typeof s.createdAt !== "number" || Date.now() - s.createdAt > STATE_TTL_MS) return null;
  return {
    state: s.state,
    accountId: s.accountId,
    returnTo: typeof s.returnTo === "string" ? s.returnTo : "/preparer-dashboard",
    createdAt: s.createdAt,
  };
}

/** A returnTo is safe only when it is a same-origin relative path
 *  (no protocol, no //host, no backslash). Anything else falls back
 *  to the preparer dashboard — never an open redirect. */
export function safeReturnTo(raw: unknown): string {
  if (typeof raw !== "string") return `${APP_BASE_PATH}/preparer-dashboard`;
  const t = raw.trim();
  if (!t.startsWith("/") || t.startsWith("//") || t.includes("\\")) {
    return `${APP_BASE_PATH}/preparer-dashboard`;
  }
  return withBase(t);
}

// ---------------------------------------------------------------------------
// Authorization URL
// ---------------------------------------------------------------------------

/** Build the Google consent URL. access_type=offline + prompt=consent
 *  so Google returns a refresh token (needed for background API
 *  calls). include_granted_scopes=false: only the exact scopes in
 *  GOOGLE_REQUESTED_SCOPES are requested. */
export function buildGoogleAuthUrl(cfg: GoogleOAuthConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    scope: GOOGLE_REQUESTED_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/** Start the OAuth flow for one account: build the Google consent
 *  URL + the signed state cookie value. Returns an error string
 *  (never throws) when the OAuth client or the encryption key is
 *  not configured — the route turns it into 501. */
export function startGoogleConnect(
  accountId: string,
  returnTo: string
):
  | { ok: true; url: string; cookieValue: string }
  | { ok: false; error: string; missingEnvs: string[] } {
  const cfg = googleOAuthConfig();
  if (!cfg) {
    return { ok: false, error: googleOAuthNotConfiguredError().error, missingEnvs: missingGoogleOAuthEnvs() };
  }
  const built = buildGoogleStateCookie(accountId, returnTo);
  if (!built) {
    return {
      ok: false,
      error:
        "Google could not be connected — the server encryption key (MSG_ENCRYPTION_KEY) is not set, so the OAuth state cannot be signed. Nothing was connected.",
      missingEnvs: ["MSG_ENCRYPTION_KEY"],
    };
  }
  return { ok: true, url: buildGoogleAuthUrl(cfg, built.state), cookieValue: built.cookieValue };
}

// ---------------------------------------------------------------------------
// Token HTTP (fetch only — no googleapis dependency)
// ---------------------------------------------------------------------------

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

async function postTokenForm(
  cfg: GoogleOAuthConfig,
  fields: Record<string, string>
): Promise<GoogleTokenResponse> {
  const body = new URLSearchParams({ ...fields, client_id: cfg.clientId, client_secret: cfg.clientSecret });
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as GoogleTokenResponse;
  if (!res.ok || data.error) {
    // Never echo Google's error body — generic text only.
    throw new Error("Google refused the token request.");
  }
  return data;
}

/** Exchange the authorization code for tokens. The refresh token is
 *  returned only on the first consent (prompt=consent forces it);
 *  a missing refresh token is an error, not a silent partial
 *  connection. */
export async function exchangeGoogleCode(
  cfg: GoogleOAuthConfig,
  code: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; scope: string }> {
  const data = await postTokenForm(cfg, {
    code,
    redirect_uri: cfg.redirectUri,
    grant_type: "authorization_code",
  });
  if (!data.access_token || !data.refresh_token) {
    throw new Error("Google did not return a refresh token — the connection was not stored.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: typeof data.expires_in === "number" ? data.expires_in : 3600,
    scope: data.scope ?? GOOGLE_REQUESTED_SCOPES.join(" "),
  };
}

/** Refresh an expired access token. Google usually returns the same
 *  refresh token; when it returns a new one, the caller must store
 *  it (rotation). */
export async function refreshGoogleAccessToken(
  cfg: GoogleOAuthConfig,
  refreshToken: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number; scope: string }> {
  const data = await postTokenForm(cfg, {
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  if (!data.access_token) {
    throw new Error("Google refused the token refresh — reconnect your Google account.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? refreshToken,
    expiresIn: typeof data.expires_in === "number" ? data.expires_in : 3600,
    scope: data.scope ?? GOOGLE_REQUESTED_SCOPES.join(" "),
  };
}

/** Revoke a token at Google (disconnect). A failed revoke is NOT
 *  fatal — the local rows are still deleted, and the token dies
 *  with them (it can never be used again without the stored blob). */
export async function revokeGoogleToken(token: string): Promise<boolean> {
  try {
    const res = await fetch(GOOGLE_REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** The connected Google account's email, from the Gmail profile.
 *  gmail.readonly is the only scope this uses — it never lists or
 *  reads messages. */
export async function getGoogleProfileEmail(accessToken: string): Promise<string | null> {
  const res = await fetch(GOOGLE_GMAIL_PROFILE_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as { emailAddress?: string };
  return typeof data.emailAddress === "string" ? data.emailAddress : null;
}

/** Live token check (tokeninfo): valid when Google accepts the
 *  access token. No user data is read. */
export async function checkGoogleAccessToken(
  accessToken: string
): Promise<{ valid: boolean; expiresIn: number | null; scope: string | null }> {
  try {
    const res = await fetch(
      `${GOOGLE_TOKENINFO_URL}?access_token=${encodeURIComponent(accessToken)}`
    );
    if (!res.ok) return { valid: false, expiresIn: null, scope: null };
    const data = (await res.json().catch(() => ({}))) as {
      expires_in?: string;
      scope?: string;
    };
    return {
      valid: true,
      expiresIn: data.expires_in ? Number(data.expires_in) : null,
      scope: typeof data.scope === "string" ? data.scope : null,
    };
  } catch {
    return { valid: false, expiresIn: null, scope: null };
  }
}

// ---------------------------------------------------------------------------
// Token storage — google_connections.enc_tokens (migration 0040).
// One row per (account_id, product); the same encrypted blob is
// stored on each product row created by one OAuth exchange, because
// one Google account grants all three product scopes at once.
// ---------------------------------------------------------------------------

export interface GoogleTokens {
  refresh_token: string;
  access_token: string | null;
  /** Epoch ms when the access token expires (null when unknown). */
  access_token_expires_at: number | null;
  scope: string;
  token_type: string;
}

export interface GoogleConnectionRow {
  product: GoogleProduct;
  status: string;
  scopes: string[];
  google_account_email: string | null;
  connected_at: string | null;
  last_checked_at: string | null;
  enc_tokens: string | null;
}

export function packGoogleTokens(tokens: GoogleTokens): string {
  return encryptCredentials(tokens as unknown as Record<string, unknown>);
}

export function unpackGoogleTokens(blob: string | null | undefined): GoogleTokens | null {
  if (!blob) return null;
  try {
    const raw = decryptCredentials(blob) as Partial<GoogleTokens>;
    if (typeof raw.refresh_token !== "string" || !raw.refresh_token) return null;
    return {
      refresh_token: raw.refresh_token,
      access_token: typeof raw.access_token === "string" ? raw.access_token : null,
      access_token_expires_at:
        typeof raw.access_token_expires_at === "number" ? raw.access_token_expires_at : null,
      scope: typeof raw.scope === "string" ? raw.scope : "",
      token_type: typeof raw.token_type === "string" ? raw.token_type : "Bearer",
    };
  } catch {
    return null;
  }
}

/** Load every google_connections row for one account (canonical
 *  key: public.accounts.id — see the header). THROWS on a read
 *  error: a failed read is NOT "no connection", and returning []
 *  on error made a database failure look exactly like a
 *  never-connected account (live-test defect, Dec 1, 2026 — the
 *  panel reported "Not connected (0 rows found)" while 3 connected
 *  rows existed). Callers catch the throw and say the read failed.
 *  The raw error is logged server-side (Vercel function logs) so
 *  a recurring read failure can be diagnosed; the thrown message
 *  is generic — no database internals reach the browser. */
export async function loadGoogleConnectionRows(
  supabase: SupabaseClient,
  accountId: string
): Promise<GoogleConnectionRow[]> {
  const { data, error } = await supabase
    .from("google_connections")
    .select("product, status, scopes, google_account_email, connected_at, last_checked_at, enc_tokens")
    .eq("account_id", accountId);
  if (error || !data) {
    console.error("google_connections read failed for account", accountId, error);
    throw new Error("The stored Google connection could not be read.");
  }
  return data as unknown as GoogleConnectionRow[];
}

/** Store the token blob on all three product rows (upsert by
 *  account_id + product), marking each 'connected' with the scopes
 *  Google actually granted. Only called after a real exchange. */
export async function saveGoogleTokens(
  supabase: SupabaseClient,
  accountId: string,
  tokens: GoogleTokens,
  googleAccountEmail: string | null,
  grantedScopeString: string
): Promise<void> {
  const granted = grantedScopeString.split(/\s+/).filter(Boolean);
  const blob = packGoogleTokens(tokens);
  const now = new Date().toISOString();
  for (const product of GOOGLE_PRODUCTS) {
    const productScopes = GOOGLE_SCOPES[product].filter((s) => granted.includes(s));
    const { error } = await supabase.from("google_connections").upsert(
      {
        account_id: accountId,
        product,
        status: "connected",
        scopes: productScopes.length > 0 ? productScopes : GOOGLE_SCOPES[product],
        google_account_email: googleAccountEmail,
        connected_at: now,
        last_checked_at: now,
        enc_tokens: blob,
        updated_at: now,
      },
      { onConflict: "account_id,product" }
    );
    if (error) throw new Error("The Google connection could not be saved.");
  }
}

/** Result of a verified disconnect delete (see
 *  deleteGoogleConnectionRows below). rowsLoaded is null when the
 *  load failed and the expected count is unknown. */
export interface GoogleDisconnectDeleteResult {
  refreshToken: string | null;
  rowsLoaded: number | null;
  rowsDeleted: number;
  rowsRemaining: number | null;
  loadError: string | null;
}

/** Delete every google_connections row for the account (disconnect),
 *  VERIFIED. Returns the refresh token that was stored, so the
 *  caller can revoke it at Google, how many rows the load found,
 *  how many the delete calls actually removed, and how many rows
 *  are still present afterwards.
 *
 *  Dec 3, 2026 — why the deleted COUNT is checked, not just a
 *  re-read: the disconnect reported success ("Your Google account
 *  is disconnected and the token was revoked at Google") while 3
 *  connected rows remained in the database. The load HAD found
 *  the rows (the token WAS revoked), the delete ran without
 *  error, and the verify re-read found 0 rows — because the
 *  re-read used the SAME client as the delete and saw the same
 *  empty result. A re-read can only confirm a delete when its
 *  client can actually see the rows; the exact deleted count
 *  cannot be fooled the same way — the load found N rows, so
 *  the delete must report at least N removals. A smaller count
 *  is proof the delete did not take, whatever any re-read says.
 *
 *  `verifyWith` is a second client for the delete + verify (the
 *  service client, which bypasses RLS): when the caller-client
 *  delete removes fewer rows than the load found, the delete is
 *  retried with it, and the final re-read is done with BOTH
 *  clients — either one seeing rows means the disconnect is not
 *  verified. A failed LOAD does not block the delete — the rows
 *  are still removed (the token dies with them) — but the refresh
 *  token is then unknown, so Google revocation is skipped and
 *  loadError says so honestly. */
export async function deleteGoogleConnectionRows(
  supabase: SupabaseClient,
  accountId: string,
  verifyWith?: SupabaseClient | null
): Promise<GoogleDisconnectDeleteResult> {
  let rows: GoogleConnectionRow[] = [];
  let loadError: string | null = null;
  try {
    rows = await loadGoogleConnectionRows(supabase, accountId);
  } catch {
    loadError =
      "The stored Google credentials could not be read, so the token could not be revoked at Google — the stored rows were still deleted, so the token can never be used again.";
  }
  const rowsLoaded: number | null = loadError ? null : rows.length;
  let refreshToken: string | null = null;
  for (const row of rows) {
    const tokens = unpackGoogleTokens(row.enc_tokens);
    if (tokens?.refresh_token) refreshToken = tokens.refresh_token;
  }

  const deleteWith = async (client: SupabaseClient): Promise<number | null> => {
    const { error, count } = await client
      .from("google_connections")
      .delete({ count: "exact" })
      .eq("account_id", accountId);
    if (error) return null;
    return count ?? 0;
  };
  const countWith = async (client: SupabaseClient): Promise<number | null> => {
    try {
      return (await loadGoogleConnectionRows(client, accountId)).length;
    } catch {
      return null;
    }
  };

  // The primary delete, with the caller's client.
  const first = await deleteWith(supabase);
  if (first === null) throw new Error("The Google connection could not be removed.");
  let rowsDeleted = first;

  // Count check: the load found rowsLoaded rows, so the delete
  // must report at least that many removals. Fewer means the
  // delete was filtered (RLS / wrong client) — retry once with
  // the service client, which bypasses RLS. A service delete
  // that errors is not thrown: the verify below is the
  // authority, and it fails closed if rows remain.
  if (rowsLoaded !== null && rowsDeleted < rowsLoaded && verifyWith) {
    const serviceDelete = await deleteWith(verifyWith);
    if (serviceDelete !== null) rowsDeleted += serviceDelete;
  }

  // Verify with BOTH clients. Either one seeing rows means the
  // disconnect is not verified — a re-read with only the client
  // that performed the delete can repeat the same blind empty
  // result the Dec 3 defect showed.
  const remainingWith = async (): Promise<number | null> => {
    const callerRemaining = await countWith(supabase);
    if (!verifyWith) return callerRemaining;
    const serviceRemaining = await countWith(verifyWith);
    if (callerRemaining === null) return serviceRemaining;
    if (serviceRemaining === null) return callerRemaining;
    return Math.max(callerRemaining, serviceRemaining);
  };
  let rowsRemaining = await remainingWith();
  // One retry of the delete when rows remain, then a final
  // re-read — the retry the Dec 1 fix added, now verified
  // against both clients.
  if (rowsRemaining !== null && rowsRemaining > 0) {
    const retry = await deleteWith(supabase);
    if (retry !== null) rowsDeleted += retry;
    if (verifyWith) {
      const serviceRetry = await deleteWith(verifyWith);
      if (serviceRetry !== null) rowsDeleted += serviceRetry;
    }
    rowsRemaining = await remainingWith();
  }
  return { refreshToken, rowsLoaded, rowsDeleted, rowsRemaining, loadError };
}

/** Fail-closed decision for a verified disconnect (shared by BOTH
 *  disconnect routes, so the base route can never again report
 *  success unconditionally — Dec 3, 2026: the base route's
 *  disconnect returned ok:true with no verify at all, while the
 *  standalone route at least re-read). Success is claimed only
 *  when the deleted count covers the rows the load found AND no
 *  client sees rows remaining. A verify that could not run at all
 *  (rowsRemaining null) is also a failure — the removal cannot be
 *  verified, so nothing is revoked and nothing is claimed
 *  disconnected. */
export function googleDisconnectCheck(
  result: GoogleDisconnectDeleteResult
): { ok: true } | { ok: false; error: string } {
  if (result.rowsRemaining !== null && result.rowsRemaining > 0) {
    return {
      ok: false,
      error: `Your Google connection could not be fully removed — ${result.rowsRemaining} stored connection row(s) remain. Nothing was revoked and nothing was claimed disconnected. Try disconnecting again.`,
    };
  }
  if (result.rowsLoaded !== null && result.rowsDeleted < result.rowsLoaded) {
    return {
      ok: false,
      error: `Your Google connection could not be fully removed — the stored rows could not all be deleted (${result.rowsDeleted} of ${result.rowsLoaded} removed). Nothing was revoked and nothing was claimed disconnected. Try disconnecting again.`,
    };
  }
  if (result.rowsRemaining === null) {
    return {
      ok: false,
      error:
        "Your Google connection could not be verified as removed — the stored rows could not be read. Nothing was revoked and nothing was claimed disconnected. Try disconnecting again.",
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Token use — load, refresh when expired, return a fresh access token.
// ---------------------------------------------------------------------------

export type GoogleAccessTokenResult =
  | { ok: true; accessToken: string; googleAccountEmail: string | null }
  | { ok: false; code: "not_connected" | "reconnect_needed" | "not_configured" | "read_error"; error: string };

const ACCESS_TOKEN_SKEW_MS = 60 * 1000;

/** Load the stored tokens for one product and return a usable access
 *  token, refreshing it first when expired. A dead refresh token
 *  returns reconnect_needed — never a fake token, never a plaintext
 *  fallback. The optional client is the caller's own authenticated
 *  client (see googleAuthenticatedClient): when supplied, the token
 *  rows are read (and refreshed tokens written back) as the caller
 *  under the owner-only RLS policy, so the read does not depend on
 *  the service key; without one, the service client is used. */
export async function getGoogleAccessToken(
  accountId: string,
  product: GoogleProduct,
  client?: SupabaseClient | null
): Promise<GoogleAccessTokenResult> {
  const cfg = googleOAuthConfig();
  if (!cfg) {
    return { ok: false, code: "not_configured", error: googleOAuthNotConfiguredError().error };
  }
  const supabase = client ?? googleServiceClient();
  if (!supabase) {
    return {
      ok: false,
      code: "not_configured",
      error: "Supabase is not connected, so the stored Google connection could not be read. Nothing was sent.",
    };
  }
  // A failed READ is not "not connected" — it is a read error.
  // loadGoogleConnectionRows throws on error (see above); a dead
  // token is reconnect_needed, a missing row is not_connected, and
  // a read that fails is read_error. Callers surface token.error,
  // so the distinction reaches the user instead of a misleading
  // "not connected".
  let rows: GoogleConnectionRow[];
  try {
    rows = await loadGoogleConnectionRows(supabase, accountId);
  } catch {
    return {
      ok: false,
      code: "read_error",
      error:
        "The stored Google connection could not be read (database error) — nothing was sent. Try again; if it keeps failing, reconnect your Google account.",
    };
  }
  const row = rows.find((r) => r.product === product) ?? rows.find((r) => r.enc_tokens);
  if (!row || row.status !== "connected") {
    return {
      ok: false,
      code: "not_connected",
      error: `Google ${product} is not connected — connect your Google account first. Nothing was sent.`,
    };
  }
  const tokens = unpackGoogleTokens(row.enc_tokens);
  if (!tokens) {
    return {
      ok: false,
      code: "reconnect_needed",
      error:
        "Your stored Google credentials could not be read (the server encryption key may have changed) — reconnect your Google account. Nothing was sent.",
    };
  }
  const expired =
    !tokens.access_token ||
    !tokens.access_token_expires_at ||
    tokens.access_token_expires_at - ACCESS_TOKEN_SKEW_MS <= Date.now();
  if (!expired && tokens.access_token) {
    return { ok: true, accessToken: tokens.access_token, googleAccountEmail: row.google_account_email };
  }
  try {
    const refreshed = await refreshGoogleAccessToken(cfg, tokens.refresh_token);
    const next: GoogleTokens = {
      refresh_token: refreshed.refreshToken,
      access_token: refreshed.accessToken,
      access_token_expires_at: Date.now() + refreshed.expiresIn * 1000,
      scope: refreshed.scope,
      token_type: "Bearer",
    };
    await saveGoogleTokens(supabase, accountId, next, row.google_account_email, refreshed.scope);
    return { ok: true, accessToken: next.access_token as string, googleAccountEmail: row.google_account_email };
  } catch {
    return {
      ok: false,
      code: "reconnect_needed",
      error:
        "Google refused the stored credentials — reconnect your Google account. Nothing was sent.",
    };
  }
}

// ---------------------------------------------------------------------------
// Status payload — shared by GET /api/google-connections and
// GET /api/google-connections/status. Reads the stored rows and,
// when a row says 'connected', verifies the token LIVE with Google
// (refresh when expired, then tokeninfo). A stored 'connected'
// whose token Google refuses is reported as tokenValid: false with
// a "reconnect" note — never as a plain "Connected".
//
// `verifyWith` is a second client for the read (the service
// client, which bypasses RLS) — the same dual-client pattern as
// the verified disconnect delete (Dec 3, 2026): a zero-row read
// from the primary client is only "not connected" when the verify
// client agrees. When the primary read finds nothing but the
// verify read finds rows, the primary read was blind — the verify
// client's rows are used, the diagnosis says so (readCrossChecked),
// and the live token check runs through the client that actually
// saw the rows. A single-client zero-row read must never again
// report a stored connection as "Not connected (0 rows found)"
// (live regression, Dec 3, 2026 — Test Two: 3 connected rows
// existed under the checked account id while the panel read
// 0 rows, even though the read code was byte-identical to the
// version that had proved Connected hours earlier).
// ---------------------------------------------------------------------------

export interface GoogleStatusConnection {
  product: GoogleProduct;
  status: GoogleConnection["status"];
  label: string;
  googleAccountEmail: string | null;
  scopes: string[];
  connectedAt: string | null;
  tokenValid: boolean | null;
}

export async function buildGoogleConnectionStatus(
  supabase: SupabaseClient,
  accountId: string,
  verifyWith?: SupabaseClient | null
): Promise<{
  connections: GoogleStatusConnection[];
  setupNotDone: boolean;
  tokenValid: boolean | null;
  note: string;
  scopes: string[];
  setupSteps: string[];
  /** The account id the rows were read for (the Bearer-verified
   *  caller) — the panel shows which login the status was read
   *  for, so a sign-in that is not the account that connected is
   *  visible instead of a bare "Not connected". */
  resolvedAccountId: string;
  /** How many google_connections rows were found for that id. */
  rowsFound: number;
  /** Why the status reads the way it does when nothing is
   *  connected. Empty when at least one product is connected.
   *  A stored 'connected' row must never read as a bare
   *  "Not connected" with no reason (live-test defect, Dec 1,
   *  2026 — the panel said Not connected for 9+ minutes while
   *  3 connected rows existed, with nothing saying why). */
  diagnosis: string;
  /** Set when the stored rows could NOT be read at all (the
   *  database read failed). That is NOT "not connected" — the
   *  rows may exist and the read may have failed — so the panel
   *  must show this instead of the Not connected labels. Null
   *  when the read succeeded (even when it found zero rows). */
  readError: string | null;
  /** True when the primary read found zero rows but the verify
   *  read found rows — the primary read was blind and the
   *  status shown comes from the verify read. The panel shows
   *  the diagnosis instead of a false "Not connected". False
   *  when the primary read found the rows itself, or when both
   *  clients agree on zero rows (genuinely not connected). */
  readCrossChecked: boolean;
}> {
  // One retry: a transient database/pooler error must not turn a
  // stored connection into "Not connected". loadGoogleConnectionRows
  // throws on a read error (see above) — a persistent failure is
  // surfaced as readError, never as zero rows.
  let rows: GoogleConnectionRow[] = [];
  let readError: string | null = null;
  try {
    rows = await loadGoogleConnectionRows(supabase, accountId);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 250));
    try {
      rows = await loadGoogleConnectionRows(supabase, accountId);
    } catch {
      readError =
        "The stored Google connection could not be read (database error). This does not mean you are not connected — use Check again.";
    }
  }
  // Cross-check a zero-row read (Dec 3, 2026 — Test Two live
  // regression): a primary read can return 0 rows with no error
  // for rows that exist, and a zero-row read is only "not
  // connected" when a second client agrees. When a verify client
  // is supplied and the primary read found nothing, re-read with
  // it: rows found there prove the primary read was blind, so
  // the verify client's rows are used and the live token check
  // below runs through the client that actually saw them. A
  // verify read that itself fails cannot prove anything — the
  // zero-row result stands as-is (no false claim either way).
  // Both clients agreeing on zero rows is genuinely not
  // connected. The verify read is filtered by the same
  // server-side account id the caller was verified as — the
  // caller can only ever see their own rows, so no other
  // account's data can leak through the cross-check.
  let readCrossChecked = false;
  let effectiveClient = supabase;
  if (!readError && rows.length === 0 && verifyWith) {
    try {
      const verifyRows = await loadGoogleConnectionRows(verifyWith, accountId);
      if (verifyRows.length > 0) {
        rows = verifyRows;
        effectiveClient = verifyWith;
        readCrossChecked = true;
      }
    } catch {
      // Cross-check could not run — zero-row result stands.
    }
  }
  const byProduct = new Map<string, GoogleConnectionRow>();
  for (const row of rows) byProduct.set(row.product, row);
  const connections: GoogleStatusConnection[] = defaultGoogleConnections().map((d) => {
    const stored = byProduct.get(d.product);
    const base: GoogleConnection = stored
      ? {
          product: d.product,
          status:
            stored.status === "connected" && !stored.connected_at
              ? ("awaiting_founder_setup" as const)
              : (stored.status as GoogleConnection["status"]),
          googleAccountEmail: stored.google_account_email,
          scopes: stored.scopes ?? [],
          connectedAt: stored.connected_at,
          lastCheckedAt: stored.last_checked_at,
        }
      : d;
    return {
      product: base.product,
      status: base.status,
      label: googleConnectionLabel(base),
      googleAccountEmail: base.googleAccountEmail,
      scopes: base.scopes,
      connectedAt: base.connectedAt,
      tokenValid: null,
    };
  });
  const cfg = googleOAuthConfig();
  const setupNotDone = cfg === null;
  let tokenValid: boolean | null = null;
  let note = GOOGLE_SETUP_NOT_DONE_NOTE;
  const anyConnected = connections.some((c) => c.status === "connected");
  const rowsFound = rows.length;
  // Say WHY nothing is connected instead of a bare label: when a
  // professional just connected and the panel still reads Not
  // connected, the first question is whether the status was read
  // for the account that connected — rowsFound answers it. A
  // stored connected row reads Connected (the label above); a
  // zero-row read for a signed-in caller is a different fact from
  // "never connected", and the panel must show which one it is.
  let diagnosis = "";
  if (readError) {
    // The read failed — the rows may exist. Saying "0 rows found"
    // here would repeat the Dec 1, 2026 defect (a failed read
    // reported as no connection). The panel shows this instead of
    // the Not connected labels.
    diagnosis = readError;
  } else if (readCrossChecked) {
    // The primary read was blind (it found 0 rows) and the verify
    // read found the stored connection — the status shown comes
    // from the verify read, and the panel must say so instead of
    // ever showing "Not connected (0 rows found)" for it (Dec 3,
    // 2026 — Test Two live regression).
    diagnosis = `Your browser session read found no stored connection, but a server check found ${rowsFound} connected row${rowsFound === 1 ? "" : "s"} — showing the stored connection. If this keeps happening, reconnect your Google account.`;
  } else if (!setupNotDone && !anyConnected) {
    diagnosis =
      rowsFound === 0
        ? "No Google connection is stored for this login (0 rows found). If you just connected your Google account, use Check again — if it still shows not connected, reconnect from this same login."
        : "A Google connection is stored for this login, but no product reports connected — reconnect your Google account.";
  }
  if (setupNotDone) {
    note = GOOGLE_SETUP_NOT_DONE_NOTE;
  } else if (readError) {
    note = "Google connection status could not be read — try again.";
  } else if (!anyConnected) {
    note = "Google is not connected yet — connect your own Google account below.";
  } else {
    // The live token check uses the client that actually saw the
    // rows (the primary client, or the verify client when the
    // primary read was blind and cross-checked) — a token check
    // through a blind client would report a stored connection as
    // refused, the same false negative as the read itself.
    const token = await getGoogleAccessToken(accountId, "gmail", effectiveClient);
    if (!token.ok) {
      tokenValid = false;
      note =
        "Connected, but Google refused the stored credentials — reconnect your Google account. Nothing is sent until you reconnect.";
    } else {
      const checked = await checkGoogleAccessToken(token.accessToken);
      tokenValid = checked.valid;
      note = checked.valid
        ? "Connected — verified live with Google just now."
        : "Connected, but Google refused the stored token — reconnect your Google account. Nothing is sent until you reconnect.";
    }
  }
  for (const c of connections) c.tokenValid = tokenValid;
  return {
    connections,
    setupNotDone,
    tokenValid,
    note,
    scopes: GOOGLE_REQUESTED_SCOPES,
    setupSteps: GOOGLE_OAUTH_SETUP_STEPS.map((s) => `${s.step}. ${s.title} — ${s.detail}`),
    resolvedAccountId: accountId,
    rowsFound,
    diagnosis,
    readError,
    readCrossChecked,
  };
}

// ---------------------------------------------------------------------------
// Google API calls (each takes a fresh access token from
// getGoogleAccessToken — callers never touch tokens directly).
// ---------------------------------------------------------------------------

export interface GoogleCalendarEventInput {
  summary: string;
  description: string;
  startIso: string;
  endIso: string;
  timeZone: string;
  /** When true, Google creates a Meet link for the event. */
  video?: boolean;
}

export interface GoogleCalendarEventResult {
  eventId: string;
  htmlLink: string | null;
  meetLink: string | null;
}

/** Create a calendar event on the professional's primary calendar.
 *  The description carries the case reference only — never a
 *  document, never a passport number. */
export async function createGoogleCalendarEvent(
  accessToken: string,
  input: GoogleCalendarEventInput
): Promise<GoogleCalendarEventResult> {
  const url = input.video
    ? `${GOOGLE_CALENDAR_EVENTS_URL}?conferenceDataVersion=1`
    : GOOGLE_CALENDAR_EVENTS_URL;
  const body: Record<string, unknown> = {
    summary: input.summary,
    description: input.description,
    start: { dateTime: input.startIso, timeZone: input.timeZone },
    end: { dateTime: input.endIso, timeZone: input.timeZone },
  };
  if (input.video) {
    body.conferenceData = {
      createRequest: {
        requestId: randomBytes(12).toString("hex"),
        conferenceSolutionKey: { type: "hangoutsMeet" },
      },
    };
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error("Google Calendar refused the event — nothing was booked.");
  }
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    htmlLink?: string;
    hangoutLink?: string;
  };
  if (!data.id) throw new Error("Google Calendar did not return an event id.");
  return {
    eventId: data.id,
    htmlLink: typeof data.htmlLink === "string" ? data.htmlLink : null,
    meetLink: typeof data.hangoutLink === "string" ? data.hangoutLink : null,
  };
}

/** Send one email through the connected Gmail account. The raw
 *  message is built here (RFC 822, base64url) — no attachment is
 *  ever sent, and the body is the portal's own composed text. */
export async function sendGoogleGmail(
  accessToken: string,
  input: { to: string; subject: string; text: string }
): Promise<{ messageId: string }> {
  const raw = [
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    input.text,
  ].join("\r\n");
  const encoded = Buffer.from(raw, "utf8").toString("base64url");
  const res = await fetch(GOOGLE_GMAIL_SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: encoded }),
  });
  if (!res.ok) {
    throw new Error("Gmail refused the send — nothing was sent.");
  }
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  if (!data.id) throw new Error("Gmail did not return a message id.");
  return { messageId: data.id };
}

export interface GoogleDriveUploadResult {
  fileId: string;
  webViewLink: string | null;
}

/** Upload one vault file to the professional's Google Drive
 *  (drive.file scope — only files this app creates). Returns the
 *  Drive file id + view link. Sharing is never changed. */
export async function uploadGoogleDriveFile(
  accessToken: string,
  input: { fileName: string; mimeType: string; bytes: Uint8Array }
): Promise<GoogleDriveUploadResult> {
  const boundary = `itfw-${randomBytes(12).toString("hex")}`;
  const meta = JSON.stringify({ name: input.fileName, mimeType: input.mimeType });
  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const body = Buffer.concat([head, Buffer.from(input.bytes), tail]);
  const res = await fetch(GOOGLE_DRIVE_UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${boundary}`,
    },
    body: body as unknown as BodyInit,
  });
  if (!res.ok) {
    throw new Error("Google Drive refused the upload — nothing was saved to Drive.");
  }
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    webViewLink?: string;
  };
  if (!data.id) throw new Error("Google Drive did not return a file id.");
  return {
    fileId: data.id,
    webViewLink: typeof data.webViewLink === "string" ? data.webViewLink : null,
  };
}
