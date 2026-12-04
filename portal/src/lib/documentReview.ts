// Document review decisions (Dec 3, 2026 — professional dashboards).
//
// Pure functions — no Supabase, no secrets — so the smoke test can
// prove them without a database. The route does the loading
// (resolveDiyCaller, then the document + case rows + the caller's
// role via the service-role client) and calls these decisions; a
// denied caller gets the same "Case not found" as a missing case
// (never a leak that the case exists), exactly like POST
// /api/notify-stage and POST /api/generate-packet.
//
// Policy (mirrors caseAuth.ts):
//   * admin / founder — every case, every decision.
//   * preparer / attorney / nonprofit ("provider") — only cases
//     assigned to them (cases.assigned_provider_id); every decision.
//   * law_student — only cases assigned to them through
//     case_student_assignments (migration 0004); UNDER_REVIEW only.
//     A student flags a document for the supervisor — accepting a
//     document or requesting a retake is a professional
//     determination, and the supervisor sign-off gate
//     (/api/supervisor-signoff) still applies on top for export.
//   * the case's own client — NEVER reviews their own documents.
//     Review is a professional action; the client uploads.
//   * any other role — nothing.
//
// The documents table (migration 0001) already carries the storage:
// review_status enum ('uploaded','under_review','accepted',
// 'retake_requested'), retake_note, reviewed_by, reviewed_at. This
// lib decides WHO may write those columns; it creates no table.

import type { MyCasesScope } from "./caseReadiness";

export type ReviewDecision = "accepted" | "retake_requested" | "under_review";

export const REVIEW_DECISIONS: readonly ReviewDecision[] = [
  "accepted",
  "retake_requested",
  "under_review",
];

export function isReviewDecision(value: unknown): value is ReviewDecision {
  return (
    typeof value === "string" &&
    (REVIEW_DECISIONS as readonly string[]).includes(value)
  );
}

/** Retake-note languages: the note is typed by the reviewer in the
 *  client's preferred language (the queue returns
 *  clientPreferredLanguage and defaults the selector to it), so the
 *  client reads it in their own language. EN/ES/HT only — the
 *  platform's reminder languages (see overdueReminders.ts). No
 *  language column is stored — the note is written in the client's
 *  language at the time it is written. */
export const RETAKE_NOTE_LANGUAGES = ["en", "es", "ht"] as const;
export type RetakeNoteLanguage = (typeof RETAKE_NOTE_LANGUAGES)[number];

export function isRetakeNoteLanguage(
  value: unknown
): value is RetakeNoteLanguage {
  return (
    typeof value === "string" &&
    (RETAKE_NOTE_LANGUAGES as readonly string[]).includes(value)
  );
}

export function validateRetakeNote(
  decision: ReviewDecision,
  note: unknown
): { ok: true; note: string | null } | { ok: false; error: string } {
  if (decision !== "retake_requested") {
    // Accepted / under-review: an optional short note is allowed.
    if (note === undefined || note === null || note === "") {
      return { ok: true, note: null };
    }
    if (typeof note !== "string" || note.trim().length === 0) {
      return { ok: true, note: null };
    }
    if (note.trim().length > 500) {
      return { ok: false, error: "A note must be 500 characters or fewer." };
    }
    return { ok: true, note: note.trim() };
  }
  // A retake without a reason leaves the client guessing what was
  // wrong with the upload — the note is mandatory here.
  if (typeof note !== "string" || note.trim().length === 0) {
    return {
      ok: false,
      error:
        "A retake needs a short note saying what is wrong (for example: blurry, wrong document, expired).",
    };
  }
  if (note.trim().length > 500) {
    return { ok: false, error: "A retake note must be 500 characters or fewer." };
  }
  return { ok: true, note: note.trim() };
}

/** Who may take a review decision on a document in a case.
 *  `isAssignedProvider` — cases.assigned_provider_id is the caller.
 *  `isAssignedStudent` — a case_student_assignments row links the
 *  caller (law_student) to the case. */
export function canReviewDocument(args: {
  scope: MyCasesScope;
  decision: ReviewDecision;
  isAssignedProvider: boolean;
  isAssignedStudent: boolean;
}): boolean {
  if (args.scope.kind === "admin") return true;
  if (args.scope.kind === "provider" && args.isAssignedProvider) return true;
  if (
    args.scope.kind === "client" &&
    args.isAssignedStudent &&
    args.decision === "under_review"
  ) {
    // law_student maps to the "client" scope kind in myCasesScope
    // (see caseReadiness.ts) — the student check is the assignment
    // row, not the scope. Under review only; accept / retake need
    // the assigned provider or the supervisor.
    return true;
  }
  return false;
}

/** Human label for a review status — used by the queue UI. Never a
 *  claim about USCIS; only about the platform's own review. */
export function reviewStatusLabel(status: string): string {
  switch (status) {
    case "accepted":
      return "Accepted";
    case "retake_requested":
      return "Retake requested";
    case "under_review":
      return "Under review";
    case "uploaded":
      return "Uploaded — awaiting review";
    default:
      return status;
  }
}
