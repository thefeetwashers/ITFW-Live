// Missing-Document Autopilot (Dec 10, 2026 — founder spec).
//
// A layer OVER the existing machinery, not a rebuild:
//   * Checklist slots are inbox_items rows (type 'missing_document',
//     status 'missing') — the same rows POST /api/documents/upload
//     links against (inboxItemId) and lib/formChecklists generates.
//   * Review decisions come from lib/documentReview.ts
//     (ReviewDecision, validateRetakeNote, RETAKE_NOTE_LANGUAGES).
//   * Reminder cadence reuses NUDGE_INTERVAL_HOURS (48h) from
//     lib/nudges.ts, the same dedup lib/overdueReminders.ts uses.
//   * Languages are EN / ES / HT only (RetakeNoteLanguage). Any
//     other preferred language falls back to English, exactly like
//     reminderLanguage() in overdueReminders.ts. ES/HT copy below
//     is agent-drafted, same status as the rest of the portal's
//     ES/HT copy (native-speaker review still open).
//   * Read-aloud: messages are only FLAGGED audio-available here
//     (audioAvailable + speechLangTag from lib/readAloud.ts). The
//     UI speaks them with the browser's built-in speech where it
//     supports it; this lib records, stores and sends no audio.
//   * Sending: this lib DECIDES and builds payloads. It never sends.
//     The actual send, when a caller wires it, goes through the
//     existing senders ONLY (see AutopilotSendRoute):
//       - email    -> lib/email.ts sendEmail() (platform AWS SES) —
//                     the same sender /api/documents/resend uses.
//       - sms / whatsapp -> the ASSIGNED PREPARER's own connected
//                     provider via lib/byoMessaging.ts
//                     resolveSenderMessagingProvider() +
//                     sendByoMessage(). A storefront preparer's
//                     clients are messaged from the PREPARER's
//                     connected sender, never a platform shared
//                     account. There is no platform SMS fallback
//                     (byoMessaging.ts says so itself). For the
//                     founder's own cases the assigned provider IS
//                     the founder, whose connection is the platform
//                     sender setup.
//     byoMessaging.ts is server-only (node:crypto), so this lib
//     references those functions by NAME in the send-route
//     descriptor instead of importing them — the lib stays pure
//     and importable from the smoke test and client components.
//
// UPLOAD LINK — TOKEN PIECE IS A FOLLOW-UP, stated plainly:
//   There is NO no-login upload token mechanism in the portal
//   today: POST /api/documents/upload requires a signed-in Bearer
//   caller (client / assigned provider / admin / granted helper).
//   The two token conventions that DO exist are the vault share
//   token (/vault/shared/<token>, document_resends, 7-day expiry,
//   download-only) and the family guest invite (/guest/<token>,
//   family_invites.invite_token — server-generated, stored with
//   expiry + allowed_document_types, migration 0006).
//   buildSlotUploadLink() therefore only FORMATS a link in the
//   guest-invite shape — /guest/upload/<token>?slot=<inboxItemId> —
//   from a token the CALLER supplies. Minting, storing, expiring
//   and redeeming that token (a migration + a public upload route
//   that accepts it and writes through the existing upload
//   validation) is a follow-up build. This lib never invents a
//   token, never treats the link as live, and when no token is
//   supplied the message carries uploadLink: null and the copy
//   points at the client's signed-in portal instead.
//
// HARD RULES (do not weaken):
//   * Consequence copy is kind and truthful: the filing waits.
//     No threats, no invented USCIS consequences, no deadlines
//     USCIS never set — the date is the case's own "matters by"
//     date the preparer set on the slot.
//   * STOP / opt-out is a hard gate in decideAutopilotSend(),
//     checked before any channel or stage logic.
//   * The moment a document arrives (uploaded / checked /
//     approved) reminders stop — encoded in the decision function,
//     not left to callers.
//   * "Opened" is never faked: OPENED_SUPPORTED is false for
//     email, WhatsApp and SMS (a pixel or read receipt is not
//     guaranteed on any of them), and the panel renders "—".
//   * Re-upload after a retake is NEVER a new charge — stated in
//     the review-decision copy in all three languages.
//   * No price appears anywhere in this file except that line.
//   * No DOB / A-Number / SSN / passport number is ever placed in
//     a generated message — messages are built from the document's
//     plain name, the form code and dates only.

import type { ReviewDecision } from "./documentReview";
import { NUDGE_INTERVAL_HOURS, type NotificationPreference } from "./nudges";
import { SPEECH_LANG_TAG } from "./readAloud";

// ---------------------------------------------------------------------------
// Languages, channels, stages, slot status
// ---------------------------------------------------------------------------

/** EN / ES / HT — the platform's reminder languages
 *  (RETAKE_NOTE_LANGUAGES in documentReview.ts). */
export type AutopilotLanguage = "en" | "es" | "ht";

export function autopilotLanguage(
  preferred: string | null | undefined
): AutopilotLanguage {
  if (preferred === "es" || preferred === "ht") return preferred;
  return "en";
}

export type AutopilotChannel = "email" | "whatsapp" | "sms";

/** Escalation ladder: gentle, then firmer as the date nears, then
 *  reminders stop and a human call task replaces them. */
export type AutopilotStage = "gentle" | "firmer" | "call_task";

/** Panel lifecycle for one missing-document slot. "opened" exists
 *  in the type so a future channel that honestly reports opens can
 *  use it — no current channel does (see OPENED_SUPPORTED). */
export type AutopilotSlotStatus =
  | "requested"
  | "sent"
  | "opened"
  | "uploaded"
  | "checked"
  | "approved";

/** True only when the channel GUARANTEES an opened signal. Email
 *  pixels are blocked by many clients and WhatsApp read receipts
 *  can be switched off, so all three are false — the panel shows
 *  "—" for Opened instead of inventing a state. */
export const OPENED_SUPPORTED: Record<AutopilotChannel, boolean> = {
  email: false,
  whatsapp: false,
  sms: false,
};

/** Days left at or under this -> the "firmer" stage. */
export const FIRM_STAGE_MAX_DAYS = 7;
/** Days left at or under this -> reminders STOP, human call task. */
export const CALL_TASK_MAX_DAYS = 2;

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** One missing checklist item (an inbox_items 'missing_document'
 *  row, plus the review-side state the dashboard tracks). */
export interface MissingDocSlot {
  /** inbox_items.id — the slot the upload links against. */
  inboxItemId: string;
  caseId: string;
  /** The document named in plain human terms, e.g. "Birth
   *  certificate" — from the checklist item title
   *  (lib/formChecklists), never a file name or a code. */
  plainName: string;
  /** Form the document belongs to, e.g. "I-485" (optional). */
  formCode?: string;
  /** Optional why-line override, ALREADY in the client's language
   *  (written by the preparer). When absent, a generic truthful
   *  why-line is generated from the plain name + form. */
  whyOverride?: string;
  /** The date it matters by (ISO date or datetime) — the case's
   *  own date set by the preparer, never presented as a USCIS
   *  deadline. */
  dueDate: string;
  status: AutopilotSlotStatus | "missing";
  lastReminderSentAt: string | null;
  remindersSent: number;
}

/** The client's contact rules. STOP is global: it halts every
 *  non-essential reminder on every channel. */
export interface ClientContactPrefs {
  preferredChannel: AutopilotChannel | "in_app";
  /** Client texted STOP / opted out of all reminders. Hard gate. */
  stoppedAll: boolean;
  /** Channels the client opted out of individually (e.g. WhatsApp
   *  off -> email only). */
  optedOutChannels: AutopilotChannel[];
  email?: string;
  phone?: string;
  /** The stored accounts.notification_preference (lib/nudges.ts),
   *  when the caller has it. It narrows the allowed channels:
   *  "email" -> email only, "sms" -> sms/whatsapp only,
   *  "in_app" -> no external channel, "all" -> no narrowing. */
  notificationPreference?: NotificationPreference;
}

export interface AutopilotClient {
  name: string;
  language: AutopilotLanguage;
  contact: ClientContactPrefs;
}

export interface AutopilotSendState {
  slot: MissingDocSlot;
  client: AutopilotClient;
  /** accounts.id of the assigned preparer — BYO sends resolve
   *  THIS account's connected provider, never a shared one. */
  assignedProviderId: string;
  /** The founder's own case: the assigned provider is the
   *  founder, whose messaging connection is the platform sender
   *  setup. Recorded on the send route for honesty in logs. */
  founderCase: boolean;
  /** Server-minted no-login upload token for this slot, when the
   *  follow-up token build exists. Null today — see header. */
  uploadToken?: string | null;
}

// ---------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------

/** Whole days from `now` until the due date (negative = past). */
export function countdownDays(dueDate: string, now: Date = new Date()): number {
  const due = new Date(dueDate).getTime();
  if (Number.isNaN(due)) return 0;
  return Math.ceil((due - now.getTime()) / 86_400_000);
}

function dateLabel(iso: string): string {
  // YYYY-MM-DD, no locale surprises in messages or tests.
  return iso.slice(0, 10);
}

// ---------------------------------------------------------------------------
// Good-vs-bad EXAMPLE pair
//
// Descriptors only — the UI renders them as illustrative cards
// labelled EXAMPLE (exampleBadge). They never claim to be, and
// must never be rendered as, photos of a real document.
// ---------------------------------------------------------------------------

export interface ExampleDescriptor {
  /** Short card title, e.g. "Good example". */
  label: string;
  /** What the client should look for / avoid, in plain words. */
  description: string;
}

export interface ExamplePair {
  good: ExampleDescriptor;
  bad: ExampleDescriptor;
  /** The badge the UI must show on both cards: "EXAMPLE". */
  exampleBadge: string;
}

type ExampleKind = "identity" | "certificate" | "tax" | "financial" | "photo" | "document";

function exampleKindFor(plainName: string): ExampleKind {
  const n = plainName.toLowerCase();
  if (/passport|driver|licen[cs]e|identity|\bid\b|green card|permit/.test(n)) return "identity";
  if (/birth|marriage|death|divorce|certificate/.test(n)) return "certificate";
  if (/tax|w-2|w2|1040|transcript|irs/.test(n)) return "tax";
  if (/bank|statement|pay ?stub|income|employment|lease|utility/.test(n)) return "financial";
  if (/photo|picture/.test(n)) return "photo";
  return "document";
}

const EXAMPLE_PAIRS: Record<
  ExampleKind,
  Record<AutopilotLanguage, { good: string; bad: string }>
> = {
  identity: {
    en: {
      good: "The whole ID page is in the photo, flat and straight, every word easy to read, no glare on the face or the numbers.",
      bad: "The card is tilted or cut off, a finger covers part of it, or glare hides the name or the number.",
    },
    es: {
      good: "Toda la página de la identificación se ve en la foto, plana y derecha, cada palabra fácil de leer, sin reflejos sobre la cara ni los números.",
      bad: "La tarjeta está inclinada o cortada, un dedo cubre una parte, o el reflejo esconde el nombre o el número.",
    },
    ht: {
      good: "Tout paj idantite a parèt nan foto a, plat epi dwat, chak mo fasil pou li, san ekla sou figi a ni sou nimewo yo.",
      bad: "Kat la panche oswa koupe, yon dwèt kouvri yon pati, oswa ekla kache non an oswa nimewo a.",
    },
  },
  certificate: {
    en: {
      good: "The full certificate is in the photo — all four corners, the seal and every name and date easy to read.",
      bad: "Only part of the certificate shows, a corner is folded over, or the names and dates are too blurry to read.",
    },
    es: {
      good: "El certificado completo se ve en la foto: las cuatro esquinas, el sello y cada nombre y fecha fáciles de leer.",
      bad: "Solo se ve una parte del certificado, una esquina está doblada, o los nombres y las fechas están demasiado borrosos para leerlos.",
    },
    ht: {
      good: "Tout sètifika a parèt nan foto a — kat kwen yo, so a, epi chak non ak dat fasil pou li.",
      bad: "Se yon pati nan sètifika a ki parèt, yon kwen pliye, oswa non yo ak dat yo twò flou pou li.",
    },
  },
  tax: {
    en: {
      good: "Every page of the tax document is there, in order, flat and readable — including the first page with the name on it.",
      bad: "Pages are missing or out of order, or the name and numbers are too blurry to read.",
    },
    es: {
      good: "Están todas las páginas del documento de impuestos, en orden, planas y legibles, incluida la primera página con el nombre.",
      bad: "Faltan páginas o están fuera de orden, o el nombre y los números están demasiado borrosos para leerlos.",
    },
    ht: {
      good: "Tout paj dokiman taks la la, nan lòd, plat epi lizib — enkli premye paj la ki gen non an.",
      bad: "Gen paj ki manke oswa ki pa nan lòd, oswa non an ak nimewo yo twò flou pou li.",
    },
  },
  financial: {
    en: {
      good: "The statement pages are complete and in order, the name and the dates show clearly, and nothing is cut off.",
      bad: "Only the first page was sent, pages are missing, or the name and dates are cut off or blurry.",
    },
    es: {
      good: "Las páginas del estado de cuenta están completas y en orden, el nombre y las fechas se ven con claridad, y nada está cortado.",
      bad: "Solo se envió la primera página, faltan páginas, o el nombre y las fechas están cortados o borrosos.",
    },
    ht: {
      good: "Paj deklarasyon yo konplè epi nan lòd, non an ak dat yo parèt klè, epi anyen pa koupe.",
      bad: "Se premye paj la sèlman yo te voye, gen paj ki manke, oswa non an ak dat yo koupe oswa flou.",
    },
  },
  photo: {
    en: {
      good: "The photo is straight, in focus, with a plain light background and the whole head and shoulders showing.",
      bad: "The photo is blurry, tilted, too dark, or part of the head is cut off.",
    },
    es: {
      good: "La foto está derecha, enfocada, con un fondo claro y sencillo, y se ve toda la cabeza y los hombros.",
      bad: "La foto está borrosa, inclinada, demasiado oscura, o parte de la cabeza está cortada.",
    },
    ht: {
      good: "Foto a dwat, li klè, ak yon fon senp ki klè, epi tout tèt la ak zepòl yo parèt.",
      bad: "Foto a flou, li panche, li twò fonse, oswa yon pati nan tèt la koupe.",
    },
  },
  document: {
    en: {
      good: "The whole document is in the photo, flat and straight, every word easy to read, nothing covered or cut off.",
      bad: "Part of the document is missing or covered, it is tilted, or the words are too blurry to read.",
    },
    es: {
      good: "Todo el documento se ve en la foto, plano y derecho, cada palabra fácil de leer, nada cubierto ni cortado.",
      bad: "Falta una parte del documento o está cubierta, está inclinado, o las palabras están demasiado borrosas para leerlas.",
    },
    ht: {
      good: "Tout dokiman an parèt nan foto a, plat epi dwat, chak mo fasil pou li, anyen pa kouvri ni koupe.",
      bad: "Yon pati nan dokiman an manke oswa kouvri, li panche, oswa mo yo twò flou pou li.",
    },
  },
};

const EXAMPLE_WORDS: Record<
  AutopilotLanguage,
  { badge: string; good: string; bad: string }
> = {
  en: { badge: "EXAMPLE", good: "Good example", bad: "Not like this" },
  es: { badge: "EJEMPLO", good: "Buen ejemplo", bad: "Así no" },
  ht: { badge: "EGZANP", good: "Bon egzanp", bad: "Pa konsa" },
};

export function examplePairFor(
  plainName: string,
  lang: AutopilotLanguage
): ExamplePair {
  const words = EXAMPLE_WORDS[lang];
  const pair = EXAMPLE_PAIRS[exampleKindFor(plainName)][lang];
  return {
    good: { label: words.good, description: pair.good },
    bad: { label: words.bad, description: pair.bad },
    exampleBadge: words.badge,
  };
}

// ---------------------------------------------------------------------------
// Upload link (link SHAPE only — token issuance is a follow-up)
// ---------------------------------------------------------------------------

/** Format the per-slot no-login upload link from a server-minted
 *  token, following the guest-invite convention (/guest/<token>,
 *  lib/invites.ts). Returns null when no token was supplied — the
 *  caller must not invent one. Redeeming this link needs the
 *  follow-up token build described in the header. */
export function buildSlotUploadLink(
  uploadToken: string | null | undefined,
  inboxItemId: string
): string | null {
  const token = (uploadToken ?? "").trim();
  if (!token) return null;
  // Guest links live on the bare domain by platform convention
  // (lib/invites.ts inviteLink: https://immigration.niptei.com/guest/<token>) —
  // NOT on PORTAL_URL, which gained the /app prefix in the Dec 9 redesign.
  return `https://immigration.niptei.com/guest/upload/${encodeURIComponent(token)}?slot=${encodeURIComponent(inboxItemId)}`;
}

// ---------------------------------------------------------------------------
// Copy helpers (trilingual)
// ---------------------------------------------------------------------------

function whyLine(slot: MissingDocSlot, lang: AutopilotLanguage): string {
  if (slot.whyOverride?.trim()) return slot.whyOverride.trim();
  const form = slot.formCode?.trim();
  if (lang === "es") {
    return form
      ? `USCIS lo pide para revisar su solicitud ${form}.`
      : "USCIS lo pide para revisar su solicitud.";
  }
  if (lang === "ht") {
    return form
      ? `USCIS mande l pou yo ka revize aplikasyon ${form} ou a.`
      : "USCIS mande l pou yo ka revize aplikasyon ou a.";
  }
  return form
    ? `USCIS asks for it to check your ${form} application.`
    : "USCIS asks for it to check your application.";
}

/** Kind, truthful consequence — the filing waits. Nothing more is
 *  promised or threatened, in any language. */
export function consequenceLine(lang: AutopilotLanguage): string {
  if (lang === "es") {
    return "Su caso espera hasta que esto llegue — no podemos enviar su paquete a USCIS sin esto.";
  }
  if (lang === "ht") {
    return "Dosye w la ap tann jiskaske sa a rive — nou pa ka voye pake w la bay USCIS san li.";
  }
  return "Your filing waits until this arrives — we cannot send your packet to USCIS without it.";
}

/** The re-upload promise, verbatim in the review copy below. */
export function noChargeLine(lang: AutopilotLanguage): string {
  if (lang === "es") return "Volver a subir un documento nunca tiene un cargo nuevo.";
  if (lang === "ht") return "Revoye yon dokiman pa janm gen yon nouvo frè.";
  return "Re-uploading a document is never a new charge.";
}

function dueLine(
  lang: AutopilotLanguage,
  dueDate: string,
  days: number
): string {
  const date = dateLabel(dueDate);
  if (lang === "es") {
    if (days > 1) return `Lo necesitamos para el ${date} — faltan ${days} días.`;
    if (days === 1) return `Lo necesitamos para el ${date} — falta 1 día.`;
    if (days === 0) return `Lo necesitamos para hoy, ${date}.`;
    return `La fecha era el ${date} — por favor envíelo lo antes posible.`;
  }
  if (lang === "ht") {
    if (days > 1) return `Nou bezwen l pou ${date} — rete ${days} jou.`;
    if (days === 1) return `Nou bezwen l pou ${date} — rete 1 jou.`;
    if (days === 0) return `Nou bezwen l pou jodi a, ${date}.`;
    return `Dat la te ${date} — tanpri voye l pi vit ou kapab.`;
  }
  if (days > 1) return `We need it by ${date} — that is ${days} days from now.`;
  if (days === 1) return `We need it by ${date} — that is 1 day from now.`;
  if (days === 0) return `We need it by today, ${date}.`;
  return `The date was ${date} — please send it as soon as you can.`;
}

function uploadLine(
  lang: AutopilotLanguage,
  uploadLink: string | null
): string {
  if (lang === "es") {
    return uploadLink
      ? `Puede subirlo desde su teléfono aquí, sin iniciar sesión: ${uploadLink}`
      : "Puede subirlo desde su teléfono en su portal de cliente.";
  }
  if (lang === "ht") {
    return uploadLink
      ? `Ou ka telechaje l nan telefòn ou isit la, san w pa bezwen konekte: ${uploadLink}`
      : "Ou ka telechaje l nan telefòn ou nan pòtay kliyan ou a.";
  }
  return uploadLink
    ? `You can upload it from your phone here, no sign-in needed: ${uploadLink}`
    : "You can upload it from your phone in your client portal.";
}

function greeting(lang: AutopilotLanguage, name: string): string {
  if (lang === "es") return `Hola ${name},`;
  if (lang === "ht") return `Bonjou ${name},`;
  return `Hi ${name},`;
}

function needLine(
  lang: AutopilotLanguage,
  plainName: string,
  firmer: boolean
): string {
  if (lang === "es") {
    return firmer
      ? `Todavía nos falta un documento de su caso: ${plainName}.`
      : `Nos falta un documento de su caso: ${plainName}.`;
  }
  if (lang === "ht") {
    return firmer
      ? `Nou toujou bezwen yon dokiman pou dosye w la: ${plainName}.`
      : `Nou bezwen yon dokiman pou dosye w la: ${plainName}.`;
  }
  return firmer
    ? `We still need one document for your case: ${plainName}.`
    : `We need one document for your case: ${plainName}.`;
}

function subjectFor(
  lang: AutopilotLanguage,
  plainName: string,
  firmer: boolean
): string {
  if (lang === "es") {
    return firmer
      ? `Todavía necesitamos: ${plainName}`
      : `Necesitamos un documento: ${plainName}`;
  }
  if (lang === "ht") {
    return firmer
      ? `Nou toujou bezwen: ${plainName}`
      : `Nou bezwen yon dokiman: ${plainName}`;
  }
  return firmer
    ? `We still need: ${plainName}`
    : `We need one document: ${plainName}`;
}

// ---------------------------------------------------------------------------
// 1. Per-item request generation
// ---------------------------------------------------------------------------

export interface MissingDocRequestMessage {
  language: AutopilotLanguage;
  stage: Exclude<AutopilotStage, "call_task">;
  subject: string;
  body: string;
  plainName: string;
  whyLine: string;
  examplePair: ExamplePair;
  /** Null until the follow-up token build mints per-slot tokens. */
  uploadLink: string | null;
  dueDate: string;
  countdownDays: number;
  consequenceLine: string;
  /** Read-aloud affordance: the UI offers listen/read-aloud for
   *  this message (lib/readAloud.ts, browser speech). Always true
   *  for autopilot messages — the flag exists so a future surface
   *  that cannot speak can say so honestly instead of hiding it. */
  audioAvailable: true;
  speechLangTag: string;
}

export function buildMissingDocRequest(args: {
  slot: MissingDocSlot;
  clientName: string;
  lang: AutopilotLanguage;
  stage: Exclude<AutopilotStage, "call_task">;
  uploadToken?: string | null;
  now?: Date;
}): MissingDocRequestMessage {
  const { slot, lang } = args;
  const now = args.now ?? new Date();
  const days = countdownDays(slot.dueDate, now);
  const uploadLink = buildSlotUploadLink(args.uploadToken, slot.inboxItemId);
  const why = whyLine(slot, lang);
  const consequence = consequenceLine(lang);
  const examplePair = examplePairFor(slot.plainName, lang);
  const body = [
    greeting(lang, args.clientName),
    "",
    needLine(lang, slot.plainName, args.stage === "firmer"),
    why,
    `${examplePair.exampleBadge} — ${examplePair.good.label}: ${examplePair.good.description}`,
    `${examplePair.exampleBadge} — ${examplePair.bad.label}: ${examplePair.bad.description}`,
    uploadLine(lang, uploadLink),
    dueLine(lang, slot.dueDate, days),
    consequence,
  ].join("\n");
  return {
    language: lang,
    stage: args.stage,
    subject: subjectFor(lang, slot.plainName, args.stage === "firmer"),
    body,
    plainName: slot.plainName,
    whyLine: why,
    examplePair,
    uploadLink,
    dueDate: slot.dueDate,
    countdownDays: days,
    consequenceLine: consequence,
    audioAvailable: true,
    speechLangTag: SPEECH_LANG_TAG[lang],
  };
}

// ---------------------------------------------------------------------------
// 2. Escalation ladder + human call task
// ---------------------------------------------------------------------------

export function escalationStageFor(daysLeft: number): AutopilotStage {
  if (daysLeft <= CALL_TASK_MAX_DAYS) return "call_task";
  if (daysLeft <= FIRM_STAGE_MAX_DAYS) return "firmer";
  return "gentle";
}

/** A human call task for the assigned preparer. Mirrors the Todo
 *  shape in CaseTodoNotes.tsx ({id, label, due, done} — that
 *  component is local-state/example today, migration 0012's
 *  preparer_case_todos is not wired), extended with the case /
 *  client / slot fields a real insert would need. There is no
 *  tasks lib in the portal, so this typed object + builder IS the
 *  model; persisting it is the caller's follow-up. */
export interface HumanCallTask {
  id: string;
  label: string;
  due: string; // YYYY-MM-DD, mirrors CaseTodoNotes Todo.due
  done: boolean;
  kind: "human_call";
  caseId: string;
  inboxItemId: string;
  clientName: string;
  plainName: string;
  assignedProviderId: string;
  reason: string;
}

export function buildHumanCallTask(args: {
  slot: MissingDocSlot;
  clientName: string;
  assignedProviderId: string;
}): HumanCallTask {
  return {
    id: `autopilot-call-${args.slot.inboxItemId}`,
    label: `Call ${args.clientName} about the missing ${args.slot.plainName}`,
    due: dateLabel(args.slot.dueDate),
    done: false,
    kind: "human_call",
    caseId: args.slot.caseId,
    inboxItemId: args.slot.inboxItemId,
    clientName: args.clientName,
    plainName: args.slot.plainName,
    assignedProviderId: args.assignedProviderId,
    reason:
      "The document is at or past its near-date threshold, so automatic reminders have stopped — a person calls instead.",
  };
}

// ---------------------------------------------------------------------------
// 3. Send decision (dry-run — this function never sends)
// ---------------------------------------------------------------------------

/** How a decided send would travel, through existing senders only.
 *  Recorded so a wiring caller (and any log) names the real route:
 *  email via the platform SES sender; sms/whatsapp via the
 *  assigned preparer's OWN BYO connection. */
export type AutopilotSendRoute =
  | {
      kind: "platform_email";
      via: "sendEmail (lib/email.ts) — platform AWS SES";
      senderAccountId: string;
      founderCase: boolean;
    }
  | {
      kind: "byo_preparer";
      via: "resolveSenderMessagingProvider + sendByoMessage (lib/byoMessaging.ts) — the assigned preparer's own connected provider";
      senderAccountId: string;
      founderCase: boolean;
    };

export type AutopilotStopCode =
  | "document_arrived"
  | "client_stop"
  | "no_channel_allowed"
  | "in_app_only"
  | "missing_contact"
  | "not_due_yet";

export type AutopilotDecision =
  | {
      action: "send";
      channel: AutopilotChannel;
      stage: Exclude<AutopilotStage, "call_task">;
      message: MissingDocRequestMessage;
      sendVia: AutopilotSendRoute;
    }
  | { action: "call-task"; task: HumanCallTask }
  | { action: "stop"; reason: string; code: AutopilotStopCode };

const CHANNEL_FALLBACK_ORDER: AutopilotChannel[] = ["email", "sms", "whatsapp"];

/** Channels the client's stored notification_preference allows.
 *  Undefined preference -> every channel allowed (the explicit
 *  preferredChannel + opt-outs still decide). */
function preferenceAllows(
  pref: NotificationPreference | undefined,
  channel: AutopilotChannel
): boolean {
  if (!pref || pref === "all") return true;
  if (pref === "email") return channel === "email";
  if (pref === "sms") return channel === "sms" || channel === "whatsapp";
  return false; // in_app
}

function hasContactFor(prefs: ClientContactPrefs, channel: AutopilotChannel): boolean {
  if (channel === "email") return Boolean(prefs.email?.trim());
  return Boolean(prefs.phone?.trim());
}

/** Pick the channel: the client's preferred channel first, then
 *  the fallback order — skipping opted-out channels, channels the
 *  stored preference excludes, and channels with no contact on
 *  file. A client who opted out of WhatsApp gets email (or SMS),
 *  never WhatsApp. */
export function resolveAutopilotChannel(
  prefs: ClientContactPrefs
): AutopilotChannel | null {
  if (prefs.preferredChannel === "in_app") return null;
  const candidates = [
    prefs.preferredChannel,
    ...CHANNEL_FALLBACK_ORDER.filter((c) => c !== prefs.preferredChannel),
  ];
  for (const channel of candidates) {
    if (prefs.optedOutChannels.includes(channel)) continue;
    if (!preferenceAllows(prefs.notificationPreference, channel)) continue;
    if (!hasContactFor(prefs, channel)) continue;
    return channel;
  }
  return null;
}

function sendRouteFor(
  channel: AutopilotChannel,
  state: AutopilotSendState
): AutopilotSendRoute {
  if (channel === "email") {
    return {
      kind: "platform_email",
      via: "sendEmail (lib/email.ts) — platform AWS SES",
      senderAccountId: state.assignedProviderId,
      founderCase: state.founderCase,
    };
  }
  return {
    kind: "byo_preparer",
    via: "resolveSenderMessagingProvider + sendByoMessage (lib/byoMessaging.ts) — the assigned preparer's own connected provider",
    senderAccountId: state.assignedProviderId,
    founderCase: state.founderCase,
  };
}

/**
 * The autopilot's one decision function. Pure — no I/O, no sends.
 * Order of gates (first match wins):
 *   1. Document already arrived (uploaded / checked / approved)
 *      -> stop. Arrival ends the ladder immediately.
 *   2. Client STOP (stoppedAll) -> stop. Hard gate: no channel,
 *      stage or date logic runs after this.
 *   3. No allowed channel (opt-outs / preference / no contact)
 *      -> stop.
 *   4. At or inside the near-date threshold -> call-task INSTEAD
 *      of another reminder.
 *   5. A reminder went out inside the 48h cadence -> stop
 *      (not due yet).
 *   6. Otherwise -> send, gentle or firmer by days left.
 */
export function decideAutopilotSend(
  state: AutopilotSendState,
  now: Date = new Date()
): AutopilotDecision {
  const { slot, client } = state;
  const prefs = client.contact;

  if (
    slot.status === "uploaded" ||
    slot.status === "checked" ||
    slot.status === "approved"
  ) {
    return {
      action: "stop",
      code: "document_arrived",
      reason: "Stopped — the document has arrived, so no more reminders for this item.",
    };
  }
  if (prefs.stoppedAll) {
    return {
      action: "stop",
      code: "client_stop",
      reason: "Stopped — the client opted out (STOP). No non-essential reminders are sent.",
    };
  }

  const channel = resolveAutopilotChannel(prefs);
  if (!channel) {
    if (
      prefs.preferredChannel === "in_app" ||
      prefs.notificationPreference === "in_app"
    ) {
      return {
        action: "stop",
        code: "in_app_only",
        reason: "Stopped — the client chose in-app messages only, so no email, WhatsApp or SMS reminder is sent.",
      };
    }
    const anyContact = Boolean(prefs.email?.trim() || prefs.phone?.trim());
    return {
      action: "stop",
      code: anyContact ? "no_channel_allowed" : "missing_contact",
      reason: anyContact
        ? "Stopped — every external channel is opted out or excluded by the client's preference."
        : "Stopped — no email address or phone number on file for this client.",
    };
  }

  const days = countdownDays(slot.dueDate, now);
  const stage = escalationStageFor(days);
  if (stage === "call_task") {
    return {
      action: "call-task",
      task: buildHumanCallTask({
        slot,
        clientName: client.name,
        assignedProviderId: state.assignedProviderId,
      }),
    };
  }

  if (slot.remindersSent > 0 && slot.lastReminderSentAt) {
    const last = new Date(slot.lastReminderSentAt).getTime();
    if (
      !Number.isNaN(last) &&
      now.getTime() - last < NUDGE_INTERVAL_HOURS * 3600_000
    ) {
      return {
        action: "stop",
        code: "not_due_yet",
        reason: "Not sent — a reminder for this item went out less than 48 hours ago.",
      };
    }
  }

  return {
    action: "send",
    channel,
    stage,
    message: buildMissingDocRequest({
      slot,
      clientName: client.name,
      lang: client.language,
      stage,
      uploadToken: state.uploadToken ?? null,
      now,
    }),
    sendVia: sendRouteFor(channel, state),
  };
}

// ---------------------------------------------------------------------------
// 4. Closing the loop — review decision follow-up
// ---------------------------------------------------------------------------

export interface ReviewDecisionMessage {
  kind: "approved" | "retake";
  language: AutopilotLanguage;
  subject: string;
  body: string;
  /** The plain-language retake reason exactly as the reviewer
   *  wrote it (validated by validateRetakeNote in the review
   *  route) — carried verbatim, never rewritten. Null on approval. */
  retakeNote: string | null;
  noChargeLine: string;
  audioAvailable: true;
  speechLangTag: string;
}

/**
 * Build the client's automatic follow-up for one review decision
 * in the existing queue. `decision` is documentReview.ts's
 * ReviewDecision; "under_review" is not a client event and
 * returns null. The retake copy includes the reviewer's
 * plain-language note verbatim and states, in the client's
 * language, that re-uploading is never a new charge.
 */
export function onReviewDecision(
  doc: { plainName: string },
  decision: ReviewDecision,
  retakeNote: string | null,
  clientLang: AutopilotLanguage
): ReviewDecisionMessage | null {
  if (decision === "under_review") return null;
  const lang = clientLang;
  const noCharge = noChargeLine(lang);
  if (decision === "accepted") {
    const body =
      lang === "es"
        ? [
            `Recibido — este documento está bien: ${doc.plainName}.`,
            "No necesita hacer nada más con este documento. Gracias.",
          ].join("\n")
        : lang === "ht"
          ? [
              `Nou resevwa l — dokiman sa a bon: ${doc.plainName}.`,
              "Ou pa bezwen fè anyen ankò ak dokiman sa a. Mèsi.",
            ].join("\n")
          : [
              `Received — this one is good: ${doc.plainName}.`,
              "You do not need to do anything else with this document. Thank you.",
            ].join("\n");
    return {
      kind: "approved",
      language: lang,
      subject:
        lang === "es"
          ? `Recibido: ${doc.plainName}`
          : lang === "ht"
            ? `Nou resevwa l: ${doc.plainName}`
            : `Received: ${doc.plainName}`,
      body,
      retakeNote: null,
      noChargeLine: noCharge,
      audioAvailable: true,
      speechLangTag: SPEECH_LANG_TAG[lang],
    };
  }
  // retake_requested — the note is mandatory (validateRetakeNote),
  // so a missing note here means the caller skipped validation;
  // fall back to a plain "please send it again" rather than
  // inventing a reason.
  const note = retakeNote?.trim() ? retakeNote.trim() : null;
  const body =
    lang === "es"
      ? [
          `Necesitamos este documento otra vez: ${doc.plainName}.`,
          ...(note ? [`Qué hay que corregir: ${note}`] : []),
          noCharge,
        ].join("\n")
      : lang === "ht"
        ? [
            `Nou bezwen dokiman sa a ankò: ${doc.plainName}.`,
            ...(note ? [`Sa ki pou korije: ${note}`] : []),
            noCharge,
          ].join("\n")
        : [
            `We need this one again: ${doc.plainName}.`,
            ...(note ? [`What to fix: ${note}`] : []),
            noCharge,
          ].join("\n");
  return {
    kind: "retake",
    language: lang,
    subject:
      lang === "es"
        ? `Necesitamos este documento otra vez: ${doc.plainName}`
        : lang === "ht"
          ? `Nou bezwen dokiman sa a ankò: ${doc.plainName}`
          : `We need this one again: ${doc.plainName}`,
    body,
    retakeNote: note,
    noChargeLine: noCharge,
    audioAvailable: true,
    speechLangTag: SPEECH_LANG_TAG[lang],
  };
}

// ---------------------------------------------------------------------------
// 5. Preparer panel rows
// ---------------------------------------------------------------------------

export interface AutopilotPanelRow {
  id: string;
  plainName: string;
  clientName: string;
  status: AutopilotSlotStatus;
  channel: AutopilotChannel | null;
  /** Carried on the row so the UI can be honest: when false the
   *  Opened step renders "—", never a state. */
  openedSupported: boolean;
  dueDate: string;
  countdownDays: number;
  stage: AutopilotStage;
  callTask: HumanCallTask | null;
}

export function panelRowFor(
  state: AutopilotSendState,
  now: Date = new Date()
): AutopilotPanelRow {
  const { slot, client } = state;
  const days = countdownDays(slot.dueDate, now);
  const stage = escalationStageFor(days);
  const arrived =
    slot.status === "uploaded" ||
    slot.status === "checked" ||
    slot.status === "approved";
  const channel = resolveAutopilotChannel(client.contact);
  return {
    id: slot.inboxItemId,
    plainName: slot.plainName,
    clientName: client.name,
    status: slot.status === "missing" ? "requested" : slot.status,
    channel,
    openedSupported: channel ? OPENED_SUPPORTED[channel] : false,
    dueDate: slot.dueDate,
    countdownDays: days,
    stage,
    callTask:
      stage === "call_task" && !arrived
        ? buildHumanCallTask({
            slot,
            clientName: client.name,
            assignedProviderId: state.assignedProviderId,
          })
        : null,
  };
}

/** EXAMPLE-labelled demo rows for the panel when no live missing-
 *  items hook is wired into the dashboard (MissingItemsTracker is
 *  local example state today, so the panel mirrors that). Dates
 *  are computed from `now` so the countdowns and stages are real
 *  arithmetic, on invented example people — labelled EXAMPLE in
 *  the UI, never presented as real clients. */
export function exampleAutopilotRows(now: Date = new Date()): AutopilotPanelRow[] {
  const inDays = (n: number) =>
    new Date(now.getTime() + n * 86_400_000).toISOString();
  const states: AutopilotSendState[] = [
    {
      slot: {
        inboxItemId: "example-slot-birth-certificate",
        caseId: "example-case-1",
        plainName: "Birth certificate",
        formCode: "I-485",
        dueDate: inDays(12),
        status: "sent",
        lastReminderSentAt: null,
        remindersSent: 1,
      },
      client: {
        name: "Example Client A",
        language: "es",
        contact: {
          preferredChannel: "whatsapp",
          stoppedAll: false,
          optedOutChannels: [],
          email: "example-a@example.com",
          phone: "+15555550101",
        },
      },
      assignedProviderId: "example-preparer",
      founderCase: false,
      uploadToken: null,
    },
    {
      slot: {
        inboxItemId: "example-slot-tax-transcript",
        caseId: "example-case-2",
        plainName: "Tax transcript",
        formCode: "I-864",
        dueDate: inDays(5),
        status: "sent",
        lastReminderSentAt: null,
        remindersSent: 2,
      },
      client: {
        name: "Example Client B",
        language: "ht",
        contact: {
          preferredChannel: "whatsapp",
          stoppedAll: false,
          optedOutChannels: ["whatsapp"],
          email: "example-b@example.com",
          phone: "+15555550102",
        },
      },
      assignedProviderId: "example-preparer",
      founderCase: false,
      uploadToken: null,
    },
    {
      slot: {
        inboxItemId: "example-slot-bank-statement",
        caseId: "example-case-3",
        plainName: "Bank statement",
        formCode: "I-130",
        dueDate: inDays(1),
        status: "requested",
        lastReminderSentAt: null,
        remindersSent: 3,
      },
      client: {
        name: "Example Client C",
        language: "en",
        contact: {
          preferredChannel: "email",
          stoppedAll: false,
          optedOutChannels: [],
          email: "example-c@example.com",
        },
      },
      assignedProviderId: "example-preparer",
      founderCase: false,
      uploadToken: null,
    },
    {
      slot: {
        inboxItemId: "example-slot-passport-photo",
        caseId: "example-case-4",
        plainName: "Passport-style photo",
        formCode: "I-485",
        dueDate: inDays(9),
        status: "uploaded",
        lastReminderSentAt: null,
        remindersSent: 1,
      },
      client: {
        name: "Example Client D",
        language: "en",
        contact: {
          preferredChannel: "sms",
          stoppedAll: false,
          optedOutChannels: [],
          phone: "+15555550104",
        },
      },
      assignedProviderId: "example-preparer",
      founderCase: false,
      uploadToken: null,
    },
  ];
  return states.map((s) => panelRowFor(s, now));
}
