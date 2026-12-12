// BYO messaging provider definitions — CLIENT-SAFE.
//
// Field metadata only (labels, placeholders, which fields are
// secrets). No crypto, no credentials, no sending logic: the
// server-only work lives in src/lib/byoMessaging.ts, which this
// file must never import. Client components (ByoMessagingSettings)
// import from here.
/** The four BYO messaging providers. */
export type MessagingProvider = "twilio" | "smsgate" | "textbee" | "whatsapp";

export const MESSAGING_PROVIDERS: MessagingProvider[] = [
  "twilio",
  "smsgate",
  "textbee",
  "whatsapp",
];

/** SMS-capable providers (document resend + messages/send sms). */
export const SMS_PROVIDERS: MessagingProvider[] = ["twilio", "smsgate", "textbee"];

export interface MessagingProviderField {
  id: string;
  label: string;
  secret: boolean;
  placeholder: string;
  /** Stored in the non-secret config column (never a key). */
  configOnly?: boolean;
  /** Not required to connect. An optional SECRET still goes to
   *  the encrypted blob (splitConnectValues only diverts
   *  configOnly fields to plain config). Used by the inbound
   *  webhook verification fields (Dec 12, 2026). */
  optional?: boolean;
}

export interface MessagingProviderDef {
  key: MessagingProvider;
  name: string;
  whatItDoes: string;
  channel: "sms" | "whatsapp";
  connectFields: MessagingProviderField[];
  /** Field id whose value becomes the display label (sender number). */
  labelFieldId: string;
  /** Field id of the primary secret (for key_last4). */
  primarySecretFieldId: string;
  notConnectedLabel: string;
}

export const MESSAGING_PROVIDER_DEFS: Record<MessagingProvider, MessagingProviderDef> = {
  twilio: {
    key: "twilio",
    name: "Twilio (SMS)",
    whatItDoes: "Sends SMS from your own Twilio phone number, through your own Twilio account. Never from a personal phone.",
    channel: "sms",
    labelFieldId: "phone_number",
    primarySecretFieldId: "auth_token",
    notConnectedLabel: "NOT CONNECTED — SMS will return “not configured”.",
    connectFields: [
      { id: "account_sid", label: "Twilio Account SID", secret: true, placeholder: "AC…" },
      { id: "auth_token", label: "Twilio Auth Token", secret: true, placeholder: "••••" },
      { id: "phone_number", label: "Your Twilio phone number", secret: false, placeholder: "+1…" },
    ],
  },
  smsgate: {
    key: "smsgate",
    name: "SMSGate (SMS from your phone)",
    whatItDoes: "Sends SMS through your own Android phone + SIM, using the free SMSGate app. Unlimited texts, no per-message fee. Your phone must be linked in the SMSGate app first — without a linked phone, status stays “not configured”.",
    channel: "sms",
    labelFieldId: "username",
    primarySecretFieldId: "password",
    notConnectedLabel: "NOT CONNECTED — SMS will return “not configured”.",
    connectFields: [
      { id: "username", label: "SMSGate username (from the app Home screen)", secret: false, placeholder: "username" },
      { id: "password", label: "SMSGate password (from the app Home screen)", secret: true, placeholder: "••••" },
      { id: "webhook_secret", label: "Webhook secret for inbound replies (optional — set the same value in SMSGate's webhook settings; without it, inbound replies are refused, never guessed)", secret: true, placeholder: "••••", optional: true },
      { id: "device_id", label: "Device ID (optional — leave blank for any active device)", secret: false, placeholder: "", configOnly: true },
      { id: "sim_number", label: "SIM slot 1–3 (optional — leave blank for the default SIM)", secret: false, placeholder: "", configOnly: true },
    ],
  },
  textbee: {
    key: "textbee",
    name: "TextBee (SMS from your phone)",
    whatItDoes: "Sends SMS through your own TextBee device. Free plan: 300 texts/month, 50/day, 1 device. No device linked = “not configured”.",
    channel: "sms",
    labelFieldId: "api_key",
    primarySecretFieldId: "api_key",
    notConnectedLabel: "NOT CONNECTED — SMS will return “not configured”.",
    connectFields: [
      { id: "api_key", label: "TextBee API key", secret: true, placeholder: "••••" },
      { id: "device_id", label: "Device ID (optional — leave blank for the default device)", secret: false, placeholder: "", configOnly: true },
      { id: "webhook_secret", label: "Webhook secret for inbound replies (optional — set the same value in TextBee's webhook settings; without it, inbound replies are refused, never guessed)", secret: true, placeholder: "••••", optional: true },
    ],
  },
  whatsapp: {
    key: "whatsapp",
    name: "WhatsApp (Meta Cloud API)",
    whatItDoes: "Sends WhatsApp from your own WhatsApp Business number, through Meta's WhatsApp Business Cloud API. Business-initiated messages REQUIRE an approved Meta template — no template, no send. Free-form text is never sent by this platform.",
    channel: "whatsapp",
    labelFieldId: "business_number",
    primarySecretFieldId: "access_token",
    notConnectedLabel: "NOT CONNECTED — WhatsApp will return “not configured”.",
    connectFields: [
      { id: "phone_number_id", label: "WhatsApp phone number ID (Meta Business)", secret: false, placeholder: "1234567890" },
      { id: "access_token", label: "WhatsApp access token (permanent token)", secret: true, placeholder: "••••" },
      { id: "business_number", label: "Your WhatsApp Business number", secret: false, placeholder: "+1…" },
      { id: "template_name", label: "Approved template name (required to send)", secret: false, placeholder: "e.g. document_ready", configOnly: true },
      { id: "template_language", label: "Template language (e.g. en_US)", secret: false, placeholder: "en_US", configOnly: true },
      { id: "app_secret", label: "Meta app secret (optional — required to RECEIVE replies: it verifies inbound webhooks; without it, inbound replies are refused, never guessed)", secret: true, placeholder: "••••", optional: true },
      { id: "webhook_verify_token", label: "Webhook verify token (optional — invent a phrase, paste the same phrase in Meta's webhook setup)", secret: false, placeholder: "e.g. niptei-verify-2026", configOnly: true, optional: true },
    ],
  },
};

