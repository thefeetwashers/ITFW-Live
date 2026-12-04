// Case documents list (Dec 4, 2026 — dashboard single-case flow).
//
// GET /api/cases/[id]/documents — the case's Document Vault rows:
// id, file name, vault category, review status, retake note,
// uploaded date, and who uploaded it (client / professional /
// helper, by name — never an SSN / A-Number / passport number).
// The client sees their own uploads and the review status on
// each; the assigned provider / admin sees all; an assigned law
// student sees them read-only (review happens through the review
// queue, never here).
//
// Auth: Bearer <redacted> (resolveDiyCaller). No token → 401; a missing
// case and a non-participant get the same 404 — never a leak that
// the case or a document exists. Uploads themselves go through
// the existing POST /api/documents/upload (file → private vault
// bucket + documents row); this route only lists.
import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { resolveDiyCaller } from "@/lib/diy";
import { myCasesScope } from "@/lib/caseReadiness";

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: caseId } = await params;
  const caller = await resolveDiyCaller(req);
  if (!caller.ok) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      {
        error:
          "Documents are not configured — SUPABASE_SERVICE_ROLE_KEY is not set, so the vault cannot be read. Nothing was changed.",
        documents: [],
      },
      { status: 501 }
    );
  }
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
  const scope = myCasesScope(role);
  if (scope.kind === "denied") {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }
  const isCaseClient =
    str((caseRow as { client_id: unknown }).client_id) === caller.accountId;
  const isAssignedProvider =
    str((caseRow as { assigned_provider_id: unknown }).assigned_provider_id) ===
    caller.accountId;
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
  const allowed =
    scope.kind === "admin" || isCaseClient || isAssignedProvider || isAssignedStudent;
  if (!allowed) {
    return NextResponse.json({ error: "Case not found." }, { status: 404 });
  }
  const { data, error } = await admin
    .from("documents")
    .select("id, file_name, vault_category, review_status, retake_note, uploaded_by_role, created_at")
    .eq("case_id", caseId)
    .order("created_at", { ascending: false });
  if (error) {
    return NextResponse.json(
      { error: `The vault could not be read: ${error.message}. Nothing was changed.`, documents: [] },
      { status: 500 }
    );
  }
  const documents = (Array.isArray(data) ? data : []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: str(row.id),
      fileName: str(row.file_name),
      vaultCategory: str(row.vault_category),
      reviewStatus: str(row.review_status),
      retakeNote: typeof row.retake_note === "string" ? row.retake_note : null,
      uploadedAt: str(row.created_at) || null,
      uploadedByRole: str(row.uploaded_by_role) || null,
    };
  });
  return NextResponse.json({ ok: true, documents });
}
