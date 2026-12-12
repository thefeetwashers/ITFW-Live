// Lead nurture drafts — OPTED-IN leads only (Dec 11, 2026,
// "Nothing Missing" pass, Phase B.4).
//
// WHAT THIS IS: the draft sequence for a lead who TICKED the
// nurture opt-in box on a capture form. It builds DRAFTS only —
// nothing here sends anything. Sending stays behind the platform's
// existing approval/send mechanics, exactly as the founder's line
// requires: build the machine, the drafts, and the triggers; do
// not blast anything.
//
// WHAT THIS IS NOT (designed boundary, stated plainly):
//   * No scraped or bought-list cold email is built, ever. A lead
//     exists only because that person filled in a form themselves.
//   * No email is drafted for a lead who did not opt in.
//   * No purchased leads, no sends to people who never asked.
//   Reason: deliverability (cold lists destroy a sender domain),
//   CAN-SPAM (commercial mail needs consent-grade sourcing and a
//   working opt-out), and the platform's own trust promise —
//   "no fake, only real."
//
// CONTENT RULES: every draft is value first and truthful — the
// lead's own form checklist first, then (ONLY when a built-in news
// item actually matches their form) the news that affects their
// form, then the free 15-minute call. Prices named are locked
// prices only. The news email is OMITTED when no built-in news
// item matches — a sequence never invents a "news" email.
// Language honesty: drafts are written in English; when the lead's
// language is not English the draft carries a sendNote saying the
// send must be translated by a human first — an English email is
// never machine-sent to a non-English lead as if it were theirs.
import { BUILT_IN_NEWS, type NewsItem } from "./immigrationNews";
import { SITE_URL, UNSUBSCRIBE_URL } from "./seo";
import { SERVICE_REQUESTED_LABELS, type ServiceRequested } from "./lifecycle";

export const NURTURE_BOUNDARY =
  "Nurture emails are drafted ONLY for leads who ticked the opt-in box on a capture form. " +
  "No scraped lists, no bought lists, no purchased leads, no email to anyone who never asked. " +
  "Every draft carries an unsubscribe line, and sending stays behind the platform's approval mechanics — this module drafts, it never sends. " +
  "Suppression (Dec 12, 2026): any address on the platform's opt-out list (email_opt_outs, migration 0063) is suppressed BEFORE drafting — an opted-out lead gets no drafts. The drafting path is buildSuppressedLeadNurtureSequence in lib/emailOptOut.ts; if the opt-out check itself fails, drafting fails closed and builds nothing.";

export const NURTURE_UNSUBSCRIBE_LINE =
  "You are getting this because you asked us to keep you updated. To stop, reply STOP or use the unsubscribe link: " +
  UNSUBSCRIBE_URL;

export interface NurtureLead {
  fullName: string;
  preferredLanguage: string;
  serviceRequested: ServiceRequested;
  /** The exact form the lead was looking at, when known (e.g. "I-130"). */
  formCode: string | null;
  /** True only when the lead ticked the nurture opt-in box. */
  nurtureOptIn: boolean;
  /** The lead's email address, when known. The suppression wrapper
   *  (buildSuppressedLeadNurtureSequence) checks it against the
   *  opt-out list before drafting. */
  email?: string | null;
  /** True when the address is on the opt-out list. An opted-out
   *  lead gets NO drafts, even with the opt-in box ticked — the
   *  opt-out is later and stronger than the opt-in. */
  optedOut?: boolean;
}

export interface NurtureEmailDraft {
  /** 1-based position in the sequence. */
  step: number;
  kind: "checklist" | "news" | "free_call";
  subject: string;
  body: string;
  /** Human step required before sending, when one exists. */
  sendNote: string | null;
}

export interface NurtureSequence {
  optedIn: boolean;
  /** Empty when the lead did not opt in — no draft is ever built. */
  emails: NurtureEmailDraft[];
  /** True when suppression emptied the sequence: the address is on
   *  the opt-out list, or the opt-out check failed (fail closed). */
  suppressed: boolean;
  suppressionReason: "opted_out" | "check_failed" | null;
  boundary: string;
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? "";
}

function languageNote(lead: NurtureLead): string | null {
  if (lead.preferredLanguage === "en") return null;
  return (
    `This lead asked for language "${lead.preferredLanguage}". Translate this draft with a human ` +
    "before sending — do not send the English draft as if it were in their language."
  );
}

const SIGN_OFF =
  "Immigration with NIPTEI is a document-preparation service, not a law firm, and is not affiliated with USCIS. " +
  "We never guarantee approval, and we will never ask for your USCIS password.";

/** Build the draft sequence for one lead. Pure: no sends, no I/O.
 *  Suppression is applied HERE as well as in the async wrapper:
 *  a lead flagged optedOut gets no drafts, whatever the opt-in
 *  says. Callers with a database use the suppression wrapper in
 *  lib/emailOptOut.ts (buildSuppressedLeadNurtureSequence), which
 *  sets the flag from the real opt-out list and fails closed when
 *  the check cannot run. */
export function buildLeadNurtureSequence(lead: NurtureLead): NurtureSequence {
  if (lead.optedOut) {
    return {
      optedIn: lead.nurtureOptIn,
      emails: [],
      suppressed: true,
      suppressionReason: "opted_out",
      boundary: NURTURE_BOUNDARY,
    };
  }
  if (!lead.nurtureOptIn) {
    return {
      optedIn: false,
      emails: [],
      suppressed: false,
      suppressionReason: null,
      boundary: NURTURE_BOUNDARY,
    };
  }
  const name = firstName(lead.fullName);
  const serviceLabel = SERVICE_REQUESTED_LABELS[lead.serviceRequested];
  const formPath = lead.formCode ? `${SITE_URL}/app/forms/${lead.formCode}` : null;
  const emails: NurtureEmailDraft[] = [];

  emails.push({
    step: 1,
    kind: "checklist",
    subject: lead.formCode
      ? `Your Form ${lead.formCode} checklist — start here`
      : `Your ${serviceLabel} checklist — start here`,
    body:
      `Hello ${name},\n\n` +
      (lead.formCode
        ? `You asked about Form ${lead.formCode}. Your documents-needed checklist is here: ${formPath}\n` +
          "The first items are free on that page, and our preparation fee and the government fee are always on separate lines.\n\n"
        : `You asked about ${serviceLabel}. Tell us the exact form and we will send its documents-needed checklist — or open the form pages here: ${SITE_URL}/app/forms\n\n`) +
      "Nothing has been filed and no fee is due for asking.\n\n" +
      `${SIGN_OFF}\n\n${NURTURE_UNSUBSCRIBE_LINE}`,
    sendNote: languageNote(lead),
  });

  const matchingNews: NewsItem[] = lead.formCode
    ? BUILT_IN_NEWS.filter((n) => n.forms.includes(lead.formCode as string))
    : [];
  if (matchingNews.length > 0) {
    const item = matchingNews[0];
    emails.push({
      step: emails.length + 1,
      kind: "news",
      subject: `News that may affect Form ${lead.formCode}: ${item.title}`,
      body:
        `Hello ${name},\n\n` +
        `${item.title} (${item.date}) — ${item.summary}\n` +
        `Source: ${item.sourceLabel} (${item.sourceUrl}).\n\n` +
        "A news item is a flag to read, not a decision about your case. If it worries you, book the free 15-minute call below and a human will talk it through.\n\n" +
        `${SIGN_OFF}\n\n${NURTURE_UNSUBSCRIBE_LINE}`,
      sendNote: languageNote(lead),
    });
  }

  emails.push({
    step: emails.length + 1,
    kind: "free_call",
    subject: "Your free 15-minute call — no fee, no obligation",
    body:
      `Hello ${name},\n\n` +
      "Talking to a human is free here. The 15-minute choosing call is free and is never a gate: " +
      `request one at ${SITE_URL}/app/book or call (772) 971-6129.\n` +
      "If you later want a human's work — a document Review is $150 per form, Prepared With You is $250 per form — " +
      `every price is published here: ${SITE_URL}/app/pricing. Government fees are always separate.\n\n` +
      `${SIGN_OFF}\n\n${NURTURE_UNSUBSCRIBE_LINE}`,
    sendNote: languageNote(lead),
  });

  return {
    optedIn: true,
    emails,
    suppressed: false,
    suppressionReason: null,
    boundary: NURTURE_BOUNDARY,
  };
}
