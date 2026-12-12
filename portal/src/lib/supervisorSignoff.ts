// Student supervisor sign-off workflow (Stream D design, Dec 3, 2026;
// route + lib landed on main Dec 12, 2026 — back-office sequence #7).
//
// FOUNDER'S RULE (Dec 3, 2026 ~4:24 PM): a law student drafts a packet;
// it CANNOT be exported or filed until the supervising attorney (or
// DOJ-accredited representative) clicks "Approve".
//
// WHAT A "PACKET" / "DRAFT" IS HERE (read from the code, not invented):
// there is NO standalone draft/packet row in this portal. The packet
// is the case's generated draft PDF from POST /api/generate-packet
// (audit 100% + paid-balance gates) and the case-file export from
// GET /api/export/case. A "student-drafted packet" is therefore a
// packet for a case that has a row in case_student_assignments
// (migration 0004) — a case the verified supervisor explicitly
// assigned to the student. The sign-off gates THOSE cases' exports.
// A case with no student assignment is unaffected (preparer /
// attorney packets export exactly as before).
//
// VERSIONING: a "version" is the submission counter for one case,
// stored on the sign-off row itself (supervisor_signoffs.version,
// migration 0053). The first submit for a case is version 1; each
// resubmission after a return is the next integer (nextSignoffVersion).
// An approval records the version approved. Export is allowed only
// when the LATEST submission for the case is approved — a return, or
// a newer submission, invalidates the previous approval, because the
// latest row is no longer an approval. No separate version column on
// cases was added: cases has no draft-version field, and inventing
// one would split the version truth across two tables.
//
// WHO CAN SUBMIT: only the owning student — the law_student caller
// whose id appears in case_student_assignments for that case. The
// supervisor NEVER submits for the student, and can NEVER approve
// their own draft as a student: the review route requires role
// attorney/nonprofit AND the caller to be the linked supervisor, and
// a law_student caller is rejected outright (canReviewSignoff).
//
// WHO THE SUPERVISOR IS (Dec 12, 2026 adaptation — read before
// changing): the Dec 3 design linked the supervisor through the
// magic-link invite flow (student_profiles.supervisor_account_id,
// migration 0051). That flow NEVER landed on main — no 0051
// migration, no lib/supervisorInvites.ts, no /api/supervisor-invites
// routes exist in this tree. The supervisor link that DOES exist on
// main is the shipped schema: case_student_assignments.assigned_by
// (migration 0004) — the verified attorney / DOJ representative who
// assigned the student to that case. That account is the
// supervisor-of-record for the case, and the routes read it from
// there. If the 0051 invite flow is ever built, this link source is
// the one place to revisit. isEligibleSupervisor is defined HERE
// (same predicate the Dec 3 design specified) because
// lib/supervisorInvites.ts does not exist on main.
//
// NO SUPERVISOR YET: fail closed. Submit returns 409 with
// NO_SUPERVISOR_LINKED_MESSAGE and a link to the legal back office.
// Never auto-assign a supervisor, never default to the founder (the
// founder is a preparer, not the student's supervisor).
//
// SAFETY RULES (do not weaken):
//   * The supervisor MUST be VERIFIED (isEligibleSupervisor — role
//     attorney/nonprofit AND is_verified AND verification_status =
//     'verified'). Re-checked at submit AND at review time; an
//     unverified supervisor fails closed.
//   * The student NEVER signs G-28: permissions.ts locks view_g28 /
//     sign_g28 for law_student at every tier (unchanged). This
//     workflow creates no G-28 path — approval unlocks EXPORT only.
//   * The student is never public: no professional_profiles row is
//     created anywhere in this flow.
//   * Immigration-only: supervisors are attorneys / DOJ nonprofits
//     only. Never tax preparers, notaries, or real-estate partners.
//   * Notifications are honest: in-app thread message + SES email to
//     the supervisor on submit, to the student on decision. If SES
//     is not configured the email is reported not_configured — never
//     claimed as sent. The notification gate follows the case-status
//     pattern (caseStatusSync.ts statusNotificationGate): no
//     notification goes out for a write that did not persist.
//   * Routes use the service client with participation enforced in
//     code (Dec 3 save-fix pattern); every write is verified by the
//     returned row; core failure → ok:false + 500.
//   * Every submit and every decision is written to audit_log via
//     lib/auditLog.ts (ids / version / decision only — never the
//     return notes, never names).
//
// This file is PURE + DB-helper only: no SES import, no Supabase
// client construction, so the smoke test can import the pure
// helpers with no DB, no network, no send. The routes do the sends.

import type { SupabaseClient } from "@supabase/supabase-js";

export type SignoffStatus = "submitted" | "approved" | "returned";
export type SignoffDecision = "approved" | "returned";

/** One row of public.supervisor_signoffs (migration 0053). */
export interface SupervisorSignoff {
  id: string;
  caseId: string;
  studentAccountId: string;
  supervisorAccountId: string;
  /** Submission counter for this case: 1 on first submit, +1 per resubmission. */
  version: number;
  status: SignoffStatus;
  /** Set only once reviewed: the decision recorded. */
  decision: SignoffDecision | null;
  /** Supervisor's notes on a return (required). Empty on approval. */
  notes: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
}

/**
 * Who may supervise a law student at all: a VERIFIED attorney or
 * DOJ-accredited representative (account role nonprofit). The Dec 3
 * design specified this exact predicate; it lives here because
 * lib/supervisorInvites.ts (the invite flow) never landed on main.
 */
export function isEligibleSupervisor(account: {
  role?: string | null;
  is_verified?: boolean | null;
  verification_status?: string | null;
} | null | undefined): boolean {
  if (!account) return false;
  if (account.role !== "attorney" && account.role !== "nonprofit") return false;
  if (account.is_verified !== true) return false;
  if (account.verification_status !== "verified") return false;
  return true;
}

export const NO_SUPERVISOR_LINKED_MESSAGE =
  "No supervisor is linked to this case assignment — the verified attorney or DOJ-accredited representative who assigned you to this case is your reviewer. Ask them to confirm the assignment from the legal back office before you submit a draft for review.";

export const SUPERVISOR_SIGNOFF_INVITE_PATH = "/legal-back-office";

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Next version for a case: max existing version + 1 (1 when none). */
export function nextSignoffVersion(existingVersions: number[]): number {
  if (existingVersions.length === 0) return 1;
  return Math.max(...existingVersions) + 1;
}

/** The latest submission for a case: highest version; ties broken by
 *  latest submittedAt. Returns null when there are no submissions. */
export function latestSignoff(
  records: Pick<SupervisorSignoff, "version" | "submittedAt">[]
): SupervisorSignoff | null {
  if (records.length === 0) return null;
  let best = records[0] as SupervisorSignoff;
  for (const r of records.slice(1) as SupervisorSignoff[]) {
    if (
      r.version > best.version ||
      (r.version === best.version && r.submittedAt >= best.submittedAt)
    ) {
      best = r;
    }
  }
  return best;
}

/** Export is unlocked ONLY when the latest submission for the case is
 *  an approval. A return, a newer submission, or no submission at all
 *  all lock the export — the previous approval never carries over to
 *  a new version. */
export function isExportUnlocked(
  records: Pick<SupervisorSignoff, "version" | "submittedAt" | "status" | "decision">[]
): boolean {
  const latest = latestSignoff(records);
  if (!latest) return false;
  return latest.status === "approved" && latest.decision === "approved";
}

/** Export-gate result for one case, from its sign-off rows. */
export function exportGateForCase(records: SupervisorSignoff[]): {
  studentDrafted: boolean;
  unlocked: boolean;
  currentVersion: number;
  latestStatus: SignoffStatus | null;
  reason: string;
} {
  const latest = latestSignoff(records);
  const unlocked = isExportUnlocked(records);
  return {
    // Whether the case is student-drafted is decided by the CALLER
    // (case_student_assignments rows), not here — this helper only
    // reads sign-off rows. studentDrafted is set by the gate below.
    studentDrafted: false,
    unlocked,
    currentVersion: latest ? latest.version : 0,
    latestStatus: latest ? latest.status : null,
    reason: !latest
      ? "No draft has been submitted for supervisor review yet."
      : latest.status === "approved"
        ? `Version ${latest.version} approved by the supervisor.`
        : latest.status === "returned"
          ? `Version ${latest.version} was returned by the supervisor with notes — resubmit as a new version.`
          : `Version ${latest.version} is waiting for supervisor review.`,
  };
}

/**
 * The export gate, against the live DB (service client, routes only).
 * A case is student-drafted when case_student_assignments has a row
 * for it. Student-drafted packets export ONLY when the latest
 * submission is approved; every other case exports as before.
 * Returns studentDrafted=false + unlocked=true for non-student cases.
 * Until migration 0053 runs, the sign-offs read errors and a
 * student-drafted case fails CLOSED (studentDrafted=true,
 * unlocked=false) — the gate never guesses an approval.
 */
export async function checkStudentPacketApproval(
  admin: SupabaseClient,
  caseId: string
): Promise<{
  studentDrafted: boolean;
  unlocked: boolean;
  currentVersion: number;
  latestStatus: SignoffStatus | null;
  reason: string;
  error?: string;
}> {
  const { data: assignments, error: assignError } = await admin
    .from("case_student_assignments")
    .select("student_id")
    .eq("case_id", caseId);
  if (assignError) {
    // Fail closed: if the assignment read fails, do not guess.
    return {
      studentDrafted: false,
      unlocked: false,
      currentVersion: 0,
      latestStatus: null,
      reason: "Supervisor sign-off could not be checked — export blocked.",
      error: assignError.message,
    };
  }
  if (!assignments || assignments.length === 0) {
    return {
      studentDrafted: false,
      unlocked: true,
      currentVersion: 0,
      latestStatus: null,
      reason: "No law student is assigned to this case — no supervisor sign-off applies.",
    };
  }
  const { data: rows, error: signoffError } = await admin
    .from("supervisor_signoffs")
    .select("id, case_id, student_account_id, supervisor_account_id, version, status, decision, notes, submitted_at, reviewed_at, reviewed_by, created_at")
    .eq("case_id", caseId)
    .order("version", { ascending: true });
  if (signoffError) {
    return {
      studentDrafted: true,
      unlocked: false,
      currentVersion: 0,
      latestStatus: null,
      reason: "Supervisor sign-off could not be checked — export blocked.",
      error: signoffError.message,
    };
  }
  const records = ((rows ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    caseId: String(r.case_id),
    studentAccountId: String(r.student_account_id),
    supervisorAccountId: String(r.supervisor_account_id),
    version: Number(r.version),
    status: r.status as SignoffStatus,
    decision: (r.decision as SignoffDecision | null) ?? null,
    notes: (r.notes as string | null) ?? null,
    submittedAt: String(r.submitted_at),
    reviewedAt: (r.reviewed_at as string | null) ?? null,
    reviewedBy: (r.reviewed_by as string | null) ?? null,
    createdAt: String(r.created_at),
  }));
  const gate = exportGateForCase(records);
  return { ...gate, studentDrafted: true };
}

/** Who may review (approve / return) a sign-off. Fail closed. */
export function canReviewSignoff(
  caller: {
    id: string;
    role?: string | null;
    is_verified?: boolean | null;
    verification_status?: string | null;
  } | null | undefined,
  record: Pick<SupervisorSignoff, "supervisorAccountId" | "studentAccountId" | "status">
): { allowed: boolean; reason: string } {
  if (!caller) return { allowed: false, reason: "Sign in first — no account was found." };
  if (caller.role === "law_student") {
    return {
      allowed: false,
      reason: "A law student can never approve a draft — only the linked supervising attorney or DOJ-accredited representative approves.",
    };
  }
  if (caller.role === "staff") {
    return {
      allowed: false,
      reason: "Staff can never approve a draft — only the linked supervising attorney or DOJ-accredited representative personally approves. Staff do the shop's clerical work only.",
    };
  }
  if (!isEligibleSupervisor(caller)) {
    return {
      allowed: false,
      reason: "Only a verified attorney or DOJ-accredited representative can review a student draft. Your account is not verified as one, so nothing was recorded.",
    };
  }
  if (caller.id !== record.supervisorAccountId) {
    return {
      allowed: false,
      reason: "Only the student's linked supervisor can review this draft — you are not the linked supervisor for this case.",
    };
  }
  if (caller.id === record.studentAccountId) {
    return {
      allowed: false,
      reason: "A supervisor can never approve their own draft as a student.",
    };
  }
  if (record.status !== "submitted") {
    return {
      allowed: false,
      reason: `This draft was already ${record.status} — a reviewed draft cannot be reviewed again. The student must submit a new version.`,
    };
  }
  return { allowed: true, reason: "" };
}

/** Validate a review decision. A return MUST carry notes (the student
 *  sees them and resubmits); an approval needs none. */
export function validateReviewInput(args: {
  decision: unknown;
  notes: unknown;
}): string | null {
  if (args.decision !== "approved" && args.decision !== "returned") {
    return "Decision must be 'approved' or 'returned'. Nothing was recorded.";
  }
  if (args.decision === "returned") {
    const notes = typeof args.notes === "string" ? args.notes.trim() : "";
    if (!notes) {
      return "Returning a draft requires notes — the student needs to know what to fix. Nothing was recorded.";
    }
    if (notes.length > 5000) return "Return notes are too long (max 5000 characters). Nothing was recorded.";
  }
  return null;
}

/** Email to the SUPERVISOR when a student submits a draft. Subject
 *  carries no PII beyond the case reference — no names in the subject. */
export function signoffSubmittedEmailText(args: {
  supervisorName: string;
  studentName: string;
  caseId: string;
  forms: string[];
  version: number;
}): string {
  return (
    `Hello ${args.supervisorName},\n\n` +
    `${args.studentName} submitted a packet draft for your review on Immigration with NIPTEI.\n\n` +
    `Case: ${args.caseId.slice(0, 8)}…\n` +
    `Forms: ${args.forms.length > 0 ? args.forms.join(", ") : "No forms on file"}\n` +
    `Version: ${args.version}\n\n` +
    `Review it in your dashboard (Attorney / DOJ dashboard → Student draft review queue) and click Approve or Return with notes. The packet cannot be exported until you approve this version.\n\n` +
    `The student never signs a G-28 and never appears in the public directory.\n\n` +
    `Immigration with NIPTEI — https://immigration.niptei.com`
  );
}

/** Email to the STUDENT when the supervisor decides. */
export function signoffDecisionEmailText(args: {
  studentName: string;
  supervisorName: string;
  caseId: string;
  version: number;
  decision: SignoffDecision;
  notes?: string | null;
}): string {
  if (args.decision === "approved") {
    return (
      `Hello ${args.studentName},\n\n` +
      `${args.supervisorName} APPROVED version ${args.version} of your packet draft for case ${args.caseId.slice(0, 8)}… on Immigration with NIPTEI.\n\n` +
      `The packet can now be exported. This approval covers version ${args.version} only — if you change the draft and resubmit, the new version needs a fresh approval.\n\n` +
      `Immigration with NIPTEI — https://immigration.niptei.com`
    );
  }
  return (
    `Hello ${args.studentName},\n\n` +
    `${args.supervisorName} RETURNED version ${args.version} of your packet draft for case ${args.caseId.slice(0, 8)}… on Immigration with NIPTEI.\n\n` +
    `Supervisor's notes:\n${args.notes ?? ""}\n\n` +
    `Fix what the notes ask for, then resubmit — the resubmission becomes a new version and needs a fresh approval. The previous approval (if any) does not carry over.\n\n` +
    `Immigration with NIPTEI — https://immigration.niptei.com`
  );
}

/**
 * Store the in-app copy of a sign-off notification in the unified
 * thread (messages, 0001) and record its delivery in message_sends
 * (0014, portal_chat / sent). Written as a small local helper (not
 * caseStatusSync.insertCaseThreadMessage) because that helper's
 * sender roles exclude law_student — but law_student IS a valid
 * account_role (migration 0003), and the student is the sender of a
 * submission notice. Never throws — callers record the failure
 * honestly instead.
 */
export async function insertSignoffThreadMessage(
  supabase: SupabaseClient,
  args: {
    caseId: string;
    senderId: string;
    senderRole: "law_student" | "attorney" | "nonprofit";
    recipientId: string;
    recipientRole: "attorney" | "nonprofit" | "law_student";
    body: string;
  }
): Promise<{ ok: boolean; messageId: string | null; error?: string }> {
  try {
    const { data, error } = await supabase
      .from("messages")
      .insert({
        case_id: args.caseId,
        sender_id: args.senderId,
        sender_role: args.senderRole,
        recipient_id: args.recipientId,
        recipient_role: args.recipientRole,
        body_original: args.body,
        original_language: "en",
      })
      .select("id")
      .single();
    if (error || !data?.id) {
      return { ok: false, messageId: null, error: error?.message ?? "Message insert returned no row." };
    }
    const { error: sendError } = await supabase.from("message_sends").insert({
      message_id: data.id,
      channel: "portal_chat",
      delivery_status: "sent",
      provider: "portal",
    });
    if (sendError) {
      return { ok: true, messageId: data.id, error: `Message stored, delivery row failed: ${sendError.message}` };
    }
    return { ok: true, messageId: data.id };
  } catch (err) {
    return {
      ok: false,
      messageId: null,
      error: err instanceof Error ? err.message : "Message insert failed.",
    };
  }
}
