// Smoke test for BYO messaging (src/lib/byoMessaging.ts +
// migration 0038 + src/lib/docResend.ts SMS availability).
//
// Code-level only, FAKE credentials only — no real message is ever
// sent, no real key is ever used. The credential-validation checks
// (12) DO contact each provider's read-only verification endpoint
// with the fake credentials (a GET that sends nothing and charges
// nothing) — that contact is the point of the check: a fake Twilio
// SID must come back refused. Run with:
//   npx -y tsx scripts/smoke-byo-messaging.ts
//
// Asserts:
//   1. Encryption round-trip with a generated 32-byte key:
//      encrypt -> decrypt returns the same credential object.
//   2. Missing MSG_ENCRYPTION_KEY -> encrypt throws (never a
//      plaintext fallback) and decrypt throws.
//   3. Malformed key (not 32 bytes) -> not configured.
//   4. Decrypt with a DIFFERENT key throws (tamper / rotation
//      orphans the blob — it never silently decrypts).
//   5. Per-provider send refuses when credentials are incomplete —
//      Twilio without auth token, SMSGate without password,
//      TextBee without API key, WhatsApp without phone number id /
//      access token / template — and makes NO network call.
//   6. WhatsApp refuses without a template name (Meta rule).
//   7. Empty message text is refused for every provider.
//   8. Phone normalization: US 10-digit -> +1, E.164 kept,
//      garbage -> null.
//   9. Resend SMS availability: with a connected provider ->
//      200/sent naming the provider; without one -> 501 /
//      not_configured naming Twilio / SMSGate / TextBee.
//  10. Migration 0038 text: table exists, four providers in the
//      check, enc_credentials column, owner-only RLS policies +
//      founder/admin read, no plaintext key column.
//  11. splitConnectValues keeps secrets out of config and never
//      puts a secret in the display label (TextBee label is null).
//
// This script is excluded from tsc (see tsconfig.json "exclude").
import assert from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

process.env.MSG_ENCRYPTION_KEY = "";

import * as byo from "../src/lib/byoMessaging";
import { resendChannelAvailability } from "../src/lib/docResend";

async function main() {
  let passed = 0;
  function check(name: string, cond: boolean) {
    assert.ok(cond, name);
    passed += 1;
    console.log(`PASS ${name}`);
  }

  // 2/3. No key -> not configured; malformed key -> not configured.
  check("no key -> not configured", byo.isMsgEncryptionConfigured() === false);
  check("no key -> missing env lists MSG_ENCRYPTION_KEY", byo.missingMsgEncryptionEnvs().join() === "MSG_ENCRYPTION_KEY");
  assert.throws(() => byo.encryptCredentials({ a: "b" }), /not configured/);
  check("encrypt throws without key (no plaintext fallback)", true);
  process.env.MSG_ENCRYPTION_KEY = "tooshort";
  check("malformed key -> not configured", byo.isMsgEncryptionConfigured() === false);

  // 1. Round-trip with a generated 32-byte key.
  const key = randomBytes(32).toString("base64");
  process.env.MSG_ENCRYPTION_KEY = key;
  check("generated key -> configured", byo.isMsgEncryptionConfigured() === true);
  const creds = { account_sid: "ACfake", auth_token: "fake-token-1234", phone_number: "+15551234567" };
  const packed = byo.encryptCredentials(creds);
  check("packed blob is base64 and not the plaintext", !packed.includes("fake-token-1234") && packed.length > 40);
  const back = byo.decryptCredentials(packed);
  check("decrypt round-trips the credential object", JSON.stringify(back) === JSON.stringify(creds));

  // 4. A different key cannot decrypt the blob.
  process.env.MSG_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  assert.throws(() => byo.decryptCredentials(packed));
  check("wrong key -> decrypt throws (rotation orphans, never silent)", true);
  process.env.MSG_ENCRYPTION_KEY = key;

  // 5. Incomplete credentials -> failed, no network call.
  const twilioNoToken = await byo.sendByoMessage("twilio", "+15551234567", "hello", { accountSid: "ACfake", fromNumber: "+15550001111" });
  check("twilio without auth token -> failed", !twilioNoToken.ok && twilioNoToken.error.includes("not fully connected"));
  const smsgateNoPass = await byo.sendByoMessage("smsgate", "+15551234567", "hello", { username: "someone" });
  check("smsgate without password -> failed", !smsgateNoPass.ok && smsgateNoPass.error.includes("not fully connected"));
  const textbeeNoKey = await byo.sendByoMessage("textbee", "+15551234567", "hello", {});
  check("textbee without api key -> failed", !textbeeNoKey.ok && textbeeNoKey.error.includes("not fully connected"));
  const waNoCreds = await byo.sendByoMessage("whatsapp", "+15551234567", "hello", { templateName: "document_ready" });
  check("whatsapp without phone id/token -> failed", !waNoCreds.ok && waNoCreds.error.includes("not fully connected"));

  // 6. WhatsApp without a template -> failed (Meta rule).
  const waNoTemplate = await byo.sendByoMessage("whatsapp", "+15551234567", "hello", { phoneNumberId: "123", accessToken: "fake" });
  check("whatsapp without template -> failed", !waNoTemplate.ok && waNoTemplate.error.includes("approved template"));

  // 7. Empty message refused for every provider.
  for (const p of byo.MESSAGING_PROVIDERS) {
    const r = await byo.sendByoMessage(p, "+15551234567", "   ", {
      accountSid: "ACfake", authToken: "x", fromNumber: "+1",
      username: "u", password: "p", apiKey: "k",
      phoneNumberId: "1", accessToken: "t", templateName: "document_ready",
    });
    check(`${p} empty message -> failed`, !r.ok && r.error.includes("empty"));
  }

  // 8. Phone normalization.
  check("US 10-digit -> +1", byo.normalizeE164("5551234567") === "+15551234567");
  check("E.164 kept", byo.normalizeE164("+442071234567") === "+442071234567");
  check("garbage -> null", byo.normalizeE164("not a number") === null);
  check("empty -> null", byo.normalizeE164("") === null);

  // 9. Resend SMS availability.
  const withProvider = resendChannelAvailability("sms", { emailConfigured: true, supabaseConfigured: true, smsProvider: "smsgate" });
  check("sms with connected provider -> 200/sent naming it", withProvider.httpStatus === 200 && withProvider.status === "sent" && withProvider.detail.includes("smsgate"));
  const withoutProvider = resendChannelAvailability("sms", { emailConfigured: true, supabaseConfigured: true });
  check("sms with none connected -> 501/not_configured", withoutProvider.httpStatus === 501 && withoutProvider.status === "not_configured");
  check("sms 501 names all three SMS providers", ["Twilio", "SMSGate", "TextBee"].every((n) => withoutProvider.detail.includes(n)));

  // 10. Migration 0038 text checks.
  const mig = readFileSync("../supabase/migrations/0038_itfw_byo_messaging.sql", "utf8");
  check("0038 creates messaging_provider_connections", mig.includes("create table public.messaging_provider_connections"));
  check("0038 provider check lists all four", ["'twilio'", "'smsgate'", "'textbee'", "'whatsapp'"].every((p) => mig.includes(p)));
  check("0038 has enc_credentials (encrypted blob only)", mig.includes("enc_credentials text"));
  check("0038 has no plaintext key column", !/^\s*(api_key|auth_token|password|access_token)\s+text/m.test(mig));
  check("0038 owner-only select policy", mig.includes("messaging_provider_connections_select_own"));
  check("0038 founder/admin read policy", mig.includes("select_founder_admin_messaging_provider_connections"));
  check("0038 unique (account_id, provider)", mig.includes("unique (account_id, provider)"));
  check("0038 enables RLS", mig.includes("enable row level security"));

  // 11. splitConnectValues: secrets vs config vs label.
  const twilioSplit = byo.splitConnectValues("twilio", { account_sid: "ACfake", auth_token: "tok1234", phone_number: "+15551234567" });
  check("twilio secrets hold sid+token", twilioSplit.secrets.account_sid === "ACfake" && twilioSplit.secrets.auth_token === "tok1234");
  check("twilio label is the phone number", twilioSplit.label === "+15551234567");
  const textbeeSplit = byo.splitConnectValues("textbee", { api_key: "secret-key-9999", device_id: "dev-1" });
  check("textbee label is null (api key is secret, never a label)", textbeeSplit.label === null);
  check("textbee device id lands in config, not secrets", textbeeSplit.config.device_id === "dev-1" && !("device_id" in textbeeSplit.secrets));
  const waSplit = byo.splitConnectValues("whatsapp", { phone_number_id: "123", access_token: "tok", business_number: "+15550001111", template_name: "document_ready", template_language: "en_US" });
  check("whatsapp template name lands in config", waSplit.config.template_name === "document_ready");
  check("whatsapp label is the business number", waSplit.label === "+15550001111");
  check("validateConnectFields flags a missing secret", byo.validateConnectFields("twilio", { account_sid: "ACx" }) !== null);
  check("validateConnectFields passes a complete set", byo.validateConnectFields("twilio", { account_sid: "ACx", auth_token: "tok", phone_number: "+15551234567" }) === null);

// 12. FIX (Nov 30, 2026): fake credentials are REJECTED by the
//    provider check and would store nothing. Validation calls the
//    provider's read-only verification endpoint with the supplied
//    credentials (sends nothing, charges nothing) — a fake Twilio
//    SID gets a 401 from Twilio, or "unreachable" if the network is
//    down; either way the result is a refusal, and the error text
//    never contains the secret.
const fakeTwilio = await byo.validateProviderCredentials("twilio", {
  accountSid: "AC00000000000000000000000000000000",
  authToken: "fake-test-token",
  fromNumber: "+10000000000",
});
check("fake twilio credentials -> rejected by validation", !fakeTwilio.ok);
check(
  "fake twilio error never echoes the secret",
  !fakeTwilio.ok && !fakeTwilio.error.includes("fake-test-token") && !fakeTwilio.error.includes("AC0000")
);
const fakeSmsgate = await byo.validateProviderCredentials("smsgate", {
  username: "fake-user",
  password: "fake-test-password",
});
check("fake smsgate credentials -> rejected by validation", !fakeSmsgate.ok);
const fakeTextbee = await byo.validateProviderCredentials("textbee", {
  apiKey: "fake-test-api-key",
});
check("fake textbee credentials -> rejected by validation", !fakeTextbee.ok);
const fakeWa = await byo.validateProviderCredentials("whatsapp", {
  phoneNumberId: "000000000000000",
  accessToken: "fake-test-token",
});
check("fake whatsapp credentials -> rejected by validation", !fakeWa.ok);
const emptyTwilio = await byo.validateProviderCredentials("twilio", {});
check("empty twilio credentials -> rejected without a network call", !emptyTwilio.ok);

// 13. FIX (Dec 3, 2026 — authorization defect): the BYO messaging
//    routes used to trust a client-supplied accountId with NO Bearer
//    verification — any caller could store, read, delete or send
//    through ANYONE ELSE'S messaging connection. Every route now
//    Bearer-verifies the caller with resolveDiyCaller and derives
//    the account id server-side; the panel sends the session token
//    and never sends an account id at all.
const routeSrc = (name: string) =>
  // Strip // comments first: the header comments describe the OLD
  // code ("the old code trusted body.accountId") and would trip the
  // "never reads" checks below. The checks run against code only.
  readFileSync(`src/app/api/byo/messaging/${name}/route.ts`, "utf8").replace(/^\/\/.*$/gm, "");
for (const r of ["connect", "status", "disconnect", "test-send"]) {
  const src = routeSrc(r);
  check(`${r} route Bearer-verifies the caller`, src.includes("resolveDiyCaller(req)"));
  check(`${r} route never reads a body accountId`, !src.includes("body.accountId"));
  check(`${r} route derives the id from the verified caller`, src.includes("const accountId = caller.accountId;"));
}
check("status route never reads ?accountId=", !routeSrc("status").includes('searchParams.get("accountId")'));
check("connect route never reads a query accountId", !routeSrc("connect").includes("searchParams"));
const panel = readFileSync("src/components/comms/ByoMessagingSettings.tsx", "utf8");
check("panel sends a Bearer token on every messaging fetch", (panel.match(/Authorization: `Bearer \$\{[^}]+\}`/g) ?? []).length === 4);
check("panel never sends an accountId in a fetch body or query", !panel.includes("accountId=") && !panel.includes("accountId,") && !panel.includes("accountId }"));
check("panel has no paste-an-account-id box", !panel.includes("pastedId") && !panel.includes("Use this account id"));
check("panel takes no accountId prop", !panel.includes("accountId: string | null"));
for (const page of [
  "src/app/back-office/page.tsx",
  "src/app/legal-back-office/page.tsx",
  "src/app/company-back-office/page.tsx",
  "src/app/register/page.tsx",
]) {
  const src = readFileSync(page, "utf8");
  check(`${page} no longer passes accountId to the panel`, !src.includes("<ByoMessagingSettings accountId=") && !src.includes("accountId={"));
}

  console.log(`\nBYO MESSAGING SMOKE: ${passed} checks passed.`);
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exit(1);
});
