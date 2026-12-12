// Document review queue (Dec 3, 2026 — professional dashboards).
//
// GET — the caller's review queue: documents with review_status
// 'uploaded' or 'under_review' on cases they participate in, newest
// first. Professionals see their assigned cases; a law student sees
// only cases assigned to them through case_student_assignments; an
// admin sees all. Clients never see this queue (403 — review is a
// professional action; the client uploads and reads the status on
// their own case card in /portal).
//
// POST — review one document: { documentId, decision, retakeNote?,
// noteLanguage? }. Decisions: accepted | retake_requested |
// under_review. A retake REQUIRES a short note (what is wrong —
// blurry, wrong document, expired). Students may only mark
// under_review (flag for the supervisor); accept / retake need the
// assigned provider or an admin.
//
// Auth: Bearer FIRST (resolveDiyCaller). No token → 401; no account
// → 403. A missing document and a non-participant get the same 404
// — never a leak that the document or the case exists. Rate limit:
// 20 writes/minute per account. The documents table (migration
// 0001) already carries review_status / retake_note / reviewed_by /
// reviewed_at — this route writes those columns on the document,
// and (Dec 12, 2026) delivers the verdict for accept / retake
// decisions through lib/reviewVerdictDelivery.ts (case thread +
// notification log + the SES email leg).
// No DOB / A-Number / SSN / passport number is ever read or logged.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";
import { canReviewDocument } from "@/lib/documentReview";
import {
  isReviewDecision,
  isRetakeNoteLanguage,
  validateRetakeNote,
  type ReviewDecision,
} from "@/lib/documentReview";
import {
  checkRateLimit,
  DOCUMENT_REVIEW_LIMIT,
  rateLimitKey,
  rateLimitResponse,
} from "@/lib/rateLimit";
import {
  autopilotLanguage,
  onReviewDecision,
} from "@/lib/missingDocAutopilot";
import {
  deliverReviewVerdict,
  verdictSenderRole,
  type VerdictDelivery,
} from "@/lib/reviewVerdictDelivery";
import {
  STAFF_SEAT_NOT_READY_MESSAGE,
  resolveStaffShop,
} from "@/lib/staffSeat";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export async function GET(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { error: caller.error },
      { status: caller.status }
    );
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Document review is not configured — SUPABASE_SERVICE_ROLE_KEY is not set, so the queue cannot be read. Nothing was changed.",
        documents: [],
      },
      { status: 501 }
    );
  }
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = str((accountRow as { role?: unknown } | null)?.role);
  // Staff seat (Dec 12, 2026 — migration 0064): a staff caller's
  // queue is their SHOP's queue — cases assigned to the shop
  // OWNER's account, through the provider scope. No accepted seat,
  // no queue (fail closed).
  let staffOwnerId: string | null = null;
  if (role === "staff") {
    const resolved = await resolveStaffShop(admin, caller.accountId);
    if (!resolved.ok) {
      return NextResponse.json(
        {
          error: resolved.migrationPending
            ? STAFF_SEAT_NOT_READY_MESSAGE
            : "Your staff seat is not active. Ask your shop to invite you again.",
          documents: [],
        },
        { status: resolved.migrationPending ? 503 : 403 }
      );
    }
    staffOwnerId = resolved.shop.ownerAccountId;
  }
  const scope = staffOwnerId
    ? ({ kind: "provider", column: "assigned_provider_id" } as const)
    : myCasesScope(role);
  if (scope.kind === "denied") {
    return NextResponse.json(
      { error: scope.reason, documents: [] },
      { status: 403 }
    );
  }
  if (scope.kind === "client" && role !== "law_student") {
    // A client never reviews documents — not even their own.
    return NextResponse.json(
      {
        error:
          "Document review is for professionals. Your uploads and their review status are on your case card in the Client Portal.",
        documents: [],
      },
      { status: 403 }
    );
  }

  // The cases this caller may review for.
  let caseIds: string[] = [];
  if (scope.kind === "admin") {
    const { data } = await admin
      .from("cases")
      .select("id")
      .order("created_at", { ascending: false })
      .limit(200);
    caseIds = ((data ?? []) as { id: unknown }[]).map((r) => str(r.id)).filter(Boolean);
  } else if (scope.kind === "provider") {
    const { data } = await admin
      .from("cases")
      .select("id")
      .eq("assigned_provider_id", staffOwnerId ?? caller.accountId)
      .order("created_at", { ascending: false })
      .limit(200);
    caseIds = ((data ?? []) as { id: unknown }[]).map((r) => str(r.id)).filter(Boolean);
  } else {
    // law_student: only cases assigned through
    // case_student_assignments (migration 0004).
    const { data } = await admin
      .from("case_student_assignments")
      .select("case_id")
      .eq("student_id", caller.accountId)
      .limit(200);
    caseIds = ((data ?? []) as { case_id: unknown }[])
      .map((r) => str(r.case_id))
      .filter(Boolean);
  }
  if (caseIds.length === 0) {
    return NextResponse.json({ ok: true, role, documents: [] });
  }

  const [{ data: docData }, { data: caseData }] = await Promise.all([
    admin
      .from("documents")
      .select(
        "id, case_id, file_name, vault_category, review_status, retake_note, uploaded_at"
      )
      .in("case_id", caseIds)
      .in("review_status", ["uploaded", "under_review"])
      .order("uploaded_at", { ascending: false })
      .limit(200),
    admin
      .from("cases")
      .select("id, client_id, forms, status")
      .in("id", caseIds),
  ]);
  const docs = (docData ?? []) as {
    id: unknown;
    case_id: unknown;
    file_name: unknown;
    vault_category: unknown;
    review_status: unknown;
    retake_note: unknown;
    uploaded_at: unknown;
  }[];
  const cases = new Map<string, { clientId: string; forms: string[]; status: string }>();
  for (const c of (caseData ?? []) as {
    id: unknown;
    client_id: unknown;
    forms: unknown;
    status: unknown;
  }[]) {
    cases.set(str(c.id), {
      clientId: str(c.client_id),
      forms: Array.isArray(c.forms)
        ? c.forms.filter((f): f is string => typeof f === "string")
        : [],
      status: str(c.status),
    });
  }
  const clientIds = Array.from(
    new Set(Array.from(cases.values()).map((c) => c.clientId))
  ).filter(Boolean);
  const clients = new Map<string, { name: string; language: string }>();
  if (clientIds.length > 0) {
    const { data: clientData } = await admin
      .from("accounts")
      .select("id, full_name, preferred_language")
      .in("id", clientIds);
    for (const r of (clientData ?? []) as {
      id: unknown;
      full_name: unknown;
      preferred_language: unknown;
    }[]) {
      clients.set(str(r.id), {
        name: str(r.full_name),
        language: str(r.preferred_language) || "en",
      });
    }
  }
  return NextResponse.json({
    ok: true,
    role,
    documents: docs.map((d) => {
      const c = cases.get(str(d.case_id));
      return {
        id: str(d.id),
        caseId: str(d.case_id),
        fileName: str(d.file_name),
        vaultCategory: str(d.vault_category),
        reviewStatus: str(d.review_status),
        retakeNote: str(d.retake_note) || null,
        uploadedAt: str(d.uploaded_at) || null,
        caseForms: c?.forms ?? [],
        caseStatus: c?.status ?? "",
        // The client's preferred language, so the reviewer writes
        // the retake note in the language the client reads (the
        // note itself is stored as text; no language column is
        // needed — the note is written in the client's language).
        clientName: c ? clients.get(c.clientId)?.name ?? "Client" : "Client",
        clientPreferredLanguage: c
          ? clients.get(c.clientId)?.language ?? "en"
          : "en",
      };
    }),
  });
}

export async function POST(req: Request) {
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json(
      { error: caller.error },
      { status: caller.status }
    );
  }
  const limited = checkRateLimit(
    rateLimitKey("document-review", req, caller.accountId),
    DOCUMENT_REVIEW_LIMIT.limit,
    DOCUMENT_REVIEW_LIMIT.windowMs
  );
  if (!limited.allowed) {
    return rateLimitResponse(limited.retryAfterSeconds, "document reviews");
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const documentId = typeof body.documentId === "string" ? body.documentId : "";
  if (!documentId || !UUID_RE.test(documentId)) {
    return NextResponse.json({ error: "documentId is required." }, { status: 400 });
  }
  const decision: ReviewDecision | null = isReviewDecision(body.decision)
    ? (body.decision as ReviewDecision)
    : null;
  if (!decision) {
    return NextResponse.json(
      { error: "decision must be accepted, retake_requested or under_review." },
      { status: 400 }
    );
  }
  const noteLanguage = isRetakeNoteLanguage(body.noteLanguage)
    ? body.noteLanguage
    : "en";
  const note = validateRetakeNote(decision, body.retakeNote);
  if (!note.ok) {
    return NextResponse.json({ error: note.error }, { status: 400 });
  }

  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Document review is not configured — SUPABASE_SERVICE_ROLE_KEY is not set, so the document cannot be verified. Nothing was changed.",
      },
      { status: 501 }
    );
  }
  const { data: docRow, error: docError } = await admin
    .from("documents")
    .select("id, case_id, review_status, file_name")
    .eq("id", documentId)
    .maybeSingle();
  if (docError || !docRow) {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }
  const caseId = str((docRow as { case_id: unknown }).case_id);
  const { data: caseRow, error: caseError } = await admin
    .from("cases")
    .select("id, client_id, assigned_provider_id")
    .eq("id", caseId)
    .maybeSingle();
  if (caseError || !caseRow) {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }
  const { data: accountRow } = await admin
    .from("accounts")
    .select("role")
    .eq("id", caller.accountId)
    .maybeSingle();
  const role = str((accountRow as { role?: unknown } | null)?.role);
  // Staff seat (Dec 12, 2026): "assigned provider" for a staff
  // caller means the case is assigned to their SHOP OWNER — the
  // staff member's own id is never a case's provider. The review
  // itself is still attributed to the staff member personally
  // (reviewed_by = caller.accountId below, unchanged).
  let staffOwnerId: string | null = null;
  if (role === "staff") {
    const resolved = await resolveStaffShop(admin, caller.accountId);
    if (!resolved.ok) {
      return NextResponse.json({ error: "Case not found." }, { status: 404 });
    }
    staffOwnerId = resolved.shop.ownerAccountId;
  }
  const scope = staffOwnerId
    ? ({ kind: "provider", column: "assigned_provider_id" } as const)
    : myCasesScope(role);
  const isAssignedProvider =
    str((caseRow as { assigned_provider_id: unknown }).assigned_provider_id) ===
    (staffOwnerId ?? caller.accountId);
  let isAssignedStudent = false;
  if (role === "law_student") {
    const { data: assignRow } = await admin
      .from("case_student_assignments")
      .select("id")
      .eq("case_id", caseId)
      .eq("student_id", caller.accountId)
      .maybeSingle();
    isAssignedStudent = Boolean(assignRow);
  }
  if (
    !canReviewDocument({ scope, decision, isAssignedProvider, isAssignedStudent })
  ) {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }

  const { data: updated, error: updateError } = await admin
    .from("documents")
    .update({
      review_status: decision,
      retake_note: decision === "retake_requested" ? note.note : null,
      reviewed_by: caller.accountId,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", documentId)
    .select("id, case_id, review_status, retake_note, reviewed_at")
    .maybeSingle();
  if (updateError || !updated) {
    return NextResponse.json(
      { error: "The review could not be saved. Nothing was changed." },
      { status: 500 }
    );
  }
  // Missing-Document Autopilot (Dec 10, 2026): build the client's
  // follow-up payload for this decision (approved -> "Received —
  // this one is good"; retake -> "We need this one again" + the
  // reviewer's note, verbatim). The note was written in the
  // client's language (noteLanguage), so the follow-up uses it
  // too. Null for under_review.
  const clientFollowUp = onReviewDecision(
    {
      plainName:
        str((docRow as { file_name: unknown }).file_name) || "document",
    },
    decision,
    decision === "retake_requested" ? note.note : null,
    autopilotLanguage(noteLanguage)
  );
  // DELIVER THE VERDICT (Dec 12, 2026 — Back-Office Sequence #1).
  // Until today the composed follow-up rode the response UNSENT
  // and the client learned of a retake only by visiting the
  // portal. Now every accept / retake decision is delivered the
  // moment it is saved — into the case's own portal thread and
  // the notification log, with the email leg riding the platform
  // SES sender as far as it goes (lib/reviewVerdictDelivery.ts).
  // The recipient is the case's OWN client, read from the case
  // row above — after the participation gate — so a verdict can
  // only ever land in its own case's thread. Delivery never
  // un-saves the decision: its per-leg outcome rides the response
  // as `delivery`, honestly. (The autopilot's own bulk reminders
  // stay dry-run — decideAutopilotSend is a different thing and
  // is not touched.)
  let delivery: VerdictDelivery | null = null;
  if (clientFollowUp) {
    const clientId = str(
      (caseRow as { client_id: unknown }).client_id
    );
    const { data: clientRow } = await admin
      .from("accounts")
      .select("id, email")
      .eq("id", clientId)
      .maybeSingle();
    delivery = await deliverReviewVerdict(admin, {
      caseId,
      clientId,
      reviewerId: caller.accountId,
      reviewerRole: verdictSenderRole(role, scope.kind),
      followUp: clientFollowUp,
      clientEmail:
        str((clientRow as { email?: unknown } | null)?.email) || null,
    });
  }
  return NextResponse.json({
    ok: true,
    document: {
      id: str((updated as { id: unknown }).id),
      caseId: str((updated as { case_id: unknown }).case_id),
      reviewStatus: str((updated as { review_status: unknown }).review_status),
      retakeNote:
        str((updated as { retake_note: unknown }).retake_note) || null,
      noteLanguage,
      reviewedAt: str((updated as { reviewed_at: unknown }).reviewed_at) || null,
    },
    clientFollowUp,
    delivery,
  });
}
