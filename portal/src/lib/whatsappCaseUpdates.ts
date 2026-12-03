// WhatsApp case updates — clients get their case updates on
// WhatsApp, in their preferred language (founder brief, Dec 3, 2026:
// "her clients live on WhatsApp, not email").
//
// SERVER-ONLY: this file sends through the BYO messaging system
// (src/lib/byoMessaging.ts — the provider's OWN WhatsApp Business
// Cloud API connection, Meta template required) and logs to
// notification_logs. Never import it from a client component.
//
// EVENTS (one update per real event, never a digest of invented
// items): case stage moved, deadline within 7 days, deadline
// overdue, a document is missing / requested, an appointment
// reminder, a payment receipt.
//
// CONSENT (explicit, recorded, revocable — migration 0048):
// WhatsApp sends ONLY when an ACTIVE consent row exists for
// (client account, case) AND the client's notification_preference
// allows text ('sms' | 'all'). No consent row, revoked consent, or
// an 'email' / 'in_app' preference -> WhatsApp is SKIPPED and the
// update falls back to SMS, then to SES email — honestly labelled
// in the result and the log, never silently dropped. A revoked
// consent stops WhatsApp immediately.
//
// SEND PATH (in order, first success wins):
//   1. WhatsApp — the case provider's connected WhatsApp (the
//      assigned provider, else the founder — the default provider).
//      Meta requires an APPROVED template: the provider's stored
//      templateName is used, with the whole rendered message as its
//      single {{1}} body parameter (same pattern as
//      sendByoMessage). No template name stored -> not_configured
//      with the exact step (set an approved template name in the
//      WhatsApp connection in the back office).
//   2. SMS — the provider's connected Twilio / SMSGate / TextBee.
//   3. Email — platform AWS SES.
// "Sent" is claimed only when the provider / SES returns ok.
// A 200/201 from Meta / Twilio / TextBee means ACCEPTED (queued),
// not delivered — the result says so.
//
// PRIVACY: no SSN, no full A-Number, no passport number, no full
// receipt number in any message, ever. Receipt numbers are masked
// (EAC••••••3402). Message bodies are NEVER logged —
// notification_logs holds (case, channel, stage_key, language,
// status) only; skipped attempts fall through to audit_log (best
// effort) and the returned log. DOB / A-Number / SSN patterns in
// any variable reject the dispatch with 400-style failure, never
// a send.
//
// TEMPLATES: EN/ES/HT authored here in the founder's plain style.
// FR/PT/ZH/AR are agent translations of the same EN text — they
// MUST be reviewed by the founder / a native speaker before any
// live send (same convention as src/lib/notificationTemplates.ts).
// Placeholders: {{name}} (first name only) {{service}}
// {{stageLabel}} {{dueDate}} {{deadlineDetail}} {{missingCount}}
// {{appointmentDate}} {{appointmentDetail}} {{amount}}
// {{receiptLast4}} {{portalUrl}}.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { LanguageCode } from "./i18n";
import { LANGUAGES } from "./i18n";
import {
  normalizeE164,
  resolveSenderMessagingProvider,
  sendByoMessage,
  sendWhatsappTemplate,
  type MessagingCreds,
} from "./byoMessaging";
import { containsSensitiveIdentifier, firstNameOf } from "./caseStatusSync";
import { isEmailConfigured, sendEmail } from "./email";
import { FOUNDER_ACCOUNT_ID } from "./founder";

export const PORTAL_URL = "https://immigration.niptei.com";
export const CONTACT_EMAIL = "nipteiapp@gmail.com";
export const OFFICE_PHONE = "(772) 971-6129";

export type WhatsAppUpdateEvent =
  | "stage_moved"
  | "deadline_soon"
  | "deadline_overdue"
  | "document_missing"
  | "appointment_reminder"
  | "payment_received";

export const WHATSAPP_UPDATE_EVENTS: readonly WhatsAppUpdateEvent[] = [
  "stage_moved",
  "deadline_soon",
  "deadline_overdue",
  "document_missing",
  "appointment_reminder",
  "payment_received",
] as const;

/** notification_logs stage_key for each event (free text — the
 *  table has no stage_key check, migration 0010). */
export const WHATSAPP_UPDATE_STAGE_KEYS: Record<WhatsAppUpdateEvent, string> = {
  stage_moved: "whatsapp_stage_moved",
  deadline_soon: "whatsapp_deadline_soon",
  deadline_overdue: "whatsapp_deadline_overdue",
  document_missing: "whatsapp_document_missing",
  appointment_reminder: "whatsapp_appointment_reminder",
  payment_received: "whatsapp_payment_received",
};

/** Meta WhatsApp template language codes. 'ht' (Kreyòl) is NOT
 *  verified against Meta's template-language list — if Meta
 *  rejects it, the send fails honestly and falls back to SMS.
 *  Everything else maps to a standard Meta code. */
export const META_TEMPLATE_LANGUAGES: Record<LanguageCode, string> = {
  en: "en_US",
  es: "es_ES",
  ht: "ht",
  fr: "fr",
  pt: "pt_BR",
  zh: "zh_CN",
  ar: "ar",
};

export interface WhatsAppUpdateVars {
  /** First name only is rendered — the dispatcher takes firstNameOf(). */
  name?: string;
  /** Form label, e.g. "I-130" or "Family Adjustment Bundle". */
  service?: string;
  /** Plain label for the new stage, e.g. "Filed with USCIS". */
  stageLabel?: string;
  /** YYYY-MM-DD. */
  dueDate?: string;
  /** What the deadline is, in plain words (no IDs). */
  deadlineDetail?: string;
  /** Number of documents still missing. */
  missingCount?: number;
  /** YYYY-MM-DD. */
  appointmentDate?: string;
  /** Where / what the appointment is (no IDs). */
  appointmentDetail?: string;
  /** Amount already formatted with $, e.g. "$25.00". */
  amount?: string;
  /** ALREADY masked receipt, e.g. "EAC••••••3402" — never a full
   *  receipt number. The dispatcher rejects a full 13-char receipt
   *  here (use maskReceiptNumber first). */
  receiptLast4?: string;
}

export interface WhatsAppUpdateTemplate {
  /** Short text — WhatsApp body (single {{1}} template parameter)
   *  and the SMS text. */
  text: string;
}

/** Email subject for the email fallback, per language (the body is
 *  the same rendered text + footer). */
export const WHATSAPP_UPDATE_EMAIL_SUBJECTS: Record<LanguageCode, string> = {
  en: "Update on your {{service}} case — Immigration with NIPTEI",
  es: "Novedad sobre su caso de {{service}} — Immigration with NIPTEI",
  ht: "Mizajou sou ka {{service}} ou a — Immigration with NIPTEI",
  fr: "Mise à jour de votre dossier {{service}} — Immigration with NIPTEI",
  pt: "Atualização do seu caso {{service}} — Immigration with NIPTEI",
  zh: "您的 {{service}} 案件有新动态 — Immigration with NIPTEI",
  ar: "تحديث بشأن قضية {{service}} الخاصة بك — Immigration with NIPTEI",
};

/** "Receipt: EAC••••••3402." in each language (the receipt line is
 *  part of the stage_moved template, so it must match the message
 *  language, not default to English). */
export const RECEIPT_LINE: Record<LanguageCode, string> = {
  en: " Receipt: {{receiptLast4}}.",
  es: " Recibo: {{receiptLast4}}.",
  ht: " Resi: {{receiptLast4}}.",
  fr: " Reçu : {{receiptLast4}}.",
  pt: " Recibo: {{receiptLast4}}.",
  zh: " 收据：{{receiptLast4}}。",
  ar: " الإيصال: {{receiptLast4}}.",
};

function t(text: string): WhatsAppUpdateTemplate {
  return { text };
}

export const WHATSAPP_UPDATE_TEMPLATES: Record<
  LanguageCode,
  Record<WhatsAppUpdateEvent, WhatsAppUpdateTemplate>
> = {
  en: {
    stage_moved: t(
      "Hello {{name}}, your {{service}} case moved — {{stageLabel}}.{{receiptLine}} See what changed in your portal: {{portalUrl}} Questions? Write to nipteiapp@gmail.com or text (772) 971-6129."
    ),
    deadline_soon: t(
      "Hello {{name}}, a deadline for your {{service}} case is coming up on {{dueDate}} — {{deadlineDetail}}. Please check your portal: {{portalUrl}} Questions? (772) 971-6129."
    ),
    deadline_overdue: t(
      "Hello {{name}}, a deadline for your {{service}} case passed on {{dueDate}} — {{deadlineDetail}}. Please check your portal now: {{portalUrl}} Questions? (772) 971-6129."
    ),
    document_missing: t(
      "Hello {{name}}, we still need {{missingCount}} document(s) for your {{service}} case. Please upload them in your portal: {{portalUrl}} Questions? (772) 971-6129."
    ),
    appointment_reminder: t(
      "Hello {{name}}, reminder: your {{service}} appointment is on {{appointmentDate}}. {{appointmentDetail}} Questions? (772) 971-6129."
    ),
    payment_received: t(
      "Hello {{name}}, we received your payment of {{amount}} for {{service}}. Thank you. Your receipt is in your portal: {{portalUrl}} Questions? (772) 971-6129."
    ),
  },
  es: {
    stage_moved: t(
      "Hola {{name}}, su caso de {{service}} avanzó — {{stageLabel}}.{{receiptLine}} Vea qué cambió en su portal: {{portalUrl}} ¿Preguntas? Escriba a nipteiapp@gmail.com o envíe un mensaje al (772) 971-6129."
    ),
    deadline_soon: t(
      "Hola {{name}}, una fecha límite de su caso de {{service}} se acerca el {{dueDate}} — {{deadlineDetail}}. Por favor revise su portal: {{portalUrl}} ¿Preguntas? (772) 971-6129."
    ),
    deadline_overdue: t(
      "Hola {{name}}, una fecha límite de su caso de {{service}} pasó el {{dueDate}} — {{deadlineDetail}}. Por favor revise su portal ahora: {{portalUrl}} ¿Preguntas? (772) 971-6129."
    ),
    document_missing: t(
      "Hola {{name}}, todavía necesitamos {{missingCount}} documento(s) para su caso de {{service}}. Por favor súbalos en su portal: {{portalUrl}} ¿Preguntas? (772) 971-6129."
    ),
    appointment_reminder: t(
      "Hola {{name}}, recordatorio: su cita de {{service}} es el {{appointmentDate}}. {{appointmentDetail}} ¿Preguntas? (772) 971-6129."
    ),
    payment_received: t(
      "Hola {{name}}, recibimos su pago de {{amount}} por {{service}}. Gracias. Su recibo está en su portal: {{portalUrl}} ¿Preguntas? (772) 971-6129."
    ),
  },
  ht: {
    stage_moved: t(
      "Bonjou {{name}}, ka {{service}} ou a avanse — {{stageLabel}}.{{receiptLine}} Gade sa ki chanje nan pòtay ou a: {{portalUrl}} Kesyon? Ekri nipteiapp@gmail.com oswa voye mesaj nan (772) 971-6129."
    ),
    deadline_soon: t(
      "Bonjou {{name}}, yon dat limit pou ka {{service}} ou a ap vini {{dueDate}} — {{deadlineDetail}}. Tanpri gade pòtay ou a: {{portalUrl}} Kesyon? (772) 971-6129."
    ),
    deadline_overdue: t(
      "Bonjou {{name}}, yon dat limit pou ka {{service}} ou a te pase {{dueDate}} — {{deadlineDetail}}. Tanpri gade pòtay ou a kounye a: {{portalUrl}} Kesyon? (772) 971-6129."
    ),
    document_missing: t(
      "Bonjou {{name}}, nou bezwen {{missingCount}} dokiman toujou pou ka {{service}} ou a. Tanpri mete yo nan pòtay ou a: {{portalUrl}} Kesyon? (772) 971-6129."
    ),
    appointment_reminder: t(
      "Bonjou {{name}}, rapèl: randevou {{service}} ou a se {{appointmentDate}}. {{appointmentDetail}} Kesyon? (772) 971-6129."
    ),
    payment_received: t(
      "Bonjou {{name}}, nou resevwa peman {{amount}} ou a pou {{service}}. Mèsi. Resi ou a nan pòtay ou a: {{portalUrl}} Kesyon? (772) 971-6129."
    ),
  },
  fr: {
    stage_moved: t(
      "Bonjour {{name}}, votre dossier {{service}} a avancé — {{stageLabel}}.{{receiptLine}} Voyez ce qui a changé dans votre portail : {{portalUrl}} Questions ? Écrivez à nipteiapp@gmail.com ou envoyez un message au (772) 971-6129."
    ),
    deadline_soon: t(
      "Bonjour {{name}}, une échéance de votre dossier {{service}} approche, le {{dueDate}} — {{deadlineDetail}}. Veuillez vérifier votre portail : {{portalUrl}} Questions ? (772) 971-6129."
    ),
    deadline_overdue: t(
      "Bonjour {{name}}, une échéance de votre dossier {{service}} est passée le {{dueDate}} — {{deadlineDetail}}. Veuillez vérifier votre portail maintenant : {{portalUrl}} Questions ? (772) 971-6129."
    ),
    document_missing: t(
      "Bonjour {{name}}, il nous manque encore {{missingCount}} document(s) pour votre dossier {{service}}. Veuillez les téléverser dans votre portail : {{portalUrl}} Questions ? (772) 971-6129."
    ),
    appointment_reminder: t(
      "Bonjour {{name}}, rappel : votre rendez-vous {{service}} est le {{appointmentDate}}. {{appointmentDetail}} Questions ? (772) 971-6129."
    ),
    payment_received: t(
      "Bonjour {{name}}, nous avons reçu votre paiement de {{amount}} pour {{service}}. Merci. Votre reçu est dans votre portail : {{portalUrl}} Questions ? (772) 971-6129."
    ),
  },
  pt: {
    stage_moved: t(
      "Olá {{name}}, seu caso {{service}} avançou — {{stageLabel}}.{{receiptLine}} Veja o que mudou no seu portal: {{portalUrl}} Dúvidas? Escreva para nipteiapp@gmail.com ou envie mensagem para (772) 971-6129."
    ),
    deadline_soon: t(
      "Olá {{name}}, um prazo do seu caso {{service}} está chegando, em {{dueDate}} — {{deadlineDetail}}. Por favor, verifique seu portal: {{portalUrl}} Dúvidas? (772) 971-6129."
    ),
    deadline_overdue: t(
      "Olá {{name}}, um prazo do seu caso {{service}} passou em {{dueDate}} — {{deadlineDetail}}. Por favor, verifique seu portal agora: {{portalUrl}} Dúvidas? (772) 971-6129."
    ),
    document_missing: t(
      "Olá {{name}}, ainda precisamos de {{missingCount}} documento(s) para o seu caso {{service}}. Por favor, envie-os no seu portal: {{portalUrl}} Dúvidas? (772) 971-6129."
    ),
    appointment_reminder: t(
      "Olá {{name}}, lembrete: seu compromisso {{service}} é em {{appointmentDate}}. {{appointmentDetail}} Dúvidas? (772) 971-6129."
    ),
    payment_received: t(
      "Olá {{name}}, recebemos seu pagamento de {{amount}} por {{service}}. Obrigado. Seu recibo está no seu portal: {{portalUrl}} Dúvidas? (772) 971-6129."
    ),
  },
  zh: {
    stage_moved: t(
      "您好 {{name}}，您的 {{service}} 案件有进展 — {{stageLabel}}。{{receiptLine}} 请在您的门户查看变化：{{portalUrl}} 有问题？请写信至 nipteiapp@gmail.com 或发短信至 (772) 971-6129。"
    ),
    deadline_soon: t(
      "您好 {{name}}，您的 {{service}} 案件有一个截止日期即将到来，{{dueDate}} — {{deadlineDetail}}。请查看您的门户：{{portalUrl}} 有问题？(772) 971-6129。"
    ),
    deadline_overdue: t(
      "您好 {{name}}，您的 {{service}} 案件有一个截止日期已过，{{dueDate}} — {{deadlineDetail}}。请立即查看您的门户：{{portalUrl}} 有问题？(772) 971-6129。"
    ),
    document_missing: t(
      "您好 {{name}}，您的 {{service}} 案件还缺少 {{missingCount}} 份文件。请在您的门户上传：{{portalUrl}} 有问题？(772) 971-6129。"
    ),
    appointment_reminder: t(
      "您好 {{name}}，提醒：您的 {{service}} 预约在 {{appointmentDate}}。{{appointmentDetail}} 有问题？(772) 971-6129。"
    ),
    payment_received: t(
      "您好 {{name}}，我们已收到您为 {{service}} 支付的 {{amount}}。谢谢。您的收据在您的门户中：{{portalUrl}} 有问题？(772) 971-6129。"
    ),
  },
  ar: {
    stage_moved: t(
      "مرحبًا {{name}}، تقدّمت قضية {{service}} الخاصة بك — {{stageLabel}}.{{receiptLine}} اطّلع على ما تغيّر في بوابتك: {{portalUrl}} أسئلة؟ راسلنا على nipteiapp@gmail.com أو أرسل رسالة نصية إلى (772) 971-6129."
    ),
    deadline_soon: t(
      "مرحبًا {{name}}، يقترب موعد نهائي لقضية {{service}} الخاصة بك في {{dueDate}} — {{deadlineDetail}}. يرجى مراجعة بوابتك: {{portalUrl}} أسئلة؟ (772) 971-6129."
    ),
    deadline_overdue: t(
      "مرحبًا {{name}}، انقضى موعد نهائي لقضية {{service}} الخاصة بك في {{dueDate}} — {{deadlineDetail}}. يرجى مراجعة بوابتك الآن: {{portalUrl}} أسئلة؟ (772) 971-6129."
    ),
    document_missing: t(
      "مرحبًا {{name}}، ما زلنا نحتاج إلى {{missingCount}} من المستندات لقضية {{service}} الخاصة بك. يرجى تحميلها في بوابتك: {{portalUrl}} أسئلة؟ (772) 971-6129."
    ),
    appointment_reminder: t(
      "مرحبًا {{name}}، تذكير: موعد {{service}} الخاص بك في {{appointmentDate}}. {{appointmentDetail}} أسئلة؟ (772) 971-6129."
    ),
    payment_received: t(
      "مرحبًا {{name}}، استلمنا دفعتك البالغة {{amount}} مقابل {{service}}. شكرًا لك. إيصالك موجود في بوابتك: {{portalUrl}} أسئلة؟ (772) 971-6129."
    ),
  },
};

/** Render one template. Unknown placeholders are left in place so a
 *  caller can see the gap — renderWhatsAppUpdateText (below) rejects
 *  any rendered text that still holds {{…}}. */
export function renderWhatsAppUpdateText(
  event: WhatsAppUpdateEvent,
  language: LanguageCode,
  vars: WhatsAppUpdateVars
): string {
  const lang: LanguageCode = (LANGUAGES as readonly { code: string }[]).some(
    (l) => l.code === language
  )
    ? language
    : "en";
  const template = WHATSAPP_UPDATE_TEMPLATES[lang][event];
  const name = firstNameOf(vars.name ?? "") || "there";
  const receiptLine = vars.receiptLast4
    ? RECEIPT_LINE[lang].replace("{{receiptLast4}}", vars.receiptLast4)
    : "";
  const replacements: Record<string, string> = {
    name,
    service: vars.service ?? "your case",
    stageLabel: vars.stageLabel ?? "",
    dueDate: vars.dueDate ?? "",
    deadlineDetail: vars.deadlineDetail ?? "",
    missingCount:
      typeof vars.missingCount === "number" ? String(vars.missingCount) : "",
    appointmentDate: vars.appointmentDate ?? "",
    appointmentDetail: vars.appointmentDetail ?? "",
    amount: vars.amount ?? "",
    receiptLast4: vars.receiptLast4 ?? "",
    receiptLine,
    portalUrl: PORTAL_URL,
  };
  let out = template.text;
  for (const [key, value] of Object.entries(replacements)) {
    out = out.split(`{{${key}}}`).join(value);
  }
  return out.replace(/\s{2,}/g, " ").replace(/\s+([.,])/g, "$1").trim();
}

/** Mask a USCIS receipt number: EAC9999103402 -> EAC••••••3402.
 *  Anything that is not a 13-char receipt returns null — never
 *  guess a mask for an unknown shape. */
export function maskReceiptNumber(receipt: string | null | undefined): string | null {
  if (!receipt) return null;
  const clean = receipt.trim().toUpperCase();
  if (!/^[A-Z]{3}\d{10}$/.test(clean)) return null;
  return `${clean.slice(0, 3)}••••••${clean.slice(-4)}`;
}

/** Mask a phone for logs: +17729716129 -> ***-***-6129. */
export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 4 ? `***-***-${digits.slice(-4)}` : "***";
}

// ---------------------------------------------------------------------------
// Consent (migration 0048)
// ---------------------------------------------------------------------------

export interface WhatsAppConsent {
  id: string;
  accountId: string;
  caseId: string;
  phoneE164: string;
  language: LanguageCode;
  status: "active" | "revoked";
  source: string;
  consentedAt: string;
  revokedAt: string | null;
}

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const asRow = (data: unknown): Row | null =>
  data && typeof data === "object" && !Array.isArray(data)
    ? (data as Row)
    : null;

function consentFromRow(row: Row): WhatsAppConsent {
  const lang = str(row.language);
  const language: LanguageCode = (LANGUAGES as readonly { code: string }[]).some(
    (l) => l.code === lang
  )
    ? (lang as LanguageCode)
    : "en";
  return {
    id: str(row.id),
    accountId: str(row.account_id),
    caseId: str(row.case_id),
    phoneE164: str(row.phone_e164),
    language,
    status: row.status === "revoked" ? "revoked" : "active",
    source: str(row.source) || "client_portal",
    consentedAt: str(row.consented_at),
    revokedAt: typeof row.revoked_at === "string" ? row.revoked_at : null,
  };
}

/** The ACTIVE consent for (account, case), or null. A revoked row
 *  does not count — revoking stops WhatsApp immediately. */
export async function getWhatsAppConsent(
  admin: SupabaseClient,
  accountId: string,
  caseId: string
): Promise<WhatsAppConsent | null> {
  const { data, error } = await admin
    .from("whatsapp_update_consents")
    .select("id, account_id, case_id, phone_e164, language, status, source, consented_at, revoked_at")
    .eq("account_id", accountId)
    .eq("case_id", caseId)
    .eq("status", "active")
    .maybeSingle();
  if (error || !data) return null;
  const row = asRow(data);
  return row ? consentFromRow(row) : null;
}

export type ConsentSource = "client_portal" | "preparer" | "intake" | "admin";

/**
 * Opt a client in or out for one case. Opt-in records the phone
 * (E.164) + language + time; opt-out flips the row to revoked with
 * revoked_at. Returns the stored row, or an error when the phone
 * is unusable. The caller must already have verified the account
 * owns the case — this helper only writes.
 */
export async function setWhatsAppConsent(
  admin: SupabaseClient,
  args: {
    accountId: string;
    caseId: string;
    phone: string;
    language: LanguageCode;
    optedIn: boolean;
    source: ConsentSource;
  }
): Promise<{ ok: true; consent: WhatsAppConsent } | { ok: false; error: string }> {
  const phoneE164 = normalizeE164(args.phone);
  if (!phoneE164) {
    return {
      ok: false,
      error:
        "No usable WhatsApp number — give a phone number we can text (US 10 digits, or + and country code). Nothing was saved.",
    };
  }
  const now = new Date().toISOString();
  if (args.optedIn) {
    const { data, error } = await admin
      .from("whatsapp_update_consents")
      .upsert(
        {
          account_id: args.accountId,
          case_id: args.caseId,
          phone_e164: phoneE164,
          language: args.language,
          status: "active",
          source: args.source,
          consented_at: now,
          revoked_at: null,
        },
        { onConflict: "account_id,case_id" }
      )
      .select("id, account_id, case_id, phone_e164, language, status, source, consented_at, revoked_at")
      .single();
    if (error || !data) {
      return {
        ok: false,
        error: `WhatsApp updates could not be turned on: ${error?.message ?? "the consent row was not saved."}`,
      };
    }
    const row = asRow(data);
    if (!row) return { ok: false, error: "WhatsApp updates could not be turned on — the consent row was not saved." };
    return { ok: true, consent: consentFromRow(row) };
  }
  const { data, error } = await admin
    .from("whatsapp_update_consents")
    .update({ status: "revoked", revoked_at: now })
    .eq("account_id", args.accountId)
    .eq("case_id", args.caseId)
    .eq("status", "active")
    .select("id, account_id, case_id, phone_e164, language, status, source, consented_at, revoked_at")
    .maybeSingle();
  if (error) {
    return {
      ok: false,
      error: `WhatsApp updates could not be turned off: ${error.message}`,
    };
  }
  const row = asRow(data);
  if (!row) {
    // No active row existed — already off. Report the state, not a failure.
    return {
      ok: true,
      consent: {
        id: "",
        accountId: args.accountId,
        caseId: args.caseId,
        phoneE164,
        language: args.language,
        status: "revoked",
        source: args.source,
        consentedAt: "",
        revokedAt: now,
      },
    };
  }
  return { ok: true, consent: consentFromRow(row) };
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

export type WhatsAppDispatchStatus =
  | "sent"
  | "queued"
  | "delivered"
  | "failed"
  | "not_configured"
  | "skipped";

export interface WhatsAppDispatchResult {
  ok: boolean;
  /** Channel that actually carried the update, or null. */
  channel: "whatsapp" | "sms" | "email" | null;
  status: WhatsAppDispatchStatus;
  /** Which channel was tried first, when the result came from a fallback. */
  fallbackFrom?: "whatsapp" | "sms";
  provider?: string;
  providerMessageId?: string;
  /** Plain-English reason — safe to show the provider or the client. */
  reason: string;
  /** True when an identical update already went out today. */
  deduped?: boolean;
  /** True when the client had opted out (no consent / revoked). */
  noConsent?: boolean;
}

export interface DispatchWhatsAppUpdateArgs {
  caseId: string;
  event: WhatsAppUpdateEvent;
  vars?: WhatsAppUpdateVars;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One update per (case, event, channel, calendar day) — a cron
 *  that re-fires, or a provider who clicks twice, never sends the
 *  same update twice in a day. stage_moved is EXEMPT: a stage move
 *  is a real event each time it is saved (the case-status route
 *  fires once per save). */
async function alreadySentToday(
  admin: SupabaseClient,
  caseId: string,
  event: WhatsAppUpdateEvent,
  channel: "whatsapp" | "sms" | "email"
): Promise<boolean> {
  if (event === "stage_moved") return false;
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await admin
    .from("notification_logs")
    .select("id")
    .eq("case_id", caseId)
    .eq("stage_key", WHATSAPP_UPDATE_STAGE_KEYS[event])
    .eq("channel", channel)
    .eq("status", "sent")
    .gte("created_at", `${today}T00:00:00.000Z`)
    .limit(1);
  if (error) return false; // Fail open on a read error — a missed
  // dedupe is better than a dropped update; the log below still records it.
  return Array.isArray(data) && data.length > 0;
}

async function logToNotificationLogs(
  admin: SupabaseClient,
  args: {
    caseId: string;
    clientId: string | null;
    channel: "whatsapp" | "sms" | "email";
    event: WhatsAppUpdateEvent;
    language: LanguageCode;
    status: "sent" | "failed" | "not_configured";
    sentAt: string | null;
  }
): Promise<boolean> {
  try {
    const { error } = await admin.from("notification_logs").insert({
      case_id: args.caseId,
      recipient_account_id: args.clientId,
      channel: args.channel,
      stage_key: WHATSAPP_UPDATE_STAGE_KEYS[args.event],
      language: args.language,
      status: args.status,
      sent_at: args.sentAt,
    });
    return !error;
  } catch {
    return false;
  }
}

/** Skipped attempts cannot go to notification_logs (its CHECK
 *  allows only sent/failed/not_configured), so they fall through
 *  to audit_log — best effort, never throwing. */
async function logSkippedToAuditLog(
  admin: SupabaseClient,
  args: {
    caseId: string;
    clientId: string | null;
    event: WhatsAppUpdateEvent;
    language: LanguageCode;
    reason: string;
  }
): Promise<void> {
  try {
    await admin.from("audit_log").insert({
      actor_id: null,
      actor_role: null,
      action: "whatsapp_update_skipped",
      entity_type: "case",
      entity_id: args.caseId,
      case_id: args.caseId,
      detail: {
        event: args.event,
        channel: "whatsapp",
        language: args.language,
        recipient_account_id: args.clientId,
        reason: args.reason,
      },
    });
  } catch {
    // Best effort only.
  }
}

/**
 * Dispatch one WhatsApp case update (with honest SMS, then email,
 * fallback). Never throws — every failure is a returned result.
 * The caller must already have verified the case exists; this
 * function verifies consent, preference, provider connection and
 * dedupe itself, and logs every outcome.
 */
export async function dispatchWhatsAppCaseUpdate(
  admin: SupabaseClient,
  args: DispatchWhatsAppUpdateArgs
): Promise<WhatsAppDispatchResult> {
  const { caseId, event } = args;
  const vars = args.vars ?? {};
  if (!UUID_RE.test(caseId)) {
    return { ok: false, channel: null, status: "failed", reason: "Case not found." };
  }
  if (!WHATSAPP_UPDATE_EVENTS.includes(event)) {
    return { ok: false, channel: null, status: "failed", reason: `Unknown update event: ${event}.` };
  }
  // Never send or log a sensitive identifier. A full 13-char
  // receipt in receiptLast4 is rejected here — mask it first.
  const varText = Object.values(vars)
    .filter((v) => typeof v === "string")
    .join(" ");
  if (containsSensitiveIdentifier(varText)) {
    return {
      ok: false,
      channel: null,
      status: "failed",
      reason:
        "The update was not sent — it contained a sensitive identifier (A-Number / SSN pattern). Remove it and retry.",
    };
  }
  if (vars.receiptLast4 && !/^[A-Z]{3}•{6}\d{4}$/.test(vars.receiptLast4)) {
    return {
      ok: false,
      channel: null,
      status: "failed",
      reason:
        "The update was not sent — receiptLast4 must already be masked (EAC••••••3402). Mask the receipt first and retry.",
    };
  }

  // ---- Load the case + client. ----
  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id, forms, status")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return { ok: false, channel: null, status: "failed", reason: "Case not found." };
  }
  const caseData = caseRow as Row;
  const clientId = str(caseData.client_id);
  const providerId = str(caseData.assigned_provider_id) || FOUNDER_ACCOUNT_ID;
  const forms = Array.isArray(caseData.forms) ? (caseData.forms as string[]) : [];
  const service = vars.service ?? (forms.length > 0 ? forms.join(", ") : "your case");

  const { data: clientRow, error: clientError } = await admin
    .from("accounts")
    .select("id, full_name, email, phone, preferred_language, notification_preference")
    .eq("id", clientId)
    .maybeSingle();
  if (clientError || !clientRow) {
    return { ok: false, channel: null, status: "failed", reason: "Case not found — the client account could not be loaded." };
  }
  const client = clientRow as Row;
  const clientName = str(client.full_name);
  const clientEmail = str(client.email);
  const clientPhone = str(client.phone);
  const langRaw = str(client.preferred_language);
  const language: LanguageCode = (LANGUAGES as readonly { code: string }[]).some(
    (l) => l.code === langRaw
  )
    ? (langRaw as LanguageCode)
    : "en";
  const preference = str(client.notification_preference);

  // ---- Consent gate (explicit, per case). ----
  const consent = await getWhatsAppConsent(admin, clientId, caseId);
  if (!consent) {
    const reason =
      "WhatsApp updates are off for this case — the client has not opted in. They can turn them on from their case page in the portal. Nothing was sent.";
    await logSkippedToAuditLog(admin, { caseId, clientId, event, language, reason });
    return { ok: false, channel: null, status: "skipped", reason, noConsent: true };
  }
  // ---- Preference gate (text channels only). ----
  if (preference !== "sms" && preference !== "all") {
    const reason = `WhatsApp updates are off — the client chose ${preference || "in-app only"} notifications. Nothing was sent.`;
    await logSkippedToAuditLog(admin, { caseId, clientId, event, language, reason });
    return { ok: false, channel: null, status: "skipped", reason };
  }
  // ---- Phone gate. ----
  const to = normalizeE164(consent.phoneE164) ?? normalizeE164(clientPhone);
  if (!to) {
    const reason =
      "WhatsApp updates could not be sent — no usable phone number is on file for the client. Nothing was sent.";
    await logSkippedToAuditLog(admin, { caseId, clientId, event, language, reason });
    return { ok: false, channel: null, status: "skipped", reason };
  }

  // ---- Render. A leftover {{…}} means a missing variable — fail
  // honestly instead of sending a template with braces in it. ----
  const consentLanguage = consent.language;
  const text = renderWhatsAppUpdateText(event, consentLanguage, {
    ...vars,
    name: clientName,
    service,
  });
  if (text.includes("{{")) {
    return {
      ok: false,
      channel: null,
      status: "failed",
      reason: "The update was not sent — a message variable was missing. Nothing was sent.",
    };
  }
  if (containsSensitiveIdentifier(text)) {
    return {
      ok: false,
      channel: null,
      status: "failed",
      reason: "The update was not sent — the rendered message contained a sensitive identifier. Nothing was sent.",
    };
  }

  const stageKey = WHATSAPP_UPDATE_STAGE_KEYS[event];
  const now = new Date().toISOString();

  // ---- 1. WhatsApp (provider's connected WhatsApp Business). ----
  const wa = await resolveSenderMessagingProvider(admin, providerId, "whatsapp");
  if (wa.ok) {
    if (!wa.creds.templateName) {
      const reason =
        "WhatsApp is connected but has no approved template name set — set one in the WhatsApp connection in the back office, then retry. Falling back to SMS.";
      const smsFallback = await sendSmsFallback(admin, {
        caseId, clientId, event, language: consentLanguage, text, providerId,
      });
      return { ...smsFallback, fallbackFrom: "whatsapp", reason: `${reason} ${smsFallback.reason}` };
    }
    if (await alreadySentToday(admin, caseId, event, "whatsapp")) {
      const reason = "This update already went out on WhatsApp today — not sent twice.";
      await logSkippedToAuditLog(admin, { caseId, clientId, event, language: consentLanguage, reason });
      return { ok: false, channel: "whatsapp", status: "skipped", reason, deduped: true };
    }
    const sent = await sendWhatsappTemplate(
      to,
      wa.creds.templateName,
      META_TEMPLATE_LANGUAGES[consentLanguage],
      [text],
      wa.creds
    );
    if (sent.ok) {
      await logToNotificationLogs(admin, {
        caseId, clientId, channel: "whatsapp", event, language: consentLanguage,
        status: "sent", sentAt: now,
      });
      return {
        ok: true,
        channel: "whatsapp",
        status: sent.status,
        provider: "whatsapp",
        providerMessageId: sent.providerMessageId,
        reason: `WhatsApp update ${sent.status === "queued" ? "accepted by Meta (queued, not delivered yet)" : sent.status}.`,
      };
    }
    // WhatsApp refused — fall back to SMS, honestly labelled.
    const smsFallback = await sendSmsFallback(admin, {
      caseId, clientId, event, language: consentLanguage, text, providerId,
    });
    return {
      ...smsFallback,
      fallbackFrom: "whatsapp",
      reason: `WhatsApp refused the message (${sent.error}). ${smsFallback.reason}`,
    };
  }
  if (wa.code === "msg_encryption_key_missing") {
    const reason =
      "Messaging is not configured — the server encryption key (MSG_ENCRYPTION_KEY) is not set, so stored provider credentials cannot be read. Nothing was sent.";
    await logToNotificationLogs(admin, {
      caseId, clientId, channel: "whatsapp", event, language: consentLanguage,
      status: "not_configured", sentAt: null,
    });
    return { ok: false, channel: null, status: "not_configured", reason };
  }

  // ---- 2. SMS fallback (provider's connected Twilio / SMSGate /
  // TextBee). WhatsApp was not_configured, so SMS is the first
  // channel actually tried — labelled as a fallback. ----
  const smsFallback = await sendSmsFallback(admin, {
    caseId, clientId, event, language: consentLanguage, text, providerId,
  });
  return {
    ...smsFallback,
    fallbackFrom: "whatsapp",
    reason: `WhatsApp is not connected for this case's provider (${wa.error}) ${smsFallback.reason}`,
  };
}

/** SMS attempt (step 2), then SES email (step 3). Shared by the
 *  WhatsApp-refused and WhatsApp-not-configured paths. */
async function sendSmsFallback(
  admin: SupabaseClient,
  args: {
    caseId: string;
    clientId: string;
    event: WhatsAppUpdateEvent;
    language: LanguageCode;
    text: string;
    providerId: string;
  }
): Promise<WhatsAppDispatchResult> {
  const now = new Date().toISOString();
  const sms = await resolveSenderMessagingProvider(admin, args.providerId, "sms");
  if (sms.ok) {
    if (await alreadySentToday(admin, args.caseId, args.event, "sms")) {
      const reason = "This update already went out by SMS today — not sent twice.";
      await logSkippedToAuditLog(admin, {
        caseId: args.caseId, clientId: args.clientId, event: args.event,
        language: args.language, reason,
      });
      return { ok: false, channel: "sms", status: "skipped", reason, deduped: true };
    }
    // The SMS recipient is the consent phone — re-resolved here from
    // the case (the dispatcher already validated it). The text is
    // the same rendered message as WhatsApp.
    const { data: consentRow } = await admin
      .from("whatsapp_update_consents")
      .select("phone_e164")
      .eq("account_id", args.clientId)
      .eq("case_id", args.caseId)
      .eq("status", "active")
      .maybeSingle();
    const phone = normalizeE164(
      (consentRow as Row | null)?.phone_e164 as string | undefined
    );
    if (!phone) {
      return {
        ok: false, channel: null, status: "skipped",
        reason: "SMS fallback could not be sent — no usable phone number is on file. Nothing was sent.",
      };
    }
    const sent = await sendByoMessage(sms.provider, phone, args.text, sms.creds);
    if (sent.ok) {
      await logToNotificationLogs(admin, {
        caseId: args.caseId, clientId: args.clientId, channel: "sms",
        event: args.event, language: args.language, status: "sent", sentAt: now,
      });
      return {
        ok: true,
        channel: "sms",
        status: sent.status,
        provider: sms.provider,
        providerMessageId: sent.providerMessageId,
        reason: `Sent by SMS instead (${sent.provider}) — accepted (queued, not delivered yet).`,
      };
    }
    // SMS refused too — fall through to email.
    const emailFallback = await sendEmailFallback(admin, args);
    return {
      ...emailFallback,
      fallbackFrom: "sms",
      reason: `SMS refused the message (${sent.error}). ${emailFallback.reason}`,
    };
  }

  // ---- 3. Email fallback (platform AWS SES). ----
  const emailFallback = await sendEmailFallback(admin, args);
  return {
    ...emailFallback,
    fallbackFrom: "sms",
    reason: `SMS is not connected for this case's provider (${sms.error}) ${emailFallback.reason}`,
  };
}

async function sendEmailFallback(
  admin: SupabaseClient,
  args: {
    caseId: string;
    clientId: string;
    event: WhatsAppUpdateEvent;
    language: LanguageCode;
    text: string;
    providerId: string;
  }
): Promise<WhatsAppDispatchResult> {
  const now = new Date().toISOString();
  const { data: clientRow } = await admin
    .from("accounts")
    .select("email")
    .eq("id", args.clientId)
    .maybeSingle();
  const email = (clientRow as Row | null)?.email as string | undefined;
  if (!email) {
    await logToNotificationLogs(admin, {
      caseId: args.caseId, clientId: args.clientId, channel: "email",
      event: args.event, language: args.language, status: "not_configured", sentAt: null,
    });
    return {
      ok: false, channel: null, status: "not_configured",
      reason: "Email fallback could not be sent — no email address is on file. Nothing was sent.",
    };
  }
  if (!isEmailConfigured()) {
    await logToNotificationLogs(admin, {
      caseId: args.caseId, clientId: args.clientId, channel: "email",
      event: args.event, language: args.language, status: "not_configured", sentAt: null,
    });
    return {
      ok: false, channel: null, status: "not_configured",
      reason: "Email is not configured — AWS SES is not connected. Nothing was sent.",
    };
  }
  const subject = WHATSAPP_UPDATE_EMAIL_SUBJECTS[args.language].replace(
    "{{service}}",
    "your case"
  );
  const body = `${args.text}\n\nImmigration with NIPTEI — ${PORTAL_URL}\nQuestions? Write to ${CONTACT_EMAIL} or text ${OFFICE_PHONE}.`;
  const result = await sendEmail({ to: email, subject, text: body });
  if (result.ok) {
    await logToNotificationLogs(admin, {
      caseId: args.caseId, clientId: args.clientId, channel: "email",
      event: args.event, language: args.language, status: "sent", sentAt: now,
    });
    return {
      ok: true, channel: "email", status: "sent",
      reason: "Sent by email instead (AWS SES) — WhatsApp and SMS were not available for this case.",
    };
  }
  await logToNotificationLogs(admin, {
    caseId: args.caseId, clientId: args.clientId, channel: "email",
    event: args.event, language: args.language, status: "failed", sentAt: null,
  });
  return { ok: false, channel: "email", status: "failed", reason: `Email failed: ${result.error}` };
}

// ---------------------------------------------------------------------------
// Case-status labels (plain words for the stage_moved message).
// ---------------------------------------------------------------------------

/** Plain label for each cases.status value (migration 0001
 *  case_status enum). Used only as the {{stageLabel}} in the
 *  stage_moved WhatsApp update. */
export const CASE_STATUS_LABELS: Record<string, string> = {
  intake: "Intake",
  documents_pending: "Waiting on documents",
  in_preparation: "In preparation",
  ready_to_sign: "Ready to sign",
  filed: "Filed with USCIS",
  uscis_pending: "Pending with USCIS",
  rfe: "USCIS asked for more evidence (RFE)",
  interview: "Interview scheduled",
  approved: "Approved",
  denied: "Denied",
  closed: "Closed",
};
