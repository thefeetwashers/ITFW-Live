// POST /api/google-connections/disconnect — disconnect the
// signed-in professional's Google account: revoke the token at
// Google, then delete every google_connections row for the account.
// A disconnected account is fully disconnected — no silent
// background access afterwards. A failed revoke at Google is NOT
// fatal: the local rows are still deleted, and the token dies with
// them (it can never be used again without the stored blob).
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  deleteGoogleConnectionRows,
  googleServiceClient,
  revokeGoogleToken,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const supabase = googleServiceClient();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Google could not be disconnected — Supabase is not connected. Nothing was changed.",
      },
      { status: 501 }
    );
  }
  const { refreshToken, rowsDeleted } = await deleteGoogleConnectionRows(
    supabase,
    caller.accountId
  );
  let revoked = false;
  if (refreshToken) {
    revoked = await revokeGoogleToken(refreshToken);
  }
  return NextResponse.json({
    ok: true,
    disconnected: true,
    rowsDeleted,
    revokedAtGoogle: revoked,
    note: revoked
      ? "Your Google account is disconnected and the token was revoked at Google."
      : "Your Google account is disconnected. The stored token was deleted, so it can never be used again.",
  });
}
