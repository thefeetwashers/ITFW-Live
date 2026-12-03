// POST /api/byo/messaging/disconnect — disconnect one BYO
// messaging provider for the SIGNED-IN caller's own account.
//
// AUTH (Dec 3, 2026 — authorization-defect fix): the caller is
// Bearer-verified with resolveDiyCaller (same pattern as
// /api/dashboard-email and the Google routes) and the account id is
// derived server-side from the verified session. A client-supplied
// accountId is NEVER read — the old code trusted body.accountId
// with no verification at all, so any caller could DELETE anyone
// else's provider connection (and its encrypted credentials).
// The request body carries provider only.
//
// The row (and with it the encrypted credential blob) is deleted
// outright — disconnecting leaves nothing behind to reuse. A
// later reconnect needs the credentials entered again.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import { MESSAGING_PROVIDER_DEFS, getServiceSupabase } from "@/lib/byoMessaging";

export async function POST(req: Request) {
  // Caller first: no verified session, no disconnect. The account
  // id below comes from this verified caller and nothing else.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const accountId = caller.accountId;
  let body: { provider?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const provider = typeof body.provider === "string" ? body.provider : "";
  if (!provider || !(provider in MESSAGING_PROVIDER_DEFS)) {
    return NextResponse.json(
      { error: "provider must be one of: twilio, smsgate, textbee, whatsapp." },
      { status: 400 }
    );
  }
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Messaging not configured — Supabase is not connected, so the connection cannot be removed." },
      { status: 501 }
    );
  }
  const { error } = await supabase
    .from("messaging_provider_connections")
    .delete()
    .eq("account_id", accountId)
    .eq("provider", provider);
  if (error) {
    return NextResponse.json(
      { error: `Connection could not be removed: ${error.message}` },
      { status: 502 }
    );
  }
  return NextResponse.json(
    { ok: true, provider, status: "not_connected", note: "Disconnected. The stored credentials were deleted." },
    { status: 200 }
  );
}
