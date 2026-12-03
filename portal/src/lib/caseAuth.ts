// Per-case authorisation decisions (Dec 3, 2026 — security/auth fixes,
// go-live audit blockers B4/B5).
//
// Pure functions — no Supabase, no secrets — so the smoke test can prove
// them with fake scopes. The routes do the loading (resolveDiyCaller,
// then the case row + the caller's role via the service-role client)
// and call these decisions; a denied caller gets the same
// "Case not found" as a missing case (never a leak that the case exists),
// exactly like POST /api/case-status.
//
// Policy (mirrors myCasesScope in src/lib/caseReadiness.ts):
//   * admin / founder — every case (founder-routing decision §7a).
//   * preparer / attorney / nonprofit ("provider") — only cases
//     assigned to them (cases.assigned_provider_id).
//   * client / law_student ("client" kind) — only their own cases
//     (cases.client_id). A law student drafts under a supervisor;
//     the supervisor sign-off gate in /api/generate-packet still
//     applies on top, and a student is NOT a participant in a case
//     they do not own.
//   * any other role — nothing.
//
// The two decisions differ on purpose:
//   * NOTIFY (POST /api/notify-stage) — sending email to recipients
//     the caller names. Only the assigned provider / admin / founder
//     may trigger it. The case's own client may NOT: a client
//     triggering notifications could send platform email to arbitrary
//     addresses from updates@niptei.com. (Readiness audit defect:
//     the route used to take recipients straight from the body with
//     no caller check at all.)
//   * GENERATE PACKET (POST /api/generate-packet) — the DIY flow
//     (the client prints their own packet after paying) and the
//     preparer flow (the assigned provider drafts it) both call this
//     route, so the case's own client IS allowed here, alongside the
//     assigned provider and admin/founder. Anyone else is a stranger
//     to the case. (Family-helper report: PRE-PUSH BLOCKER — the
//     route enforced no caller authentication at all.)
import type { MyCasesScope } from "./caseReadiness";

/** Who may trigger a notification for a case: admin, or the case's
 *  assigned provider. The client may not trigger notifications about
 *  their own case (the recipients come from the request body). */
export function canNotifyForCase(
  scope: MyCasesScope,
  isAssignedProvider: boolean
): boolean {
  if (scope.kind === "admin") return true;
  if (scope.kind === "provider" && isAssignedProvider) return true;
  return false;
}

/** Who may generate a packet for a case: admin, the case's own
 *  client (the DIY flow), or the case's assigned provider (the
 *  preparer/attorney flow). Anyone else is a stranger to the case. */
export function canGeneratePacketForCase(
  scope: MyCasesScope,
  isCaseClient: boolean,
  isAssignedProvider: boolean
): boolean {
  if (scope.kind === "admin") return true;
  if (scope.kind === "client" && isCaseClient) return true;
  if (scope.kind === "provider" && isAssignedProvider) return true;
  return false;
}

/** Who may save a bundle / single-form selection to a case: admin,
 *  the case's own client, the case's assigned provider, or a law
 *  student assigned to the case through case_student_assignments
 *  (drafting only — the supervisor sign-off gate still applies on
 *  top for export). Anyone else is a stranger to the case. */
export function canManageCaseForms(
  scope: MyCasesScope,
  isCaseClient: boolean,
  isAssignedProvider: boolean,
  isAssignedStudent: boolean
): boolean {
  if (scope.kind === "admin") return true;
  if (scope.kind === "client" && isCaseClient) return true;
  if (scope.kind === "provider" && isAssignedProvider) return true;
  if (scope.kind === "client" && isAssignedStudent) return true;
  return false;
}
