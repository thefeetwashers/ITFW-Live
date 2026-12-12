# Supervisor sign-off — built Dec 12, 2026 (back-office sequence #7)

The Dec 12 back-office audit found the hole: the portal shipped two
UI components that call `/api/supervisor-signoff`, but no route, no
lib, and no table existed on main. This build lands the missing
pieces, recovering the Dec 3 Stream D design (which had been built
in a staging tree and never merged) and adapting the one part that
depended on schema main does not have.

## Founder's rule (Dec 3, 2026 ~4:24 PM)

A law student drafts a packet; it CANNOT be exported or filed until
the supervising attorney (or DOJ-accredited representative) clicks
"Approve". Approval unlocks export for THAT version only; a return
or a newer submission invalidates it. A return REQUIRES notes.

## What landed

- `supabase/migrations/0053_itfw_supervisor_signoff.sql` — the
  design's own table (recovered unchanged in schema): one row per
  submission, unique (case_id, version), CHECKs (decision matches
  status, approval requires reviewed_at + reviewed_by, return
  requires non-empty notes, student ≠ supervisor), RLS select-only
  for student / supervisor / admin / founder — writes only through
  the service-role routes. **FOUNDER ACTION: run it in Sitting A.**
  Until it runs, the routes answer honestly (500 naming the
  migration) and the export gate fails closed for student cases.
- `portal/src/lib/supervisorSignoff.ts` — pure helpers (versioning,
  latest, export gate, review permission, input validation, email
  copy) + the DB gate `checkStudentPacketApproval` +
  `insertSignoffThreadMessage`. `isEligibleSupervisor` (verified
  attorney / DOJ nonprofit) is defined here.
- `portal/src/app/api/supervisor-signoff/route.ts` — POST submit
  (assigned law student only), GET ?caseId= (history + gate for
  participants; everyone else 404), GET ?queue=submitted (the
  caller's own pending queue only).
- `portal/src/app/api/supervisor-signoff/review/route.ts` — POST
  decision: linked verified supervisor only, atomic
  still-submitted update, return requires notes.
- Export gate inserted in POST /api/generate-packet and
  GET /api/export/case: a student-assigned case whose latest
  version is not approved answers 403 `supervisor_signoff_required`.
  Non-student cases pass through unchanged.
- Audit: submit + both decisions write audit_log via
  lib/auditLog.ts (`supervisor_signoff_submitted` /
  `_approved` / `_returned`; ids + version + decision only — the
  return notes never enter the audit detail).
- Mounts (the components already on main were mounted nowhere):
  StudentSignoffPanel per assigned case on the student dashboard;
  SupervisorReviewQueue on the attorney and DOJ dashboards.
- Both POST routes are rate-limited (SUPERVISOR_SIGNOFF_LIMIT,
  20/min/account, the document-review tier). Notifications are
  in-app thread message + SES email with honest
  sent / failed / not_configured reporting; a notification failure
  never rolls back a recorded decision.

## The one adaptation — who the supervisor is

The Dec 3 design linked the supervisor through a magic-link invite
flow (migration 0051: `supervisor_invites` table +
`student_profiles.supervisor_account_id` + lib/supervisorInvites.ts
+ /api/supervisor-invites + /supervisor-invite/[token] page). **None
of that ever landed on main.** Rather than invent that schema, this
build reads the link main already ships: the supervisor-of-record
for a case is `case_student_assignments.assigned_by` (migration
0004) — the verified attorney / DOJ rep who assigned the student to
that case. The sign-off row stores that account as
supervisor_account_id at submit time, and review requires the
caller to be exactly that account (plus still verified). A verified
supervisor from another house sees nothing and can review nothing
(Two-House scoping).

## What remains unwired (deliberately, reported not built)

- The 0051 magic-link invite flow itself (invite / accept /
  expiry). The legal back office's supervisor-verification UI is
  example local state and calls no API. If the founder wants
  students to gain a supervisor WITHOUT a case assignment, that
  flow is its own build.
- The student panel's `invitePath` branch fires only when an
  assignment has no assigner (defensive; assigned_by is NOT NULL
  in migration 0004, so it should never fire in practice).
- Pre-existing, NOT touched: /api/export/case and
  /api/generate-packet caller-auth history (generate-packet was
  Bearer-fixed Dec 3; export/case still relies on the case id) —
  the sign-off gate does not change that surface.

## Checks

- scripts/smoke-supervisor-signoff.ts — 89 assertions (versioning,
  gate, sign-off recorded + audited, return-with-note,
  non-supervisor refused, unconnected supervisor refused,
  student reads outcome, migration shape, mounts, G-28 lock,
  prices untouched).
- Existing smoke battery A/B vs HEAD, tsc, production build — see
  the build report for the run.
