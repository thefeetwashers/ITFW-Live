// Family Helper Access — Immigration with NIPTEI (Dec 3, 2026)
// Founder decision: a client can invite a TRUSTED HELPER (a daughter,
// sister, friend — whoever actually does the paperwork with them) to
// help with their case, with the client's explicit consent recorded.
//
// A helper is NOT a party to the case (not petitioner, beneficiary,
// child, or joint sponsor — those are the whole-family roles in
// src/lib/familyCase.ts, migration 0009 + 0022). The helper's scope
// is FIXED and narrower, by founder decision:
//   * MAY see: the document checklist and what is missing, the case
//     status, the next step, document counts by review status.
//   * MAY do: upload documents (only when the client granted it).
//   * NEVER: the full file (no document downloads, no file contents),
//     payment methods or invoices, sensitive IDs (DOB / A-Number /
//     SSN / passport), messages, or signing / submitting anything.
//   * The client can remove the helper at any time; removal cuts
//     access immediately (revoked_at, migration 0049).
//
// ENFORCEMENT, in layers (no single layer is the whole story):
//   1. Database (0049): a 'Helper' row can NEVER have
//      can_view_invoices or can_view_messages true — a CHECK refuses
//      it. is_case_participant() excludes revoked members, so a
//      removed helper passes NO RLS gate.
//   2. API routes (/api/helpers/*, /api/documents/upload,
//      /api/my-cases): resolve the caller from their Bearer token,
//      verify the helper row (accepted, not revoked, this case)
//      in code before reading or writing anything. A client-supplied
//      id is never trusted.
//   3. This file: scopeHelperCaseView() returns a redacted copy with
//      the hidden data omitted entirely — the same pattern as
//      scopeFamilyCaseView() in familyCase.ts. A helper case summary
//      from /api/my-cases carries viaHelper: true and has invoices,
//      client contact and money zeroed out by redactSummaryForHelper().
//
// LOGIN (no second account system is invented): a helper logs in
// exactly like any other client — their own accounts row (role
// 'client', their own email), the normal /login flow, and the 6-digit
// email code (migration 0020). Accepting the invite links that
// accounts row to the case_family_members row (account_id +
// accepted_at). The magic invite link is only how they are INVITED;
// the 6-digit code (shown to the CLIENT once, shared verbally with
// the helper) is the second factor.
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isHiddenSection,
  redactSensitiveForLog,
  type HiddenSection,
} from "./familyCase";
import type { MyCaseSummary } from "./caseReadiness";

/** Portal base URL for invite links (the stripeConnect.ts pattern). */
export function helperPortalUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL || "https://immigration.niptei.com/app"
  );
}

/** The accept page a helper lands on from the invite email. */
export function helperAcceptLink(token: string): string {
  return `${helperPortalUrl()}/helpers/accept?token=${encodeURIComponent(token)}`;
}

/** A helper invite lives 7 days (the co-sponsor invite pattern). */
export const HELPER_INVITE_TTL_DAYS = 7;

/** One row of case_family_members with relationship 'Helper'
 *  (migration 0009 + 0049). `accountId` is the helper's OWN accounts
 *  row — their own login. Null until they accept the invite. */
export interface HelperMember {
  id: string;
  caseId: string;
  accountId: string | null;
  inviteId: string | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  /** Helpers may upload only when the client granted it (default true). */
  canUploadDocs: boolean;
  /** NEVER true for a helper — migration 0049 refuses it in the DB. */
  canViewInvoices: false;
  /** NEVER true for a helper — migration 0049 refuses it in the DB. */
  canViewMessages: false;
  acceptedAt: string | null;
  /** Set = removed by the client. Null = active. */
  revokedAt: string | null;
  createdAt: string;
}

/** The fixed scope a helper is invited with. Invoices and messages
 *  are not grantable — they are absent from this object on purpose,
 *  so no invite form can offer them. */
export const HELPER_FIXED_SCOPE = {
  canViewStatus: true,
  canUploadDocs: true,
  canViewInvoices: false,
  canViewMessages: false,
} as const;

export interface HelperInviteInput {
  caseId: string;
  helperName: string;
  helperEmail: string;
  helperPhone?: string | null;
  /** Default true. The client may turn uploads off at invite time. */
  canUploadDocs?: boolean;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INVITE_CODE_RE = /^\d{6}$/;

/** Validate a helper invite from the client. Returns the cleaned
 *  input, or an honest error naming the field. Invoices/messages
 *  are never accepted as input — they are forced false. */
export function validateHelperInvite(
  input: unknown
): { ok: true; value: HelperInviteInput } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null) {
    return { ok: false, error: "Invite details are missing." };
  }
  const r = input as Record<string, unknown>;
  const caseId = typeof r.caseId === "string" ? r.caseId.trim() : "";
  if (!UUID_RE.test(caseId)) {
    return { ok: false, error: "Choose one of your cases to invite a helper to." };
  }
  const helperName =
    typeof r.helperName === "string" ? r.helperName.trim() : "";
  if (helperName.length < 2 || helperName.length > 120) {
    return { ok: false, error: "Enter the helper's full name." };
  }
  const helperEmail =
    typeof r.helperEmail === "string"
      ? r.helperEmail.trim().toLowerCase()
      : "";
  if (!EMAIL_RE.test(helperEmail)) {
    return { ok: false, error: "Enter a valid email address for the helper." };
  }
  const helperPhone =
    typeof r.helperPhone === "string" && r.helperPhone.trim() !== ""
      ? r.helperPhone.trim().slice(0, 40)
      : null;
  const canUploadDocs =
    typeof r.canUploadDocs === "boolean" ? r.canUploadDocs : true;
  return {
    ok: true,
    value: { caseId, helperName, helperEmail, helperPhone, canUploadDocs },
  };
}

/** A 6-digit invite code: exactly six digits, nothing else. */
export function isValidInviteCode(code: unknown): code is string {
  return typeof code === "string" && INVITE_CODE_RE.test(code.trim());
}

/** A helper row is usable only once accepted and not revoked. */
export function helperMemberIsActive(member: HelperMember): boolean {
  return member.acceptedAt !== null && member.revokedAt === null;
}

/** May this helper upload documents to this case right now?
 *  All three must hold: accepted, not revoked, uploads granted. */
export function helperCanUpload(member: HelperMember): boolean {
  return helperMemberIsActive(member) && member.canUploadDocs === true;
}

/** May this member row touch this case at all? (The app-layer
 *  mirror of is_case_participant() for helpers.) */
export function helperCanAccessCase(
  member: HelperMember,
  caseId: string
): boolean {
  return helperMemberIsActive(member) && member.caseId === caseId;
}

// ---------------------------------------------------------------------------
// Scoped helper case view — the checklist, the missing items, the
// status. Invoices and messages are replaced by a redaction notice
// and are NEVER in the returned object.
// ---------------------------------------------------------------------------

export interface HelperChecklistItem {
  label: string;
  /** packet_audit_items status: passed / failed / pending / skipped */
  status: string;
  blocking: boolean;
}

export interface HelperCaseShared {
  status: string;
  statusLabel: string;
  nextStep: string;
  forms: string[];
  /** Packet audit items (the document checklist), if audited. */
  checklist: HelperChecklistItem[];
  audited: boolean;
  /** Missing-document inbox titles, still missing. */
  missingDocuments: string[];
  documents: {
    total: number;
    accepted: number;
    underReview: number;
    retakeRequested: number;
    uploaded: number;
  };
  agencyStatus: { status: string; at: string | null; source: string | null } | null;
}

export const HELPER_INVOICES_HIDDEN_REASON =
  "Payment details are never shown to a helper. Only the primary client — and their assigned preparer — can see invoices and payments.";
export const HELPER_MESSAGES_HIDDEN_REASON =
  "Messages are never shown to a helper. Only the primary client — and their assigned preparer — can see the message thread.";
export const HELPER_FULL_FILE_HIDDEN_REASON =
  "A helper sees the checklist and what is missing — not the documents themselves. Only the primary client and their assigned preparer can open the full file.";

export interface HelperCaseView {
  member: HelperMember;
  caseId: string;
  status: string;
  statusLabel: string;
  nextStep: string;
  forms: string[];
  checklist: HelperChecklistItem[];
  audited: boolean;
  missingDocuments: string[];
  documents: HelperCaseShared["documents"];
  agencyStatus: HelperCaseShared["agencyStatus"];
  canUploadDocs: boolean;
  invoices: HiddenSection;
  messages: HiddenSection;
  fullFile: HiddenSection;
}

/**
 * Scope the shared case content to what this helper may see. The
 * checklist, missing items, status and document COUNTS are shared;
 * invoices, messages and the full file are replaced by redaction
 * notices. The hidden data is NOT included in the returned object
 * at all. A revoked or unaccepted member gets no view — the caller
 * must 403 before calling this.
 */
export function scopeHelperCaseView(
  member: HelperMember,
  shared: HelperCaseShared
): HelperCaseView {
  if (!helperMemberIsActive(member)) {
    throw new Error("Helper access is not active for this case.");
  }
  return {
    member,
    caseId: member.caseId,
    status: shared.status,
    statusLabel: shared.statusLabel,
    nextStep: shared.nextStep,
    forms: shared.forms,
    checklist: shared.checklist,
    audited: shared.audited,
    missingDocuments: shared.missingDocuments,
    documents: shared.documents,
    agencyStatus: shared.agencyStatus,
    canUploadDocs: member.canUploadDocs,
    invoices: { hidden: true, reason: HELPER_INVOICES_HIDDEN_REASON },
    messages: { hidden: true, reason: HELPER_MESSAGES_HIDDEN_REASON },
    fullFile: { hidden: true, reason: HELPER_FULL_FILE_HIDDEN_REASON },
  };
}

export { isHiddenSection, redactSensitiveForLog };

// ---------------------------------------------------------------------------
// My-cases redaction — a helper case summary never carries invoices,
// client contact, or money. The provider (name + role) stays: the
// helper needs to know who the preparer is.
// ---------------------------------------------------------------------------

/** Strip a full MyCaseSummary down to what a helper may see. */
export function redactSummaryForHelper(
  summary: MyCaseSummary
): MyCaseSummary {
  return {
    ...summary,
    viaHelper: true,
    client: null,
    invoices: [],
    openInvoiceCents: 0,
    // The sponsor-qualifier line names an income shortfall in
    // dollars — financial detail a helper is never shown.
    qualifier: null,
    // Dec 4, 2026: the payment schedule is money too — a helper
    // never sees it.
    paymentSchedule: [],
  };
}

// ---------------------------------------------------------------------------
// Service-role reads (routes only — never from a client component).
// The caller is resolved from their Bearer token first; these reads
// are scoped by the account id, never by a client-supplied id.
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const bool = (v: unknown, fallback = false): boolean =>
  typeof v === "boolean" ? v : fallback;

export function helperMemberFromRow(row: Row): HelperMember {
  return {
    id: str(row.id),
    caseId: str(row.case_id),
    accountId: (row.account_id as string | null) ?? null,
    inviteId: (row.invite_id as string | null) ?? null,
    fullName: str(row.full_name),
    email: (row.email as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    canUploadDocs: bool(row.can_upload_docs, true),
    canViewInvoices: false,
    canViewMessages: false,
    acceptedAt: (row.accepted_at as string | null) ?? null,
    revokedAt: (row.revoked_at as string | null) ?? null,
    createdAt: str(row.created_at),
  };
}

/** The helper row linking this account to this case — or null.
 *  Only accepted, non-revoked rows count. */
export async function helperMemberForCase(
  admin: SupabaseClient,
  accountId: string,
  caseId: string
): Promise<HelperMember | null> {
  const { data, error } = await admin
    .from("case_family_members")
    .select(
      "id, case_id, account_id, invite_id, full_name, email, phone, can_upload_docs, can_view_invoices, can_view_messages, accepted_at, revoked_at, created_at"
    )
    .eq("case_id", caseId)
    .eq("account_id", accountId)
    .eq("relationship", "Helper")
    .not("accepted_at", "is", null)
    .is("revoked_at", null)
    .maybeSingle();
  if (error || !data) return null;
  return helperMemberFromRow(data as Row);
}

/** Every case this account actively helps with (accepted, not
 *  revoked). Used by /api/my-cases to add the helper's cases. */
export async function helperCasesForAccount(
  admin: SupabaseClient,
  accountId: string
): Promise<string[]> {
  const { data, error } = await admin
    .from("case_family_members")
    .select("case_id")
    .eq("account_id", accountId)
    .eq("relationship", "Helper")
    .not("accepted_at", "is", null)
    .is("revoked_at", null);
  if (error || !Array.isArray(data)) return [];
  return Array.from(
    new Set((data as Row[]).map((r) => str(r.case_id)).filter(Boolean))
  );
}

// ---------------------------------------------------------------------------
// Invite email — plain text, no PII beyond first names, no money,
// no sensitive identifiers. The 6-digit code is NEVER in this email:
// the client shares it with the helper verbally (the co-sponsor
// invite pattern in src/lib/invites.ts).
// ---------------------------------------------------------------------------

export function helperInviteEmailSubject(): string {
  return "You were invited to help with an immigration case — Immigration with NIPTEI";
}

export function helperInviteEmailText(args: {
  helperFirstName: string;
  inviterFirstName: string;
  caseForms: string;
  acceptLink: string;
  expiresAt: string;
}): string {
  const forms = args.caseForms || "their immigration case";
  return (
    `Hello ${args.helperFirstName},\n\n` +
    `${args.inviterFirstName} invited you to help with ${forms}. ` +
    `As a helper you can see the document checklist and what is missing, ` +
    `upload documents, and read the case status. You cannot see payment ` +
    `details, messages, or the full file, and you cannot sign or submit anything.\n\n` +
    `To accept, open this link and sign in (or register) with this email address, ` +
    `then enter the 6-digit code ${args.inviterFirstName} shares with you:\n${args.acceptLink}\n\n` +
    `This invite expires on ${args.expiresAt.slice(0, 10)}. ` +
    `If you were not expecting this invite, ignore it — nothing was shared with you.\n\n` +
    `Immigration with NIPTEI — not a law firm, not affiliated with USCIS. ` +
    `Questions? Call (772) 971-6129.`
  );
}
