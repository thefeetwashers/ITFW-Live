// Inbound BYO messaging (back-office #5, Dec 12, 2026).
//
// Outbound has existed since 0038 — each house sends through its
// OWN Twilio / SMSGate / TextBee / WhatsApp. This module is the
// way back: a client's reply to the house's own number lands in
// the case's Unified Thread (public.messages), and a photo is
// OFFERED against the case's open document requests
// (inbox_items type 'missing_document', status 'missing').
//
// The laws, enforced here:
//  * VERIFIED OR REFUSED. Every delivery is verified against the
//    HOUSE'S OWN credentials before anything is read from it:
//    Twilio's request signature (the house's auth token), Meta's
//    payload signature (the house's app secret), or the shared
//    webhook secret the house set for TextBee / SMSGate. No
//    verification material on file → refused (401), never guessed.
//  * THE HOUSE'S OWN PROVIDER ONLY. The webhook URL names the
//    house's account id; the connection row must be THAT house's
//    row for THAT provider, status 'connected'. One house's
//    webhook can never write into another house's cases: case
//    matching requires assigned_provider_id = the connection's
//    account.
//  * NEVER INVENT A SENDER OR A CASE. messages.sender_id is a
//    real account or the message does not exist. A reply from an
//    unknown number, or from a client with no open case here, is
//    written to inbound_messages (migration 0066) with the reason
//    and nothing else happens.
//  * THE MACHINE SUGGESTS, THE HUMAN DECIDES. An inbound photo
//    becomes a documents row in 'uploaded' review state with the
//    suggested request recorded on the log row — it is NOT linked
//    to the request until the preparer confirms
//    (POST /api/messaging/inbound/confirm), the same rule the
//    portal upload route follows ("an upload never
//    auto-completes"). With no open request to suggest, the photo
//    bytes are kept in the vault under inbound-unplaced/ and the
//    log says where — a client's photo is never silently dropped.
//
// Payload parsing is defensive per provider: fields are read from
// the documented candidates; a payload with no readable sender or
// content is acknowledged (200) and logged 'unparseable' upstream
// by the route — providers retry non-200s, and a poison payload
// must not retry-loop forever.

import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  WHATSAPP_GRAPH_VERSION,
  type MessagingProvider,
} from "@/lib/byoMessaging";
import { VAULT_BUCKET } from "@/lib/uscisFieldMappings";
import { isMissingSchemaError } from "@/lib/apiErrors";

export type InboundMediaRef =
  | { kind: "url"; url: string; contentType?: string }
  | { kind: "whatsapp"; mediaId: string };

export interface ParsedInbound {
  fromPhone: string | null;
  toPhone: string | null;
  body: string;
  providerMessageId: string | null;
  media: InboundMediaRef[];
}

const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : null;

// ---------------------------------------------------------------------------
// Verification (pure — the smoke proves these without a network).
// ---------------------------------------------------------------------------

/** Twilio's documented signature: HMAC-SHA1 of the full URL with
 *  every POST parameter appended in sorted key order (key then
 *  value, no separators), keyed by the account's auth token,
 *  base64-encoded, sent as X-Twilio-Signature. */
export function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | null
): boolean {
  if (!authToken || !signature) return false;
  let data = url;
  for (const key of Object.keys(params).sort()) {
    data += key + params[key];
  }
  const expected = createHmac("sha1", authToken).update(data, "utf8").digest("base64");
  return safeEqual(expected, signature);
}

/** Meta signs the raw body with the app secret (HMAC-SHA256,
 *  header "sha256=<hex>"). */
export function verifyWhatsAppSignature(
  appSecret: string,
  rawBody: string,
  header: string | null
): boolean {
  if (!appSecret || !header || !header.startsWith("sha256=")) return false;
  const expected =
    "sha256=" + createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return safeEqual(expected, header);
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

// ---------------------------------------------------------------------------
// Parsers (pure). Each returns the messages found in the payload —
// WhatsApp batches can carry several; the SMS providers carry one.
// ---------------------------------------------------------------------------

export function parseTwilioInbound(params: URLSearchParams): ParsedInbound[] {
  const from = str(params.get("From"));
  if (!from) return [];
  const media: InboundMediaRef[] = [];
  const numMedia = Number(params.get("NumMedia") ?? "0") || 0;
  for (let i = 0; i < numMedia && i < 5; i++) {
    const url = str(params.get(`MediaUrl${i}`));
    if (url) {
      media.push({
        kind: "url",
        url,
        contentType: str(params.get(`MediaContentType${i}`)) ?? undefined,
      });
    }
  }
  return [
    {
      fromPhone: from,
      toPhone: str(params.get("To")),
      body: params.get("Body") ?? "",
      providerMessageId: str(params.get("MessageSid")),
      media,
    },
  ];
}

export function parseWhatsAppInbound(json: unknown): ParsedInbound[] {
  const out: ParsedInbound[] = [];
  const root = (json ?? {}) as Record<string, unknown>;
  const entries = Array.isArray(root.entry) ? root.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray((entry as Record<string, unknown>).changes)
      ? ((entry as Record<string, unknown>).changes as Array<Record<string, unknown>>)
      : [];
    for (const change of changes) {
      const value = (change.value ?? {}) as Record<string, unknown>;
      const metadata = (value.metadata ?? {}) as Record<string, unknown>;
      const toPhone = str(metadata.display_phone_number);
      const messages = Array.isArray(value.messages) ? value.messages : [];
      for (const raw of messages) {
        const m = (raw ?? {}) as Record<string, unknown>;
        const from = str(m.from);
        if (!from) continue;
        const type = str(m.type);
        const media: InboundMediaRef[] = [];
        let body = "";
        if (type === "text") {
          body = str((m.text as Record<string, unknown> | undefined)?.body) ?? "";
        } else if (type === "image") {
          const image = (m.image ?? {}) as Record<string, unknown>;
          const mediaId = str(image.id);
          if (mediaId) media.push({ kind: "whatsapp", mediaId });
          body = str(image.caption) ?? "";
        } else {
          // Audio / document / sticker etc. are not landed in the
          // thread today — say so in the log via an empty parse
          // the route records, never a guessed message.
          continue;
        }
        out.push({
          fromPhone: from.startsWith("+") ? from : `+${from}`,
          toPhone,
          body,
          providerMessageId: str(m.id),
          media,
        });
      }
    }
  }
  return out;
}

/** TextBee and SMSGate webhooks are JSON with the message nested
 *  under a payload object. Field candidates are read defensively;
 *  an unrecognized shape parses to nothing (logged, not guessed). */
export function parseGatewayInbound(provider: "textbee" | "smsgate", json: unknown): ParsedInbound[] {
  const root = (json ?? {}) as Record<string, unknown>;
  const payload = ((root.payload ?? root.data ?? root) ?? {}) as Record<string, unknown>;
  const from =
    str(payload.sender) ??
    str(payload.senderPhoneNumber) ??
    str(payload.from) ??
    str(payload.phoneNumber) ??
    str(root.sender);
  if (!from) return [];
  const body =
    str(payload.message) ?? str(payload.body) ?? str(payload.text) ?? str(root.message) ?? "";
  const id =
    str(payload.id) ?? str(payload.messageId) ?? str(root.id) ?? str(root.eventId);
  return [
    {
      fromPhone: from.startsWith("+") || !/^\d+$/.test(from) ? from : `+${from}`,
      toPhone: str(payload.recipient) ?? str(payload.to) ?? null,
      body,
      providerMessageId: id,
      media: [],
    },
  ];
}

// ---------------------------------------------------------------------------
// Processing — match, land, suggest, log.
// ---------------------------------------------------------------------------

export interface InboundConnection {
  accountId: string;
  provider: MessagingProvider;
  label: string | null;
  config: Record<string, unknown>;
  /** Decrypted credential blob (raw keys, incl. optional
   *  app_secret / webhook_secret the connect form stored). */
  creds: Record<string, unknown>;
}

export interface InboundOutcome {
  status:
    | "delivered"
    | "delivered_with_photo"
    | "photo_unplaced"
    | "unmatched_sender"
    | "unmatched_case"
    | "ambiguous_case"
    | "media_failed"
    | "replay";
  messageId: string | null;
  documentId: string | null;
  suggestedInboxItemId: string | null;
  caseId: string | null;
  /** True when migration 0066 has not run: the reply was still
   *  processed, but no log row (and no photo suggestion) exists. */
  logPending: boolean;
  detail: string;
}

type Row = Record<string, unknown>;
const rowStr = (r: Row, k: string): string | null =>
  typeof r[k] === "string" && (r[k] as string).trim() ? (r[k] as string) : null;

function phoneKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10) return null;
  return digits.slice(-10);
}

const ALLOWED_MEDIA = ["image/jpeg", "image/png", "application/pdf"] as const;

async function downloadMedia(
  ref: InboundMediaRef,
  creds: Record<string, unknown>
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  try {
    if (ref.kind === "url") {
      const headers: Record<string, string> = {};
      const sid = str(creds.account_sid);
      const token = str(creds.auth_token);
      if (sid && token) {
        headers.Authorization = `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;
      }
      const res = await fetch(ref.url, { headers, redirect: "follow" });
      if (!res.ok) return null;
      const mime = (res.headers.get("content-type") ?? ref.contentType ?? "").split(";")[0].trim();
      if (!(ALLOWED_MEDIA as readonly string[]).includes(mime)) return null;
      return { bytes: new Uint8Array(await res.arrayBuffer()), mime };
    }
    // WhatsApp: two-step Graph download with the house's own token.
    const accessToken = str(creds.access_token);
    if (!accessToken) return null;
    const metaRes = await fetch(
      `https://graph.facebook.com/${WHATSAPP_GRAPH_VERSION}/${encodeURIComponent(ref.mediaId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!metaRes.ok) return null;
    const meta = (await metaRes.json()) as { url?: unknown; mime_type?: unknown };
    const url = str(meta.url);
    if (!url) return null;
    const fileRes = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!fileRes.ok) return null;
    const mime = (str(meta.mime_type) ?? fileRes.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!(ALLOWED_MEDIA as readonly string[]).includes(mime)) return null;
    return { bytes: new Uint8Array(await fileRes.arrayBuffer()), mime };
  } catch {
    return null;
  }
}

function extFor(mime: string): string {
  return mime === "image/png" ? "png" : mime === "application/pdf" ? "pdf" : "jpg";
}

export async function processInbound(
  admin: SupabaseClient,
  connection: InboundConnection,
  parsed: ParsedInbound
): Promise<InboundOutcome> {
  const outcome: InboundOutcome = {
    status: "unmatched_sender",
    messageId: null,
    documentId: null,
    suggestedInboxItemId: null,
    caseId: null,
    logPending: false,
    detail: "",
  };

  // Replay guard (needs 0066): a redelivery writes nothing twice.
  if (parsed.providerMessageId) {
    const { data, error } = await admin
      .from("inbound_messages")
      .select("id")
      .eq("account_id", connection.accountId)
      .eq("provider", connection.provider)
      .eq("provider_message_id", parsed.providerMessageId)
      .limit(1);
    if (!error && (data ?? []).length > 0) {
      return { ...outcome, status: "replay", detail: "Already recorded — a redelivery, nothing written twice." };
    }
    if (error && isMissingSchemaError(error)) outcome.logPending = true;
  }

  const writeLog = async () => {
    if (outcome.logPending) return;
    const { error } = await admin.from("inbound_messages").insert({
      account_id: connection.accountId,
      provider: connection.provider,
      provider_message_id: parsed.providerMessageId,
      from_phone: parsed.fromPhone,
      to_phone: parsed.toPhone,
      body: parsed.body || null,
      media_count: parsed.media.length,
      matched_case_id: outcome.caseId,
      matched_client_id: sender?.id ?? null,
      message_id: outcome.messageId,
      document_id: outcome.documentId,
      suggested_inbox_item_id: outcome.suggestedInboxItemId,
      status: outcome.status === "replay" ? "delivered" : outcome.status,
      detail: outcome.detail || null,
    });
    if (error && isMissingSchemaError(error)) outcome.logPending = true;
  };

  // --- match the sender account by phone (last-10 digits) -------
  const fromKey = phoneKey(parsed.fromPhone);
  let sender: { id: string; role: string; language: string } | null = null;
  if (fromKey) {
    const { data } = await admin
      .from("accounts")
      .select("id, phone, role, preferred_language")
      .eq("role", "client")
      .not("phone", "is", null)
      .limit(2000);
    for (const raw of (data ?? []) as Row[]) {
      if (phoneKey(rowStr(raw, "phone")) === fromKey) {
        sender = {
          id: String(raw.id),
          role: rowStr(raw, "role") ?? "client",
          language: rowStr(raw, "preferred_language") ?? "en",
        };
        break;
      }
    }
  }
  if (!sender) {
    outcome.status = "unmatched_sender";
    outcome.detail =
      "No client account owns this number, so the reply was not placed in any thread. It is recorded here only.";
    await writeLog();
    return outcome;
  }

  // --- match the case: this client's open case with THIS house --
  const { data: caseRows } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id, status, updated_at")
    .eq("client_id", sender.id)
    .eq("assigned_provider_id", connection.accountId)
    .neq("status", "closed")
    .order("updated_at", { ascending: false })
    .limit(5);
  const cases = (caseRows ?? []) as Row[];
  if (cases.length === 0) {
    outcome.status = "unmatched_case";
    outcome.detail =
      "The sender is a client, but they have no open case with this house — the reply was not placed in any thread.";
    await writeLog();
    return outcome;
  }
  const caseRow = cases[0];
  const caseId = String(caseRow.id);
  outcome.caseId = caseId;
  const ambiguous = cases.length > 1;

  // --- the house's own role for the thread row -------------------
  const { data: houseRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", connection.accountId)
    .maybeSingle();
  const houseRole = rowStr((houseRow ?? {}) as Row, "role") ?? "preparer";

  // --- media: download + suggest against open requests ----------
  let photoNote = "";
  if (parsed.media.length > 0) {
    const { data: openReqs } = await admin
      .from("inbox_items")
      .select("id, title, vault_category, requested_at")
      .eq("case_id", caseId)
      .eq("type", "missing_document")
      .eq("status", "missing")
      .order("requested_at", { ascending: true })
      .limit(5);
    const requests = (openReqs ?? []) as Row[];
    const suggestion = requests[0] ?? null;

    for (const ref of parsed.media.slice(0, 3)) {
      const file = await downloadMedia(ref, connection.creds);
      if (!file) {
        outcome.status = "media_failed";
        outcome.detail = parsed.body.trim()
          ? "The text landed in the thread, but the photo could not be downloaded from the provider (or was not a JPG/PNG/PDF). The photo was not stored."
          : "The photo could not be downloaded from the provider (or was not a JPG/PNG/PDF), and there was no text with it. Nothing was stored.";
        continue;
      }
      const fileName = `inbound-photo-${new Date().toISOString().slice(0, 10)}.${extFor(file.mime)}`;
      if (suggestion) {
        const storagePath = `cases/${caseId}/${crypto.randomUUID()}-${fileName}`;
        const { error: uploadError } = await admin.storage
          .from(VAULT_BUCKET)
          .upload(storagePath, file.bytes, { contentType: file.mime, upsert: false });
        if (uploadError) {
          outcome.status = "media_failed";
          outcome.detail = "The photo downloaded but could not be stored in the vault. Nothing was stored.";
          continue;
        }
        const { data: docRow, error: docError } = await admin
          .from("documents")
          .insert({
            case_id: caseId,
            client_id: sender.id,
            inbox_item_id: null,
            vault_category: rowStr(suggestion, "vault_category") ?? "Identity",
            file_name: fileName,
            mime_type: file.mime,
            file_size_bytes: file.bytes.byteLength,
            storage_bucket: VAULT_BUCKET,
            storage_path: storagePath,
            storage_encrypted: true,
            uploaded_by: sender.id,
            uploaded_by_role: "client",
            review_status: "uploaded",
          })
          .select("id")
          .single();
        if (docError || !docRow) {
          await admin.storage.from(VAULT_BUCKET).remove([storagePath]);
          outcome.status = "media_failed";
          outcome.detail = "The photo could not be saved as a case document. Nothing was stored.";
          continue;
        }
        outcome.documentId = String((docRow as Row).id);
        outcome.suggestedInboxItemId = String(suggestion.id);
        outcome.status = ambiguous ? "ambiguous_case" : "delivered_with_photo";
        photoNote =
          ` A photo arrived with it and was saved to the case file. It may match the open request “${rowStr(suggestion, "title") ?? "document"}” — please review and confirm the match.` +
          (requests.length > 1
            ? ` (${requests.length} requests are open on this case; the oldest was suggested.)`
            : "");
      } else {
        // No open request to suggest: keep the bytes, say where.
        const storagePath = `inbound-unplaced/${connection.accountId}/${crypto.randomUUID()}-${fileName}`;
        const { error: uploadError } = await admin.storage
          .from(VAULT_BUCKET)
          .upload(storagePath, file.bytes, { contentType: file.mime, upsert: false });
        outcome.status = ambiguous ? "ambiguous_case" : "photo_unplaced";
        outcome.detail = uploadError
          ? "A photo arrived but could not be stored, and this case has no open document request to match it to."
          : `A photo arrived but this case has no open document request to suggest for it. The photo is kept in the vault at ${storagePath} — ask the client to upload it in the portal, or open a document request and confirm it from the inbound log.`;
      }
    }
  }

  // --- land the text in the Unified Thread ------------------------
  const bodyText = parsed.body.trim();
  if (bodyText || outcome.documentId) {
    const { data: msgRow, error: msgError } = await admin
      .from("messages")
      .insert({
        case_id: caseId,
        sender_id: sender.id,
        sender_role: "client",
        recipient_id: connection.accountId,
        recipient_role: houseRole,
        body_original: bodyText || "(photo)",
        original_language: sender.language,
        attachment_document_id: outcome.documentId,
        notified_via: [`inbound_${connection.provider}`],
      })
      .select("id")
      .single();
    if (!msgError && msgRow) {
      outcome.messageId = String((msgRow as Row).id);
    }
  }
  if (photoNote && outcome.messageId) {
    // The suggestion is for the PREPARER's eyes — it rides the
    // inbound log + the confirm surface, never the client's own
    // thread text. photoNote is folded into the log detail.
    outcome.detail = (outcome.detail ? outcome.detail + " " : "") + photoNote.trim();
  }

  if (outcome.status === "unmatched_sender" || outcome.status === "unmatched_case") {
    // unreachable — handled above; kept for the type union.
  } else if (parsed.media.length === 0) {
    outcome.status = ambiguous ? "ambiguous_case" : "delivered";
    if (ambiguous) {
      outcome.detail =
        "The client has several open cases with this house; the reply landed on the most recently updated one. Check it is the right case.";
    }
  } else if (outcome.status === "delivered") {
    outcome.status = ambiguous ? "ambiguous_case" : "delivered_with_photo";
  }

  await writeLog();
  return outcome;
}
