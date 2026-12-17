// Lead first response — the instant acknowledgment (Dec 12,
// 2026, Magnet Engine Part B.2).
//
// THE GAP THIS CLOSES: a person who filled in a capture form
// (PageLeadCapture on a form / bundle / news page, a free tool,
// the qualifier) got an on-screen thank-you and then silence —
// the record existed, but nothing answered them until a human
// happened to look. Now the moment a lead is saved, the system
// responds:
//
//   1. IN-PLATFORM RECORD — one audit_log row (action
//      "lead_first_response", entity = the lead) carrying the
//      outcome: channel, status, language. Ids and statuses only
//      — writeAuditLog scrubs PII and money keys by construction.
//   2. EMAIL LEG — the acknowledgment, composed in the lead's
//      own language, rides the platform SES sender (lib/email.ts)
//      exactly as far as it goes today, behind the SAME
//      suppression law as the verdict delivery (commit 4d045111)
//      and the nurture path: the address is checked against the
//      opt-out list (lib/emailOptOut.ts) BEFORE any send.
//
// HONESTY RULES (do not weaken):
//   * Nothing is ever claimed sent that was not. SES
//     unconfigured (the founder's Sitting C — keys / DKIM /
//     sandbox are hers) records "not_configured"; a failed
//     suppression check records "check_failed" and NOTHING sends
//     (fail closed — the suppression law, not a preference); an
//     opted-out address records "suppressed" and nothing sends.
//   * Composed copy exists for the platform's three languages —
//     English, Español, Kreyòl Ayisyen (drafted in-house;
//     native-speaker review pending, the unsubscribeCopy
//     precedent). For any other language there is NO composed
//     copy, and — the nurture module's standing rule — an English
//     email is never machine-sent to a non-English lead as if it
//     were theirs: the leg records "language_pending" and a human
//     follows up. The in-platform record is made either way.
//   * The acknowledgment is TRANSACTIONAL — it answers the
//     enquiry the person just sent (the capture form promises
//     "we will contact you once"). It is not nurture: the nurture
//     sequence (lib/leadNurture.ts) is a separate, opt-in-only
//     track behind its own sending switch.
//   * Delivery never throws and never un-saves the lead — the
//     route saved it first; the outcome rides the response.
//
// SERVER-ONLY: imports lib/email.ts (@aws-sdk/client-ses). No
// client component may import this file. No DOB / A-Number / SSN
// is read, sent, or logged here — the lead form never asks.

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isEmailConfigured as sesIsConfigured,
  sendEmail as sesSendEmail,
  type EmailSendResult,
  type SendEmailArgs,
} from "./email";
import {
  createSupabaseOptOutStore,
  normalizeEmail,
  type OptOutStore,
} from "./emailOptOut";
import { writeAuditLog } from "./auditLog";
import { SITE_URL, UNSUBSCRIBE_URL } from "./seo";
import {
  SERVICE_REQUESTED_LABELS,
  type ServiceRequested,
} from "./lifecycle";

export type LeadFirstResponseStatus =
  | "sent"
  | "failed"
  | "not_configured"
  | "no_address"
  | "suppressed"
  | "check_failed"
  | "language_pending"
  | "skipped_duplicate";

export interface LeadFirstResponseResult {
  status: LeadFirstResponseStatus;
  /** The language the acknowledgment was composed in. */
  language: string;
  detail: string;
  /** True when the audit_log record was written. */
  recorded: boolean;
}

export interface LeadFirstResponseDeps {
  sendEmail: (args: SendEmailArgs) => Promise<EmailSendResult>;
  isEmailConfigured: () => boolean;
  optOutStore: OptOutStore | null;
  record: (input: {
    leadId: string;
    preparerId: string;
    status: LeadFirstResponseStatus;
    language: string;
  }) => Promise<boolean>;
}

const SIGN_OFF: Record<string, string> = {
  en: "Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS. We never guarantee approval, and we will never ask for your USCIS password.",
  es: "Immigration with NIPTEI es un servicio de preparación de documentos, no es un bufete de abogados y no está afiliado a USCIS. Nunca garantizamos una aprobación y nunca le pediremos su contraseña de USCIS.",
  ht: "Immigration with NIPTEI se yon sèvis preparasyon dokiman, li pa yon kabinè avoka, epi li pa afilye ak USCIS. Nou pa janm garanti yon apwobasyon, epi nou pa janm mande w modpas USCIS ou.",
};

const STOP_LINE: Record<string, string> = {
  en: `You are receiving this one message because you sent us an enquiry. To stop follow-up messages, reply STOP or use the unsubscribe link: ${UNSUBSCRIBE_URL}`,
  es: `Usted recibe este mensaje porque nos envió una consulta. Para detener los mensajes de seguimiento, responda STOP o use el enlace para cancelar: ${UNSUBSCRIBE_URL}`,
  ht: `W ap resevwa mesaj sa a paske w te voye yon demann ba nou. Pou w sispann resevwa mesaj swivi, reponn STOP oswa itilize lyen pou dezabòne a: ${UNSUBSCRIBE_URL}`,
};

/** The languages with genuinely composed acknowledgment copy. */
export const FIRST_RESPONSE_LANGUAGES = ["en", "es", "ht"] as const;

export interface LeadAcknowledgment {
  subject: string;
  body: string;
  /** The language the copy is actually written in. */
  language: string;
  /** False when no composed copy exists for the lead's language —
   *  the caller must not send the English text as if translated. */
  composed: boolean;
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}

/** Parse the form code out of a capture source page
 *  ("/forms/I-130" → "I-130"), or null when the page names none. */
export function formCodeFromSourcePage(
  sourcePage: string | null | undefined,
): string | null {
  if (!sourcePage) return null;
  const m = /^\/forms\/([A-Za-z0-9][A-Za-z0-9-]*)/.exec(sourcePage.trim());
  return m ? m[1].toUpperCase() : null;
}

/** Compose the instant acknowledgment in the lead's language.
 *  Pure: no sends, no I/O. */
export function composeLeadAcknowledgment(lead: {
  fullName: string;
  preferredLanguage: string;
  serviceRequested: ServiceRequested;
  formCode: string | null;
  /** True for a homepage updates signup (Dec 17, 2026): the person
   *  asked for immigration news & deadline alerts, not an enquiry —
   *  the welcome says exactly that, promises no schedule, and never
   *  borrows the enquiry copy. */
  updatesSignup?: boolean;
}): LeadAcknowledgment {
  const lang = (FIRST_RESPONSE_LANGUAGES as readonly string[]).includes(
    lead.preferredLanguage,
  )
    ? lead.preferredLanguage
    : "en";
  const composed = lang === lead.preferredLanguage;
  const name = firstName(lead.fullName);
  if (lead.updatesSignup) {
    if (lang === "es") {
      return {
        language: "es",
        composed,
        subject: "Ya está en la lista de novedades — Immigration with NIPTEI",
        body:
          `Hola ${name},\n\n` +
          "Gracias — su correo quedó guardado para recibir noticias de inmigración y avisos de fechas límite de Immigration with NIPTEI. Es gratis. Le escribiremos cuando haya noticias que compartir — sin correo basura y sin un horario prometido.\n\n" +
          `Puede dejar de recibirlos cuando quiera: ${UNSUBSCRIBE_URL}\n\n` +
          `${SIGN_OFF.es}\n\n${STOP_LINE.es}`,
      };
    }
    if (lang === "ht") {
      return {
        language: "ht",
        composed,
        subject: "Ou sou lis nouvèl la — Immigration with NIPTEI",
        body:
          `Bonjou ${name},\n\n` +
          "Mèsi — imèl ou an anrejistre pou w resevwa nouvèl imigrasyon ak avètisman dat limit nan men Immigration with NIPTEI. Li gratis. N ap ekri w lè gen nouvèl pou n pataje — san spam epi san okenn orè pwomèt.\n\n" +
          `Ou ka sispann resevwa yo nenpòt lè: ${UNSUBSCRIBE_URL}\n\n` +
          `${SIGN_OFF.ht}\n\n${STOP_LINE.ht}`,
      };
    }
    return {
      language: "en",
      composed,
      subject: "You're on the updates list — Immigration with NIPTEI",
      body:
        `Hello ${name},\n\n` +
        "Thank you — your email was saved for immigration news and deadline alerts from Immigration with NIPTEI. It is free. We will write when there is news to share — no spam, and no promised schedule.\n\n" +
        `You can stop them at any time: ${UNSUBSCRIBE_URL}\n\n` +
        `${SIGN_OFF.en}\n\n${STOP_LINE.en}`,
    };
  }
  const serviceLabel = SERVICE_REQUESTED_LABELS[lead.serviceRequested];
  const formPath = lead.formCode
    ? `${SITE_URL}/app/forms/${lead.formCode}`
    : null;

  if (lang === "es") {
    return {
      language: "es",
      composed,
      subject: "Recibimos su consulta — Immigration with NIPTEI",
      body:
        `Hola ${name},\n\n` +
        `Gracias — su consulta sobre ${serviceLabel} quedó guardada hoy.` +
        (formPath
          ? ` La página de su formulario — la lista de documentos, nuestra tarifa y la tarifa del gobierno en líneas separadas — está aquí: ${formPath}\n\n`
          : "\n\n") +
        "Qué sigue: una persona le contactará una vez sobre esta consulta. Hablar con una persona es gratis, no se ha presentado nada, y no debe ninguna tarifa por preguntar. " +
        `Si quiere hablar antes, pida la llamada gratuita de 15 minutos en ${SITE_URL}/app/book o llame al (772) 971-6129.\n\n` +
        `${SIGN_OFF.es}\n\n${STOP_LINE.es}`,
    };
  }
  if (lang === "ht") {
    return {
      language: "ht",
      composed,
      subject: "Nou resevwa demann ou an — Immigration with NIPTEI",
      body:
        `Bonjou ${name},\n\n` +
        `Mèsi — demann ou an sou ${serviceLabel} anrejistre jodi a.` +
        (formPath
          ? ` Paj fòm ou a — lis dokiman yo, frè nou an ak frè gouvènman an sou liy separe — isit la: ${formPath}\n\n`
          : "\n\n") +
        "Sa k ap vini apre: yon moun ap kontakte w yon fwa sou demann sa a. Pale ak yon moun gratis, anyen poko depoze, epi ou pa dwe okenn frè paske w mande. " +
        `Si w vle pale pi bonè, mande apèl gratis 15 minit la nan ${SITE_URL}/app/book oswa rele (772) 971-6129.\n\n` +
        `${SIGN_OFF.ht}\n\n${STOP_LINE.ht}`,
    };
  }
  return {
    language: "en",
    composed,
    subject: "We received your enquiry — Immigration with NIPTEI",
    body:
      `Hello ${name},\n\n` +
      `Thank you — your enquiry about ${serviceLabel} was saved today.` +
      (formPath
        ? ` Your form's page — the documents checklist, our fee and the government fee on separate lines — is here: ${formPath}\n\n`
        : "\n\n") +
      "What happens next: a human will contact you once about this enquiry. Talking to a human is free, nothing has been filed, and no fee is due for asking. " +
      `If you want to talk sooner, request the free 15-minute call at ${SITE_URL}/app/book or call (772) 971-6129.\n\n` +
      `${SIGN_OFF.en}\n\n${STOP_LINE.en}`,
  };
}

/**
 * Deliver the instant first response for one freshly saved lead:
 * in-platform audit record + the SES email leg behind the
 * suppression law. Never throws. The caller (POST /api/leads) has
 * ALREADY saved the lead — this function only responds, to exactly
 * the lead it is handed.
 */
export async function deliverLeadFirstResponse(
  admin: SupabaseClient,
  lead: {
    leadId: string;
    preparerId: string;
    fullName: string;
    email: string | null;
    preferredLanguage: string;
    serviceRequested: ServiceRequested;
    formCode: string | null;
    /** Homepage updates signup — selects the updates welcome copy
     *  in composeLeadAcknowledgment. Suppression law is identical. */
    updatesSignup?: boolean;
  },
  deps?: Partial<LeadFirstResponseDeps>,
): Promise<LeadFirstResponseResult> {
  const full: LeadFirstResponseDeps = {
    sendEmail: deps?.sendEmail ?? sesSendEmail,
    isEmailConfigured: deps?.isEmailConfigured ?? sesIsConfigured,
    optOutStore:
      deps?.optOutStore !== undefined
        ? deps.optOutStore
        : createSupabaseOptOutStore(admin),
    record:
      deps?.record ??
      ((input) =>
        writeAuditLog(admin, {
          actorId: input.preparerId,
          action: "lead_first_response",
          entityType: "preparer_leads",
          entityId: input.leadId,
          detail: { channel: "email", status: input.status, language: input.language },
        })),
  };

  const ack = composeLeadAcknowledgment(lead);
  let status: LeadFirstResponseStatus;
  let detail: string;

  const email = normalizeEmail(lead.email);
  if (email === null) {
    status = "no_address";
    detail =
      "No email leg — the lead left no usable email address. The in-platform record is the response of record; a human follows up by phone.";
  } else if (!ack.composed) {
    status = "language_pending";
    detail = `No composed acknowledgment exists in "${lead.preferredLanguage}" yet, and an English email is never sent as if it were translated — a human follows up in their language. The in-platform record is made.`;
  } else {
    // Suppression BEFORE any send (the opt-out law): opted out →
    // suppressed; the check itself failing → check_failed, and
    // nothing sends (fail closed).
    let optedOut = false;
    let checkFailed = false;
    if (full.optOutStore === null) {
      checkFailed = true;
    } else {
      const lookup = await full.optOutStore.lookup([email]);
      if (!lookup.ok) checkFailed = true;
      else optedOut = lookup.optedOut.has(email);
    }
    if (checkFailed) {
      status = "check_failed";
      detail =
        "Not sent — the opt-out check could not run, so suppression cannot be proven (fail closed). The in-platform record is made; the email leg waits until the check passes.";
    } else if (optedOut) {
      status = "suppressed";
      detail =
        "Not sent — this address is on the opt-out list. The opt-out is stronger than the enquiry; the in-platform record notes the suppression and a human decides any phone follow-up.";
    } else if (!full.isEmailConfigured()) {
      status = "not_configured";
      detail =
        "Not sent — email is not switched on yet (the platform email sender is not connected). The in-platform record is made; nothing is queued or pretended.";
    } else {
      const result = await full.sendEmail({
        to: email,
        subject: ack.subject,
        text: ack.body,
      });
      if (result.ok) {
        status = "sent";
        detail = "Acknowledgment email sent via AWS SES in the lead's language.";
      } else {
        status = "failed";
        detail = result.error;
      }
    }
  }

  let recorded = false;
  try {
    recorded = await full.record({
      leadId: lead.leadId,
      preparerId: lead.preparerId,
      status,
      language: ack.language,
    });
  } catch {
    recorded = false;
  }

  return { status, language: ack.language, detail, recorded };
}
