// Privacy requests — the client's own door (Dec 12, 2026 —
// Expert Additions Round 2, item 5).
//
// A signed-in client can ask, from inside their portal
// (src/app/portal/privacy), for:
//   (a) "copy"     — a copy of their file, or
//   (b) "deletion" — deletion of their account and file.
// The request lands in the founder's Owner-view queue and is
// decided BY A HUMAN. Nothing here — and nothing anywhere in this
// build — deletes a record: the decide function records the
// founder's answer (response_note, decided_by, decided_at) and
// nothing else. For a deletion the answer is REQUIRED to say what
// was kept and why (some records must be kept by law — payment and
// tax records, signed agreements); the lib refuses a decision with
// no response note, for either type, so no client is ever answered
// with silence.
//
// Both sides are audit-logged (privacy_request_submitted /
// privacy_request_decided — ids and type only, never the note
// text; auditLog's scrubber also strips it by key).
//
// Storage: public.privacy_requests (migration 0065 — DRAFTED by
// this build, founder-run in Sitting A). Until it runs, every
// function returns the honest 503: the request could NOT be
// recorded. The door renders and explains either way; it never
// pretends a request was saved.
//
// Scoping: a client submits and reads ONLY their own requests
// (account_id is always the verified caller — never a body field).
// The queue + decide are owner-gated (requireOwner). Fulfilment of
// a "copy" decision rides the client's own Keep-Your-Copy vault
// downloads (their documents, their cases) — this lib moves no
// files.
//
// Copy: EN / ES / HT in this file (the unsubscribeCopy precedent —
// plain UI copy drafted under the codebase's translation practice,
// pending native-speaker review; the component notes that on the
// ES/HT renderings, as the codebase's pattern does).
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingSchemaError } from "./apiErrors";
import { writeAuditLog } from "./auditLog";
import {
  requireOwner,
  type AdminCaller,
} from "./adminVerifications";

export type PrivacyRequestType = "copy" | "deletion";
export type PrivacyRequestStatus = "received" | "answered";

export interface PrivacyRequestRow {
  id: string;
  accountId: string;
  requestType: PrivacyRequestType;
  note: string | null;
  status: PrivacyRequestStatus;
  responseNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface PrivacyQueueRow extends PrivacyRequestRow {
  requesterName: string;
  requesterEmail: string;
}

type Row = Record<string, unknown>;
function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}
function strOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function toRow(raw: Row): PrivacyRequestRow {
  return {
    id: str(raw.id),
    accountId: str(raw.account_id),
    requestType: str(raw.request_type) === "deletion" ? "deletion" : "copy",
    note: strOrNull(raw.note),
    status: str(raw.status) === "answered" ? "answered" : "received",
    responseNote: strOrNull(raw.response_note),
    decidedAt: strOrNull(raw.decided_at),
    createdAt: str(raw.created_at),
  };
}

const STORAGE_NOT_READY =
  "Your request could NOT be recorded — the privacy-request storage is not switched on yet (migration 0065). Nothing was saved. Please call (772) 971-6129 and a person will take your request directly.";

const STORAGE_NOT_READY_READ =
  "This could not be read — the privacy-request storage is not switched on yet (migration 0065). Nothing is hidden from you: the storage simply is not there yet.";

function storageGate(
  error: unknown,
  read = false
): { status: number; body: { ok: false; error: string } } | null {
  if (isMissingSchemaError(error)) {
    return {
      status: 503,
      body: { ok: false, error: read ? STORAGE_NOT_READY_READ : STORAGE_NOT_READY },
    };
  }
  return null;
}

export interface ClientCaller {
  accountId: string;
  role: string;
}

/** Submit a request. Client role only; the account is ALWAYS the
 *  verified caller. The note is the client's own words (capped). */
export async function submitPrivacyRequest(
  admin: SupabaseClient,
  caller: ClientCaller | null,
  input: { requestType: unknown; note?: unknown }
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!caller) {
    return { status: 401, body: { ok: false, error: "Sign in first — no access token was sent." } };
  }
  if (caller.role !== "client") {
    return {
      status: 403,
      body: {
        ok: false,
        error:
          "This door is for clients asking about their own file. Professionals and the owner use their own surfaces.",
      },
    };
  }
  if (input.requestType !== "copy" && input.requestType !== "deletion") {
    return {
      status: 400,
      body: { ok: false, error: "Choose which request you are making: a copy of your file, or deletion of your account and file." },
    };
  }
  const note =
    typeof input.note === "string" ? input.note.trim().slice(0, 2000) : "";
  const { data, error } = await admin
    .from("privacy_requests")
    .insert({
      account_id: caller.accountId,
      request_type: input.requestType,
      note: note || null,
    })
    .select("id, account_id, request_type, note, status, response_note, decided_at, created_at")
    .single();
  if (error) {
    const gated = storageGate(error);
    if (gated) return gated;
    return {
      status: 502,
      body: { ok: false, error: "Your request could not be recorded. Nothing was saved — try again, or call (772) 971-6129." },
    };
  }
  const row = toRow(data as Row);
  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "privacy_request_submitted",
    entityType: "privacy_request",
    entityId: row.id,
    detail: { request_type: row.requestType },
  });
  return { status: 200, body: { ok: true, request: row } };
}

/** The client's own requests, newest first. Their rows only. */
export async function listMyPrivacyRequests(
  admin: SupabaseClient,
  caller: ClientCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!caller) {
    return { status: 401, body: { ok: false, error: "Sign in first — no access token was sent." } };
  }
  if (caller.role !== "client") {
    return {
      status: 403,
      body: { ok: false, error: "This list is a client's own requests only." },
    };
  }
  const { data, error } = await admin
    .from("privacy_requests")
    .select("id, account_id, request_type, note, status, response_note, decided_at, created_at")
    .eq("account_id", caller.accountId)
    .order("created_at", { ascending: false });
  if (error) {
    const gated = storageGate(error, true);
    if (gated) return gated;
    return { status: 502, body: { ok: false, error: "Your requests could not be read." } };
  }
  const requests = (Array.isArray(data) ? data : []).map((r) => toRow(r as Row));
  return { status: 200, body: { ok: true, requests } };
}

/** The founder's queue: every request, oldest waiting first, with
 *  the requester's name + email (the request is addressed to the
 *  owner — its whole point is that she knows who is asking; no
 *  case content is read). Owner gate. */
export async function listPrivacyQueue(
  admin: SupabaseClient,
  caller: AdminCaller | null
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gateError = requireOwner(caller);
  if (gateError) {
    return { status: caller ? 403 : 401, body: { ok: false, error: gateError } };
  }
  const { data, error } = await admin
    .from("privacy_requests")
    .select("id, account_id, request_type, note, status, response_note, decided_at, created_at")
    .order("created_at", { ascending: true });
  if (error) {
    const gated = storageGate(error, true);
    if (gated) return gated;
    return { status: 502, body: { ok: false, error: "The privacy queue could not be read." } };
  }
  const rows = (Array.isArray(data) ? data : []).map((r) => toRow(r as Row));
  const accountIds = Array.from(new Set(rows.map((r) => r.accountId).filter(Boolean)));
  const accountById = new Map<string, Row>();
  if (accountIds.length > 0) {
    const { data: accountData } = await admin
      .from("accounts")
      .select("id, full_name, email")
      .in("id", accountIds);
    for (const a of Array.isArray(accountData) ? accountData : []) {
      accountById.set(str((a as Row).id), a as Row);
    }
  }
  const queue: PrivacyQueueRow[] = rows.map((r) => {
    const account = accountById.get(r.accountId);
    return {
      ...r,
      requesterName: account ? str(account.full_name) : "",
      requesterEmail: account ? str(account.email) : "",
    };
  });
  // Waiting first, oldest first; answered keep their order after.
  queue.sort((a, b) => {
    if (a.status !== b.status) return a.status === "received" ? -1 : 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
  return { status: 200, body: { ok: true, queue } };
}

/** Record the founder's decision. Owner gate. The response note is
 *  REQUIRED — for a deletion it must say what was kept and why, and
 *  the copy the client saw promised exactly that; the lib refuses
 *  an empty answer for either type. NOTHING is deleted here: this
 *  records the human decision; any deletion itself is a manual,
 *  verified process outside this build. */
export async function decidePrivacyRequest(
  admin: SupabaseClient,
  caller: AdminCaller | null,
  input: { requestId: unknown; responseNote?: unknown }
): Promise<{ status: number; body: Record<string, unknown> }> {
  const gateError = requireOwner(caller);
  if (gateError || !caller) {
    return { status: caller ? 403 : 401, body: { ok: false, error: gateError ?? "Sign in first." } };
  }
  const requestId = typeof input.requestId === "string" ? input.requestId : "";
  const responseNote =
    typeof input.responseNote === "string" ? input.responseNote.trim().slice(0, 4000) : "";
  if (!requestId) {
    return { status: 400, body: { ok: false, error: "Which request is being answered? None was named." } };
  }
  if (!responseNote) {
    return {
      status: 400,
      body: {
        ok: false,
        error:
          "Write the answer first. For a deletion it must say what was deleted, what was kept, and why — the client was promised that answer, and a decision with no answer is not recorded.",
      },
    };
  }
  const { data: existing, error: readError } = await admin
    .from("privacy_requests")
    .select("id, status")
    .eq("id", requestId)
    .maybeSingle();
  if (readError) {
    const gated = storageGate(readError, true);
    if (gated) return gated;
    return { status: 502, body: { ok: false, error: "The request could not be read." } };
  }
  if (!existing) {
    return { status: 404, body: { ok: false, error: "That request does not exist." } };
  }
  if (str((existing as Row).status) === "answered") {
    return {
      status: 409,
      body: { ok: false, error: "That request was already answered. The recorded answer stands — it is not overwritten." },
    };
  }
  const { data, error } = await admin
    .from("privacy_requests")
    .update({
      status: "answered",
      response_note: responseNote,
      decided_by: caller.accountId,
      decided_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", requestId)
    .select("id, account_id, request_type, note, status, response_note, decided_at, created_at")
    .single();
  if (error) {
    const gated = storageGate(error);
    if (gated) return gated;
    return { status: 502, body: { ok: false, error: "The decision could not be recorded. Nothing was changed." } };
  }
  const row = toRow(data as Row);
  await writeAuditLog(admin, {
    actorId: caller.accountId,
    action: "privacy_request_decided",
    entityType: "privacy_request",
    entityId: row.id,
    detail: { request_type: row.requestType, status: row.status },
  });
  return { status: 200, body: { ok: true, request: row } };
}

// ---------------------------------------------------------------------------
// Door copy — EN / ES / HT (translation precedent; see header).
// ---------------------------------------------------------------------------

export type PrivacyDoorLanguage = "en" | "es" | "ht";

export interface PrivacyDoorCopy {
  title: string;
  intro: string;
  copyTitle: string;
  copyBody: string;
  deletionTitle: string;
  deletionBody: string;
  legalHold: string;
  noteLabel: string;
  submit: string;
  submitting: string;
  receivedLine: string;
  yourRequests: string;
  statusReceived: string;
  statusAnswered: string;
  answerLabel: string;
  empty: string;
  signInFirst: string;
  translationNote: string | null;
}

const COPY: Record<PrivacyDoorLanguage, PrivacyDoorCopy> = {
  en: {
    title: "Your file & your privacy",
    intro:
      "Your file is yours. From here you can ask us for a copy of it, or ask us to delete your account and file. A person — the founder — reads and answers every request herself. Nothing is deleted by a button, and nothing here is automatic.",
    copyTitle: "Send me a copy of my file",
    copyBody:
      "We will tell you when your copy is ready. Your documents are also in your vault in this portal, where you can download them yourself at any time.",
    deletionTitle: "Delete my account and my file",
    deletionBody:
      "Ask us to delete your account and the file we hold for you. The founder will answer herself and do the deletion by hand, after checking what the law requires.",
    legalHold:
      "One honest limit: some records must be kept by law — payment and tax records, and agreements you signed are examples. If anything must be kept, the answer will name what was kept and why, in plain words. Nothing is kept in secret.",
    noteLabel: "Anything you want us to know? (optional)",
    submit: "Send my request",
    submitting: "Sending…",
    receivedLine:
      "Your request is recorded. The founder answers every request herself — watch this page for her answer.",
    yourRequests: "Your requests",
    statusReceived: "Waiting for the founder's answer",
    statusAnswered: "Answered",
    answerLabel: "The founder's answer",
    empty: "You have not made a request yet.",
    signInFirst: "Sign in first — this door only opens for the client whose file it is.",
    translationNote: null,
  },
  es: {
    title: "Su expediente y su privacidad",
    intro:
      "Su expediente es suyo. Desde aquí puede pedirnos una copia, o pedirnos que eliminemos su cuenta y su expediente. Una persona — la fundadora — lee y responde cada solicitud ella misma. Nada se elimina con un botón, y nada aquí es automático.",
    copyTitle: "Enviarme una copia de mi expediente",
    copyBody:
      "Le diremos cuándo su copia esté lista. Sus documentos también están en su bóveda en este portal, donde puede descargarlos usted mismo en cualquier momento.",
    deletionTitle: "Eliminar mi cuenta y mi expediente",
    deletionBody:
      "Pida que eliminemos su cuenta y el expediente que guardamos de usted. La fundadora responderá ella misma y hará la eliminación a mano, después de revisar lo que la ley exige.",
    legalHold:
      "Un límite honesto: algunos registros deben guardarse por ley — los registros de pago e impuestos, y los acuerdos que usted firmó son ejemplos. Si algo debe guardarse, la respuesta nombrará lo que se guardó y por qué, en palabras claras. Nada se guarda en secreto.",
    noteLabel: "¿Algo que quiera que sepamos? (opcional)",
    submit: "Enviar mi solicitud",
    submitting: "Enviando…",
    receivedLine:
      "Su solicitud quedó registrada. La fundadora responde cada solicitud ella misma — revise esta página para ver su respuesta.",
    yourRequests: "Sus solicitudes",
    statusReceived: "Esperando la respuesta de la fundadora",
    statusAnswered: "Respondida",
    answerLabel: "La respuesta de la fundadora",
    empty: "Todavía no ha hecho ninguna solicitud.",
    signInFirst: "Inicie sesión primero — esta puerta solo se abre para el cliente dueño del expediente.",
    translationNote:
      "Traducción en revisión — si algo no está claro, la versión en inglés manda.",
  },
  ht: {
    title: "Dosye w ak vi prive w",
    intro:
      "Dosye w se pou ou. Apati isit la ou ka mande nou yon kopi, oswa mande nou efase kont ou ak dosye w. Yon moun — fondatè a — li epi reponn chak demann li menm. Anyen pa efase ak yon bouton, epi anyen isit la pa otomatik.",
    copyTitle: "Voye yon kopi dosye m ba mwen",
    copyBody:
      "N ap di w lè kopi w la pare. Dokiman w yo deja nan kòf ou nan pòtal sa a, kote ou ka telechaje yo ou menm nenpòt lè.",
    deletionTitle: "Efase kont mwen ak dosye m",
    deletionBody:
      "Mande nou efase kont ou ak dosye nou kenbe pou ou a. Fondatè a ap reponn ou li menm epi l ap fè efasman an alamen, apre li fin tcheke sa lalwa egzije.",
    legalHold:
      "Yon limit onèt: gen dosye lalwa egzije nou kenbe — dosye peman ak taks, ak akò ou te siyen yo se egzanp. Si yo dwe kenbe anyen, repons lan ap nonmen sa yo te kenbe a ak rezon an, an mo klè. Anyen pa rete an sekrè.",
    noteLabel: "Anyen ou ta renmen nou konnen? (si w vle)",
    submit: "Voye demann mwen an",
    submitting: "N ap voye…",
    receivedLine:
      "Demann ou an anrejistre. Fondatè a reponn chak demann li menm — tcheke paj sa a pou repons li.",
    yourRequests: "Demann ou yo",
    statusReceived: "N ap tann repons fondatè a",
    statusAnswered: "Yo reponn",
    answerLabel: "Repons fondatè a",
    empty: "Ou poko fè okenn demann.",
    signInFirst: "Konekte w dabò — pòt sa a sèlman ouvri pou kliyan ki pwopriyetè dosye a.",
    translationNote:
      "Tradiksyon an anba revizyon — si anyen pa klè, vèsyon angle a se li ki konte.",
  },
};

export function privacyDoorCopy(language: string): PrivacyDoorCopy {
  if (language === "es" || language === "ht") return COPY[language];
  return COPY.en;
}
