// Shared platform email copy (Dec 4, 2026, prof-missing-pieces build —
// email-consistency audit §6: one shared copy module first, so the
// invoice (M1) and paid-confirmation (M2) emails match the scanner
// email the founder loves instead of each sender inventing its own).
//
// Scanner standard, copied here, not reinvented:
//   - Plain text, "Hi {first name},"
//   - No DOB, A-Number, SSN or passport number anywhere, ever.
//   - No money amounts in subjects (amounts live in the body only).
//   - Ends with the non-attorney line + "Immigration with NIPTEI —
//     (772) 971-6129".
//   - Sent through AWS SES (src/lib/email.ts) only. SMS/WhatsApp are
//     BYO only — never Twilio as the platform sender.
//
// Languages: EN / ES / HT are written out here. FR / PT / ZH / AR
// fall back to the English body plus TRANSLATION_PENDING_NOTE (the
// lockedTranslations pattern — never claim a translation exists when
// it does not). ES / HT copy below is agent-drafted in plain language
// and needs a native-speaker review before it is treated as final
// (same standing caveat as the qualifier / homepage / checker
// translations). Numbers, dates and prices are never altered by
// translation — they are inserted verbatim in every language.
import { TRANSLATION_PENDING_NOTE } from "./lockedTranslations";

export type EmailLang = "en" | "es" | "ht";

export const EMAIL_LANGS: EmailLang[] = ["en", "es", "ht"];

/**
 * Pick the email language from a stored preferred_language value.
 * es/ht use their own copy; every other code gets the English body
 * plus the pending-translation note (fr/pt/zh/ar are best-effort).
 */
export function emailLang(raw: unknown): {
  lang: EmailLang;
  pendingNote: string | null;
} {
  if (raw === "es") return { lang: "es", pendingNote: null };
  if (raw === "ht") return { lang: "ht", pendingNote: null };
  if (raw === "fr" || raw === "pt" || raw === "zh" || raw === "ar") {
    return { lang: "en", pendingNote: TRANSLATION_PENDING_NOTE };
  }
  return { lang: "en", pendingNote: null };
}

export function formatUsdCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

const GREETING: Record<EmailLang, string> = {
  en: "Hi",
  es: "Hola",
  ht: "Bonjou",
};

const FOOTER: Record<EmailLang, string[]> = {
  en: [
    "",
    "We are document preparers, not attorneys, and we do not give legal advice.",
    "Immigration with NIPTEI — (772) 971-6129",
  ],
  es: [
    "",
    "Somos preparadores de documentos, no abogados, y no damos consejos legales.",
    "Immigration with NIPTEI — (772) 971-6129",
  ],
  ht: [
    "",
    "Nou se preparatè dokiman, nou pa avoka, epi nou pa bay konsèy legal.",
    "Immigration with NIPTEI — (772) 971-6129",
  ],
};

function emailBody(
  lang: EmailLang,
  firstName: string,
  lines: string[],
  pendingNote: string | null
): string {
  const out: string[] = [`${GREETING[lang]} ${firstName},`, ""];
  out.push(...lines);
  out.push(...FOOTER[lang]);
  if (pendingNote) out.push("", pendingNote);
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// M1 — invoice + payment-link email (Dec 4, 2026). Sent when an invoice is
// sent to the client. The payment link is included only when a real
// Stripe Checkout Session was created for THIS invoice; otherwise the
// body says honestly to ask the office for a payment link.
// ---------------------------------------------------------------------------
export interface InvoiceEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  officeName: string;
  description: string;
  formCode: string | null;
  serviceFeeCents: number;
  uscisFeeCents: number;
  dueDate: string | null;
  paymentUrl: string | null;
}

export function buildInvoiceEmail(input: InvoiceEmailInput): {
  subject: string;
  text: string;
} {
  const totalCents = input.serviceFeeCents + input.uscisFeeCents;
  const body: Record<EmailLang, string[]> = {
    en: [
      `Your invoice from ${input.officeName}: ${input.description}`,
      input.formCode ? `Form: ${input.formCode}` : "",
      `Service fee: ${formatUsdCents(input.serviceFeeCents)}`,
      `USCIS government fee: ${formatUsdCents(input.uscisFeeCents)}`,
      `Total due: ${formatUsdCents(totalCents)}`,
      input.dueDate ? `Due: ${input.dueDate}` : "",
      input.paymentUrl
        ? `Pay this invoice securely: ${input.paymentUrl}`
        : "To pay, ask the office for a payment link — no payment link was created with this email.",
      "If you miss a payment, 50% is added to the total amount.",
      "Our service fee is non-refundable.",
      "Government (USCIS) fees are separate — they are paid to USCIS, not to us, and are not included in the service fee above.",
      "",
      "If you need legal advice, an attorney or a DOJ-accredited representative can help — ask the office and we will point you to one.",
    ],
    es: [
      `Su factura de ${input.officeName}: ${input.description}`,
      input.formCode ? `Formulario: ${input.formCode}` : "",
      `Tarifa de servicio: ${formatUsdCents(input.serviceFeeCents)}`,
      `Tarifa del gobierno (USCIS): ${formatUsdCents(input.uscisFeeCents)}`,
      `Total a pagar: ${formatUsdCents(totalCents)}`,
      input.dueDate ? `Fecha límite: ${input.dueDate}` : "",
      input.paymentUrl
        ? `Pague esta factura de forma segura: ${input.paymentUrl}`
        : "Para pagar, pida a la oficina un enlace de pago — no se creó un enlace con este correo.",
      "Si no realiza un pago, se agrega el 50% al monto total.",
      "Nuestra tarifa de servicio no es reembolsable.",
      "Las tarifas del gobierno (USCIS) son aparte — se pagan a USCIS, no a nosotros, y no están incluidas en la tarifa de servicio.",
      "",
      "Si necesita consejo legal, un abogado o un representante acreditado por el DOJ puede ayudarle — pregunte en la oficina y le indicaremos uno.",
    ],
    ht: [
      `Fakti ou soti nan ${input.officeName}: ${input.description}`,
      input.formCode ? `Fòm: ${input.formCode}` : "",
      `Frè sèvis: ${formatUsdCents(input.serviceFeeCents)}`,
      `Frè gouvènman (USCIS): ${formatUsdCents(input.uscisFeeCents)}`,
      `Total pou peye: ${formatUsdCents(totalCents)}`,
      input.dueDate ? `Dat limit: ${input.dueDate}` : "",
      input.paymentUrl
        ? `Peye fakti sa a an sekirite: ${input.paymentUrl}`
        : "Pou peye, mande biwo a yon lyen peman — okenn lyen pa t kreye ak imèl sa a.",
      "Si ou rate yon peman, yo ajoute 50% sou montan total la.",
      "Frè sèvis nou an pa rembousab.",
      "Frè gouvènman (USCIS) yo apa — yo peye bay USCIS, pa bay nou, epi yo pa enkli nan frè sèvis la.",
      "",
      "Si ou bezwen konsèy legal, yon avoka oswa yon reprezantan DOJ akredite ka ede ou — mande biwo a epi n ap montre ou youn.",
    ],
  };
  return {
    subject: "Your invoice — Immigration with NIPTEI",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}

// ---------------------------------------------------------------------------
// M2 — paid confirmation email (Dec 4, 2026). Sent from the webhook only
// after the invoice is marked paid (never before payment). The bundle
// list itself goes out separately through the paid-only bundle-selection
// email (src/lib/bundleSelectionEmail.ts), which enforces paid-only +
// idempotency itself — this email never lists forms that were not paid.
// ---------------------------------------------------------------------------
export interface InvoicePaidEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  description: string;
  formCode: string | null;
  amountPaidCents: number;
  dashboardUrl: string;
}

export function buildInvoicePaidEmail(input: InvoicePaidEmailInput): {
  subject: string;
  text: string;
} {
  const body: Record<EmailLang, string[]> = {
    en: [
      `We received your payment for: ${input.description}`,
      input.formCode ? `Form: ${input.formCode}` : "",
      `Amount paid: ${formatUsdCents(input.amountPaidCents)}`,
      "Thank you — your payment is recorded on your case.",
      `See your case and what happens next: ${input.dashboardUrl}`,
      "Our service fee is non-refundable.",
      "Government (USCIS) fees are separate — they are paid to USCIS, not to us.",
    ],
    es: [
      `Recibimos su pago por: ${input.description}`,
      input.formCode ? `Formulario: ${input.formCode}` : "",
      `Monto pagado: ${formatUsdCents(input.amountPaidCents)}`,
      "Gracias — su pago quedó registrado en su caso.",
      `Vea su caso y los próximos pasos: ${input.dashboardUrl}`,
      "Nuestra tarifa de servicio no es reembolsable.",
      "Las tarifas del gobierno (USCIS) son aparte — se pagan a USCIS, no a nosotros.",
    ],
    ht: [
      `Nou resevwa peman ou pou: ${input.description}`,
      input.formCode ? `Fòm: ${input.formCode}` : "",
      `Montan ou peye: ${formatUsdCents(input.amountPaidCents)}`,
      "Mèsi — peman ou an anrejistre nan dosye ou.",
      `Gade dosye ou ak sa k ap vini apre: ${input.dashboardUrl}`,
      "Frè sèvis nou an pa rembousab.",
      "Frè gouvènman (USCIS) yo apa — yo peye bay USCIS, pa bay nou.",
    ],
  };
  return {
    subject: "Payment received — Immigration with NIPTEI",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}

// ---------------------------------------------------------------------------
// Booking confirmed email (Dec 4, 2026, calendar build). Sent only when
// a real Google Calendar event was created for the consultation. Never
// sent for a collected request with no event.
// ---------------------------------------------------------------------------
export interface BookingConfirmedEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  professionalName: string;
  startsAtText: string;
  timezone: string;
  modeLabel: string;
  lengthMinutes: 15 | 30;
  meetLink: string | null;
}

export function buildBookingConfirmedEmail(
  input: BookingConfirmedEmailInput
): { subject: string; text: string } {
  const body: Record<EmailLang, string[]> = {
    en: [
      `Your ${input.lengthMinutes}-minute consultation with ${input.professionalName} is booked for ${input.startsAtText} (${input.timezone}).`,
      `How: ${input.modeLabel}.`,
      input.meetLink ? `Video link: ${input.meetLink}` : "",
      "If you need to change the time, call or text the office at (772) 971-6129.",
      "A consultation is not legal advice unless it comes from a licensed attorney.",
    ],
    es: [
      `Su consulta de ${input.lengthMinutes} minutos con ${input.professionalName} está reservada para ${input.startsAtText} (${input.timezone}).`,
      `Modalidad: ${input.modeLabel}.`,
      input.meetLink ? `Enlace de video: ${input.meetLink}` : "",
      "Si necesita cambiar la hora, llame o escriba a la oficina al (772) 971-6129.",
      "Una consulta no es consejo legal a menos que venga de un abogado con licencia.",
    ],
    ht: [
      `Konsiltasyon ${input.lengthMinutes} minit ou ak ${input.professionalName} an rezève pou ${input.startsAtText} (${input.timezone}).`,
      `Kijan: ${input.modeLabel}.`,
      input.meetLink ? `Lyen videyo: ${input.meetLink}` : "",
      "Si ou bezwen chanje lè a, rele oswa voye mesaj bay biwo a nan (772) 971-6129.",
      "Yon konsiltasyon pa yon konsèy legal sof si li soti nan yon avoka ki gen lisans.",
    ],
  };
  return {
    subject: "Your consultation is booked — Immigration with NIPTEI",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}
