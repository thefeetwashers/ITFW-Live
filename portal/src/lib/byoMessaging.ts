// BYO messaging — companies, firms, agencies, document preparers
// and other professionals connect their OWN Twilio, SMSGate, TextBee,
// or WhatsApp account and serve their own clients with it (founder
// request, Nov 29, 2026). Same BYOK model as WholesalingOS Slice 134
// and the Florida Property Compliance OS BYOK messaging.
//
// SERVER-ONLY: imports node:crypto and reads the service-role key,
// so no client component may import this file. Credentials are
// encrypted with AES-256-GCM under ONE server env var,
// MSG_ENCRYPTION_KEY (32 bytes, base64 or hex), and stored as an
// opaque blob in messaging_provider_connections.enc_credentials
// (migration 0038). The plaintext is NEVER stored in the database,
// NEVER returned to the browser, NEVER logged, NEVER emailed.
// If MSG_ENCRYPTION_KEY is missing or malformed, connecting a
// provider fails honestly with msg_encryption_key_missing — nothing
// is ever stored in plaintext as a fallback. Rotating the key
// orphans every stored credential (each company must reconnect) —
// do not rotate silently.
//
// PROVIDERS (endpoints verified from the Florida BYOK build,
// byokmsg/repo/lib/sms.ts):
//   twilio   — POST api.twilio.com/2010-04-01/Accounts/{SID}/
//              Messages.json, Basic Auth SID:token, form-encoded.
//              A 201 means Twilio accepted (queued), not delivered.
//   smsgate  — POST api.sms-gate.app/3rdparty/v1/messages, Basic
//              Auth username:password, texts go out through the
//              company's own Android phone + SIM. No phone linked
//              = not configured. POST returns the message state.
//   textbee  — POST api.textbee.dev/api/v1/gateway/send-sms,
//              x-api-key header. A 200 means QUEUED, not delivered
//              (TextBee has no per-message status endpoint).
//   whatsapp — Meta WhatsApp Business Cloud API, POST
//              graph.facebook.com/v26.0/{phone_number_id}/messages,
//              Bearer token. Business-initiated messages MUST use
//              an APPROVED Meta template — free-form text is only
//              allowed inside the 24-hour customer-service window,
//              which this module does not track, so it never sends
//              free-form text. A 200 with messages[0].id means Meta
//              accepted it, not delivered.
//
// A provider that is not connected returns an honest "not
// configured" error, never a fake success. There is NO platform
// SMS fallback — ITFW has no platform phone or SMSGate device
// linked. Platform email stays AWS SES (src/lib/email.ts).
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  MESSAGING_PROVIDER_DEFS,
  SMS_PROVIDERS,
  type MessagingProvider,
} from "./byoMessagingDefs";

export const MSG_ENCRYPTION_KEY_ENV = "MSG_ENCRYPTION_KEY";

export * from "./byoMessagingDefs";

/** Last-4 masking: only the last 4 characters of a secret are ever
 *  shown or stored (messaging_provider_connections.key_last4). */
export function last4(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// Encryption — AES-256-GCM, server-only (same format as the Florida
// BYOK build: base64(iv[12] || authTag[16] || ciphertext)).
// ---------------------------------------------------------------------------

/** Parse the server key. Null when missing or not 32 bytes. */
export function getMsgEncryptionKey(): Buffer | null {
  const raw = process.env[MSG_ENCRYPTION_KEY_ENV]?.trim();
  if (!raw) return null;
  try {
    let key: Buffer;
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      key = Buffer.from(raw, "hex");
    } else {
      key = Buffer.from(raw, "base64");
    }
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

/** True when provider secrets can be encrypted/decrypted. */
export function isMsgEncryptionConfigured(): boolean {
  return getMsgEncryptionKey() !== null;
}

/** Env vars missing for BYO messaging encryption (empty when configured). */
export function missingMsgEncryptionEnvs(): string[] {
  return isMsgEncryptionConfigured() ? [] : [MSG_ENCRYPTION_KEY_ENV];
}

/**
 * Encrypt a credential object. Throws when the key is missing —
 * callers turn that into msg_encryption_key_missing, never into a
 * plaintext store.
 */
export function encryptCredentials(creds: Record<string, unknown>): string {
  const key = getMsgEncryptionKey();
  if (!key) throw new Error("MSG_ENCRYPTION_KEY is not configured.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(creds), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

/** Decrypt a packed credential blob. Throws on a bad key or bad data. */
export function decryptCredentials(packed: string): Record<string, unknown> {
  const key = getMsgEncryptionKey();
  if (!key) throw new Error("MSG_ENCRYPTION_KEY is not configured.");
  const buf = Buffer.from(packed, "base64");
  if (buf.length < 12 + 16 + 1) throw new Error("Stored credential blob is too short.");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  const parsed: unknown = JSON.parse(plain);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Stored credential blob is not an object.");
  }
  return parsed as Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Phone numbers
// ---------------------------------------------------------------------------

/** Normalize to E.164. US 10-digit numbers gain +1; anything else
 *  must already be E.164 (+ and 7–15 digits). Null when unusable. */
export function normalizeE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (trimmed.startsWith("+") && digits.length >= 7 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sending — one function per provider. Never throws for a provider
// refusal; transport failures are reported as failed. No credential
// ever appears in an error, a log, or a response.
// ---------------------------------------------------------------------------

export type ByoSendStatus = "queued" | "sent" | "delivered" | "failed";

export type ByoSendResult =
  | { ok: true; provider: MessagingProvider; status: ByoSendStatus; providerMessageId?: string }
  | { ok: false; provider: MessagingProvider; status: "failed"; error: string };

export const SMSGATE_DEFAULT_API_URL = "https://api.sms-gate.app/3rdparty/v1";
export const TEXTBEE_DEFAULT_API_URL = "https://api.textbee.dev/api/v1";
/** Meta Graph API version pinned for WhatsApp Cloud API sends. */
export const WHATSAPP_GRAPH_VERSION = "v26.0";

/** Credentials for one send (decrypted in memory, at send time). */
export type MessagingCreds = {
  accountSid?: string;
  authToken?: string;
  fromNumber?: string;
  username?: string;
  password?: string;
  deviceId?: string;
  simNumber?: number;
  apiKey?: string;
  apiUrl?: string;
  phoneNumberId?: string;
  accessToken?: string;
  templateName?: string;
  templateLanguage?: string;
};

/** Read a provider error body without ever echoing a credential. */
async function providerErrorText(res: Response): Promise<string> {
  try {
    const text = await res.text();
    return text ? text.slice(0, 300) : `Provider refused the request (HTTP ${res.status}).`;
  } catch {
    return `Provider refused the request (HTTP ${res.status}).`;
  }
}

async function sendViaTwilio(
  to: string,
  message: string,
  creds: MessagingCreds
): Promise<ByoSendResult> {
  const accountSid = creds.accountSid?.trim() || "";
  const authToken = creds.authToken?.trim() || "";
  const fromNumber = creds.fromNumber?.trim() || "";
  if (!accountSid || !authToken || !fromNumber) {
    return { ok: false, provider: "twilio", status: "failed", error: "Twilio is not fully connected — Account SID, Auth Token and From number are all required." };
  }
  const normalized = normalizeE164(to);
  if (!normalized) {
    return { ok: false, provider: "twilio", status: "failed", error: "No usable phone number for this recipient." };
  }
  const form = new URLSearchParams();
  form.set("To", normalized);
  form.set("From", fromNumber);
  form.set("Body", message);
  let res: Response;
  try {
    res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
        },
        body: form.toString(),
      }
    );
  } catch {
    return { ok: false, provider: "twilio", status: "failed", error: "Could not reach Twilio. No message was sent." };
  }
  if (!res.ok) {
    return { ok: false, provider: "twilio", status: "failed", error: await providerErrorText(res) };
  }
  let data: { sid?: string } = {};
  try {
    data = (await res.json()) as { sid?: string };
  } catch {
    data = {};
  }
  if (!data.sid) {
    return { ok: false, provider: "twilio", status: "failed", error: "Twilio answered without a message SID. No message was queued." };
  }
  // 201 means Twilio accepted (queued), not delivered.
  return { ok: true, provider: "twilio", status: "queued", providerMessageId: data.sid };
}

function mapSmsgateState(state: string | undefined): ByoSendStatus {
  switch (state) {
    case "Delivered":
      return "delivered";
    case "Sent":
      return "sent";
    case "Failed":
      return "failed";
    case "Pending":
    case "Processed":
    default:
      return "queued";
  }
}

async function sendViaSmsgate(
  to: string,
  message: string,
  creds: MessagingCreds
): Promise<ByoSendResult> {
  const username = creds.username?.trim() || "";
  const password = creds.password?.trim() || "";
  if (!username || !password) {
    return { ok: false, provider: "smsgate", status: "failed", error: "SMSGate is not fully connected — username and password are both required." };
  }
  const body: Record<string, unknown> = {
    textMessage: { text: message },
    phoneNumbers: [to],
    withDeliveryReport: true,
  };
  if (creds.deviceId?.trim()) body.deviceId = creds.deviceId.trim();
  const simNumber = creds.simNumber;
  if (Number.isInteger(simNumber) && (simNumber as number) >= 1 && (simNumber as number) <= 3) {
    body.simNumber = simNumber;
  }
  let res: Response;
  try {
    res = await fetch(
      `${(creds.apiUrl?.trim().replace(/\/$/, "") || SMSGATE_DEFAULT_API_URL)}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
        },
        body: JSON.stringify(body),
      }
    );
  } catch {
    return { ok: false, provider: "smsgate", status: "failed", error: "Could not reach SMSGate. No text was sent." };
  }
  if (!res.ok) {
    return { ok: false, provider: "smsgate", status: "failed", error: await providerErrorText(res) };
  }
  let data: { id?: string; state?: string } = {};
  try {
    data = (await res.json()) as { id?: string; state?: string };
  } catch {
    data = {};
  }
  if (!data.id) {
    return { ok: false, provider: "smsgate", status: "failed", error: "SMSGate answered without a message id. No text was queued." };
  }
  return { ok: true, provider: "smsgate", status: mapSmsgateState(data.state), providerMessageId: data.id };
}

async function sendViaTextbee(
  to: string,
  message: string,
  creds: MessagingCreds
): Promise<ByoSendResult> {
  const apiKey = creds.apiKey?.trim() || "";
  if (!apiKey) {
    return { ok: false, provider: "textbee", status: "failed", error: "TextBee is not fully connected — an API key is required." };
  }
  const body: Record<string, unknown> = { recipients: [to], message };
  if (creds.deviceId?.trim()) body.deviceId = creds.deviceId.trim();
  let res: Response;
  try {
    res = await fetch(
      `${(creds.apiUrl?.trim().replace(/\/$/, "") || TEXTBEE_DEFAULT_API_URL)}/gateway/send-sms`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": apiKey },
        body: JSON.stringify(body),
      }
    );
  } catch {
    return { ok: false, provider: "textbee", status: "failed", error: "Could not reach TextBee. No text was sent." };
  }
  if (!res.ok) {
    return { ok: false, provider: "textbee", status: "failed", error: await providerErrorText(res) };
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  // TextBee answers with a batch id right away — 200 means QUEUED,
  // not delivered. There is no per-message delivery endpoint, so
  // 'queued' is the strongest honest state for TextBee.
  const nested = (data.data as Record<string, unknown> | undefined) || {};
  const batchId =
    (typeof data.id === "string" && data.id) ||
    (typeof data.batchId === "string" && data.batchId) ||
    (typeof nested.id === "string" && nested.id) ||
    (typeof nested.batchId === "string" && nested.batchId) ||
    undefined;
  return { ok: true, provider: "textbee", status: "queued", providerMessageId: batchId };
}

/**
 * Send a WhatsApp template message through Meta's Cloud API.
 * Business-initiated messages MUST use an approved template —
 * free-form text is only allowed inside the 24-hour customer
 * service window, which this module does not track, so it never
 * sends free-form text. `params` are the template's body {{1}},
 * {{2}} … values in order. A 200 with messages[0].id means Meta
 * accepted it, not delivered.
 */
export async function sendWhatsappTemplate(
  to: string,
  templateName: string,
  templateLanguage: string,
  params: string[],
  creds: MessagingCreds
): Promise<ByoSendResult> {
  const phoneNumberId = creds.phoneNumberId?.trim() || "";
  const accessToken = creds.accessToken?.trim() || "";
  if (!phoneNumberId || !accessToken) {
    return { ok: false, provider: "whatsapp", status: "failed", error: "WhatsApp is not fully connected — Phone number ID and Access token are both required." };
  }
  if (!templateName.trim()) {
    return { ok: false, provider: "whatsapp", status: "failed", error: "WhatsApp needs an approved template name — Meta only allows business-initiated messages on approved templates." };
  }
  const digits = to.replace(/\D/g, "");
  if (!digits) {
    return { ok: false, provider: "whatsapp", status: "failed", error: "No usable phone number for this recipient." };
  }
  const body: Record<string, unknown> = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: digits,
    type: "template",
    template: {
      name: templateName.trim(),
      language: { code: templateLanguage.trim() || "en_US" },
      ...(params.length > 0
        ? { components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] }
        : {}),
    },
  };
  let res: Response;
  try {
    res = await fetch(
      `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(body),
      }
    );
  } catch {
    return { ok: false, provider: "whatsapp", status: "failed", error: "Could not reach WhatsApp (Meta). No message was sent." };
  }
  if (!res.ok) {
    return { ok: false, provider: "whatsapp", status: "failed", error: await providerErrorText(res) };
  }
  let data: { messages?: { id?: string }[] } = {};
  try {
    data = (await res.json()) as { messages?: { id?: string }[] };
  } catch {
    data = {};
  }
  const id = data.messages?.[0]?.id;
  if (!id) {
    return { ok: false, provider: "whatsapp", status: "failed", error: "WhatsApp answered without a message id. No message was queued." };
  }
  return { ok: true, provider: "whatsapp", status: "queued", providerMessageId: id };
}

/**
 * Send one message through a connected BYO provider with
 * caller-supplied (decrypted) credentials. For "whatsapp" the
 * message goes out on the approved template (creds.templateName),
 * with the message text as its first {{1}} parameter — Meta does
 * not allow business-initiated free-form text.
 */
export async function sendByoMessage(
  provider: MessagingProvider,
  to: string,
  message: string,
  creds: MessagingCreds
): Promise<ByoSendResult> {
  if (!message.trim()) {
    return { ok: false, provider, status: "failed", error: "Message text is empty." };
  }
  switch (provider) {
    case "twilio":
      return sendViaTwilio(to, message, creds);
    case "smsgate":
      return sendViaSmsgate(to, message, creds);
    case "textbee":
      return sendViaTextbee(to, message, creds);
    case "whatsapp":
      return sendWhatsappTemplate(
        to,
        creds.templateName || "",
        creds.templateLanguage || "en_US",
        [message],
        creds
      );
    default:
      return { ok: false, provider, status: "failed", error: "Unknown messaging provider." };
  }
}

// ---------------------------------------------------------------------------
// Validating credentials BEFORE a connect is stored (Nov 30, 2026 fix).
//
// A clearly fake Twilio account was stored as CONNECTED with no check
// at all (test, Nov 30, 2026: Account SID AC0000… / token
// "fake-test-token" showed "● CONNECTED", a row was written with
// status connected / test_status not_tested, and only the later
// test-send failed). A connect must now prove the credentials work
// against the provider's own API — with a READ-ONLY call that sends
// no message — before ANY row is written. On any failure the route
// returns an honest error and stores nothing. Error text is fixed
// and generic: provider error bodies are NEVER echoed, because they
// can contain the account id (Twilio error 20003 names the SID).
// ---------------------------------------------------------------------------

export type ByoValidationResult =
  | { ok: true }
  | { ok: false; error: string; unreachable?: boolean };

/** GET with a short timeout so a hung provider cannot hang a connect. */
async function validationGet(url: string, headers: Record<string, string>): Promise<Response> {
  return fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(15000) });
}

/**
 * Validate one provider's credentials against the provider's own API
 * (read-only — sends nothing, charges nothing). Returns ok only on a
 * 2xx answer that proves the credentials are accepted.
 */
export async function validateProviderCredentials(
  provider: MessagingProvider,
  creds: MessagingCreds
): Promise<ByoValidationResult> {
  const badCreds = (name: string): ByoValidationResult => ({
    ok: false,
    error: `${name} could not verify these credentials — check the account details and try again. Nothing was saved.`,
  });
  const unreachable = (name: string): ByoValidationResult => ({
    ok: false,
    unreachable: true,
    error: `Could not reach ${name} to verify these credentials. Nothing was saved — try again when the provider is reachable.`,
  });

  try {
    switch (provider) {
      case "twilio": {
        const sid = creds.accountSid?.trim() || "";
        const token = creds.authToken?.trim() || "";
        if (!sid || !token) return badCreds("Twilio");
        const res = await validationGet(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}.json`,
          { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}` }
        );
        if (res.ok) return { ok: true };
        return badCreds("Twilio");
      }
      case "smsgate": {
        const username = creds.username?.trim() || "";
        const password = creds.password?.trim() || "";
        if (!username || !password) return badCreds("SMSGate");
        const base = (creds.apiUrl?.trim().replace(/\/$/, "") || SMSGATE_DEFAULT_API_URL);
        const res = await validationGet(`${base}/devices`, {
          Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
        });
        if (res.ok) return { ok: true };
        return badCreds("SMSGate");
      }
      case "textbee": {
        const apiKey = creds.apiKey?.trim() || "";
        if (!apiKey) return badCreds("TextBee");
        const base = (creds.apiUrl?.trim().replace(/\/$/, "") || TEXTBEE_DEFAULT_API_URL);
        const res = await validationGet(`${base}/gateway/devices`, {
          "x-api-key": apiKey,
        });
        if (res.ok) return { ok: true };
        return badCreds("TextBee");
      }
      case "whatsapp": {
        const phoneNumberId = creds.phoneNumberId?.trim() || "";
        const accessToken = creds.accessToken?.trim() || "";
        if (!phoneNumberId || !accessToken) return badCreds("WhatsApp");
        const res = await validationGet(
          `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(phoneNumberId)}`,
          { Authorization: `Bearer ${accessToken}` }
        );
        if (res.ok) return { ok: true };
        return badCreds("WhatsApp");
      }
      default:
        return { ok: false, error: "Unknown messaging provider. Nothing was saved." };
    }
  } catch {
    const name =
      provider === "twilio"
        ? "Twilio"
        : provider === "smsgate"
          ? "SMSGate"
          : provider === "textbee"
            ? "TextBee"
            : "WhatsApp";
    return unreachable(name);
  }
}

// ---------------------------------------------------------------------------
// Resolving a sender's connected provider (service-role read — the
// service role bypasses RLS, so the caller must already know the
// sender's account id from the request, exactly like the resend and
// messages/send routes do today).
// ---------------------------------------------------------------------------

/** Service-role Supabase client. Null when env vars are missing. */
export function getServiceSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export type MessagingConnectionRow = {
  id: string;
  account_id: string;
  provider: MessagingProvider;
  enc_credentials: string | null;
  label: string | null;
  key_last4: string | null;
  config: Record<string, unknown>;
  status: string;
  test_status: string;
  connected_at: string | null;
  last_verified_at: string | null;
  last_tested_at: string | null;
};

export type ResolveProviderResult =
  | {
      ok: true;
      provider: MessagingProvider;
      creds: MessagingCreds;
      label: string | null;
      config: Record<string, unknown>;
    }
  | {
      ok: false;
      code:
        | "not_configured"
        | "msg_encryption_key_missing"
        | "provider_unavailable"
        | "credentials_invalid";
      error: string;
    };

export function credsFromRow(
  provider: MessagingProvider,
  raw: Record<string, unknown>,
  config: Record<string, unknown>
): MessagingCreds {
  const str = (v: unknown): string | undefined =>
    typeof v === "string" && v.trim() ? v.trim() : undefined;
  const num = (v: unknown): number | undefined => {
    const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
    return Number.isInteger(n) ? n : undefined;
  };
  switch (provider) {
    case "twilio":
      return {
        accountSid: str(raw.account_sid),
        authToken: str(raw.auth_token),
        fromNumber: str(raw.phone_number),
      };
    case "smsgate":
      return {
        username: str(raw.username),
        password: str(raw.password),
        deviceId: str(raw.device_id) ?? str(config.device_id),
        simNumber: num(raw.sim_number) ?? num(config.sim_number),
      };
    case "textbee":
      return {
        apiKey: str(raw.api_key),
        deviceId: str(raw.device_id) ?? str(config.device_id),
      };
    case "whatsapp":
      return {
        phoneNumberId: str(raw.phone_number_id),
        accessToken: str(raw.access_token),
        templateName: str(raw.template_name) ?? str(config.template_name),
        templateLanguage: str(raw.template_language) ?? str(config.template_language),
      };
  }
}

/**
 * Resolve the sender's connected provider for a channel.
 *   kind "sms"      — any connected twilio / smsgate / textbee row.
 *   kind "whatsapp" — the connected whatsapp row.
 * `preferred` names one provider to use when several SMS providers
 * are connected; otherwise the most recently verified connected
 * row wins. Returns not_configured (never a fake success) when
 * the sender has nothing connected, Supabase is absent, or the
 * encryption key is missing.
 */
export async function resolveSenderMessagingProvider(
  supabase: SupabaseClient | null,
  accountId: string,
  kind: "sms" | "whatsapp",
  preferred?: MessagingProvider
): Promise<ResolveProviderResult> {
  const wanted: MessagingProvider[] =
    kind === "whatsapp" ? ["whatsapp"] : SMS_PROVIDERS;
  if (!supabase) {
    return {
      ok: false,
      code: "not_configured",
      error:
        kind === "whatsapp"
          ? "WhatsApp not configured — Supabase is not connected, so no provider connection can be read. Nothing was sent."
          : "SMS not configured — Supabase is not connected, so no provider connection can be read. Nothing was sent.",
    };
  }
  if (!isMsgEncryptionConfigured()) {
    return {
      ok: false,
      code: "msg_encryption_key_missing",
      error:
        "Messaging is not configured — the server encryption key (MSG_ENCRYPTION_KEY) is not set, so stored provider credentials cannot be read. Nothing was sent.",
    };
  }
  const { data, error } = await supabase
    .from("messaging_provider_connections")
    .select("id, account_id, provider, enc_credentials, label, key_last4, config, status, test_status, connected_at, last_verified_at, last_tested_at")
    .eq("account_id", accountId)
    .eq("status", "connected")
    .in("provider", wanted)
    .order("last_verified_at", { ascending: false, nullsFirst: false })
    .order("connected_at", { ascending: false, nullsFirst: false });
  if (error || !data || data.length === 0) {
    return {
      ok: false,
      code: "not_configured",
      error:
        kind === "whatsapp"
          ? "WhatsApp not configured — connect your own WhatsApp Business account (Meta Cloud API) in your back office first. Nothing was sent."
          : "SMS not configured — connect your own Twilio, SMSGate, or TextBee account in your back office first. Nothing was sent.",
    };
  }
  const rows = data as unknown as MessagingConnectionRow[];
  const row =
    (preferred && rows.find((r) => r.provider === preferred)) || rows[0];
  if (!row.enc_credentials) {
    return {
      ok: false,
      code: "not_configured",
      error: `${row.provider} is connected but has no stored credentials — reconnect it in your back office. Nothing was sent.`,
    };
  }
  let raw: Record<string, unknown>;
  try {
    raw = decryptCredentials(row.enc_credentials);
  } catch {
    return {
      ok: false,
      code: "credentials_invalid",
      error: `${row.provider} credentials could not be decrypted — reconnect it in your back office. Nothing was sent.`,
    };
  }
  return {
    ok: true,
    provider: row.provider,
    creds: credsFromRow(row.provider, raw, row.config ?? {}),
    label: row.label,
    config: row.config ?? {},
  };
}

/** Validate connect-form fields for one provider. Returns the first
 *  problem, or null when the values are usable. Secrets are never
 *  echoed back in the problem text. */
export function validateConnectFields(
  provider: MessagingProvider,
  values: Record<string, unknown>
): string | null {
  const def = MESSAGING_PROVIDER_DEFS[provider];
  for (const field of def.connectFields) {
    const value = values[field.id];
    const text = typeof value === "string" ? value.trim() : "";
    if (field.configOnly) continue; // optional config, never required
    if (field.optional) continue; // optional (e.g. inbound webhook verification), never required
    if (!text) return `${field.label} is required to connect ${def.name}.`;
  }
  if (provider === "smsgate") {
    const sim = values.sim_number;
    if (sim !== undefined && sim !== "" && sim !== null) {
      const n = Number(sim);
      if (!Number.isInteger(n) || n < 1 || n > 3) {
        return "SIM slot must be 1, 2, or 3.";
      }
    }
  }
  if (provider === "twilio" || provider === "whatsapp") {
    const labelValue = values[def.labelFieldId];
    if (typeof labelValue === "string" && labelValue.trim() && !normalizeE164(labelValue)) {
      return `${def.labelFieldId === "business_number" ? "WhatsApp Business number" : "Twilio phone number"} must be a usable phone number (E.164, e.g. +1…).`;
    }
  }
  return null;
}

/** Split connect-form values into secrets (encrypted) vs non-secret
 *  config (stored in plain jsonb). `configOnly` fields and the label
 *  field go to config; everything else goes to the encrypted blob. */
export function splitConnectValues(
  provider: MessagingProvider,
  values: Record<string, unknown>
): { secrets: Record<string, unknown>; config: Record<string, unknown>; label: string | null } {
  const def = MESSAGING_PROVIDER_DEFS[provider];
  const secrets: Record<string, unknown> = {};
  const config: Record<string, unknown> = {};
  for (const field of def.connectFields) {
    const value = values[field.id];
    if (typeof value !== "string" || !value.trim()) continue;
    if (field.configOnly) {
      config[field.id] = value.trim();
    } else if (field.id === def.labelFieldId && !field.secret) {
      config[field.id] = value.trim();
      secrets[field.id] = value.trim();
    } else {
      secrets[field.id] = value.trim();
    }
  }
  const labelField = def.connectFields.find((f) => f.id === def.labelFieldId);
  // The label is a display value only — never a secret. When the
  // label field IS a secret (TextBee: the API key is the only
  // identifier), the label stays null instead of leaking it.
  const labelRaw = values[def.labelFieldId];
  const label =
    labelField && !labelField.secret && typeof labelRaw === "string" && labelRaw.trim()
      ? labelRaw.trim()
      : null;
  return { secrets, config, label };
}
