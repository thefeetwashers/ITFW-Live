// GET /api/google-connections/callback — Google redirects the
// browser here after consent. Exchanges the code for tokens,
// stores the ENCRYPTED token blob in google_connections (migration
// 0040), and redirects the user back to the dashboard page they
// started from.
//
// Security: the account id comes ONLY from the signed state cookie
// set by POST /api/google-connections/connect — never from a query
// param. A missing / mismatched / expired state, a missing code, or
// a refused exchange all redirect to the return page with
// ?google=error (generic reason, no Google error body, no token in
// the URL). Nothing is stored on any failure. The state cookie is
// cleared on every path through this route.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  exchangeGoogleCode,
  getGoogleProfileEmail,
  googleOAuthConfig,
  googleServiceClient,
  loadGoogleConnectionRows,
  saveGoogleTokens,
  verifyGoogleStateCookie,
  type GoogleTokens,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

// The callback does the token exchange and redirects — it must
// never be served from cache (a cached redirect would replay a
// spent authorization code or a stale error). See the status route
// for why GET route handlers need this in Next 14.
export const dynamic = "force-dynamic";

function redirectBack(req: Request, returnTo: string, result: string, detail?: string) {
  const url = new URL(returnTo, req.url);
  url.searchParams.set("google", result);
  if (detail) url.searchParams.set("google_detail", detail);
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const code = params.get("code") ?? "";
  const state = params.get("state") ?? "";
  const googleError = params.get("error") ?? "";
  const cookieStore = cookies();
  const stored = verifyGoogleStateCookie(
    cookieStore.get(GOOGLE_OAUTH_STATE_COOKIE)?.value,
    state
  );
  const returnTo = stored?.returnTo ?? "/preparer-dashboard";
  if (googleError) {
    return redirectBack(req, returnTo, "error", "denied");
  }
  if (!stored) {
    return redirectBack(req, returnTo, "error", "state");
  }
  if (!code) {
    return redirectBack(req, returnTo, "error", "code");
  }
  const cfg = googleOAuthConfig();
  if (!cfg) {
    return redirectBack(req, returnTo, "error", "not_configured");
  }
  const supabase = googleServiceClient();
  if (!supabase) {
    return redirectBack(req, returnTo, "error", "not_configured");
  }
  try {
    const exchanged = await exchangeGoogleCode(cfg, code);
    const email = await getGoogleProfileEmail(exchanged.accessToken);
    const tokens: GoogleTokens = {
      refresh_token: exchanged.refreshToken,
      access_token: exchanged.accessToken,
      access_token_expires_at: Date.now() + exchanged.expiresIn * 1000,
      scope: exchanged.scope,
      token_type: "Bearer",
    };
    await saveGoogleTokens(supabase, stored.accountId, tokens, email, exchanged.scope);
    // Verify the save actually landed before claiming success: a
    // reconnect that silently fails to store rows must never
    // redirect with ?google=connected (live-test defect, Dec 1,
    // 2026 — a second consent flow completed but the stored rows
    // stayed frozen at the first connect). The panel shows the
    // error note instead, so the professional retries instead of
    // trusting a connection that was never stored. A READ error
    // lands here too (loadGoogleConnectionRows throws on a failed
    // read — the save may have succeeded, but it cannot be
    // verified, so the connection is not claimed; retrying
    // connect upserts the same rows).
    let saved: Awaited<ReturnType<typeof loadGoogleConnectionRows>> = [];
    try {
      saved = await loadGoogleConnectionRows(supabase, stored.accountId);
    } catch {
      return redirectBack(req, returnTo, "error", "save");
    }
    if (!saved.some((r) => r.status === "connected")) {
      return redirectBack(req, returnTo, "error", "save");
    }
    return redirectBack(req, returnTo, "connected");
  } catch {
    return redirectBack(req, returnTo, "error", "exchange");
  }
}
