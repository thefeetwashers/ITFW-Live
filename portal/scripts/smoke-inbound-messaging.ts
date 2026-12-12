// Smoke — Inbound BYO messaging (back-office #5, Dec 12, 2026).
//
// Proves, without a network or a database:
//  1. Twilio signature verification accepts a correctly signed
//     delivery and refuses a tampered one (the documented
//     HMAC-SHA1 construction).
//  2. WhatsApp signature verification accepts a correctly signed
//     body and refuses a wrong secret / missing prefix.
//  3. The parsers extract sender/body/media from Twilio form
//     data, a WhatsApp batch (text + image), and gateway JSON —
//     and return nothing for unreadable payloads (never guessed).
//  4. Source guards: the webhook route verifies BEFORE parsing,
//     refuses houses without verification material, and the
//     confirm route is house/founder-gated; migration 0066 has
//     the replay key; the settings panel documents the per-house
//     webhook honestly ("Not connected" until connected).

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  parseGatewayInbound,
  parseTwilioInbound,
  parseWhatsAppInbound,
  safeEqual,
  verifyTwilioSignature,
  verifyWhatsAppSignature,
} from "../src/lib/inboundMessaging";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");
let n = 0;
function ok(label: string) {
  n += 1;
  console.log(`  ok ${n}. ${label}`);
}

// ---- 1. Twilio signature --------------------------------------------------
{
  const token = "test-auth-token-123";
  const url = "https://immigration.niptei.com/app/api/messaging/inbound/twilio/house-1";
  const params = { From: "+15551234567", To: "+15557654321", Body: "Hello", MessageSid: "SM123" };
  let data = url;
  for (const k of Object.keys(params).sort()) data += k + params[k];
  const good = createHmac("sha1", token).update(data, "utf8").digest("base64");
  assert.equal(verifyTwilioSignature(token, url, params, good), true);
  assert.equal(verifyTwilioSignature(token, url, { ...params, Body: "Forged" }, good), false);
  assert.equal(verifyTwilioSignature("wrong-token", url, params, good), false);
  assert.equal(verifyTwilioSignature(token, url, params, null), false);
  ok("Twilio signatures verify and tampering is refused");
}

// ---- 2. WhatsApp signature ---------------------------------------------------
{
  const secret = "meta-app-secret-xyz";
  const body = JSON.stringify({ entry: [] });
  const good = "sha256=" + createHmac("sha256", secret).update(body, "utf8").digest("hex");
  assert.equal(verifyWhatsAppSignature(secret, body, good), true);
  assert.equal(verifyWhatsAppSignature(secret, body + " ", good), false);
  assert.equal(verifyWhatsAppSignature(secret, body, good.replace("sha256=", "")), false);
  assert.equal(verifyWhatsAppSignature("", body, good), false);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abc"), true);
  ok("WhatsApp signatures verify and bad material is refused");
}

// ---- 3. parsers ------------------------------------------------------------------
{
  const form = new URLSearchParams({
    From: "+15551234567",
    To: "+15557654321",
    Body: "Here is my passport",
    MessageSid: "SM999",
    NumMedia: "1",
    MediaUrl0: "https://api.twilio.com/media/1",
    MediaContentType0: "image/jpeg",
  });
  const tw = parseTwilioInbound(form);
  assert.equal(tw.length, 1);
  assert.equal(tw[0].fromPhone, "+15551234567");
  assert.equal(tw[0].media.length, 1);
  assert.equal(tw[0].providerMessageId, "SM999");
  assert.equal(parseTwilioInbound(new URLSearchParams({ Body: "no sender" })).length, 0);

  const wa = parseWhatsAppInbound({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { display_phone_number: "+1 555-765-4321" },
              messages: [
                { from: "15551234567", id: "wamid.1", type: "text", text: { body: "Hello" } },
                {
                  from: "15551234567",
                  id: "wamid.2",
                  type: "image",
                  image: { id: "media-7", caption: "My ID" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.equal(wa.length, 2);
  assert.equal(wa[0].body, "Hello");
  assert.equal(wa[0].fromPhone, "+15551234567");
  assert.equal(wa[1].media[0].kind, "whatsapp");
  assert.equal(wa[1].body, "My ID");
  assert.equal(parseWhatsAppInbound({ nonsense: true }).length, 0);
  assert.equal(parseWhatsAppInbound(null).length, 0);

  const tb = parseGatewayInbound("textbee", {
    event: "MESSAGE_RECEIVED",
    payload: { sender: "+15551234567", message: "Hi there", id: "tb-1" },
  });
  assert.equal(tb.length, 1);
  assert.equal(tb[0].body, "Hi there");
  const sg = parseGatewayInbound("smsgate", {
    event: "SmsReceived",
    payload: { senderPhoneNumber: "+15551234567", message: "Yo" },
  });
  assert.equal(sg.length, 1);
  assert.equal(parseGatewayInbound("textbee", { nothing: 1 }).length, 0);
  ok("parsers extract real fields and return nothing for unreadable payloads");
}

// ---- 4. source guards --------------------------------------------------------------
{
  const route = read("src/app/api/messaging/inbound/[provider]/[accountId]/route.ts");
  assert.ok(route.includes("verifyTwilioSignature"), "route verifies Twilio");
  assert.ok(route.includes("verifyWhatsAppSignature"), "route verifies WhatsApp");
  assert.ok(route.includes("no Meta app secret on file"), "WhatsApp without app secret is refused honestly");
  assert.ok(route.includes("no webhook secret on file"), "gateways without a secret are refused honestly");
  assert.ok(route.includes('row.status !== "connected"'), "only the house's connected row serves");
  const verifyAt = route.indexOf("verifyTwilioSignature(");
  const parseAt = route.indexOf("parseTwilioInbound(");
  assert.ok(verifyAt > -1 && parseAt > verifyAt, "verification happens before parsing");

  const lib = read("src/lib/inboundMessaging.ts");
  assert.ok(lib.includes("assigned_provider_id\", connection.accountId") || lib.includes("assigned_provider_id"), "case match is house-scoped");
  assert.ok(lib.includes("unmatched_sender"), "unknown senders are logged, not placed");
  assert.ok(lib.includes("inbox_item_id: null"), "a photo is never auto-linked to a request");
  assert.ok(lib.includes("inbound-unplaced/"), "unplaced photos are kept, with the path recorded");

  const confirm = read("src/app/api/messaging/inbound/confirm/route.ts");
  assert.ok(confirm.includes("caller.accountId === log.account_id"), "confirm is house-gated");
  assert.ok(confirm.includes("does not accept the document"), "confirm links only — the verdict still decides");

  const migration = read("../supabase/migrations/0066_itfw_inbound_messages.sql");
  assert.ok(migration.includes("create table public.inbound_messages"));
  assert.ok(migration.includes("unique index inbound_messages_replay_idx"));
  assert.ok(migration.includes("'photo_unplaced'"));

  const panel = read("src/components/comms/ByoMessagingSettings.tsx");
  assert.ok(panel.includes("/app/api/messaging/inbound/"), "settings show the per-house webhook URL");
  assert.ok(panel.includes("Not connected — connect this provider first"), "honest not-connected state");
  ok("route + lib + confirm + migration + settings are wired and honest");
}

console.log(`\nsmoke-inbound-messaging: ${n} checks passed`);
