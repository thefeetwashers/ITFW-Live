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
  const supabase = googleServiceClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Google connection status could not be read — Supabase is not connected. No connection status is shown.",
      },
      { status: 501 }
    );
  }
  const status = await buildGoogleConnectionStatus(supabase, caller.accountId);
  return NextResponse.json(
    { ok: true, accountId: caller.accountId, accountEmail: caller.email ?? null, ...status },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
