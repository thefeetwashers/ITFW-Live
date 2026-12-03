// POST /api/google-connections/disconnect — disconnect the
// signed-in professional's Google account: delete every
// google_connections row for the account, then revoke the token at
// Google. A disconnected account is fully disconnected — no silent
// background access afterwards. A failed revoke at Google is NOT
// fatal: the local rows are still deleted, and the token dies with
// them (it can never be used again without the stored blob).
//
// Dec 1, 2026 — live-test defect: the token was revoked at Google
// but the stored rows stayed 'connected'. The delete is VERIFIED:
// the rows are re-read after the delete, retried once, and if any
// remain the route returns an honest error WITHOUT revoking — the
// connection is left untouched so a retry can work, instead of a
// half-disconnect that claims success.
//
// Dec 3, 2026 — re-test #4 defect: the disconnect STILL reported
// success while 3 connected rows remained. The load had found the
// rows (the token WAS revoked), the delete ran without error, and
// the verify re-read found 0 rows — because the re-read used the
// SAME client as the delete and saw the same empty result (the
// same blind-read disease as the status read fixed in 5df5d74).
// The fix lives in deleteGoogleConnectionRows + googleDisconnectCheck
// (src/lib/googleOAuth.ts): the exact deleted count is compared
// against the rows the load found (a count cannot be fooled by a
// blind read), the delete is retried with the service client when
// the count is short, and the final re-read uses BOTH clients.
// This route fails closed on the shared check — it never revokes
// and never claims success while rows may remain — and logs the
// delete counts server-side, so the next failure leaves a trace
// in the Vercel function logs instead of a silent success.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  deleteGoogleConnectionRows,
  getBearerToken,
  getGoogleServiceKeyProblem,
  googleAuthenticatedClient,
  googleDisconnectCheck,
  googleServiceClient,
  revokeGoogleToken,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const serviceKeyProblem = getGoogleServiceKeyProblem();
  // Delete the caller's own rows AS THE CALLER (owner-only delete
  // policy), so the disconnect does not depend on the service key
  // (Dec 3, 2026 — same reason as the status read: a service-
  // client read returned 0 rows with no error for rows that
  // existed, which here would have silently skipped the Google
  // revocation by reporting no stored token). The service client
  // is passed as the second client for the verified delete: the
  // count check's service retry + the dual-client re-read.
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
  let result: Awaited<ReturnType<typeof deleteGoogleConnectionRows>>;
  try {
    result = await deleteGoogleConnectionRows(supabase, caller.accountId, googleServiceClient());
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
  if (result.refreshToken) {
    revoked = await revokeGoogleToken(result.refreshToken);
  }
  return NextResponse.json({
    ok: true,
    disconnected: true,
    rowsLoaded: result.rowsLoaded,
    rowsDeleted: result.rowsDeleted,
    // The MEASURED remaining count, not a hardcoded 0: the
    // shared check already failed closed unless it is 0, and the
    // panel trusts this number as the disconnect result (Dec 3,
    // 2026 — the panel must never be told 0 rows remain on a
    // claim the server did not measure).
    rowsRemaining: result.rowsRemaining,
    revokedAtGoogle: revoked,
    serviceKeyProblem,
    note:
      (revoked
        ? "Your Google account is disconnected and the token was revoked at Google."
        : "Your Google account is disconnected. The stored token was deleted, so it can never be used again.") +
      (result.loadError ? ` ${result.loadError}` : ""),
  });
}
