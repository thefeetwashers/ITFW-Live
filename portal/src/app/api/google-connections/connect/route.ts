// POST /api/google-connections/connect — start the Google OAuth
// flow for the signed-in professional.
// GET  /api/google-connections/connect — same, when called with a
// Bearer token (fetch). A plain browser navigation without a token
// gets 401: the caller must be verified before Google is involved,
// and a GET navigation cannot carry the token — the panel POSTs
// first and navigates to the returned URL.
//
// The response is { ok, url } — the Google authorization URL. The
// panel navigates the browser there. A signed, httpOnly state cookie
// (state + accountId + returnTo) is set on the response; the
// callback verifies it. Nothing is stored in the database by this
// route. When the OAuth client is not configured yet, this returns
// 501 / google_oauth_not_configured with the setup steps — never a
// fake Google URL.
//
// The panel passes its own page as returnTo in the POST body, so
// Google sends the user back to the dashboard they started from.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  GOOGLE_OAUTH_STATE_COOKIE,
  safeReturnTo,
  startGoogleConnect,
} from "@/lib/googleOAuth";

export const runtime = "nodejs";

// The GET form starts the OAuth flow and sets a fresh signed state
// cookie — a cached response would replay a spent state. POST is
// never cached, but the GET form needs the same guarantee.
export const dynamic = "force-dynamic";

async function startConnectResponse(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  let returnTo = "/preparer-dashboard";
  try {
    const body = (await req.json().catch(() => ({}))) as { returnTo?: unknown };
    returnTo = safeReturnTo(body.returnTo);
  } catch {
    returnTo = "/preparer-dashboard";
  }
  const started = startGoogleConnect(caller.accountId, returnTo);
  if (!started.ok) {
    return NextResponse.json(
      {
        error: started.error,
        deliveryStatus: "not_configured",
        missingEnvs: started.missingEnvs,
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

export async function POST(req: Request) {
  return startConnectResponse(req);
}

export async function GET(req: Request) {
  return startConnectResponse(req);
}
