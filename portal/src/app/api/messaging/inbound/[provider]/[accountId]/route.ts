import { NextResponse } from "next/server";
import {
  decryptCredentials,
  getServiceSupabase,
  isMsgEncryptionConfigured,
  type MessagingConnectionRow,
  type MessagingProvider,
} from "@/lib/byoMessaging";
import { MESSAGING_PROVIDERS } from "@/lib/byoMessagingDefs";
import {
  parseGatewayInbound,
  parseTwilioInbound,
  parseWhatsAppInbound,
  processInbound,
  safeEqual,
  verifyTwilioSignature,
  verifyWhatsAppSignature,
  type ParsedInbound,
} from "@/lib/inboundMessaging";

// Inbound BYO messaging webhooks (back-office #5, Dec 12, 2026).
//
// POST /api/messaging/inbound/[provider]/[accountId]
//
// The house pastes THIS URL into their own provider (Twilio
// console / Meta app / TextBee / SMSGate webhook settings) — the
// per-house configuration is documented in the BYO Messaging
// settings panel. A delivery is processed ONLY when:
//   1. the (accountId, provider) connection row exists and is
//      'connected' — the house's own provider, nobody else's;
//   2. the delivery verifies against the HOUSE'S OWN credentials
//      (Twilio signature / Meta app-secret signature / the shared
//      webhook secret for TextBee + SMSGate).
// Anything else is refused (401/404) and nothing is written.
//
// Verified deliveries are matched and landed by
// lib/inboundMessaging.processInbound: known client + open case
// with this house → the Unified Thread; a photo is offered
// against the case's open document requests for the preparer to
// confirm. Everything else is recorded in inbound_messages
// (migration 0066) with the reason — never guessed.
//
// GET is Meta's webhook verification handshake only
// (hub.mode / hub.verify_token / hub.challenge against the
// verify token the house stored in their connection config).

export const dynamic = "force-dynamic";

async function loadConnection(accountId: string, provider: MessagingProvider) {
  const admin = getServiceSupabase();
  if (!admin) return { admin: null, row: null as MessagingConnectionRow | null };
  const { data } = await admin
    .from("messaging_provider_connections")
    .select(
      "id, account_id, provider, enc_credentials, label, key_last4, config, status, test_status, connected_at, last_verified_at, last_tested_at"
    )
    .eq("account_id", accountId)
    .eq("provider", provider)
    .maybeSingle();
  return { admin, row: (data as MessagingConnectionRow | null) ?? null };
}

function decryptRow(row: MessagingConnectionRow): Record<string, unknown> | null {
  if (!row.enc_credentials || !isMsgEncryptionConfigured()) return null;
  try {
    return decryptCredentials(row.enc_credentials);
  } catch {
    return null;
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ provider: string; accountId: string }> }
) {
  const { provider, accountId } = await params;
  if (provider !== "whatsapp") {
    return NextResponse.json({ error: "Only WhatsApp uses a GET verification handshake." }, { status: 404 });
  }
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const { row } = await loadConnection(accountId, "whatsapp");
  const expected =
    row && typeof row.config?.webhook_verify_token === "string"
      ? (row.config.webhook_verify_token as string)
      : null;
  if (mode === "subscribe" && token && expected && safeEqual(token, expected) && challenge) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json(
    { error: "Verification failed — the verify token does not match this house's WhatsApp connection." },
    { status: 403 }
  );
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ provider: string; accountId: string }> }
) {
  const { provider: providerRaw, accountId } = await params;
  if (!(MESSAGING_PROVIDERS as string[]).includes(providerRaw)) {
    return NextResponse.json({ error: "Unknown messaging provider." }, { status: 404 });
  }
  const provider = providerRaw as MessagingProvider;

  const { admin, row } = await loadConnection(accountId, provider);
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase is not configured, so inbound messages cannot be received." },
      { status: 501 }
    );
  }
  if (!row || row.status !== "connected") {
    return NextResponse.json(
      { error: "This house has no connected provider by that name — nothing was recorded." },
      { status: 404 }
    );
  }
  const creds = decryptRow(row);
  if (!creds) {
    return NextResponse.json(
      { error: "The house's stored credentials cannot be read (encryption key missing or blob unreadable) — the delivery was refused, not guessed." },
      { status: 401 }
    );
  }

  const rawBody = await req.text();
  const contentType = req.headers.get("content-type") ?? "";

  // ---- verify, per provider, against the house's own material --
  let parsed: ParsedInbound[] = [];
  if (provider === "twilio") {
    const form = new URLSearchParams(rawBody);
    const paramsObj: Record<string, string> = {};
    form.forEach((v, k) => {
      paramsObj[k] = v;
    });
    // The signed URL is the public URL Twilio was given. Behind
    // the /app base path, reconstruct from the request URL and
    // the forwarded proto.
    const reqUrl = new URL(req.url);
    const proto = req.headers.get("x-forwarded-proto") ?? reqUrl.protocol.replace(":", "");
    const signedUrl = `${proto}://${reqUrl.host}${reqUrl.pathname}`;
    const authToken = typeof creds.auth_token === "string" ? creds.auth_token : "";
    if (!verifyTwilioSignature(authToken, signedUrl, paramsObj, req.headers.get("x-twilio-signature"))) {
      return NextResponse.json(
        { error: "Twilio signature verification failed — the delivery was refused, nothing was recorded." },
        { status: 401 }
      );
    }
    parsed = parseTwilioInbound(form);
  } else if (provider === "whatsapp") {
    const appSecret = typeof creds.app_secret === "string" ? creds.app_secret : "";
    if (!appSecret) {
      return NextResponse.json(
        {
          error:
            "This house's WhatsApp connection has no Meta app secret on file, so inbound replies cannot be verified. They are refused, never guessed. Add the app secret in Messaging settings to receive replies.",
        },
        { status: 401 }
      );
    }
    if (!verifyWhatsAppSignature(appSecret, rawBody, req.headers.get("x-hub-signature-256"))) {
      return NextResponse.json(
        { error: "WhatsApp signature verification failed — the delivery was refused, nothing was recorded." },
        { status: 401 }
      );
    }
    let json: unknown = null;
    try {
      json = JSON.parse(rawBody);
    } catch {
      json = null;
    }
    parsed = parseWhatsAppInbound(json);
  } else {
    // textbee | smsgate — the shared webhook secret the house set
    // at connect time, sent as ?key= or the x-webhook-secret header.
    const expected = typeof creds.webhook_secret === "string" ? creds.webhook_secret : "";
    if (!expected) {
      return NextResponse.json(
        {
          error:
            "This house has no webhook secret on file for inbound replies, so deliveries cannot be verified. They are refused, never guessed. Add a webhook secret in Messaging settings to receive replies.",
        },
        { status: 401 }
      );
    }
    const provided =
      new URL(req.url).searchParams.get("key") ?? req.headers.get("x-webhook-secret") ?? "";
    if (!safeEqual(provided, expected)) {
      return NextResponse.json(
        { error: "Webhook secret verification failed — the delivery was refused, nothing was recorded." },
        { status: 401 }
      );
    }
    let json: unknown = null;
    try {
      json = JSON.parse(rawBody);
    } catch {
      json = null;
    }
    parsed = parseGatewayInbound(provider, json);
    void contentType;
  }

  if (parsed.length === 0) {
    // Verified but unreadable: acknowledge so the provider does
    // not retry-loop a poison payload. Nothing was placed.
    return NextResponse.json({ received: true, placed: 0, note: "Verified delivery, but no readable message was in it. Nothing was placed in any thread." });
  }

  const outcomes = [];
  for (const item of parsed) {
    outcomes.push(
      await processInbound(admin, {
        accountId,
        provider,
        label: row.label,
        config: row.config ?? {},
        creds,
      }, item)
    );
  }
  return NextResponse.json({ received: true, placed: outcomes.filter((o) => o.messageId).length, outcomes });
}
