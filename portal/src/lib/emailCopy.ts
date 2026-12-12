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

// ---------------------------------------------------------------------------
// 30-day free trial emails (Dec 4, 2026, founder approved). Sent only
// from the Stripe webhook (trial started / ended / payment failed /
// cancelled) and the daily trial-reminders cron (day 21 + day 28).
// The card notice below is the founder-approved exact wording, in
// every email that mentions the trial. ES / HT copy is agent-drafted
// in plain language and needs a native-speaker review before it is
// treated as final (same standing caveat as the rest of this file).
// No DOB, A-Number, SSN or passport number anywhere, ever. No money
// amounts in subjects. No card number anywhere — last-4 only, and
// only in the body, only when Stripe supplied it.
// ---------------------------------------------------------------------------

export interface TrialEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  planLabel: string;
  amountCents: number;
  trialEndsAt: string;
  dashboardUrl: string;
  cardLast4: string | null;
}

/** The exact card notice, in all three written languages. */
const TRIAL_CARD_NOTICE: Record<EmailLang, string> = {
  en: "Your card is saved now. You pay nothing for 30 days. If you do not cancel before day 30, your card is charged automatically.",
  es: "Su tarjeta está guardada. No paga nada por 30 días. Si no cancela antes del día 30, su tarjeta se cobrará automáticamente.",
  ht: "Kat ou an sove kounye a. Ou pa peye anyen pou 30 jou. Si ou pa anile anvan jou 30 la, kat ou ap chaje otomatikman.",
};

/** Trial started — sent once, when the webhook records a NEW trial
 *  subscription (never on a replayed event). */
export function buildTrialStartedEmail(input: TrialEmailInput): {
  subject: string;
  text: string;
} {
  const body: Record<EmailLang, string[]> = {
    en: [
      `Your 30-day free trial of ${input.planLabel} has started.`,
      TRIAL_CARD_NOTICE.en,
      `Your trial ends on ${input.trialEndsAt}. On that day your card will be charged ${formatUsdCents(input.amountCents)} per month unless you cancel before then.`,
      `See your trial, days remaining, and the cancel button on your dashboard: ${input.dashboardUrl}`,
      "Cancel anytime during the trial and you will not be charged. Your account is not deleted — if you cancel, your public listing shows only your name, role, languages and service area until you subscribe again.",
      "Your directory listing activates once verification is approved — a trial alone never lists an unverified professional.",
    ],
    es: [
      `Su prueba gratuita de 30 días de ${input.planLabel} ha comenzado.`,
      TRIAL_CARD_NOTICE.es,
      `Su prueba termina el ${input.trialEndsAt}. Ese día se cobrarán ${formatUsdCents(input.amountCents)} por mes a su tarjeta, a menos que cancele antes.`,
      `Vea su prueba, los días restantes y el botón para cancelar en su panel: ${input.dashboardUrl}`,
      "Cancele en cualquier momento durante la prueba y no se le cobrará. Su cuenta no se elimina — si cancela, su listado público mostrará solo su nombre, rol, idiomas y área de servicio hasta que se suscriba de nuevo.",
      "Su listado en el directorio se activa cuando se apruebe su verificación — una prueba por sí sola nunca publica a un profesional sin verificar.",
    ],
    ht: [
      `Ese gratis 30 jou ou pou ${input.planLabel} la te komanse.`,
      TRIAL_CARD_NOTICE.ht,
      `Ese ou a fini ${input.trialEndsAt}. Jou sa a, kat ou ap chaje ${formatUsdCents(input.amountCents)} pa mwa sof si ou anile anvan.`,
      `Gade ese ou, jou ki rete yo, ak bouton pou anile a sou tablodbò ou: ${input.dashboardUrl}`,
      "Anile nenpòt lè pandan ese a epi ou p ap chaje. Kont ou pa efase — si ou anile, lis piblik ou ap montre sèlman non ou, wòl ou, lang ou pale ak zòn sèvis ou jiskaske ou abòne ankò.",
      "Lis ou nan anyè a aktive lè verifikasyon ou apwouve — yon ese pou kont li pa janm pibliye yon pwofesyonèl ki pa verifye.",
    ],
  };
  return {
    subject: "Your 30-day free trial has started — Immigration with NIPTEI",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}

export interface TrialReminderEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  /** Honest days left: 9 (day 21), 2 (day 28), or 3 (webhook safety net). */
  daysLeft: number;
  planLabel: string;
  amountCents: number;
  trialEndsAt: string;
  dashboardUrl: string;
}

/** Trial reminder — day 21 (9 days left) and day 28 (2 days left),
 *  exact founder-approved sentence. */
export function buildTrialReminderEmail(input: TrialReminderEmailInput): {
  subject: string;
  text: string;
} {
  const reminder: Record<EmailLang, string> = {
    en: `Your free trial ends in ${input.daysLeft} day${input.daysLeft === 1 ? "" : "s"}. Cancel anytime before then and you will not be charged.`,
    es: `Su prueba gratuita termina en ${input.daysLeft} día${input.daysLeft === 1 ? "" : "s"}. Cancele en cualquier momento antes y no se le cobrará.`,
    ht: `Ese gratis ou a fini nan ${input.daysLeft} jou. Anile nenpòt lè anvan epi ou p ap chaje.`,
  };
  const body: Record<EmailLang, string[]> = {
    en: [
      reminder.en,
      `Your trial of ${input.planLabel} ends on ${input.trialEndsAt}. If you do not cancel, your card will be charged ${formatUsdCents(input.amountCents)} per month starting then.`,
      `See your trial and the cancel button on your dashboard: ${input.dashboardUrl}`,
      "If you already cancelled, please ignore this message — you will not be charged.",
    ],
    es: [
      reminder.es,
      `Su prueba de ${input.planLabel} termina el ${input.trialEndsAt}. Si no cancela, se cobrarán ${formatUsdCents(input.amountCents)} por mes a su tarjeta a partir de ese día.`,
      `Vea su prueba y el botón para cancelar en su panel: ${input.dashboardUrl}`,
      "Si ya canceló, ignore este mensaje — no se le cobrará.",
    ],
    ht: [
      reminder.ht,
      `Ese ou pou ${input.planLabel} la fini ${input.trialEndsAt}. Si ou pa anile, kat ou ap chaje ${formatUsdCents(input.amountCents)} pa mwa apati jou sa a.`,
      `Gade ese ou ak bouton pou anile a sou tablodbò ou: ${input.dashboardUrl}`,
      "Si ou te deja anile, inyore mesaj sa a — ou p ap chaje.",
    ],
  };
  return {
    subject: "Your free trial is ending soon — Immigration with NIPTEI",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}

export interface TrialEndedEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  planLabel: string;
  amountCents: number;
  dashboardUrl: string;
  cardLast4: string | null;
}

/** Trial ended and the first payment succeeded — the subscription is
 *  now active. Sent from the webhook on the first post-trial
 *  invoice.paid, once. */
export function buildTrialEndedChargedEmail(input: TrialEndedEmailInput): {
  subject: string;
  text: string;
} {
  const body: Record<EmailLang, string[]> = {
    en: [
      `Your 30-day free trial of ${input.planLabel} has ended, and your subscription is now active.`,
      `Your card${input.cardLast4 ? ` ending in ${input.cardLast4}` : ""} was charged ${formatUsdCents(input.amountCents)} for the first month.`,
      `Your Back Office and full directory listing are active. See your subscription on your dashboard: ${input.dashboardUrl}`,
      "To cancel, use the cancel button on your dashboard — you keep access until the end of the month you paid for.",
    ],
    es: [
      `Su prueba gratuita de 30 días de ${input.planLabel} ha terminado y su suscripción ya está activa.`,
      `A su tarjeta${input.cardLast4 ? ` terminada en ${input.cardLast4}` : ""} se le cobraron ${formatUsdCents(input.amountCents)} por el primer mes.`,
      `Su Back Office y su listado completo en el directorio están activos. Vea su suscripción en su panel: ${input.dashboardUrl}`,
      "Para cancelar, use el botón para cancelar en su panel — conserva el acceso hasta el final del mes que pagó.",
    ],
    ht: [
      `Ese gratis 30 jou ou pou ${input.planLabel} la fini, epi abònman ou aktif kounye a.`,
      `Kat ou${input.cardLast4 ? ` ki fini ak ${input.cardLast4}` : ""} te chaje ${formatUsdCents(input.amountCents)} pou premye mwa a.`,
      `Back Office ou ak lis konplè ou nan anyè a aktif. Gade abònman ou sou tablodbò ou: ${input.dashboardUrl}`,
      "Pou anile, sèvi ak bouton pou anile a sou tablodbò ou — ou kenbe aksè ou jiskaske mwa ou te peye a fini.",
    ],
  };
  return {
    subject: "Your trial ended — your subscription is now active",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}

/** Trial cancelled by the professional — no charge, free listing.
 *  Sent once from the cancel route (and from the webhook when a
 *  subscription.delete arrives for a trial). */
export function buildTrialCancelledEmail(input: TrialEmailInput): {
  subject: string;
  text: string;
} {
  const body: Record<EmailLang, string[]> = {
    en: [
      `You cancelled your 30-day free trial of ${input.planLabel}. You will not be charged.`,
      "Your account is not deleted. Your public listing now shows only your name, role, languages and service area (with your verified badge, if you are verified) — no new paying clients, no case acceptance, no messaging, no booking, no invoicing, and no Back Office until you subscribe again.",
      `Subscribe again from your dashboard whenever you are ready: ${input.dashboardUrl}`,
    ],
    es: [
      `Canceló su prueba gratuita de 30 días de ${input.planLabel}. No se le cobrará.`,
      "Su cuenta no se elimina. Su listado público ahora muestra solo su nombre, rol, idiomas y área de servicio (con su insignia de verificación, si está verificado) — sin nuevos clientes de pago, sin aceptación de casos, sin mensajes, sin reservas, sin facturación y sin Back Office hasta que se suscriba de nuevo.",
      `Suscríbase de nuevo desde su panel cuando esté listo: ${input.dashboardUrl}`,
    ],
    ht: [
      `Ou te anile ese gratis 30 jou ou pou ${input.planLabel} la. Ou p ap chaje.`,
      "Kont ou pa efase. Lis piblik ou kounye a montre sèlman non ou, wòl ou, lang ou pale ak zòn sèvis ou (ak badj verifikasyon ou, si ou verifye) — pa gen nouvo kliyan peye, pa gen akseptasyon ka, pa gen mesaj, pa gen rezervasyon, pa gen fakti, epi pa gen Back Office jiskaske ou abòne ankò.",
      `Abòne ankò depi tablodbò ou lè ou pare: ${input.dashboardUrl}`,
    ],
  };
  return {
    subject: "Your free trial is cancelled — you will not be charged",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}

export interface AbandonedCheckoutEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  /** The session's OWN line items (description + amount), read back
   *  from the Stripe Checkout Session — never invented, never
   *  re-priced. */
  items: { label: string; amountCents: number }[];
  /** The session's own amount_total, in cents. */
  totalCents: number;
  /** Live resume link (the session's own Stripe URL) when the
   *  session is still open; null when it has expired — the body
   *  then points at the portal instead of a dead link. */
  resumeUrl: string | null;
  portalUrl: string;
  /** The one real unsubscribe URL (lib/seo.ts UNSUBSCRIBE_URL). */
  unsubscribeUrl: string;
}

/** The ONE abandoned-checkout follow-up (Dec 12, 2026 — Expert
 *  Additions #3). Sent exactly once per started-but-unpaid Stripe
 *  Checkout Session, by lib/abandonedCheckout.ts. Copy rules, by
 *  founder law: no pressure, no fake discount, no fake urgency —
 *  the cart is simply still there when the person is ready. The
 *  items and total are the session's own, inserted verbatim in
 *  every language. The subject carries no money (house rule). */
export function buildAbandonedCheckoutEmail(
  input: AbandonedCheckoutEmailInput
): { subject: string; text: string } {
  const itemLines = input.items.map(
    (item) => `- ${item.label} — ${formatUsdCents(item.amountCents)}`
  );
  const totalLine: Record<EmailLang, string> = {
    en: `Total: ${formatUsdCents(input.totalCents)}`,
    es: `Total: ${formatUsdCents(input.totalCents)}`,
    ht: `Total: ${formatUsdCents(input.totalCents)}`,
  };
  const resumeLine: Record<EmailLang, string> = input.resumeUrl
    ? {
        en: `You can finish it here, whenever you are ready: ${input.resumeUrl}`,
        es: `Puede terminarlo aquí, cuando esté listo: ${input.resumeUrl}`,
        ht: `Ou ka fini li isit la, lè w pare: ${input.resumeUrl}`,
      }
    : {
        en: `That checkout link has closed, but you can start again any time from your portal: ${input.portalUrl}`,
        es: `Ese enlace de pago ya cerró, pero puede empezar de nuevo en cualquier momento desde su portal: ${input.portalUrl}`,
        ht: `Lyen peman sa a fèmen deja, men ou ka rekòmanse nenpòt lè nan pòtal ou a: ${input.portalUrl}`,
      };
  const body: Record<EmailLang, string[]> = {
    en: [
      "You started a checkout with us and did not finish it. Nothing was charged.",
      "Here is what was in it:",
      ...itemLines,
      totalLine.en,
      resumeLine.en,
      "No rush — your cart is still here when you're ready.",
      "Questions? Book a free 15-minute call with us: (772) 971-6129.",
      `Don't want emails like this? Unsubscribe here: ${input.unsubscribeUrl}`,
    ],
    es: [
      "Usted empezó un pago con nosotros y no lo terminó. No se hizo ningún cargo.",
      "Esto es lo que incluía:",
      ...itemLines,
      totalLine.es,
      resumeLine.es,
      "Sin prisa — su carrito sigue aquí cuando usted esté listo.",
      "¿Preguntas? Reserve una llamada gratuita de 15 minutos con nosotros: (772) 971-6129.",
      `¿No quiere correos como este? Cancele la suscripción aquí: ${input.unsubscribeUrl}`,
    ],
    ht: [
      "Ou te kòmanse yon peman avèk nou epi ou pa t fini li. Nou pa chaje anyen.",
      "Men sa ki te ladan li:",
      ...itemLines,
      totalLine.ht,
      resumeLine.ht,
      "Pa prese — panyen ou toujou la lè w pare.",
      "Kesyon? Pran yon apèl gratis 15 minit avèk nou: (772) 971-6129.",
      `Ou pa vle imèl konsa? Dezabòne isit la: ${input.unsubscribeUrl}`,
    ],
  };
  return {
    subject: "Your checkout is still here when you're ready",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}

export interface TrialPaymentFailedEmailInput {
  firstName: string;
  lang: EmailLang;
  pendingNote: string | null;
  planLabel: string;
  amountCents: number;
  dashboardUrl: string;
}

/** The card could not be charged at the end of the trial — Stripe
 *  retries, and the account drops to the free listing. Sent once
 *  from the webhook on invoice.payment_failed for a trial
 *  subscription. */
export function buildTrialPaymentFailedEmail(
  input: TrialPaymentFailedEmailInput
): { subject: string; text: string } {
  const body: Record<EmailLang, string[]> = {
    en: [
      `We could not charge your card for ${input.planLabel} (${formatUsdCents(input.amountCents)} per month) at the end of your free trial.`,
      "Stripe will try again. Until a payment succeeds, your public listing shows only your name, role, languages and service area — no new paying clients, no case acceptance, no messaging, no booking, no invoicing, and no Back Office.",
      `Update your card on your dashboard to keep your subscription: ${input.dashboardUrl}`,
      "Your account is not deleted.",
    ],
    es: [
      `No pudimos cobrar su tarjeta por ${input.planLabel} (${formatUsdCents(input.amountCents)} por mes) al final de su prueba gratuita.`,
      "Stripe lo intentará de nuevo. Hasta que un pago tenga éxito, su listado público mostrará solo su nombre, rol, idiomas y área de servicio — sin nuevos clientes de pago, sin aceptación de casos, sin mensajes, sin reservas, sin facturación y sin Back Office.",
      `Actualice su tarjeta en su panel para mantener su suscripción: ${input.dashboardUrl}`,
      "Su cuenta no se elimina.",
    ],
    ht: [
      `Nou pa t kapab chaje kat ou pou ${input.planLabel} (${formatUsdCents(input.amountCents)} pa mwa) nan fen ese gratis ou a.`,
      "Stripe ap eseye ankò. Jiskaske yon peman reyisi, lis piblik ou ap montre sèlman non ou, wòl ou, lang ou pale ak zòn sèvis ou — pa gen nouvo kliyan peye, pa gen akseptasyon ka, pa gen mesaj, pa gen rezervasyon, pa gen fakti, epi pa gen Back Office.",
      `Mete kat ou ajou sou tablodbò ou pou kenbe abònman ou: ${input.dashboardUrl}`,
      "Kont ou pa efase.",
    ],
  };
  return {
    subject: "Your card could not be charged — update it to keep your subscription",
    text: emailBody(
      input.lang,
      input.firstName,
      body[input.lang].filter((l) => l !== ""),
      input.pendingNote
    ),
  };
}
