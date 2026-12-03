// POST /api/byo/messaging/test-send — test-send through one
// connected BYO messaging provider, to the professional's OWN
// phone only. Never to a client.
//
// AUTH (Dec 3, 2026 — authorization-defect fix): the caller is
// Bearer-verified with resolveDiyCaller (same pattern as
// /api/dashboard-email and the Google routes) and the account id is
// derived server-side from the verified session. A client-supplied
// accountId is NEVER read — the old code trusted body.accountId
// with no verification at all, so any caller could SEND TEST
// MESSAGES through ANYONE ELSE'S connected Twilio / SMSGate /
// TextBee / WhatsApp account (spending their money, using their
// number). The request body carries provider + ownPhone (+ optional
// templateName for WhatsApp) only.
//
// The stored credentials are decrypted in memory, at send time,
// and never leave the server. The test result updates the
// connection's test_status + last_tested_at. WhatsApp test-send
// goes out on the stored approved template (or templateName in
// the body) — no template, no send.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  MESSAGING_PROVIDER_DEFS,
  getServiceSupabase,
  normalizeE164,
  resolveSenderMessagingProvider,
  sendByoMessage,
  type MessagingProvider,
} from "@/lib/byoMessaging";

export async function POST(req: Request) {
  // Caller first: no verified session, no send. The account id
  // below comes from this verified caller and nothing else.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error, status: "not_configured" }, { status: caller.status });
  }
  const accountId = caller.accountId;
  let body: { provider?: unknown; ownPhone?: unknown; templateName?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body.", status: "not_configured" }, { status: 400 });
  }
  const provider = typeof body.provider === "string" ? body.provider : "";
  const ownPhone = typeof body.ownPhone === "string" ? body.ownPhone : "";
  const templateName = typeof body.templateName === "string" ? body.templateName.trim() : "";
  if (!provider || !(provider in MESSAGING_PROVIDER_DEFS)) {
    return NextResponse.json({ error: "provider must be one of: twilio, smsgate, textbee, whatsapp.", status: "not_configured" }, { status: 400 });
  }
  if (!ownPhone.trim()) {
    return NextResponse.json({ error: "Test-send goes only to your OWN phone — provide ownPhone. Never to a client.", status: "not_configured" }, { status: 400 });
  }
  const normalized = normalizeE164(ownPhone);
  if (!normalized) {
    return NextResponse.json({ error: "ownPhone must be a usable phone number (E.164, e.g. +1…).", status: "not_configured" }, { status: 400 });
  }
  const supabase = getServiceSupabase();
  const resolved = await resolveSenderMessagingProvider(
    supabase,
    accountId,
    provider === "whatsapp" ? "whatsapp" : "sms",
    provider as MessagingProvider
  );
  if (!resolved.ok) {
    const status = resolved.code === "not_configured" || resolved.code === "msg_encryption_key_missing" ? 501 : 502;
    return NextResponse.json({ error: resolved.error, status: "not_configured", provider }, { status });
  }
  const def = MESSAGING_PROVIDER_DEFS[provider as MessagingProvider];
  const creds = { ...resolved.creds };
  if (provider === "whatsapp" && templateName) creds.templateName = templateName;
  if (provider === "whatsapp" && !creds.templateName?.trim()) {
    return NextResponse.json(
      { error: "WhatsApp test-send needs an approved template name — Meta only allows business-initiated messages on approved templates. Save a template name on the connection first.", status: "not_configured", provider },
      { status: 501 }
    );
  }
  const result = await sendByoMessage(
    provider as MessagingProvider,
    normalized,
    `Immigration with NIPTEI — test message from your own ${def.name} account. This went to your own phone only; no client was contacted.`,
    creds
  );
  const testStatus = result.ok ? "passed" : "failed";
  if (supabase) {
    await supabase
      .from("messaging_provider_connections")
      .update({ test_status: testStatus, last_tested_at: new Date().toISOString(), last_verified_at: new Date().toISOString() })
      .eq("account_id", accountId)
      .eq("provider", provider);
  }
  if (!result.ok) {
    return NextResponse.json(
      { error: `Test message could not be sent. ${result.error}`, status: "failed", provider, testStatus },
      { status: 502 }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      status: result.status,
      provider,
      testStatus,
      to: "own_phone",
      providerMessageId: result.providerMessageId ?? null,
      note: "Test message accepted by the provider. Delivery is the provider's report, not this platform's claim.",
    },
    { status: 200 }
  );
}
