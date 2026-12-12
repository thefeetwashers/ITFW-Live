// POST /api/supervisor-signoff — a law student submits a packet draft
// for supervisor review (Stream D design, Dec 3, 2026; landed on main
// Dec 12, 2026 — back-office sequence #7).
// GET  /api/supervisor-signoff?caseId=<uuid> — the sign-off history for
//      one case (student / linked supervisor / admin-founder only).
// GET  /api/supervisor-signoff?queue=submitted — the caller's pending
//      review queue (verified attorney / DOJ supervisor only).
//
// FOUNDER'S RULE (Dec 3, 2026 ~4:24 PM): a law student drafts a packet;
// it CANNOT be exported or filed until the supervising attorney (or
// DOJ-accredited representative) clicks "Approve". The approval is
// recorded in POST /api/supervisor-signoff/review and the export gate
// (POST /api/generate-packet, GET /api/export/case) reads it.
//
// GATES (checked here, server-side, every call):
//   * Caller identified by Supabase Auth access token (Bearer) —
//     never by an account id in the request.
//   * SUBMIT: caller role must be law_student AND assigned to the case
//     (case_student_assignments, migration 0004). The linked
//     supervisor is the assignment's assigned_by — the verified
//     attorney / DOJ rep who assigned the student to this case —
//     never from the request body, never auto-assigned, never
//     defaulted to the founder. (The Dec 3 design's magic-link link,
//     student_profiles.supervisor_account_id from migration 0051,
//     never landed on main; assigned_by is the shipped link. See
//     lib/supervisorSignoff.ts.) No linked supervisor → 409, nothing
//     written. Supervisor no longer verified → 403, nothing written.
//   * A version already waiting for review blocks a new submission
//     (409) — the student waits for the decision, then resubmits.
//   * The submission is recorded in audit_log (action
//     supervisor_signoff_submitted; ids + version only, no PII).
//   * The supervisor is notified in-app (thread message) + SES email
//     on submit. Honest reporting: sent / failed / not_configured —
//     never claimed as sent when it was not. A notification failure
//     never rolls back the submission (the row persisted); the
//     response says so.
//   * The student NEVER signs G-28 and never appears in the public
//     directory (permissions.ts, unchanged). This flow creates no
//     G-28 path — approval unlocks EXPORT only.
// Until Supabase env vars are set this route returns 501 and writes
// nothing. Until migration 0053 runs, reads of supervisor_signoffs
// fail honestly (500 naming the migration). No keys in code.
// Immigration-only: supervisors are attorneys / DOJ nonprofits only.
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
  NO_SUPERVISOR_LINKED_MESSAGE,
  SUPERVISOR_SIGNOFF_INVITE_PATH,
  UUID_RE,
  checkStudentPacketApproval,
  insertSignoffThreadMessage,
  isEligibleSupervisor,
  nextSignoffVersion,
  signoffSubmittedEmailText,
} from "@/lib/supervisorSignoff";

export const runtime = "nodejs";

const NOT_CONFIGURED = {
  error:
    "Supervisor sign-off is not configured — Supabase env vars are not set, so nothing was submitted. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, and run migrations 0001–0004 and 0053 first.",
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

type CallerAccount = {
  id: string;
  role: string;
  full_name: string;
  email: string;
  is_verified: boolean;
  verification_status: string;
};

async function callerAccount(
  cs: NonNullable<ReturnType<typeof clients>>,
  req: Request
): Promise<
  | { account: CallerAccount }
  | { error: string; status: 401 | 403 }
> {
  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return { error: "Sign in first — no access token was sent.", status: 401 };
  const { data: userData, error: userError } = await cs.anon.auth.getUser(token);
  if (userError || !userData.user) {
    return { error: "Your login could not be verified. Sign in again.", status: 401 };
  }
  const { data: account, error: accountError } = await cs.admin
    .from("accounts")
    .select("id, role, full_name, email, is_verified, verification_status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle();
  if (accountError || !account) {
    return { error: "No Immigration account exists for this login.", status: 403 };
  }
  return { account: account as CallerAccount };
}

function asString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

function asForms(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((f): f is string => typeof f === "string");
  if (typeof v === "string" && v.trim()) return [v.trim()];
  return [];
}

function publicSignoff(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: row.id,
    caseId: row.case_id,
    studentAccountId: row.student_account_id,
    supervisorAccountId: row.supervisor_account_id,
    version: row.version,
    status: row.status,
    decision: row.decision ?? null,
    notes: row.notes ?? null,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at ?? null,
    reviewedBy: row.reviewed_by ?? null,
    createdAt: row.created_at,
  };
}

export async function POST(req: Request) {
  const cs = clients();
  if (!cs) return NextResponse.json(NOT_CONFIGURED, { status: 501 });

  const caller = await callerAccount(cs, req);
  if ("error" in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const limited = checkRateLimit(
    rateLimitKey("supervisor-signoff", req, caller.account.id),
    SUPERVISOR_SIGNOFF_LIMIT.limit,
    SUPERVISOR_SIGNOFF_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "draft submissions");
  }
  // Only the owning law student submits — never the supervisor, never
  // anyone else, and never for a case the student is not assigned to.
  if (caller.account.role !== "law_student") {
    return NextResponse.json(
      {
        error:
          "Only a law student submits a draft for supervisor review. A supervisor approves from the review queue; a supervisor never submits for the student.",
      },
      { status: 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const caseId = asString(body.caseId);
  if (!caseId || !UUID_RE.test(caseId)) {
    return NextResponse.json(
      { error: "caseId is required and must be a valid UUID (cases.id)." },
      { status: 400 }
    );
  }

  // Case must exist (and gives the forms list for the notify email).
  const { data: caseRow, error: caseError } = await cs.admin
    .from("cases")
    .select("id, client_id, forms, status")
    .eq("id", caseId)
    .single();
  if (caseError || !caseRow) {
    return NextResponse.json({ error: `Case not found: ${caseId}.` }, { status: 404 });
  }
  const caseForms = asForms((caseRow as { forms?: unknown }).forms);

  // The student must be assigned to this case (migration 0004). The
  // assignment row also names the supervisor-of-record: assigned_by,
  // the verified attorney / DOJ rep who made the assignment.
  const { data: assignment, error: assignError } = await cs.admin
    .from("case_student_assignments")
    .select("student_id, assigned_by")
    .eq("case_id", caseId)
    .eq("student_id", caller.account.id)
    .maybeSingle();
  if (assignError || !assignment) {
    return NextResponse.json(
      {
        error:
          "You are not assigned to this case as a law student, so you cannot submit its draft for review. Only the assigned student submits; the supervisor assigns the case first.",
      },
      { status: 403 }
    );
  }

  // Linked supervisor — from the assignment (assigned_by), never from
  // the request, never auto-assigned, never the student themselves.
  const supervisorId = (assignment as { assigned_by?: string | null }).assigned_by;
  if (!supervisorId || supervisorId === caller.account.id) {
    return NextResponse.json(
      {
        error: NO_SUPERVISOR_LINKED_MESSAGE,
        invitePath: SUPERVISOR_SIGNOFF_INVITE_PATH,
      },
      { status: 409 }
    );
  }

  // The linked supervisor must still be a VERIFIED attorney / DOJ rep.
  const { data: supervisorRow } = await cs.admin
    .from("accounts")
    .select("id, role, full_name, email, is_verified, verification_status")
    .eq("id", supervisorId)
    .maybeSingle();
  const supervisor = supervisorRow as CallerAccount | null;
  if (!supervisor || !isEligibleSupervisor(supervisor)) {
    return NextResponse.json(
      {
        error:
          "The supervisor who assigned you to this case is no longer a verified attorney or DOJ-accredited representative, so this draft cannot be submitted for review. Ask a verified supervisor to assign the case from the legal back office.",
      },
      { status: 403 }
    );
  }

  // Existing submissions for this case (version counter + pending check).
  const { data: existing, error: existingError } = await cs.admin
    .from("supervisor_signoffs")
    .select("id, version, status")
    .eq("case_id", caseId)
    .order("version", { ascending: true });
  if (existingError) {
    return NextResponse.json(
      {
        error: `Could not read earlier submissions: ${existingError.message}. Migration 0053 may not have run yet. Nothing was submitted.`,
      },
      { status: 500 }
    );
  }
  const rows = (existing ?? []) as { version: number; status: string }[];
  const latest = rows.length > 0 ? rows[rows.length - 1] : null;
  if (latest && latest.status === "submitted") {
    return NextResponse.json(
      {
        error: `Version ${latest.version} is already waiting for your supervisor's review. Wait for the decision before submitting again — a new version is only needed after a return.`,
      },
      { status: 409 }
    );
  }
  const version = nextSignoffVersion(rows.map((r) => r.version));

  const { data: inserted, error: insertError } = await cs.admin
    .from("supervisor_signoffs")
    .insert({
      case_id: caseId,
      student_account_id: caller.account.id,
      supervisor_account_id: supervisor.id,
      version,
      status: "submitted",
    })
    .select(
      "id, case_id, student_account_id, supervisor_account_id, version, status, decision, notes, submitted_at, reviewed_at, reviewed_by, created_at"
    )
    .single();
  if (insertError || !inserted) {
    return NextResponse.json(
      {
        error: `The draft could not be submitted for review: ${insertError?.message ?? "unknown error"}. Nothing was recorded.`,
      },
      { status: 500 }
    );
  }

  // Audit: the submission is a sensitive write — record who + what
  // version in audit_log (ids / version / status only, never PII).
  // Best-effort by design (writeAuditLog never fails the request).
  await writeAuditLog(cs.admin, {
    actorId: caller.account.id,
    action: "supervisor_signoff_submitted",
    entityType: "supervisor_signoff",
    entityId: String((inserted as { id: string }).id),
    caseId,
    detail: { version, status: "submitted" },
  });

  // Notify the supervisor: in-app thread message + SES email. Honest
  // reporting — a notification failure never rolls back the submission
  // (the row persisted); the response says exactly what happened.
  const thread = await insertSignoffThreadMessage(cs.admin, {
    caseId,
    senderId: caller.account.id,
    senderRole: "law_student",
    recipientId: supervisor.id,
    recipientRole: supervisor.role as "attorney" | "nonprofit",
    body: `${caller.account.full_name} submitted version ${version} of the packet draft for case ${caseId.slice(0, 8)}… for your review. The packet cannot be exported until you approve this version. Review it in your dashboard → Student draft review queue.`,
  });
  let email: { sent: boolean; status: "sent" | "failed" | "not_configured"; detail: string };
  if (!supervisor.email) {
    email = {
      sent: false,
      status: "failed",
      detail: "No email address is on file for your supervisor, so no review email was sent. The in-app notice was recorded; tell your supervisor in person.",
    };
  } else if (!isEmailConfigured()) {
    email = {
      sent: false,
      status: "not_configured",
      detail:
        "Email sending is not connected (AWS SES not configured), so no review email was sent. The in-app notice was recorded; tell your supervisor in person.",
    };
  } else {
    const result = await sendEmail({
      to: supervisor.email,
      subject: "Student draft submitted for your review — Immigration with NIPTEI",
      text: signoffSubmittedEmailText({
        supervisorName: supervisor.full_name,
        studentName: caller.account.full_name,
        caseId,
        forms: caseForms,
        version,
      }),
    });
    email = result.ok
      ? { sent: true, status: "sent", detail: "Review email sent to your supervisor via AWS SES." }
      : {
          sent: false,
          status: "failed",
          detail: `The review email could not be sent (${result.error}). The submission is recorded and the in-app notice was sent — tell your supervisor in person.`,
        };
  }

  return NextResponse.json(
    {
      ok: true,
      signoff: publicSignoff(inserted as Record<string, unknown>),
      email,
      thread: thread.ok
        ? { sent: true }
        : { sent: false, detail: thread.error ?? "In-app notice could not be recorded." },
      note: "Version submitted. The packet cannot be exported until your supervisor approves this version.",
    },
    { status: 201 }
  );
}

export async function GET(req: Request) {
  const cs = clients();
  if (!cs) return NextResponse.json(NOT_CONFIGURED, { status: 501 });

  const caller = await callerAccount(cs, req);
  if ("error" in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const url = new URL(req.url);
  const caseId = url.searchParams.get("caseId") ?? "";
  const queue = url.searchParams.get("queue") ?? "";

  // --- Supervisor's pending review queue -------------------------------
  if (queue === "submitted") {
    if (!isEligibleSupervisor(caller.account)) {
      return NextResponse.json(
        {
          error:
            "Only a verified attorney or DOJ-accredited representative can list the student draft review queue.",
        },
        { status: 403 }
      );
    }
    const { data, error } = await cs.admin
      .from("supervisor_signoffs")
      .select(
        "id, case_id, student_account_id, supervisor_account_id, version, status, decision, notes, submitted_at, reviewed_at, reviewed_by, created_at"
      )
      .eq("supervisor_account_id", caller.account.id)
      .eq("status", "submitted")
      .order("submitted_at", { ascending: true });
    if (error) {
      return NextResponse.json(
        { error: `Could not list the review queue: ${error.message}. Migration 0053 may not have run yet.` },
        { status: 500 }
      );
    }
    const rows = (data ?? []) as Record<string, unknown>[];
    // Display names + forms for the queue (real rows only).
    const caseIds = Array.from(new Set(rows.map((r) => String(r.case_id))));
    const studentIds = Array.from(new Set(rows.map((r) => String(r.student_account_id))));
    const [casesRes, studentsRes] = await Promise.all([
      caseIds.length > 0
        ? cs.admin.from("cases").select("id, forms, status").in("id", caseIds)
        : Promise.resolve({ data: [] as unknown[] }),
      studentIds.length > 0
        ? cs.admin.from("accounts").select("id, full_name, email").in("id", studentIds)
        : Promise.resolve({ data: [] as unknown[] }),
    ]);
    const caseMap = new Map(
      ((casesRes.data ?? []) as { id: string; forms: unknown; status: string }[]).map((c) => [
        c.id,
        c,
      ])
    );
    const studentMap = new Map(
      ((studentsRes.data ?? []) as { id: string; full_name: string; email: string }[]).map((s) => [
        s.id,
        s,
      ])
    );
    return NextResponse.json({
      ok: true,
      queue: rows.map((r) => ({
        ...publicSignoff(r),
        studentName: studentMap.get(String(r.student_account_id))?.full_name ?? "Law student",
        studentEmail: studentMap.get(String(r.student_account_id))?.email ?? null,
        forms: asForms(caseMap.get(String(r.case_id))?.forms),
        caseStatus: caseMap.get(String(r.case_id))?.status ?? null,
      })),
    });
  }

  // --- Sign-off history for one case ------------------------------------
  if (!caseId || !UUID_RE.test(caseId)) {
    return NextResponse.json(
      { error: "Pass ?caseId=<uuid> or ?queue=submitted." },
      { status: 400 }
    );
  }
  const { data: rows, error } = await cs.admin
    .from("supervisor_signoffs")
    .select(
      "id, case_id, student_account_id, supervisor_account_id, version, status, decision, notes, submitted_at, reviewed_at, reviewed_by, created_at"
    )
    .eq("case_id", caseId)
    .order("version", { ascending: false });
  if (error) {
    return NextResponse.json(
      { error: `Could not list sign-offs: ${error.message}. Migration 0053 may not have run yet.` },
      { status: 500 }
    );
  }
  const list = (rows ?? []) as Record<string, unknown>[];
  // Participation: admin/founder, the student on a row, the supervisor
  // on a row, the assigned student for the case, or the supervisor who
  // assigned a student to the case (assigned_by). Everyone else gets
  // 404 (never confirm or deny the rows exist).
  const isAdmin = caller.account.role === "admin" || caller.account.role === "founder";
  let allowed =
    isAdmin ||
    list.some(
      (r) =>
        r.student_account_id === caller.account.id ||
        r.supervisor_account_id === caller.account.id
    );
  if (!allowed) {
    const { data: assignments } = await cs.admin
      .from("case_student_assignments")
      .select("student_id, assigned_by")
      .eq("case_id", caseId);
    const assignmentRows = (assignments ?? []) as {
      student_id: string;
      assigned_by: string | null;
    }[];
    allowed = assignmentRows.some(
      (a) => a.student_id === caller.account.id || a.assigned_by === caller.account.id
    );
  }
  if (!allowed) {
    return NextResponse.json({ error: "Sign-off not found." }, { status: 404 });
  }
  const gate = await checkStudentPacketApproval(cs.admin, caseId);
  return NextResponse.json({
    ok: true,
    signoffs: list.map(publicSignoff),
    gate: {
      studentDrafted: gate.studentDrafted,
      unlocked: gate.unlocked,
      currentVersion: gate.currentVersion,
      latestStatus: gate.latestStatus,
      reason: gate.reason,
    },
  });
}
