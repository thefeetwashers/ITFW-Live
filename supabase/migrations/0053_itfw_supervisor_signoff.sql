-- ============================================================================
-- ITFW Live — Supabase Migration 0053: student supervisor sign-off
-- Run AFTER migrations 0001–0004, in order (needs cases, accounts,
-- case_student_assignments, set_updated_at() from 0003, and the
-- current_account_id() / current_account_role() helpers).
-- Do NOT run live until the founder / browser task says so. If any
-- statement errors, STOP and report the error verbatim.
--
-- WHAT THIS IS (Stream D design, Dec 3, 2026; landed on main
-- Dec 12, 2026 with the routes — back-office sequence #7;
-- portal/docs/supervisor-signoff-2026-12-12.md):
--
--   Founder's rule (Dec 3, 2026 ~4:24 PM): a law student drafts a
--   packet; it CANNOT be exported or filed until the supervising
--   attorney (or DOJ-accredited representative) clicks "Approve".
--
--   public.supervisor_signoffs — one row per draft submission for
--   review. The "packet" is the case's generated draft PDF
--   (POST /api/generate-packet) / case-file export
--   (GET /api/export/case); there is NO standalone draft/packet row
--   in this portal, so the sign-off row IS the version record:
--
--     * case_id — the case the draft belongs to.
--     * student_account_id — the submitting law student (must have
--       a case_student_assignments row for this case, migration 0004).
--     * supervisor_account_id — the student's supervisor OF RECORD
--       for this case: the verified attorney / DOJ rep who assigned
--       the student to the case (case_student_assignments.assigned_by,
--       migration 0004), copied onto the row at submit time by the
--       route. (The Dec 3 design named a magic-link link,
--       student_profiles.supervisor_account_id from a migration
--       0051 — that flow never landed on main, so the assignment
--       row is the shipped link. See lib/supervisorSignoff.ts.)
--     * version — submission counter for this case: 1 on first
--       submit, +1 on each resubmission after a return. The approval
--       records the version approved; export is allowed only when
--       the LATEST submission is approved, so a return — or a newer
--       submission — invalidates the previous approval.
--     * status — submitted | approved | returned.
--     * decision — approved | returned, set at review time (NULL
--       while submitted).
--     * notes — the supervisor's return notes (REQUIRED on a
--       return, enforced by CHECK below). The student sees them and
--       resubmits as a new version.
--     * submitted_at / reviewed_at / reviewed_by — who + when,
--       for both the submission and the decision. The routes also
--       write audit_log rows (supervisor_signoff_submitted /
--       supervisor_signoff_approved / supervisor_signoff_returned).
--
-- SAFETY:
--   * The supervisor MUST be VERIFIED (role attorney/nonprofit AND
--     is_verified AND verification_status = 'verified'). Enforced
--     server-side in the routes at submit AND review time — the DB
--     cannot check accounts.verification_status cheaply per row, so
--     the routes re-check it on every call and fail closed.
--   * A student NEVER signs G-28: permissions.ts locks view_g28 /
--     sign_g28 for law_student at every tier (unchanged). Approval
--     unlocks EXPORT only — it creates no G-28 path.
--   * A student is never public: no professional_profiles row is
--     created by this flow.
--   * RLS: no anon access. The student reads their own rows, the
--     supervisor reads rows where they are the supervisor,
--     founder/admin read all. Writes go through the service-role
--     API routes only (no INSERT/UPDATE/DELETE policy for
--     authenticated users), so a client can never mint or approve a
--     sign-off by direct SQL — the service-role-writes pattern used
--     across the portal.
--   * DB-level guards: an approval requires reviewed_at +
--     reviewed_by; a return requires non-empty notes; decision is
--     NULL exactly while status is submitted.
--
-- No seed rows, no keys, no passwords. No DOB, A-Number, SSN,
-- passport number, or income figure is stored here.
-- ============================================================================

create table if not exists public.supervisor_signoffs (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  student_account_id uuid not null references public.accounts(id) on delete cascade,
  supervisor_account_id uuid not null references public.accounts(id) on delete cascade,
  version integer not null check (version >= 1),
  status text not null default 'submitted'
    check (status in ('submitted', 'approved', 'returned')),
  decision text check (decision in ('approved', 'returned')),
  notes text,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.accounts(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supervisor_signoffs_unique_case_version unique (case_id, version),
  constraint supervisor_signoffs_decision_matches_status check (
    (status = 'submitted' and decision is null)
    or (status = 'approved' and decision = 'approved')
    or (status = 'returned' and decision = 'returned')
  ),
  constraint supervisor_signoffs_approved_needs_review check (
    (status <> 'approved') or (reviewed_at is not null and reviewed_by is not null)
  ),
  constraint supervisor_signoffs_returned_needs_notes check (
    (status <> 'returned') or (notes is not null and btrim(notes) <> '')
  ),
  constraint supervisor_signoffs_student_not_supervisor check (
    student_account_id <> supervisor_account_id
  )
);

create index if not exists supervisor_signoffs_case_version_idx
  on public.supervisor_signoffs (case_id, version desc);
create index if not exists supervisor_signoffs_supervisor_idx
  on public.supervisor_signoffs (supervisor_account_id, status, created_at desc);
create index if not exists supervisor_signoffs_student_idx
  on public.supervisor_signoffs (student_account_id, created_at desc);

alter table public.supervisor_signoffs enable row level security;

-- The student reads their own submissions; the supervisor reads the
-- drafts submitted to them; founder/admin read all.
drop policy if exists supervisor_signoffs_select_own on public.supervisor_signoffs;
create policy supervisor_signoffs_select_own on public.supervisor_signoffs for select
  using (student_account_id = public.current_account_id()
    or supervisor_account_id = public.current_account_id()
    or public.current_account_role() in ('admin', 'founder'));

-- No INSERT / UPDATE / DELETE policy for authenticated users: writes
-- go through the service-role API routes only
-- (POST /api/supervisor-signoff, POST /api/supervisor-signoff/review),
-- which enforce the verified-supervisor, linked-supervisor,
-- student-cannot-approve, and return-needs-notes rules.

drop trigger if exists set_updated_at_supervisor_signoffs on public.supervisor_signoffs;
create trigger set_updated_at_supervisor_signoffs before update on public.supervisor_signoffs
  for each row execute function public.set_updated_at();

comment on table public.supervisor_signoffs is
  'Student packet sign-off (Migration 0053, founder rule Dec 3, 2026): a law student submits a case draft for supervisor review; the supervising attorney / DOJ rep approves (unlocks export for that version) or returns it with notes. Version is the per-case submission counter; export is allowed only when the latest submission is approved.';

-- ============================================================================
-- END OF 0053. After running: student drafts submit for review, the
-- supervisor approves or returns with notes, and the export gate in
-- POST /api/generate-packet and GET /api/export/case blocks any
-- student-drafted packet whose latest version is not approved.
-- ============================================================================
