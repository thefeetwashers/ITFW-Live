// GET /api/google-connections/status — live connection status for
// the SIGNED-IN caller (Bearer-verified, same pattern as /api/me).
// The account id comes from the token — never from a query param.
// Returns per-product status + a live token check (Google accepted
// the stored token just now, or it did not). When the OAuth client
// is not configured yet, every product reports "not_connected" with
// the setup steps — never a claim of connection.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  buildGoogleConnectionStatus,
  getBearerToken,
  getGoogleServiceKeyProblem,
  googleAuthenticatedClient,
  googleServiceClient,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

// Next.js caches GET route handlers by default, and this one reads
// its Authorization header from the raw Request — which does NOT
// mark it dynamic. Without force-dynamic a stale "not connected"
// (or a 401) can be served to a signed-in professional who has
// just connected. This is a live-status endpoint: never cached.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  // Read the caller's own rows AS THE CALLER (their own JWT): the
  // owner-only RLS policy matches their rows by design, so this
  // read does not depend on the service key being correctly
  // configured (Dec 3, 2026: the service-client read returned 0
  // rows with no error for rows that existed — the only condition
  // that yields exactly that is the effective role not being
  // service_role). The service client is the fallback only when
  // the caller client cannot be built. A misconfigured service key
  // is reported as a diagnostic field instead of silently
  // emptying a read somewhere else.
  const serviceKeyProblem = getGoogleServiceKeyProblem();
  if (serviceKeyProblem) {
    console.error("google-connections status: service key problem:", serviceKeyProblem);
  }
  const supabase = googleAuthenticatedClient(getBearerToken(req)) ?? googleServiceClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Google connection status could not be read — Supabase is not connected. No connection status is shown.",
      },
      { status: 501 }
    );
  }
  // Cross-check a zero-row read with the service client (see
  // buildGoogleConnectionStatus): a single-client blind read must
  // never again report a stored connection as "Not connected
  // (0 rows found)" (Dec 3, 2026 — Test Two live regression).
  const status = await buildGoogleConnectionStatus(supabase, caller.accountId, googleServiceClient());
  return NextResponse.json(
    {
      ok: true,
      accountId: caller.accountId,
      accountEmail: caller.email ?? null,
      serviceKeyProblem,
      ...status,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
