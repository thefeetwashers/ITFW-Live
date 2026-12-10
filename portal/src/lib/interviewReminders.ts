// Interview reminders (Addendum 2, item F — Dec 10, 2026).
//
// GENERATION ONLY — this module builds a reminder schedule and the
// message payloads for it. It sends nothing: no email, no SMS, no
// WhatsApp. A caller (a future cron / sender, wired separately and
// only when a real provider is connected) decides whether and how
// to deliver them, and must report the provider's real status.
//
// Schedule: 7 days before, 2 days before, and the morning of the
// interview (client-local morning, 08:00 by default). No reminder is
// ever scheduled at or after the appointment time.
//
// Languages: en / es / ht only — the platform's reminder languages
// (see overdueReminders.ts). ES/HT copy is agent-drafted, as elsewhere
// in the portal; native-speaker review remains open. Any other
// language code falls back to English and says so via `language`.
//
// Every payload carries the education line verbatim:
//   "Practice in your portal can help you feel ready — no one can
//    promise an outcome."
// Practice is preparation, never a promise — and when practice (or an
// intake answer) surfaces a legal-problem signal, the route is the
// attorney / DOJ door, not more coaching: see shouldReferToAttorney.

export type InterviewType = "uscis-interview" | "nvc-interview" | "citizenship";
export type InterviewReminderLanguage = "en" | "es" | "ht";

export interface InterviewAppointment {
  /** ISO date/time of the interview, e.g. "2026-04-15T14:30:00". */
  dateTime: string;
  /** Where the client must go, as written on their notice. */
  location: string;
  type: InterviewType;
}

export interface InterviewReminder {
  /** Which schedule point this is. */
  kind: "seven_days_before" | "two_days_before" | "morning_of";
  /** When this reminder should be sent (ISO string). Always
   *  strictly before the appointment. */
  sendAt: string;
  language: InterviewReminderLanguage;
  subject: string;
  body: string;
  /** The what-to-bring items, verbatim as supplied. */
  bringList: string[];
}

/** The education line carried by every reminder, in English. The
 *  ES/HT payloads carry its translations below. */
export const PRACTICE_EDUCATION_LINE =
  "Practice in your portal can help you feel ready — no one can promise an outcome.";

export const PRACTICE_EDUCATION_LINE_ES =
  "Practicar en su portal puede ayudarle a sentirse listo — nadie puede prometer un resultado.";

export const PRACTICE_EDUCATION_LINE_HT =
  "Pratike nan pòtay ou a ka ede w santi w pare — pèsonn pa ka pwomèt yon rezilta.";

/** Standing note for Interview School practice surfaces: practice
 *  prepares the client; it never coaches around a legal problem. */
export const PRACTICE_REFERRAL_NOTE =
  "Practice prepares you for the interview — it is not legal advice and it cannot fix a legal problem. If any of these apply to you — a criminal history, a prior denial, time in the United States without status, a fraud concern, or a deportation/removal order — stop and talk to a licensed immigration attorney or a DOJ-accredited representative before your interview. Do not try to practice your way around it.";

/** Legal-problem signal keys. When practice / intake surfaces any of
 *  these, the client is routed to the attorney / DOJ door instead of
 *  being coached further. */
export const LEGAL_PROBLEM_SIGNALS = [
  "criminal_history",
  "prior_denial",
  "unlawful_presence",
  "fraud_concern",
  "deportation_order",
] as const;

export type LegalProblemSignal = (typeof LEGAL_PROBLEM_SIGNALS)[number];

export function isLegalProblemSignal(value: unknown): value is LegalProblemSignal {
  return (
    typeof value === "string" &&
    (LEGAL_PROBLEM_SIGNALS as readonly string[]).includes(value)
  );
}

/** True when any supplied signal is a known legal-problem signal —
 *  route to a licensed attorney / DOJ-accredited representative
 *  instead of coaching. Unknown strings are ignored (they are not
 *  evidence of a legal problem), non-array input is false. */
export function shouldReferToAttorney(signals: readonly string[] | null | undefined): boolean {
  if (!Array.isArray(signals)) return false;
  return signals.some(isLegalProblemSignal);
}

export function interviewReminderLanguage(
  preferred: string | null | undefined
): InterviewReminderLanguage {
  if (preferred === "es" || preferred === "ht") return preferred;
  return "en";
}

const TYPE_LABEL: Record<InterviewType, Record<InterviewReminderLanguage, string>> = {
  "uscis-interview": {
    en: "USCIS interview",
    es: "entrevista de USCIS",
    ht: "entrevyou USCIS",
  },
  "nvc-interview": {
    en: "NVC / consular interview",
    es: "entrevista del NVC / consular",
    ht: "entrevyou NVC / konsilè",
  },
  citizenship: {
    en: "citizenship (naturalization) interview",
    es: "entrevista de ciudadanía (naturalización)",
    ht: "entrevyou sitwayènte (natiralizasyon)",
  },
};

function formatWhen(iso: string, lang: InterviewReminderLanguage): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const locale = lang === "es" ? "es-US" : lang === "ht" ? "fr-HT" : "en-US";
  return d.toLocaleString(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function buildPayload(args: {
  kind: InterviewReminder["kind"];
  lang: InterviewReminderLanguage;
  appointment: InterviewAppointment;
  bringList: string[];
}): { subject: string; body: string } {
  const { lang, appointment, bringList } = args;
  const when = formatWhen(appointment.dateTime, lang);
  const typeLabel = TYPE_LABEL[appointment.type][lang];
  const bring = bringList.map((item) => `- ${item}`).join("\n");

  if (lang === "es") {
    const lead =
      args.kind === "seven_days_before"
        ? "Su entrevista es en 7 días."
        : args.kind === "two_days_before"
          ? "Su entrevista es en 2 días."
          : "Su entrevista es HOY.";
    return {
      subject: `Recordatorio: su ${typeLabel} — ${when}`,
      body: [
        lead,
        ``,
        `Fecha y hora: ${when}`,
        `Lugar: ${appointment.location}`,
        ``,
        `Qué traer:`,
        bring,
        ``,
        PRACTICE_EDUCATION_LINE_ES,
      ].join("\n"),
    };
  }
  if (lang === "ht") {
    const lead =
      args.kind === "seven_days_before"
        ? "Entrevyou ou a se nan 7 jou."
        : args.kind === "two_days_before"
          ? "Entrevyou ou a se nan 2 jou."
          : "Entrevyou ou a se JODI A.";
    return {
      subject: `Rapèl: ${typeLabel} ou a — ${when}`,
      body: [
        lead,
        ``,
        `Dat ak lè: ${when}`,
        `Kote: ${appointment.location}`,
        ``,
        `Sa pou w pote:`,
        bring,
        ``,
        PRACTICE_EDUCATION_LINE_HT,
      ].join("\n"),
    };
  }
  const lead =
    args.kind === "seven_days_before"
      ? "Your interview is in 7 days."
      : args.kind === "two_days_before"
        ? "Your interview is in 2 days."
        : "Your interview is TODAY.";
  return {
    subject: `Reminder: your ${typeLabel} — ${when}`,
    body: [
      lead,
      ``,
      `Date and time: ${when}`,
      `Location: ${appointment.location}`,
      ``,
      `What to bring:`,
      bring,
      ``,
      PRACTICE_EDUCATION_LINE,
    ].join("\n"),
  };
}

/**
 * Build the 3-point reminder schedule for an interview.
 *
 * `morningHourLocal` is the client-local morning hour for the
 * morning-of reminder (default 8). Times are computed in the
 * runtime's local timezone from the appointment's local date —
 * callers that know the client's timezone should construct
 * `dateTime` with that offset. Any point that would fall at or
 * after the appointment (e.g. an 07:00 interview with an 08:00
 * morning reminder) is dropped, never moved after the fact.
 */
export function buildInterviewReminderSchedule(args: {
  appointment: InterviewAppointment;
  language?: string | null;
  bringList: string[];
  morningHourLocal?: number;
}): InterviewReminder[] {
  const lang = interviewReminderLanguage(args.language);
  const appt = new Date(args.appointment.dateTime);
  if (Number.isNaN(appt.getTime())) return [];
  const morningHour = args.morningHourLocal ?? 8;

  const atTimeOfDay = (base: Date, daysBefore: number, useApptTime: boolean): Date => {
    const d = new Date(base.getTime());
    d.setDate(d.getDate() - daysBefore);
    if (!useApptTime) d.setHours(morningHour, 0, 0, 0);
    return d;
  };

  const points: { kind: InterviewReminder["kind"]; at: Date }[] = [
    { kind: "seven_days_before", at: atTimeOfDay(appt, 7, true) },
    { kind: "two_days_before", at: atTimeOfDay(appt, 2, true) },
    { kind: "morning_of", at: atTimeOfDay(appt, 0, false) },
  ];

  return points
    .filter((p) => p.at.getTime() < appt.getTime())
    .map((p) => {
      const payload = buildPayload({
        kind: p.kind,
        lang,
        appointment: args.appointment,
        bringList: args.bringList,
      });
      return {
        kind: p.kind,
        sendAt: p.at.toISOString(),
        language: lang,
        subject: payload.subject,
        body: payload.body,
        bringList: [...args.bringList],
      };
    });
}
