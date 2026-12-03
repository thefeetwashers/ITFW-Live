// POST /api/byo/messaging/connect — connect one BYO messaging
// provider (Twilio / SMSGate / TextBee / WhatsApp) for one account.
//
// AUTH (Dec 3, 2026 — authorization-defect fix): the caller is
// Bearer-verified with resolveDiyCaller (same pattern as
// /api/dashboard-email and the Google routes) and the account id is
// derived server-side from the verified session. A client-supplied
// accountId is NEVER read — the old code trusted body.accountId
// with no verification at all, so any caller could store provider
// credentials on ANYONE ELSE'S account (and then send as them).
// The request body carries provider + values only.
//
// The credentials are first VALIDATED against the provider's own API
// (read-only verification call — sends nothing) and only then
// encrypted server-side with AES-256-GCM (MSG_ENCRYPTION_KEY) and
// stored as an opaque blob in messaging_provider_connections.
// enc_credentials (migration 0038). Fake or wrong credentials are
// refused with an honest error and NOTHING is stored (Nov 30, 2026
// fix — fake Twilio credentials used to be stored as CONNECTED).
// Plaintext is NEVER written to the database, NEVER logged, NEVER
// returned in a response. The response carries only the display
// label and the last 4 of the primary secret.
// If MSG_ENCRYPTION_KEY is missing, this fails honestly with 501
// msg_encryption_key_missing — nothing is stored in plaintext.
import { NextResponse } from "next/server";
import { resolveDiyCaller } from "@/lib/diy";
import {
  MESSAGING_PROVIDER_DEFS,
  credsFromRow,
  encryptCredentials,
  getServiceSupabase,
  isMsgEncryptionConfigured,
  last4,
  splitConnectValues,
  validateConnectFields,
  validateProviderCredentials,
  type MessagingProvider,
} from "@/lib/byoMessaging";

export async function POST(req: Request) {
  // Caller first: no verified session, no connect. The account id
  // below comes from this verified caller and nothing else.
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const accountId = caller.accountId;
  let body: { provider?: unknown; values?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const provider = typeof body.provider === "string" ? body.provider : "";
  const values =
    body.values && typeof body.values === "object" && !Array.isArray(body.values)
      ? (body.values as Record<string, unknown>)
      : null;
  if (!provider || !(provider in MESSAGING_PROVIDER_DEFS)) {
    return NextResponse.json(
      { error: "provider must be one of: twilio, smsgate, textbee, whatsapp." },
      { status: 400 }
    );
  }
  if (!values) {
    return NextResponse.json({ error: "values (connect-form fields) are required." }, { status: 400 });
  }
  const def = MESSAGING_PROVIDER_DEFS[provider as MessagingProvider];
  const problem = validateConnectFields(provider as MessagingProvider, values);
  if (problem) {
    return NextResponse.json({ error: problem }, { status: 400 });
  }
  if (!isMsgEncryptionConfigured()) {
    return NextResponse.json(
      {
        error:
          "Messaging is not configured — the server encryption key (MSG_ENCRYPTION_KEY) is not set in Vercel, so provider credentials cannot be stored safely. Nothing was saved.",
        code: "msg_encryption_key_missing",
      },
      { status: 501 }
    );
  }
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { error: "Messaging not configured — Supabase is not connected, so the connection cannot be stored. Nothing was saved." },
      { status: 501 }
    );
  }
  const { secrets, config, label } = splitConnectValues(
    provider as MessagingProvider,
    values
  );
  // FIX (Nov 30, 2026): validate the credentials against the provider's
  // own API BEFORE writing any row. Fake credentials used to be stored
  // as CONNECTED with no check at all. On any failure return an honest
  // error and store nothing.
  const validation = await validateProviderCredentials(
    provider as MessagingProvider,
    credsFromRow(provider as MessagingProvider, secrets, config)
  );
  if (!validation.ok) {
    return NextResponse.json(
      {
        error: validation.error,
        code: validation.unreachable ? "provider_unreachable" : "credentials_invalid",
      },
      { status: validation.unreachable ? 502 : 400 }
    );
  }
  let packed: string;
  try {
    packed = encryptCredentials(secrets);
  } catch {
    return NextResponse.json(
      { error: "Messaging is not configured — the server encryption key could not be used. Nothing was saved.", code: "msg_encryption_key_missing" },
      { status: 501 }
    );
  }
  const primarySecret = values[def.primarySecretFieldId];
  const keyLast4 =
    typeof primarySecret === "string" && primarySecret.trim()
      ? last4(primarySecret).replace(/^•+/, "")
      : null;
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("messaging_provider_connections")
    .upsert(
      {
        account_id: accountId,
        provider,
        enc_credentials: packed,
        label,
        key_last4: keyLast4 && keyLast4.length === 4 ? keyLast4 : null,
        config,
        status: "connected",
        test_status: "not_tested",
        connected_at: now,
        last_verified_at: now,
      },
      { onConflict: "account_id,provider" }
    );
  if (error) {
    return NextResponse.json(
      { error: `Connection could not be saved: ${error.message}` },
      { status: 502 }
    );
  }
  return NextResponse.json(
    {
      ok: true,
      provider,
      status: "connected",
      testStatus: "not_tested",
      label,
      keyLast4: keyLast4 && keyLast4.length === 4 ? `••••${keyLast4}` : null,
      connectedAt: now,
      note: "Connected — credentials verified with the provider. Test-send to your own phone next — never to a client until connected + tested.",
    },
    { status: 200 }
  );
}
