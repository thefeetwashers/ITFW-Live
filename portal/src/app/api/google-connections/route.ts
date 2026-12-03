// GET /api/google-connections — connection status for Google
// Calendar, Drive, and Gmail.
// POST /api/google-connections — save_contact (the professional's
// OWN Google email + phone), connect (start the OAuth flow), or
// disconnect (revoke + delete).
//
// REAL STATE (Dec 1, 2026): the OAuth flow is built
// (src/lib/googleOAuth.ts). A product reports "connected" only when
// a google_connections row says so AND the stored token was just
// verified live with Google; a dead token reports tokenValid: false
// with a "reconnect" note. When the OAuth client is not configured
// yet, every product reports "not_connected" with the setup steps —
// never a claim of connection. NEVER store a Google password; OAuth
// only. Tokens live only as an AES-256-GCM blob in
// google_connections.enc_tokens (migration 0040) — never plaintext,
// never returned to the browser.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import { getSupabase } from "@/lib/supabase";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  buildGoogleConnectionStatus,
  deleteGoogleConnectionRows,
  getBearerToken,
  getGoogleServiceKeyProblem,
  googleAuthenticatedClient,
  googleDisconnectCheck,
  googleOAuthConfig,
  googleServiceClient,
  revokeGoogleToken,
  safeReturnTo,
  startGoogleConnect,
} from "@/lib/googleOAuth";
import {
  ALL_GOOGLE_API_SCOPES,
  GOOGLE_OAUTH_SETUP_STEPS,
  GOOGLE_SETUP_NOT_DONE_NOTE,
  defaultGoogleConnections,
  googleConnectionLabel,
  validateGoogleContact,
} from "@/lib/googleIntegrations";
import { safeDbError } from "@/lib/apiErrors";
import { writeAuditLog } from "@/lib/auditLog";

export const runtime = "nodejs";

// GET returns live connection status — it must never be served from
// cache (Next 14 caches GET route handlers by default; see the
// status route for why the raw-Request auth read does not mark it
// dynamic). POST is never cached.
export const dynamic = "force-dynamic";

function notConnectedPayload() {
  const cfg = googleOAuthConfig();
  return {
    connections: defaultGoogleConnections().map((c) => ({
      product: c.product,
      status: c.status,
      label: googleConnectionLabel(c),
      googleAccountEmail: null,
      scopes: c.scopes,
      connectedAt: null,
      tokenValid: null,
    })),
    setupNotDone: cfg === null,
    tokenValid: null,
    note: GOOGLE_SETUP_NOT_DONE_NOTE,
    scopes: ALL_GOOGLE_API_SCOPES,
    setupSteps: GOOGLE_OAUTH_SETUP_STEPS.map((s) => `${s.step}. ${s.title} — ${s.detail}`),
  };
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  // Prefer the Bearer-verified caller (same pattern as /api/me).
  // Fall back to the ?accountId= query the panel has always used —
  // status-only data, no tokens.
  const caller = await resolveDiyCaller(req);
  const accountId = caller.ok ? caller.accountId : (params.get("accountId") ?? "");
  if (!accountId) {
    return NextResponse.json(notConnectedPayload(), { status: 200 });
  }
  // Read the caller's own rows AS THE CALLER when the caller was
  // Bearer-verified (see the status route for why — Dec 3, 2026:
  // the service-client read returned 0 rows with no error for
  // rows that existed). The legacy ?accountId= fallback has no
  // caller token, so it keeps the service client.
  const serviceKeyProblem = getGoogleServiceKeyProblem();
  const supabase = caller.ok
    ? (googleAuthenticatedClient(getBearerToken(req)) ?? googleServiceClient())
    : googleServiceClient();
  if (!supabase) {
    return NextResponse.json(
      {
        ...notConnectedPayload(),
        note: `${GOOGLE_SETUP_NOT_DONE_NOTE} (Supabase is also not connected in this build, so no stored connection status could be read.)`,
      },
      { status: 200 }
    );
  }
  try {
    // Cross-check a zero-row read with the service client (see
    // buildGoogleConnectionStatus): a single-client blind read must
    // never again report a stored connection as "Not connected
    // (0 rows found)" (Dec 3, 2026 — Test Two live regression).
    const status = await buildGoogleConnectionStatus(supabase, accountId, googleServiceClient());
    return NextResponse.json(
      { serviceKeyProblem, ...status },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return NextResponse.json(
      {
        error: safeDbError(
          "Stored Google connection status could not be read. No connection status is shown.",
          "Migration 0040 (google_connections.enc_tokens) may not have run yet.",
          e
        ),
      },
      { status: 502 }
    );
  }
}

export async function POST(req: Request) {
  let body: {
    action?: unknown;
    accountId?: unknown;
    profileId?: unknown;
    product?: unknown;
    googleEmail?: unknown;
    googlePhone?: unknown;
    returnTo?: unknown;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const action = typeof body.action === "string" ? body.action : "";

  // Record the professional's OWN Google email + phone (their own
  // contact details, from their profile — never scraped).
  if (action === "save_contact") {
    const checked = validateGoogleContact({
      googleEmail: typeof body.googleEmail === "string" ? body.googleEmail : "",
      googlePhone: typeof body.googlePhone === "string" ? body.googlePhone : "",
    });
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }
    const supabase = getSupabase();
    if (!supabase) {
      return NextResponse.json(
        {
          error:
            "Google contact details cannot be saved — Supabase is not connected, so the profile cannot be updated. Nothing was saved.",
          deliveryStatus: "not_configured",
        },
        { status: 501 }
      );
    }
    // profileId when the caller has it; otherwise resolve the
    // professional profile from the account id server-side.
    let profileId = typeof body.profileId === "string" ? body.profileId : "";
    if (!profileId && typeof body.accountId === "string" && body.accountId) {
      const { data: profile } = await supabase
        .from("professional_profiles")
        .select("id")
        .eq("account_id", body.accountId)
        .maybeSingle();
      profileId = (profile as { id?: string } | null)?.id ?? "";
    }
    if (!profileId) {
      return NextResponse.json({ error: "profileId or accountId is required." }, { status: 400 });
    }
    const { error } = await supabase
      .from("professional_profiles")
      .update({
        google_email: checked.value.googleEmail || null,
        google_phone: checked.value.googlePhone || null,
        google_contact_updated_at: new Date().toISOString(),
      })
      .eq("id", profileId);
    if (error) {
      return NextResponse.json(
        {
          error: safeDbError(
            "Google contact details could not be saved. Nothing was saved.",
            undefined,
            error
          ),
        },
        { status: 502 }
      );
    }
    // Audit: a profile write. Log ids only — never the email/phone.
    await writeAuditLog(supabase, {
      actorId: null,
      action: "google_connection_updated",
      entityType: "professional_profiles",
      entityId: profileId,
      detail: { status: "contact_saved" },
    });
    return NextResponse.json(
      { ok: true, googleEmail: checked.value.googleEmail, googlePhone: checked.value.googlePhone },
      { status: 200 }
    );
  }

  // Start the real Google OAuth flow — returns the Google consent
  // URL the panel navigates to. The caller is Bearer-verified; the
  // account id comes from the token, never the body.
  if (action === "connect") {
    const caller = await resolveDiyCaller(req);
    if (!caller.ok) {
      return NextResponse.json({ error: caller.error }, { status: caller.status });
    }
    const started = startGoogleConnect(caller.accountId, safeReturnTo(body.returnTo));
    if (!started.ok) {
      return NextResponse.json(
        {
          error: started.error,
          deliveryStatus: "not_configured",
          missingEnvs: started.missingEnvs,
          setupSteps: GOOGLE_OAUTH_SETUP_STEPS.map((s) => `${s.step}. ${s.title}`),
        },
        { status: 501 }
      );
    }
    const res = NextResponse.json({ ok: true, url: started.url });
    res.cookies.set(GOOGLE_OAUTH_STATE_COOKIE, started.cookieValue, {
      httpOnly: true,
      secure: process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://") ?? false,
      sameSite: "lax",
      path: "/",
      maxAge: 10 * 60,
    });
    return res;
  }

  // Disconnect — revoke at Google, delete the rows. The caller is
  // Bearer-verified; the account id comes from the token. The
  // delete runs AS THE CALLER (owner-only delete policy), so it
  // does not depend on the service key (Dec 3, 2026 — same reason
  // as the status read). The delete is VERIFIED through the SAME
  // shared check as the standalone disconnect route
  // (deleteGoogleConnectionRows + googleDisconnectCheck): the
  // exact deleted count is compared against the rows the load
  // found and the remaining rows are re-read with both clients —
  // this branch used to return ok:true unconditionally, which
  // reported success while rows remained (Dec 3, 2026, re-test
  // #4). It fails closed here now, exactly like the standalone
  // route, and never revokes while rows may remain.
  if (action === "disconnect") {
    const caller = await resolveDiyCaller(req);
    if (!caller.ok) {
      return NextResponse.json({ error: caller.error }, { status: caller.status });
    }
    const serviceKeyProblem = getGoogleServiceKeyProblem();
    const service = googleAuthenticatedClient(getBearerToken(req)) ?? googleServiceClient();
    if (!service) {
      return NextResponse.json(
        { error: "Google could not be disconnected — Supabase is not connected. Nothing was changed." },
        { status: 501 }
      );
    }
    let result: Awaited<ReturnType<typeof deleteGoogleConnectionRows>>;
    try {
      result = await deleteGoogleConnectionRows(service, caller.accountId, googleServiceClient());
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Your Google connection could not be removed (database error). Nothing was revoked and nothing was claimed disconnected. Try disconnecting again.",
          rowsLoaded: null,
          rowsDeleted: 0,
          rowsRemaining: null,
          serviceKeyProblem,
        },
        { status: 500 }
      );
    }
    const check = googleDisconnectCheck(result);
    if (!check.ok) {
      console.error("google-connections disconnect incomplete", {
        accountId: caller.accountId,
        rowsLoaded: result.rowsLoaded,
        rowsDeleted: result.rowsDeleted,
        rowsRemaining: result.rowsRemaining,
        serviceKeyProblem,
      });
      return NextResponse.json(
        {
          ok: false,
          error: check.error,
          rowsLoaded: result.rowsLoaded,
          rowsDeleted: result.rowsDeleted,
          rowsRemaining: result.rowsRemaining,
          serviceKeyProblem,
        },
        { status: 500 }
      );
    }
    let revoked = false;
    if (result.refreshToken) revoked = await revokeGoogleToken(result.refreshToken);
    return NextResponse.json({
      ok: true,
      disconnected: true,
      rowsLoaded: result.rowsLoaded,
      rowsDeleted: result.rowsDeleted,
      // The MEASURED remaining count, not a hardcoded 0 — the
      // panel trusts this number as the disconnect result (see
      // the standalone disconnect route).
      rowsRemaining: result.rowsRemaining,
      revokedAtGoogle: revoked,
      serviceKeyProblem,
      note:
        "Your Google account is disconnected." +
        (result.loadError ? ` ${result.loadError}` : ""),
    });
  }

  return NextResponse.json(
    { error: "action must be save_contact, connect, or disconnect." },
    { status: 400 }
  );
}
