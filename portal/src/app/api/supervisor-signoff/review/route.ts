// POST /api/supervisor-signoff/review — the supervising attorney (or
// DOJ-accredited representative) approves a student draft or returns
// it with notes (Stream D design, Dec 3, 2026; landed on main
// Dec 12, 2026 — back-office sequence #7).
//
// FOUNDER'S RULE (Dec 3, 2026 ~4:24 PM): a law student drafts a packet;
// it CANNOT be exported or filed until the supervising attorney (or
// DOJ-accredited representative) clicks "Approve". The approval is
// recorded here — who, when, what version — and unlocks export for
// THAT version only. A return, or a newer submission, invalidates
// the previous approval.
//
// GATES (checked here, server-side, every call):
//   * Caller identified by Supabase Auth access token (Bearer) —
//     never by an account id in the request.
//   * Caller must be a VERIFIED attorney / DOJ rep (isEligibleSupervisor)
//     AND the linked supervisor for this draft (canReviewSignoff —
//     the supervisor recorded on the sign-off row, which the submit
//     route took from case_student_assignments.assigned_by). A law
//     student caller is rejected outright — a student can never
//     approve a draft, not even their own, not even as a supervisor.
//     A verified supervisor from another house (not the assigner of
//     this case) is rejected the same way — Two-House scoping.
//   * Only a "submitted" draft can be reviewed; a reviewed draft
//     cannot be reviewed again (the student submits a new version).
//     The update is atomic (WHERE status = 'submitted') so two
//     simultaneous reviews cannot both land.
//   * A return REQUIRES notes (validateReviewInput) — the student
//     needs to know what to fix.
//   * The decision is recorded in audit_log (action
//     supervisor_signoff_approved / supervisor_signoff_returned;
//     ids + version + decision only — the return NOTES never go
//     into the audit detail).
//   * The student is notified in-app (thread message) + SES email on
//     the decision. Honest reporting: sent / failed / not_configured.
//     A notification failure never rolls back the decision (the row
//     persisted); the response says so.
//   * Approval unlocks EXPORT only — it creates no G-28 path and the
//     student never signs G-28 (permissions.ts, unchanged).
// Until Supabase env vars are set this route returns 501 and writes
// nothing. No keys in code.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { writeAuditLog } from "@/lib/auditLog";
import {
  SUPERVISOR_SIGNOFF_LIMIT,
  checkRateLimit,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";
import {
  UUID_RE,
  canReviewSignoff,
  insertSignoffThreadMessage,
  signoffDecisionEmailText,
  validateReviewInput,
  type SignoffDecision,
  type SupervisorSignoff,
} from "@/lib/supervisorSignoff";

export const runtime = "nodejs";

const NOT_CONFIGURED = {
  error:
    "Supervisor sign-off is not configured — Supabase env vars are not set, so nothing was recorded. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, and run migrations 0001–0004 and 0053 first.",
};

function clients() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) return null;
  return {
    anon: createClient(url, anonKey, { auth: { persistSession: false } }),
    admin: createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }),
  };
}

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asForms(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((f): f is string => typeof f === "string");
  if (typeof v === "string" && v.trim()) return [v.trim()];
  return [];
}

export async function POST(req: Request) {
  const cs = clients();
  if (!cs) return NextResponse.json(NOT_CONFIGURED, { status: 501 });

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) {
    return NextResponse.json({ error: "Sign in first — no access token was sent." }, { status: 401 });
  }
  const { data: userData, error: userError } = await cs.anon.auth.getUser(token);
  if (userError || !userData.user) {
    return NextResponse.json(
      { error: "Your login could not be verified. Sign in again." },
      { status: 401 }
    );
  }
  const { data: account, error: accountError } = await cs.admin
    .from("accounts")
    .select("id, role, full_name, email, is_verified, verification_status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle();
  if (accountError || !account) {
    return NextResponse.json(
      { error: "No Immigration account exists for this login." },
      { status: 403 }
    );
  }
  const caller = account as {
    id: string;
    role: string;
    full_name: string;
    email: string;
    is_verified: boolean;
    verification_status: string;
  };
  const limited = checkRateLimit(
    rateLimitKey("supervisor-signoff-review", req, caller.id),
    SUPERVISOR_SIGNOFF_LIMIT.limit,
    SUPERVISOR_SIGNOFF_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "draft reviews");
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const signoffId = asString(body.signoffId);
  const decision = asString(body.decision) as SignoffDecision;
  const notes = typeof body.notes === "string" ? body.notes : "";
  if (!signoffId || !UUID_RE.test(signoffId)) {
    return NextResponse.json(
      { error: "signoffId is required and must be a valid UUID." },
      { status: 400 }
    );
  }
  const inputError = validateReviewInput({ decision, notes });
  if (inputError) {
    return NextResponse.json({ error: inputError }, { status: 400 });
  }

  const { data: row, error: rowError } = await cs.admin
    .from("supervisor_signoffs")
    .select(
      "id, case_id, student_account_id, supervisor_account_id, version, status, decision, notes, submitted_at, reviewed_at, reviewed_by, created_at"
    )
    .eq("id", signoffId)
    .single();
  if (rowError || !row) {
    return NextResponse.json({ error: "Draft submission not found." }, { status: 404 });
  }
  const record = {
    id: String(row.id),
    caseId: String(row.case_id),
    studentAccountId: String(row.student_account_id),
    supervisorAccountId: String(row.supervisor_account_id),
    version: Number(row.version),
    status: row.status as SupervisorSignoff["status"],
    decision: (row.decision as SupervisorSignoff["decision"]) ?? null,
    notes: (row.notes as string | null) ?? null,
    submittedAt: String(row.submitted_at),
    reviewedAt: (row.reviewed_at as string | null) ?? null,
    reviewedBy: (row.reviewed_by as string | null) ?? null,
    createdAt: String(row.created_at),
  };

  // Only the linked, verified supervisor reviews — and only once.
  const review = canReviewSignoff(caller, record);
  if (!review.allowed) {
    return NextResponse.json({ error: review.reason }, { status: 403 });
  }

  // Atomic: only a still-submitted row moves. A second simultaneous
  // review finds no row and reports 409 instead of overwriting.
  const { data: updated, error: updateError } = await cs.admin
    .from("supervisor_signoffs")
    .update({
      status: decision,
      decision,
      notes: decision === "returned" ? notes.trim() : null,
      reviewed_at: new Date().toISOString(),
      reviewed_by: caller.id,
    })
    .eq("id", signoffId)
    .eq("status", "submitted")
    .select(
      "id, case_id, student_account_id, supervisor_account_id, version, status, decision, notes, submitted_at, reviewed_at, reviewed_by, created_at"
    )
    .single();
  if (updateError || !updated) {
    return NextResponse.json(
      {
        error:
          "This draft was already reviewed — a reviewed draft cannot be reviewed again. The student must submit a new version.",
      },
      { status: 409 }
    );
  }

  // Audit: the decision, the decider, and the timestamp are the
  // record (audit_log.created_at). Ids + version + decision only —
  // the return notes are NEVER copied into the audit detail.
  // Best-effort by design (writeAuditLog never fails the request).
  await writeAuditLog(cs.admin, {
    actorId: caller.id,
    action:
      decision === "approved"
        ? "supervisor_signoff_approved"
        : "supervisor_signoff_returned",
    entityType: "supervisor_signoff",
    entityId: signoffId,
    caseId: record.caseId,
    detail: { version: record.version, decision },
  });

  // Notify the student: in-app thread message + SES email. Honest
  // reporting — a notification failure never rolls back the decision.
  const { data: studentRow } = await cs.admin
    .from("accounts")
    .select("id, full_name, email")
    .eq("id", record.studentAccountId)
    .maybeSingle();
  const student = studentRow as { full_name: string; email: string | null } | null;
  const { data: caseRow } = await cs.admin
    .from("cases")
    .select("id, forms")
    .eq("id", record.caseId)
    .maybeSingle();
  const caseForms = asForms((caseRow as { forms?: unknown } | null)?.forms);
  const studentName = student?.full_name ?? "Law student";
  const decisionText =
    decision === "approved"
      ? `${caller.full_name} APPROVED version ${record.version} of your packet draft for case ${record.caseId.slice(0, 8)}…. The packet can now be exported. This approval covers version ${record.version} only — if you change the draft and resubmit, the new version needs a fresh approval.`
      : `${caller.full_name} RETURNED version ${record.version} of your packet draft for case ${record.caseId.slice(0, 8)}…. Supervisor's notes: ${notes.trim()} Fix what the notes ask for, then resubmit — the resubmission becomes a new version and needs a fresh approval.`;
  const thread = await insertSignoffThreadMessage(cs.admin, {
    caseId: record.caseId,
    senderId: caller.id,
    senderRole: caller.role as "attorney" | "nonprofit",
    recipientId: record.studentAccountId,
    recipientRole: "law_student",
    body: decisionText,
  });
  let email: { sent: boolean; status: "sent" | "failed" | "not_configured"; detail: string };
  if (!student?.email) {
    email = {
      sent: false,
      status: "failed",
      detail: "No email address is on file for the student, so no decision email was sent. The in-app notice was recorded.",
    };
  } else if (!isEmailConfigured()) {
    email = {
      sent: false,
      status: "not_configured",
      detail:
        "Email sending is not connected (AWS SES not configured), so no decision email was sent. The in-app notice was recorded.",
    };
  } else {
    const result = await sendEmail({
      to: student.email,
      subject: `Your packet draft was ${decision === "approved" ? "approved" : "returned"} — Immigration with NIPTEI`,
      text: signoffDecisionEmailText({
        studentName,
        supervisorName: caller.full_name,
        caseId: record.caseId,
        version: record.version,
        decision,
        notes: decision === "returned" ? notes.trim() : null,
      }),
    });
    email = result.ok
      ? { sent: true, status: "sent", detail: "Decision email sent to the student via AWS SES." }
      : {
          sent: false,
          status: "failed",
          detail: `The decision email could not be sent (${result.error}). The decision is recorded and the in-app notice was sent.`,
        };
  }

  return NextResponse.json({
    ok: true,
    signoff: {
      id: updated.id,
      caseId: updated.case_id,
      studentAccountId: updated.student_account_id,
      supervisorAccountId: updated.supervisor_account_id,
      version: updated.version,
      status: updated.status,
      decision: updated.decision,
      notes: updated.notes ?? null,
      submittedAt: updated.submitted_at,
      reviewedAt: updated.reviewed_at,
      reviewedBy: updated.reviewed_by,
      createdAt: updated.created_at,
    },
    forms: caseForms,
    email,
    thread: thread.ok
      ? { sent: true }
      : { sent: false, detail: thread.error ?? "In-app notice could not be recorded." },
    note:
      decision === "approved"
        ? `Version ${record.version} approved — the packet can now be exported. A new version needs a fresh approval.`
        : `Version ${record.version} returned with notes — the student resubmits as a new version.`,
  });
}
