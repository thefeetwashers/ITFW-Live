// POST /api/google-connections/disconnect — disconnect the
// signed-in professional's Google account: delete every
// google_connections row for the account, then revoke the token at
// Google. A disconnected account is fully disconnected — no silent
// background access afterwards. A failed revoke at Google is NOT
// fatal: the local rows are still deleted, and the token dies with
// them (it can never be used again without the stored blob).
//
// Dec 1, 2026 — live-test defect: the token was revoked at Google
// but the stored rows stayed 'connected'. The delete is now
// VERIFIED: the rows are re-read after the delete, retried once,
// and if any remain the route returns an honest error WITHOUT
// revoking — the connection is left untouched so a retry can work,
// instead of a half-disconnect that claims success.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  deleteGoogleConnectionRows,
  getBearerToken,
  googleAuthenticatedClient,
  googleServiceClient,
  loadGoogleConnectionRows,
  revokeGoogleToken,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  // Delete the caller's own rows AS THE CALLER (owner-only delete
  // policy), so the disconnect does not depend on the service key
  // (Dec 3, 2026 — same reason as the status read: a service-
  // client read returned 0 rows with no error for rows that
  // existed, which here would have silently skipped the Google
  // revocation by reporting no stored token).
  const supabase = googleAuthenticatedClient(getBearerToken(req)) ?? googleServiceClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Google could not be disconnected — Supabase is not connected. Nothing was changed.",
      },
      { status: 501 }
    );
  }
  const { refreshToken, rowsDeleted, loadError } = await deleteGoogleConnectionRows(
    supabase,
    caller.accountId
  );
  // Verify the delete actually took: re-read the rows, retry once,
  // and refuse to claim success while any row remains. A read that
  // FAILS is also a failure — the removal cannot be verified, so
  // nothing is revoked and nothing is claimed disconnected
  // (loadGoogleConnectionRows throws on a read error; a failed
  // read is not "no rows remain").
  let remaining: Awaited<ReturnType<typeof loadGoogleConnectionRows>> = [];
  try {
    remaining = await loadGoogleConnectionRows(supabase, caller.accountId);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Your Google connection could not be verified as removed — the stored rows could not be read. Nothing was revoked and nothing was claimed disconnected. Try disconnecting again.",
        rowsRemaining: null,
      },
      { status: 500 }
    );
  }
  if (remaining.length > 0) {
    await deleteGoogleConnectionRows(supabase, caller.accountId);
    try {
      remaining = await loadGoogleConnectionRows(supabase, caller.accountId);
    } catch {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Your Google connection could not be verified as removed — the stored rows could not be read. Nothing was revoked and nothing was claimed disconnected. Try disconnecting again.",
          rowsRemaining: null,
        },
        { status: 500 }
      );
    }
  }
  if (remaining.length > 0) {
    return NextResponse.json(
      {
        ok: false,
        error: `Your Google connection could not be fully removed — ${remaining.length} stored connection row(s) remain. Nothing was revoked and nothing was claimed disconnected. Try disconnecting again.`,
        rowsRemaining: remaining.length,
      },
      { status: 500 }
    );
  }
  let revoked = false;
  if (refreshToken) {
    revoked = await revokeGoogleToken(refreshToken);
  }
  return NextResponse.json({
    ok: true,
    disconnected: true,
    rowsDeleted,
    revokedAtGoogle: revoked,
    note:
      (revoked
        ? "Your Google account is disconnected and the token was revoked at Google."
        : "Your Google account is disconnected. The stored token was deleted, so it can never be used again.") +
      (loadError ? ` ${loadError}` : ""),
  });
}
