// POST /api/byo/messaging/disconnect — disconnect one BYO
// messaging provider for one account.
//
// The row (and with it the encrypted credential blob) is deleted
// outright — disconnecting leaves nothing behind to reuse. A
// later reconnect needs the credentials entered again.
import { NextResponse } from "next/server";
import { MESSAGING_PROVIDER_DEFS, getServiceSupabase } from "@/lib/byoMessaging";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  let body: { accountId?: unknown; provider?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const accountId = typeof body.accountId === "string" ? body.accountId : "";
  const provider = typeof body.provider === "string" ? body.provider : "";
  if (!accountId || !UUID_RE.test(accountId)) {
    return NextResponse.json({ error: "accountId must be an accounts.id UUID." }, { status: 400 });
  }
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
